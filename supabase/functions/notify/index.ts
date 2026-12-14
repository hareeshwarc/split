// Supabase Edge Function: send Web Push (VAPID) to the other members of a group
// after an expense or settlement is logged.
// Request: POST { kind: 'expense' | 'settlement', id: uuid }  (Authorization: Bearer <user JWT>)
//          POST { kind: 'test' } sends a test notification to the caller's own devices.
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3';
import { corsHeaders, json } from '../_shared/cors.ts';

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

const rupees = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  if (req.method !== 'POST') return json(req, { error: 'method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const asUser = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: { user } } = await asUser.auth.getUser();
  if (!user) return json(req, { error: 'unauthorized' }, 401);

  const { kind, id } = await req.json().catch(() => ({}));
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  if (kind === 'test') {
    const { data: subs } = await admin.from('push_subscriptions').select('*').eq('user_id', user.id);
    const payload = JSON.stringify({ title: 'Split', body: 'Notifications are working 🌴 Keka!', url: '/settings', tag: `test-${Date.now()}` });
    return json(req, await sendAll(admin, subs ?? [], payload));
  }

  if (!['expense', 'settlement'].includes(kind) || typeof id !== 'string') return json(req, { error: 'bad request' }, 400);

  // Read the record AS THE CALLER: RLS guarantees they are a member of its group.
  const table = kind === 'expense' ? 'expenses' : 'settlements';
  const { data: row } = await asUser.from(table).select('*').eq('id', id).maybeSingle();
  if (!row) return json(req, { error: 'not found' }, 404);

  const [{ data: group }, { data: actor }, { data: members }] = await Promise.all([
    admin.from('groups').select('name').eq('id', row.group_id).single(),
    admin.from('users').select('name').eq('id', user.id).single(),
    admin.from('group_members').select('user_id').eq('group_id', row.group_id).neq('user_id', user.id),
  ]);
  const recipients = (members ?? []).map((m) => m.user_id);
  if (recipients.length === 0) return json(req, { sent: 0 });

  const { data: subs } = await admin.from('push_subscriptions').select('*').in('user_id', recipients);
  const who = actor?.name?.split(' ')[0] || 'Someone';
  const title = group?.name ?? 'Split';
  const url = `/g/${row.group_id}`;

  // Personal line for each recipient: their share of an expense, or whether a payment was to them.
  const shares = new Map<string, number>();
  if (kind === 'expense') {
    const { data: splits } = await admin.from('expense_splits').select('user_id, owed_paise').eq('expense_id', row.id);
    for (const sp of splits ?? []) shares.set(sp.user_id, sp.owed_paise);
  }
  const { data: names } = kind === 'settlement'
    ? await admin.from('users').select('id, name').in('id', [row.from_user, row.to_user])
    : { data: [] };
  const first = (id: string) => (names ?? []).find((n: { id: string }) => n.id === id)?.name?.split(' ')[0] || 'someone';

  const payloadFor = (uid: string) => {
    if (kind === 'expense') {
      const mine = shares.get(uid);
      const tail = mine ? ` · your share ${rupees(mine)}` : row.paid_by === uid ? ' · you paid' : ' · not part of your share';
      return JSON.stringify({ title, body: `${who} added “${row.title}” ${rupees(row.amount_paise)}${tail}`, url });
    }
    const body = row.to_user === uid
      ? `${first(row.from_user)} paid you ${rupees(row.amount_paise)} 🎉`
      : row.from_user === uid
        ? `${who} recorded that you paid ${first(row.to_user)} ${rupees(row.amount_paise)}`
        : `${first(row.from_user)} paid ${first(row.to_user)} ${rupees(row.amount_paise)}`;
    return JSON.stringify({ title, body, url });
  };

  const results = await Promise.all(
    recipients.map((uid) => sendAll(admin, (subs ?? []).filter((s: { user_id: string }) => s.user_id === uid), payloadFor(uid))),
  );
  return json(req, results.reduce((a, r) => ({ sent: a.sent + r.sent, failed: a.failed + r.failed, devices: a.devices + r.devices }), { sent: 0, failed: 0, devices: 0 }));
});

type Sub = { id: string; user_id?: string; endpoint: string; p256dh: string; auth: string };

// deno-lint-ignore no-explicit-any
async function sendAll(admin: any, subs: Sub[], payload: string) {
  let sent = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 86400, urgency: 'high' });
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // 404/410: the browser dropped this subscription; forget it.
        if (status === 404 || status === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
        else {
          failed++;
          console.error('push failed', status, (err as { body?: string }).body ?? String(err));
        }
      }
    }),
  );
  return { sent, failed, devices: subs.length };
}
