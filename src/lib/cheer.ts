/* ════════════════════════════════════════════════════════════════════
   Cheers: a Telugu or Kannada slang line that pops up when an action
   succeeds. Pure fun; switch it off in Settings.
   ════════════════════════════════════════════════════════════════════ */

export type CheerEvent =
  | 'expense'
  | 'edit'
  | 'settle'
  | 'group'
  | 'join'
  | 'delete'
  | 'invite'
  | 'profile'
  | 'push'
  | 'import'
  | 'leave';

export interface Phrase {
  text: string; // romanised slang, as you'd text it
  lang: 'Telugu' | 'Kannada';
  means: string; // short English gloss
}

const T = (text: string, means: string): Phrase => ({ text, lang: 'Telugu', means });
const K = (text: string, means: string): Phrase => ({ text, lang: 'Kannada', means });

export const PHRASES: Record<CheerEvent, Phrase[]> = {
  expense: [
    K('Swalpa adjust maadi!', 'adjust a little, will you'),
    T('Keka! Kharchu add ayyindi', 'awesome, expense added'),
    K('Sakkath! Bill split aaytu', 'superb, bill is split'),
    T('Adhurs! Lekka raasesa', 'fantastic, noted it down'),
    K('Chindi maga!', 'brilliant, buddy'),
    T('Mass bava!', 'mass, buddy'),
  ],
  edit: [
    K('Sari maadide, guru', 'fixed it, boss'),
    T('Correct chesa, ra', 'corrected it, buddy'),
    K('Ee sala lekka correct', 'this time the maths is right'),
  ],
  settle: [
    K('Lekka chukta, maga!', 'accounts settled, buddy'),
    T('Pandaga! Lekkalu clear', 'party time, all clear'),
    T('Kummesav bava!', 'you nailed it, buddy'),
    K('Bombaat! Lekka sari aaytu', 'fantastic, accounts are square'),
    T('Thaggede le!', 'not backing down'),
  ],
  group: [
    T('Mana gang ready!', 'our gang is ready'),
    K('Namma gang ready!', 'our gang is ready'),
    K('Plan fix, guru!', 'plan is on, boss'),
    T('Trip ki ready aa?', 'ready for the trip?'),
  ],
  join: [
    K('Banni banni!', 'come in, come in'),
    T('Randi randi!', 'come in, come in'),
    K('Swagata, maga!', 'welcome, buddy'),
  ],
  delete: [
    K('Hogli bidi', 'let it go'),
    T('Lite teesko', 'take it easy'),
    T('Em chestham, poyindi', 'oh well, it’s gone'),
    K('Bidi guru, paravagilla', 'leave it, no problem'),
  ],
  invite: [
    T('Andarini pilu, bava!', 'call everyone, buddy'),
    K('Ellaru banni!', 'everyone come!'),
  ],
  profile: [
    K('Sakkath aagide!', 'looks awesome'),
    T('Chala bagundi!', 'looks really good'),
    K('Superrr maga!', 'super, buddy'),
  ],
  push: [
    T('Ika miss avvavu!', 'you won’t miss a thing now'),
    K('Ella gottagutte!', 'you’ll know everything now'),
  ],
  import: [
    T('Anni vachesayi!', 'everything’s here'),
    K('Ella bandide, guru!', 'it’s all arrived, boss'),
  ],
  leave: [
    T('Malli kaluddam!', 'see you again'),
    K('Hogi banni!', 'go and come back soon'),
  ],
};

export const BURST: Record<CheerEvent, string[]> = {
  expense: ['💸', '🥥', '🌴'],
  edit: ['✏️', '🌊'],
  settle: ['🎉', '🤝', '🌅', '🍹'],
  group: ['🏝️', '⛱️', '🌴'],
  join: ['🙏', '🌺', '🥥'],
  delete: ['🫧', '🌊'],
  invite: ['📣', '🌴'],
  profile: ['✨', '🌺'],
  push: ['🔔', '🐚'],
  import: ['📦', '🦀'],
  leave: ['👋', '⛵'],
};

const KEY = 'split.cheers';
export const cheersEnabled = () => localStorage.getItem(KEY) !== 'off';
export const setCheersEnabled = (on: boolean) => localStorage.setItem(KEY, on ? 'on' : 'off');

export interface CheerShow {
  id: number;
  phrase: Phrase;
  burst: string[];
}

type Listener = (c: CheerShow) => void;
const listeners = new Set<Listener>();
let seq = 0;
const last: Partial<Record<CheerEvent, number>> = {};

export function onCheer(fn: Listener) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/** Pick a phrase for the event (never the same one twice in a row) and show it. */
export function cheer(event: CheerEvent) {
  if (!cheersEnabled()) return;
  const list = PHRASES[event];
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === last[event]) i = (i + 1) % list.length;
  last[event] = i;
  const c: CheerShow = { id: ++seq, phrase: list[i], burst: BURST[event] };
  listeners.forEach((l) => l(c));
}
