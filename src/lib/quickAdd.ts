import { parsePaise } from './money';

export interface QuickAddMember {
  id: string;
  name: string;
}

export interface QuickAddResult {
  amount_paise: number | null;
  title: string;
  payer: string | null; // user id, null = leave default ("you")
  participants: string[]; // user ids mentioned (payer and "me" added by caller)
  unmatched: string[]; // names we could not match to a member
}

const AMOUNT_RE = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:₹|rs|rupees|inr|\/-)?/i;
const ME = new Set(['me', 'i', 'myself', 'you']);

function matchMember(token: string, members: QuickAddMember[]): QuickAddMember | null {
  const t = token.toLowerCase().trim();
  if (!t) return null;
  const first = (m: QuickAddMember) => m.name.toLowerCase().split(/\s+/)[0];
  return (
    members.find((m) => m.name.toLowerCase() === t) ??
    members.find((m) => first(m) === t) ??
    members.find((m) => first(m).startsWith(t) && t.length >= 3) ??
    null
  );
}

function splitNames(s: string): string[] {
  return s
    .split(/\s*(?:,|&|\band\b|\+)\s*/i)
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Parse phrases like:
 *   "1200 dinner with Rahul and Karthik"
 *   "Rahul paid 450 for cab with me, Karthik"
 *   "₹2,340.50 groceries paid by karthik"
 */
export function parseQuickAdd(text: string, members: QuickAddMember[], meId: string): QuickAddResult {
  let rest = ` ${text.trim()} `;
  const result: QuickAddResult = { amount_paise: null, title: '', payer: null, participants: [], unmatched: [] };

  const am = AMOUNT_RE.exec(rest);
  if (am) {
    result.amount_paise = parsePaise(am[1]);
    rest = rest.replace(am[0], ' ');
  }

  // "paid by X" / "X paid"
  const paidBy = /\bpaid\s+by\s+([a-z][\w.'-]*)/i.exec(rest);
  const xPaid = /(?:^|\s)([a-z][\w.'-]*)\s+paid\b/i.exec(rest);
  const payerTok = paidBy?.[1] ?? xPaid?.[1];
  if (payerTok) {
    if (ME.has(payerTok.toLowerCase())) result.payer = meId;
    else {
      const m = matchMember(payerTok, members);
      if (m) result.payer = m.id;
      else result.unmatched.push(payerTok);
    }
    rest = rest.replace((paidBy ?? xPaid)![0], ' ');
  }

  // "with A, B and C" — runs to the end or to a following "for"
  const withRe = /\bwith\s+(.+?)(?=\s+for\b|$)/i.exec(rest.trim());
  if (withRe) {
    for (const tok of splitNames(withRe[1])) {
      if (ME.has(tok.toLowerCase())) {
        result.participants.push(meId);
        continue;
      }
      const m = matchMember(tok, members);
      if (m) result.participants.push(m.id);
      else result.unmatched.push(tok);
    }
    rest = rest.trim().replace(withRe[0], ' ');
  }

  result.participants = [...new Set(result.participants)];
  result.title = rest
    .replace(/\b(for|on|at)\b\s*$/i, '')
    .replace(/^\s*(for|on)\b/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (result.title) result.title = result.title[0].toUpperCase() + result.title.slice(1);
  return result;
}
