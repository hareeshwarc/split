import { describe, expect, it } from 'vitest';
import { categoryTotals, personTotals, reportCategory } from '../lib/report';
import type { Expense } from '../types';

const ex = (title: string, category: string, paid_by: string, splits: Record<string, number>): Expense => ({
  id: title, group_id: 'g', paid_by, title, category, currency: 'INR', expense_date: '2026-12-23', created_at: '2026-12-23T10:00:00Z', created_by: paid_by,
  receipt_path: null, receipt_raw_text: null, receipt_items: null,
  amount_paise: Object.values(splits).reduce((a, b) => a + b, 0),
  expense_splits: Object.entries(splits).map(([user_id, owed_paise]) => ({ user_id, owed_paise, split_type: 'equal', split_value: null })),
});

describe('report categories', () => {
  it.each([
    ['Corona beer', 'general', 'drinks'],
    ['Bar on Day 0', 'general', 'drinks'],
    ['Infinity Drinks', 'food', 'drinks'],
    ['Alcohol for the villa', 'groceries', 'drinks'],
    ['31 de rum cake', 'general', 'food'],
    ['Coconut water', 'general', 'food'],
    ['Waterfalls parking', 'general', 'parking'],
    ['Casino Parking', 'general', 'parking'],
    ['Casino', 'general', 'activities'],
    ['Shades', 'general', 'shopping'],
    ['Bubble Wrap', 'general', 'general'],
    ['Lunch near the bar', 'food', 'food'],
    ['Beer run in the Innova', 'fuel', 'fuel'],
  ])('%s (%s) → %s', (title, category, want) => expect(reportCategory({ title, category })).toBe(want));
});

describe('report totals', () => {
  const list = [ex('Lunch', 'food', 'a', { a: 334, b: 333, c: 333 }), ex('Fuel', 'fuel', 'b', { a: 500, b: 500 })];

  it('group categories, person shares and amounts paid all add up to the same total', () => {
    const sum = (xs: number[]) => xs.reduce((x, y) => x + y, 0);
    const people = personTotals(['a', 'b', 'c'], list);
    expect(sum(categoryTotals(list).map((c) => c.total))).toBe(2000);
    expect(sum(people.map((p) => p.share))).toBe(2000);
    expect(sum(people.map((p) => p.paid))).toBe(2000);
    for (const p of people) expect(sum(categoryTotals(list, p.id).map((c) => c.total))).toBe(p.share);
  });
});
