import { useEffect, useState } from 'react';
import { cheer } from '../lib/cheer';
import { isStandalone } from '../lib/platform';
import { currentSubscription, enablePush, notificationsBlocked, pushSupported } from '../lib/push';

const KEY = 'split.notifyPrompt.dismissed';

/** Card on the group page asking to turn on notifications, so reminders and updates can reach you. */
export function NotifyPrompt() {
  const iosBrowser = /iPhone|iPad/.test(navigator.userAgent) && !isStandalone();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (localStorage.getItem(KEY)) return;
    if (iosBrowser) return setShow(true);
    if (!pushSupported() || notificationsBlocked()) return;
    currentSubscription().then((s) => setShow(!s));
  }, [iosBrowser]);

  if (!show) return null;
  const dismiss = () => {
    localStorage.setItem(KEY, '1');
    setShow(false);
  };

  return (
    <div className="goa-lagoon relative mx-4 mt-4 rounded-2xl px-4 py-3">
      <button type="button" onClick={dismiss} className="absolute right-2 top-1.5 px-2 text-lg opacity-40" aria-label="Dismiss">
        ×
      </button>
      <p className="pr-6 font-semibold">🔔 Don’t miss what you owe</p>
      <p className="mt-0.5 text-sm opacity-75">
        {iosBrowser
          ? 'Add Split to your Home Screen (Share → Add to Home Screen), open it from there, and turn on notifications in Settings.'
          : 'Get a ping when someone adds an expense, and a friendly nudge from Split when it’s time to settle up.'}
      </p>
      {msg && <p className="mt-1 text-sm text-[#e4572e]">{msg}</p>}
      {!iosBrowser && (
        <button
          type="button"
          disabled={busy}
          className="mt-2 rounded-full bg-primary px-4 py-1.5 text-sm font-semibold text-white active:opacity-70 disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              await enablePush();
              cheer('push');
              dismiss();
            } catch (e) {
              setMsg((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? 'Turning on…' : 'Turn on notifications'}
        </button>
      )}
    </div>
  );
}
