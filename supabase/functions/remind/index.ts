// Supabase Edge Function: friendly settle-up reminders, sent by Split (not by a friend).
//
// Two callers:
//  • pg_cron, daily, with header x-cron-secret → every group with reminders on; each person
//    who owes is nudged at most once per group.reminder_days.
//  • A member tapping "Remind everyone now": POST { group_id } with their JWT → that group only,
//    at most once every 12 hours per group. The message never says who asked.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import { corsHeaders, json } from '../_shared/cors.ts';
import { groupDebts, type Transfer } from '../_shared/ledger.ts';

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

const MIN_PAISE = 100; // don't nag over less than ₹1
const MANUAL_COOLDOWN_MS = 12 * 3600 * 1000;

const rupees = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

const OPENERS = [
  'Gentle nudge from Split 🌴',
  'Swalpa adjust maadi? 🙏',
  'Lekka clear cheddama? 🤝',
  'Quick one before you forget 🥥',
];

// deno-lint-ignore no-explicit-any
type Admin = any;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin: Admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const cronSecret = Deno.env.get('REMIND_CRON_SECRET');
  const body = await req.json().catch(() => ({}));

  // ── Cron run: all groups with reminders on ──
  if (cronSecret && req.headers.get('x-cron-secret') === cronSecret) {
    const { data: groups } = await admin.from('groups').select('id, name, simplify_debts, reminder_days').gt('reminder_days', 0);
    let sent = 0;
    for (const g of groups ?? []) sent += await remindGroup(admin, g, { respectCadence: true });
    return json(req, { groups: groups?.length ?? 0, sent });
  }

  // ── Manual nudge from a member ──
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json(req, { error: 'unauthorized' }, 401);
  if (typeof body.group_id !== 'string') return json(req, { error: 'bad request' }, 400);

  // RLS: the caller can only read groups they belong to.
  const { data: g } = await asUser.from('groups').select('id, name, simplify_debts, reminder_days, last_nudge_at').eq('id', body.group_id).maybeSingle();
  if (!g) return json(req, { error: 'not found' }, 404);
  const wait = g.last_nudge_at ? MANUAL_COOLDOWN_MS - (Date.now() - new Date(g.last_nudge_at).getTime()) : 0;
  if (wait > 0) return json(req, { sent: 0, cooldown_minutes: Math.ceil(wait / 60000) });

  await admin.from('groups').update({ last_nudge_at: new Date().toISOString() }).eq('id', g.id);
  const sent = await remindGroup(admin, g, { respectCadence: false, skipUser: user.id });
  return json(req, { sent });
});

async function remindGroup(
  admin: Admin,
  g: { id: string; name: string; simplify_debts: boolean; reminder_days: number },
  opts: { respectCadence: boolean; skipUser?: string },
): Promise<number> {
  const [{ data: members }, { data: expenses }, { data: settlements }] = await Promise.all([
    admin.from('group_members').select('user_id, user:users(name)').eq('group_id', g.id),
    admin.from('expenses').select('paid_by, amount_paise, expense_splits(user_id, owed_paise)').eq('group_id', g.id),
    admin.from('settlements').select('from_user, to_user, amount_paise').eq('group_id', g.id),
  ]);
  const ids: string[] = (members ?? []).map((m: { user_id: string }) => m.user_id);
  const names = new Map<string, string>(
    (members ?? []).map((m: { user_id: string; user: { name: string } | null }) => [m.user_id, m.user?.name?.split(' ')[0] || 'a friend']),
  );
  const debts: Transfer[] = groupDebts(ids, expenses ?? [], settlements ?? [], g.simplify_debts).filter((d) => d.amount >= MIN_PAISE);

  // Everything each debtor owes in this group, as one message.
  const byDebtor = new Map<string, Transfer[]>();
  for (const d of debts) byDebtor.set(d.from, [...(byDebtor.get(d.from) ?? []), d]);
  if (opts.skipUser) byDebtor.delete(opts.skipUser); // never remind the person who pressed the button

  const { data: log } = await admin.from('reminder_log').select('user_id, last_sent_at').eq('group_id', g.id);
  const last = new Map<string, number>((log ?? []).map((r: { user_id: string; last_sent_at: string }) => [r.user_id, new Date(r.last_sent_at).getTime()]));
  const cadenceMs = g.reminder_days * 86400000 - 3600000; // an hour of slack for cron drift

  let sent = 0;
  for (const [debtor, owed] of byDebtor) {
    if (opts.respectCadence && Date.now() - (last.get(debtor) ?? 0) < cadenceMs) continue;
    const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', debtor);
    if (!subs?.length) continue;

    const total = owed.reduce((s, d) => s + d.amount, 0);
    const list = owed.map((d) => `${names.get(d.to)} ${rupees(d.amount)}`).join(', ');
    const opener = OPENERS[Math.floor(Math.random() * OPENERS.length)];
    const payload = JSON.stringify({
      title: `${g.name} · settle up`,
      body: `${opener} You owe ${owed.length > 1 ? `${rupees(total)} in all: ${list}` : list}. Tap to pay with UPI.`,
      url: `/g/${g.id}/settle`,
      tag: `remind-${g.id}`,
    });

    let delivered = false;
    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400 });
        delivered = true;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
        else console.error('remind push failed', status);
      }
    }
    if (delivered) {
      sent++;
      await admin.from('reminder_log').upsert({ group_id: g.id, user_id: debtor, last_sent_at: new Date().toISOString() });
    }
  }
  return sent;
}
