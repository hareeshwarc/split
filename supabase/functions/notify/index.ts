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
  const payload = JSON.stringify(
    kind === 'expense'
      ? { title: group?.name ?? 'Split', body: `${who} added “${row.title}” · ${rupees(row.amount_paise)}`, url: `/g/${row.group_id}` }
      : { title: group?.name ?? 'Split', body: `${who} recorded a ${rupees(row.amount_paise)} settlement`, url: `/g/${row.group_id}` },
  );

  return json(req, await sendAll(admin, subs ?? [], payload));
});

type Sub = { id: string; endpoint: string; p256dh: string; auth: string };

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
