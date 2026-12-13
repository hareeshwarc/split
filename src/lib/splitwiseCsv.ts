import Papa from 'papaparse';
import { parsePaise } from './money';
import { simplifyDebts } from './ledger';
import type { ExpenseSplit } from '../types';

/**
 * Splitwise "Export as spreadsheet" format:
 *   Date,Description,Category,Cost,Currency,<Person A>,<Person B>,...
 *   2024-01-05,Dinner,Dining out,1200.00,INR,800.00,-400.00,-400.00
 *   2024-01-09,Payment,Payment,400.00,INR,-400.00,400.00,0.00
 *   ...
 *   2024-02-01,Total balance, , ,INR,...
 * Each person column is that person's net effect for the row (positive = they are owed).
 */
export interface SplitwiseRow {
  date: string;
  description: string;
  category: string;
  cost_paise: number;
  currency: string;
  isPayment: boolean;
  nets: Record<string, number>; // person name → paise
}

export interface SplitwiseParse {
  people: string[];
  rows: SplitwiseRow[];
  warnings: string[];
}

const FIXED = ['date', 'description', 'category', 'cost', 'currency'];

export function parseSplitwiseCsv(text: string): SplitwiseParse {
  const { data } = Papa.parse<string[]>(text.replace(/^﻿/, ''), { skipEmptyLines: 'greedy' });
  const warnings: string[] = [];
  if (data.length === 0) throw new Error('The file is empty');
  const header = data[0].map((h) => h.trim());
  if (header.slice(0, 5).map((h) => h.toLowerCase()).join(',') !== FIXED.join(',')) {
    throw new Error('This does not look like a Splitwise export (expected Date, Description, Category, Cost, Currency, …)');
  }
  const people = header.slice(5).filter(Boolean);
  const rows: SplitwiseRow[] = [];

  data.slice(1).forEach((cells, idx) => {
    const [date, description = '', category = '', cost = '', currency = ''] = cells.map((c) => c.trim());
    if (/^total balance$/i.test(description)) return;
    if (!/^\d{4}-\d{2}-\d{2}/.test(date)) return;
    const nets: Record<string, number> = {};
    let sum = 0;
    people.forEach((p, i) => {
      const v = parsePaise(cells[5 + i] ?? '0') ?? 0;
      nets[p] = v;
      sum += v;
    });
    if (sum !== 0) {
      warnings.push(`Row ${idx + 2} (“${description}”) is off by ${sum / 100}; skipped`);
      return;
    }
    if (Object.values(nets).every((v) => v === 0)) return;
    rows.push({
      date: date.slice(0, 10),
      description: description || 'Imported expense',
      category,
      cost_paise: parsePaise(cost) ?? 0,
      currency: currency || 'INR',
      isPayment: /^payment$/i.test(category),
      nets,
    });
  });

  const currencies = new Set(rows.map((r) => r.currency));
  if (currencies.size > 1) warnings.push(`Multiple currencies found (${[...currencies].join(', ')}); amounts are imported as-is`);
  return { people, rows, warnings };
}

export interface ImportedExpense {
  title: string;
  category: string;
  expense_date: string;
  paid_by: string;
  amount_paise: number;
  splits: ExpenseSplit[];
}
export interface ImportedSettlement {
  from_user: string;
  to_user: string;
  amount_paise: number;
}
export interface ImportPlan {
  expenses: ImportedExpense[];
  settlements: ImportedSettlement[];
}

const CATEGORY_MAP: [RegExp, string][] = [
  [/dining|food|restaurant|liquor|drink/i, 'food'],
  [/grocer/i, 'groceries'],
  [/taxi|car|bus|train|fuel|gas|parking|transport/i, 'transport'],
  [/plane|hotel|travel|lodging/i, 'travel'],
  [/rent|mortgage/i, 'rent'],
  [/electric|water|internet|phone|tv|utilit|heat|trash/i, 'utilities'],
  [/movie|game|music|sport|entertain/i, 'entertainment'],
  [/cloth|gift|household|furniture|electronics|shopping/i, 'shopping'],
  [/medical|health|insurance/i, 'health'],
];
const mapCategory = (c: string) => CATEGORY_MAP.find(([re]) => re.test(c))?.[1] ?? 'general';

/**
 * Turn parsed rows into app records. `mapping` maps Splitwise names → member user ids.
 * mode "history": every row becomes an expense / settlement (balances match exactly).
 * mode "balances": only the final balances, as simplified opening-balance expenses.
 */
export function buildImportPlan(
  parsed: SplitwiseParse,
  mapping: Record<string, string>,
  mode: 'history' | 'balances',
): ImportPlan {
  const plan: ImportPlan = { expenses: [], settlements: [] };
  const toNet = (nets: Record<string, number>) => {
    const m = new Map<string, number>();
    for (const [name, v] of Object.entries(nets)) {
      const id = mapping[name];
      if (!id) throw new Error(`No member chosen for “${name}”`);
      m.set(id, (m.get(id) ?? 0) + v);
    }
    return m;
  };

  if (mode === 'balances') {
    const total: Record<string, number> = {};
    for (const r of parsed.rows) for (const [n, v] of Object.entries(r.nets)) total[n] = (total[n] ?? 0) + v;
    const today = new Date().toISOString().slice(0, 10);
    for (const t of simplifyDebts(toNet(total))) {
      plan.expenses.push({
        title: 'Opening balance (Splitwise)',
        category: 'general',
        expense_date: today,
        paid_by: t.to,
        amount_paise: t.amount,
        splits: [{ user_id: t.from, owed_paise: t.amount, split_type: 'exact', split_value: t.amount }],
      });
    }
    return plan;
  }

  for (const r of parsed.rows) {
    const net = toNet(r.nets);
    if (r.isPayment) {
      for (const t of simplifyDebts(net)) {
        // In a payment row the payer's column is positive, so the "creditor" here is the sender.
        plan.settlements.push({ from_user: t.to, to_user: t.from, amount_paise: t.amount });
      }
      continue;
    }
    const creditors = [...net].filter(([, v]) => v > 0);
    const category = mapCategory(r.category);
    if (creditors.length === 1 && r.cost_paise > 0 && r.cost_paise - creditors[0][1] >= 0) {
      const [payer, payerNet] = creditors[0];
      const splits: ExpenseSplit[] = [];
      for (const [id, v] of net) {
        const owed = id === payer ? r.cost_paise - payerNet : -v;
        if (owed > 0) splits.push({ user_id: id, owed_paise: owed, split_type: 'exact', split_value: owed });
      }
      plan.expenses.push({ title: r.description, category, expense_date: r.date, paid_by: payer, amount_paise: r.cost_paise, splits });
    } else {
      // Multiple payers: decompose into one-payer pieces that leave identical balances.
      for (const t of simplifyDebts(net)) {
        plan.expenses.push({
          title: `${r.description} (part)`,
          category,
          expense_date: r.date,
          paid_by: t.to,
          amount_paise: t.amount,
          splits: [{ user_id: t.from, owed_paise: t.amount, split_type: 'exact', split_value: t.amount }],
        });
      }
    }
  }
  return plan;
}
