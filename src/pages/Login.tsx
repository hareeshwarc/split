import { Block, Button, Page } from 'konsta/react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { isStandalone } from '../lib/platform';
import { BeachScene } from '../components/Beach';

export function LoginPage({ title, subtitle }: { title?: string; subtitle?: string }) {
  const { signIn } = useAuth();
  const { pathname } = useLocation();
  const iosBrowser = /iPhone|iPad/.test(navigator.userAgent) && !isStandalone();

  return (
    <Page className="flex flex-col">
      <BeachScene height={Math.min(380, Math.round(window.innerHeight * 0.46))} className="shrink-0">
        <div className="flex h-full flex-col items-center pt-safe-10 text-center">
          <img src="/icons/icon-192.png" alt="" width={72} height={72} className="rounded-[18px] shadow-lg ring-2 ring-white/70" />
        </div>
      </BeachScene>

      <div className="-mt-6 flex flex-1 flex-col items-center rounded-t-[28px] bg-[#fff4e0] px-6 pb-safe-6 pt-8 text-center dark:bg-[#071a2c]">
        <h1 className="goa-display text-4xl font-bold text-[#0b4f59] dark:text-white">{title ?? 'Split'}</h1>
        <p className="mt-2 max-w-xs text-[17px] text-[#3d5a5f] dark:text-white/70">
          {subtitle ?? 'Share trips, flats and dinners with friends. No ads, no tracking — settle up over UPI.'}
        </p>
        <Block className="mt-8 w-full max-w-sm">
          <Button large rounded onClick={() => signIn(pathname === '/' ? undefined : pathname)}>
            <span className="mr-2 flex h-6 w-6 items-center justify-center rounded-full bg-white">
              <GoogleG />
            </span>
            Continue with Google
          </Button>
        </Block>
        <p className="mt-4 text-sm text-[#3d5a5f]/70 dark:text-white/50">🌴 Susegad. We’ll do the maths.</p>
        {iosBrowser && (
          <p className="mt-6 max-w-xs text-sm text-[#3d5a5f]/70 dark:text-white/50">
            Tip: tap <b>Share → Add to Home Screen</b> to install Split like an app and get notifications.
          </p>
        )}
      </div>
    </Page>
  );
}

const GoogleG = () => (
  <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);
