// Shared by the web app (re-exported from src/lib/ledger.ts) and Edge Functions.
// Plain TypeScript: no Deno or browser APIs, no imports.

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}
export type LedgerExpense = {
  paid_by: string;
  amount_paise: number;
  expense_splits: { user_id: string; owed_paise: number }[];
};
export type LedgerSettlement = { from_user: string; to_user: string; amount_paise: number };

/**
 * Net balance per user in paise. Positive = the group owes them; negative = they owe.
 * The sum over all users is always exactly 0.
 */
export function netBalances(
  memberIds: string[],
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
): Map<string, number> {
  const net = new Map<string, number>(memberIds.map((id) => [id, 0]));
  const add = (id: string, v: number) => net.set(id, (net.get(id) ?? 0) + v);
  for (const e of expenses) {
    add(e.paid_by, e.amount_paise);
    for (const s of e.expense_splits) add(s.user_id, -s.owed_paise);
  }
  for (const t of settlements) {
    add(t.from_user, t.amount_paise); // paying off debt raises your balance
    add(t.to_user, -t.amount_paise);
  }
  return net;
}

/**
 * Exact pairwise debts (no simplification): who owes whom, netted per pair.
 */
export function pairwiseDebts(expenses: LedgerExpense[], settlements: LedgerSettlement[]): Transfer[] {
  const owe = new Map<string, number>(); // key "a|b" with a<b; positive = a owes b
  const bump = (from: string, to: string, v: number) => {
    if (from === to || v === 0) return;
    const [a, b, sign] = from < to ? [from, to, 1] : [to, from, -1];
    const k = `${a}|${b}`;
    owe.set(k, (owe.get(k) ?? 0) + sign * v);
  };
  for (const e of expenses) for (const s of e.expense_splits) bump(s.user_id, e.paid_by, s.owed_paise);
  for (const t of settlements) bump(t.to_user, t.from_user, t.amount_paise);

  const out: Transfer[] = [];
  for (const [k, v] of owe) {
    if (v === 0) continue;
    const [a, b] = k.split('|');
    out.push(v > 0 ? { from: a, to: b, amount: v } : { from: b, to: a, amount: -v });
  }
  return out.sort((x, y) => y.amount - x.amount || x.from.localeCompare(y.from) || x.to.localeCompare(y.to));
}

/**
 * Greedy min-cash-flow: repeatedly settle the largest debtor against the largest creditor.
 * Produces at most n−1 transfers and is deterministic (ties broken by user id).
 */
export function simplifyDebts(net: Map<string, number>): Transfer[] {
  const creditors: [string, number][] = [];
  const debtors: [string, number][] = [];
  for (const [id, v] of net) {
    if (v > 0) creditors.push([id, v]);
    else if (v < 0) debtors.push([id, -v]);
  }
  const byAmount = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0]);
  const out: Transfer[] = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const c = creditors[0];
    const d = debtors[0];
    const amt = Math.min(c[1], d[1]);
    out.push({ from: d[0], to: c[0], amount: amt });
    c[1] -= amt;
    d[1] -= amt;
    if (c[1] === 0) creditors.shift();
    if (d[1] === 0) debtors.shift();
  }
  return out;
}

export function groupDebts(
  memberIds: string[],
  expenses: LedgerExpense[],
  settlements: LedgerSettlement[],
  simplify: boolean,
): Transfer[] {
  return simplify
    ? simplifyDebts(netBalances(memberIds, expenses, settlements))
    : pairwiseDebts(expenses, settlements);
}
