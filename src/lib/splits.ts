import { allocate } from './money';
import type { ExpenseSplit, ReceiptItem, SplitType } from '../types';

export interface SplitInput {
  type: SplitType;
  total: number; // paise
  participants: string[]; // user ids, in display order
  /** exact: paise per user · percent: percent per user (e.g. 33.33) · shares: weight per user */
  values?: Record<string, number>;
  /** itemized: line items with claimers; tax/service is spread proportionally */
  items?: ReceiptItem[];
}

export type SplitResult = { ok: true; splits: ExpenseSplit[] } | { ok: false; error: string };

export function computeSplits(input: SplitInput): SplitResult {
  const { type, total, participants } = input;
  const values = input.values ?? {};
  if (!Number.isSafeInteger(total) || total <= 0) return { ok: false, error: 'Enter an amount' };
  if (participants.length === 0) return { ok: false, error: 'Pick at least one person' };

  const build = (owed: number[], val: (u: string) => number | null): SplitResult => ({
    ok: true,
    splits: participants.map((u, i) => ({ user_id: u, owed_paise: owed[i], split_type: type, split_value: val(u) })),
  });

  switch (type) {
    case 'equal':
      return build(allocate(total, participants.map(() => 1)), () => null);

    case 'exact': {
      const owed = participants.map((u) => values[u] ?? 0);
      if (owed.some((v) => !Number.isSafeInteger(v) || v < 0)) return { ok: false, error: 'Amounts must be positive' };
      const sum = owed.reduce((a, b) => a + b, 0);
      if (sum !== total) return { ok: false, error: `Amounts add up to ${sum / 100}, not ${total / 100}` };
      return build(owed, (u) => values[u] ?? 0);
    }

    case 'percent': {
      // Work in basis points so 33.33% is the integer 3333.
      const bp = participants.map((u) => Math.round((values[u] ?? 0) * 100));
      if (bp.some((v) => v < 0)) return { ok: false, error: 'Percentages must be positive' };
      const sum = bp.reduce((a, b) => a + b, 0);
      // Allow the 0.01% left over by thirds (33.33 × 3 = 99.99); amounts are still allocated exactly.
      if (Math.abs(sum - 10000) > 2) return { ok: false, error: `Percentages add up to ${sum / 100}%, not 100%` };
      return build(allocate(total, bp), (u) => values[u] ?? 0);
    }

    case 'shares': {
      const w = participants.map((u) => values[u] ?? 0);
      if (w.some((v) => !Number.isFinite(v) || v < 0)) return { ok: false, error: 'Shares must be positive' };
      if (w.reduce((a, b) => a + b, 0) <= 0) return { ok: false, error: 'Give at least one share' };
      const owed = allocate(total, w);
      const keep = participants.map((_, i) => w[i] > 0);
      return {
        ok: true,
        splits: participants
          .map((u, i) => ({ user_id: u, owed_paise: owed[i], split_type: type, split_value: w[i] }))
          .filter((_, i) => keep[i]),
      };
    }

    case 'itemized': {
      const items = input.items ?? [];
      if (items.length === 0) return { ok: false, error: 'No line items to claim' };
      // Each person's item subtotal. Unclaimed items are shared equally by all participants.
      const sub: Record<string, number> = Object.fromEntries(participants.map((u) => [u, 0]));
      for (const item of items) {
        const claimers = item.claimed_by.filter((u) => u in sub);
        const who = claimers.length ? claimers : participants;
        allocate(item.amount_paise, who.map(() => 1)).forEach((p, i) => (sub[who[i]] += p));
      }
      const weights = participants.map((u) => sub[u]);
      if (weights.reduce((a, b) => a + b, 0) <= 0) return { ok: false, error: 'Items have no amounts' };
      // Scale item subtotals up to the bill total so GST / service charge / discounts are shared fairly.
      const owed = allocate(total, weights);
      return {
        ok: true,
        splits: participants
          .map((u, i) => ({ user_id: u, owed_paise: owed[i], split_type: type, split_value: sub[u] }))
          .filter((s) => s.owed_paise > 0),
      };
    }
  }
}
