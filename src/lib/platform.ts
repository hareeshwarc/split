import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'auto' | 'ios' | 'material';
export type Theme = 'ios' | 'material';

const KEY = 'split.theme';
const listeners = new Set<() => void>();

export function detectOS(): Theme {
  if (typeof navigator === 'undefined') return 'material';
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (iOS) return 'ios';
  if (/Android/i.test(ua)) return 'material';
  // Desktop: Apple machines get iOS styling, everything else Material.
  return /Mac OS X/.test(ua) ? 'ios' : 'material';
}

export function getThemeChoice(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'ios' || v === 'material' ? v : 'auto';
}

export function setThemeChoice(v: ThemeChoice) {
  if (v === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, v);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, getThemeChoice, () => 'auto');
}

export function useTheme(): Theme {
  const choice = useThemeChoice();
  return choice === 'auto' ? detectOS() : choice;
}

const darkQuery = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export function useDarkMode(): boolean {
  return useSyncExternalStore(
    (l) => {
      darkQuery?.addEventListener('change', l);
      return () => darkQuery?.removeEventListener('change', l);
    },
    () => darkQuery?.matches ?? false,
    () => false,
  );
}

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Light haptic tick where supported (Android Chrome). iOS Safari ignores it silently. */
export const haptic = (ms = 8) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* ignore */
  }
};
