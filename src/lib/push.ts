import { supabase } from './supabase';

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(VAPID);

export const notificationsBlocked = () => 'Notification' in window && Notification.permission === 'denied';

function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

const toB64Url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * navigator.serviceWorker.ready never settles when the browser can't run a
 * service worker (some in-app/private browsers), which used to leave the
 * toggle hanging silently. Give up after a few seconds with a clear reason.
 */
async function swReady(ms = 8000): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(
      () =>
        reject(
          new Error(
            'This browser couldn’t start Split’s background service, so it can’t receive notifications. Open Split in Chrome or Safari (not a private window).',
          ),
        ),
      ms,
    ),
  );
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await swReady(4000);
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function save(sub: PushSubscription) {
  const j = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth });
  if (error) throw new Error(`Couldn’t save this device: ${error.message}`);
}

/** Must be called from a user gesture (required on iOS 16.4+ Home Screen apps). */
export async function enablePush(): Promise<void> {
  if (!pushSupported()) throw new Error('Push notifications are not supported here. On iPhone, add Split to your Home Screen first.');
  if (notificationsBlocked()) throw new Error(blockedHelp());
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(perm === 'denied' ? blockedHelp() : 'Notifications weren’t allowed. Tap the switch again and choose Allow.');
  const reg = await swReady();
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with a different server key can't receive our pushes: replace it.
  const key = sub?.options.applicationServerKey;
  if (sub && key && toB64Url(key) !== VAPID!.replace(/=+$/, '')) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID!) });
  await save(sub);
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}

/**
 * Re-register this device quietly on launch when permission is already granted,
 * so switching accounts or a cleaned-up row never silently stops notifications.
 */
export async function syncPush(): Promise<void> {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  const sub = await currentSubscription();
  if (sub) await save(sub).catch(() => {});
}

/** Send a notification to this account's own devices. Returns how many were delivered. */
export async function sendTestPush(): Promise<number> {
  const { data, error } = await supabase.functions.invoke('notify', { body: { kind: 'test' } });
  if (error) throw new Error('The notification service didn’t respond. Try again in a minute.');
  return (data as { sent?: number })?.sent ?? 0;
}

function blockedHelp() {
  return /iPhone|iPad/.test(navigator.userAgent)
    ? 'Notifications are turned off for Split. Open iPhone Settings → Notifications → Split and allow them.'
    : 'Notifications are blocked for this site. Open the browser’s site settings (the icon next to the address), allow Notifications, then try again.';
}

/** Fire-and-forget fan-out to other group members. */
export function notifyGroup(kind: 'expense' | 'settlement', id: string) {
  supabase.functions.invoke('notify', { body: { kind, id } }).catch(() => {});
}
