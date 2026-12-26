import { CATEGORIES, normalizeCategory, type Expense } from '../types';

/** Picker categories plus two that only exist in reports, sorted out of "General / misc". */
export const REPORT_CATEGORIES = [
  ...CATEGORIES.filter((c) => c.id !== 'general'),
  { id: 'activities', label: 'Activities', emoji: '🎲' },
  { id: 'parking', label: 'Parking', emoji: '🅿️' },
  ...CATEGORIES.filter((c) => c.id === 'general'),
];

const words = (list: string) => new RegExp(`\\b(${list})\\b`, 'i');
const PARKING = words('parking|toll|tolls');
const FOOD = words(
  'food|breakfast|lunch|dinner|brunch|snacks?|sweets?|cakes?|eggs?|maggi|shawarma|subway|pizza|burgers?|biryani|thali|rolls?|ice ?cream|cafe|café|coffee|tea|chai|juice|coconut|water|restaurant|bakery|chocolates?',
);
const DRINKS = words('drinks?|beers?|corona|kingfisher|alcohol|liquor|wine|vodka|whisky|whiskey|rum|gin|feni|breezers?|cocktails?|mocktails?|booze|bar|pub');
const ACTIVITIES = words('casino|tickets?|entry|cruise|safari|scuba|parasailing|water ?sports|club|movie|museum');
const SHOPPING = words('shades|sunglasses|t-?shirts?|clothes|souvenirs?|gifts?|magnets?|slippers|hat|caps?');

/**
 * Which report line an expense belongs to. A category someone picked is kept, with two exceptions:
 * drinks filed under food or groceries (there was no Drinks category at first) count as drinks, and
 * anything left on the default "General" is sorted by its title.
 */
export function reportCategory(e: Pick<Expense, 'category' | 'title'>): string {
  const cat = normalizeCategory(e.category);
  const t = e.title;
  if (cat === 'food' || cat === 'groceries') return DRINKS.test(t) && !FOOD.test(t) ? 'drinks' : cat;
  if (cat !== 'general') return cat;
  if (PARKING.test(t)) return 'parking';
  if (/water ?sports/i.test(t)) return 'activities';
  if (FOOD.test(t)) return 'food';
  if (DRINKS.test(t)) return 'drinks';
  if (ACTIVITIES.test(t)) return 'activities';
  if (SHOPPING.test(t)) return 'shopping';
  return 'general';
}

export interface ReportLine {
  expense: Expense;
  amount: number;
}
export interface ReportCategoryTotal {
  id: string;
  label: string;
  emoji: string;
  total: number;
  lines: ReportLine[];
}

/** Spend by category: the whole group, or one person's own share when `userId` is given. */
export function categoryTotals(expenses: Expense[], userId?: string): ReportCategoryTotal[] {
  const by = new Map<string, ReportLine[]>();
  for (const expense of expenses) {
    const amount = userId ? expense.expense_splits.reduce((s, x) => s + (x.user_id === userId ? x.owed_paise : 0), 0) : expense.amount_paise;
    if (!amount) continue;
    const id = reportCategory(expense);
    by.set(id, [...(by.get(id) ?? []), { expense, amount }]);
  }
  return REPORT_CATEGORIES.flatMap((c) => {
    const lines = by.get(c.id);
    if (!lines) return [];
    return [{ ...c, total: lines.reduce((s, l) => s + l.amount, 0), lines: lines.sort((a, b) => b.amount - a.amount) }];
  }).sort((a, b) => b.total - a.total);
}

export interface PersonTotal {
  id: string;
  /** Their own share of everything: what the trip cost them. */
  share: number;
  /** What they paid out of pocket for the group. */
  paid: number;
}

export function personTotals(memberIds: string[], expenses: Expense[]): PersonTotal[] {
  const by = new Map<string, PersonTotal>(memberIds.map((id) => [id, { id, share: 0, paid: 0 }]));
  const get = (id: string) => {
    if (!by.has(id)) by.set(id, { id, share: 0, paid: 0 });
    return by.get(id)!;
  };
  for (const e of expenses) {
    get(e.paid_by).paid += e.amount_paise;
    for (const s of e.expense_splits) get(s.user_id).share += s.owed_paise;
  }
  return [...by.values()].sort((a, b) => b.share - a.share);
}
