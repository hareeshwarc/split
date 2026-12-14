import { describe, expect, it } from 'vitest';
import { allocate, formatPaise, paiseToDecimal, parsePaise } from '../lib/money';
import { computeSplits } from '../lib/splits';
import { groupDebts, netBalances, pairwiseDebts, simplifyDebts } from '../lib/ledger';
import { parseQuickAdd } from '../lib/quickAdd';
import { buildImportPlan, parseSplitwiseCsv } from '../lib/splitwiseCsv';
import { upiLink } from '../lib/upi';

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe('money', () => {
  it('parses rupee strings into exact paise', () => {
    expect(parsePaise('1,200.50')).toBe(120050);
    expect(parsePaise('₹ 99')).toBe(9900);
    expect(parsePaise('Rs.45.7')).toBe(4570);
    expect(parsePaise('0.1')).toBe(10);
    expect(parsePaise('10.005')).toBe(1001);
    expect(parsePaise('-50.00')).toBe(-5000);
    expect(parsePaise(0.3)).toBe(30);
    expect(parsePaise('abc')).toBeNull();
    expect(parsePaise('')).toBeNull();
  });
  it('formats paise', () => {
    expect(formatPaise(120050)).toBe('₹1,200.50');
    expect(formatPaise(12000000)).toBe('₹1,20,000');
    expect(formatPaise(-500)).toBe('−₹5');
    expect(paiseToDecimal(5)).toBe('0.05');
  });
  it('allocates without losing a paisa', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(1000, [3333, 3333, 3334])).toEqual([333, 333, 334]);
    for (let t = 1; t < 500; t += 37) expect(sum(allocate(t, [1, 2, 3, 7]))).toBe(t);
  });
});

describe('splits', () => {
  const ppl = ['a', 'b', 'c'];
  it('equal', () => {
    const r = computeSplits({ type: 'equal', total: 10000, participants: ppl });
    expect(r.ok && r.splits.map((s) => s.owed_paise)).toEqual([3334, 3333, 3333]);
  });
  it('exact must match total', () => {
    expect(computeSplits({ type: 'exact', total: 1000, participants: ppl, values: { a: 500, b: 400, c: 99 } }).ok).toBe(false);
    expect(computeSplits({ type: 'exact', total: 1000, participants: ppl, values: { a: 500, b: 400, c: 100 } }).ok).toBe(true);
  });
  it('percent', () => {
    const r = computeSplits({ type: 'percent', total: 99999, participants: ppl, values: { a: 50, b: 25, c: 25 } });
    expect(r.ok && sum(r.splits.map((s) => s.owed_paise))).toBe(99999);
    expect(computeSplits({ type: 'percent', total: 1000, participants: ppl, values: { a: 50, b: 25, c: 20 } }).ok).toBe(false);
  });
  it('shares drop zero-share people', () => {
    const r = computeSplits({ type: 'shares', total: 900, participants: ppl, values: { a: 2, b: 1, c: 0 } });
    expect(r.ok && r.splits).toEqual([
      { user_id: 'a', owed_paise: 600, split_type: 'shares', split_value: 2 },
      { user_id: 'b', owed_paise: 300, split_type: 'shares', split_value: 1 },
    ]);
  });
  it('itemized spreads tax proportionally and shares unclaimed items', () => {
    const r = computeSplits({
      type: 'itemized',
      total: 11000, // 100 of items + 10 tax
      participants: ppl,
      items: [
        { name: 'Paneer', quantity: 1, amount_paise: 6000, claimed_by: ['a'] },
        { name: 'Naan', quantity: 2, amount_paise: 1000, claimed_by: ['a', 'b'] },
        { name: 'Water', quantity: 1, amount_paise: 3000, claimed_by: [] },
      ],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(sum(r.splits.map((s) => s.owed_paise))).toBe(11000);
      expect(r.splits.find((s) => s.user_id === 'a')!.owed_paise).toBe(8250); // (6000+500+1000)*1.1
    }
  });
});

describe('ledger', () => {
  const expenses = [
    { paid_by: 'a', amount_paise: 3000, expense_splits: [{ user_id: 'a', owed_paise: 1000 }, { user_id: 'b', owed_paise: 1000 }, { user_id: 'c', owed_paise: 1000 }] },
    { paid_by: 'b', amount_paise: 1500, expense_splits: [{ user_id: 'b', owed_paise: 500 }, { user_id: 'c', owed_paise: 1000 }] },
  ];
  const settlements = [{ from_user: 'c', to_user: 'a', amount_paise: 500 }];

  it('net balances sum to zero', () => {
    const net = netBalances(['a', 'b', 'c'], expenses, settlements);
    expect(Object.fromEntries(net)).toEqual({ a: 1500, b: 0, c: -1500 });
  });
  it('pairwise debts', () => {
    expect(pairwiseDebts(expenses, settlements)).toEqual([
      { from: 'c', to: 'b', amount: 1000 },
      { from: 'c', to: 'a', amount: 500 },
      { from: 'b', to: 'a', amount: 1000 },
    ].sort((x, y) => y.amount - x.amount || x.from.localeCompare(y.from) || x.to.localeCompare(y.to)));
  });
  it('simplified debts collapse chains', () => {
    expect(groupDebts(['a', 'b', 'c'], expenses, settlements, true)).toEqual([{ from: 'c', to: 'a', amount: 1500 }]);
  });
  it('simplify uses at most n-1 transfers and conserves money', () => {
    const net = new Map([['a', 700], ['b', 300], ['c', -400], ['d', -350], ['e', -250]]);
    const t = simplifyDebts(net);
    expect(t.length).toBeLessThanOrEqual(4);
    const after = new Map(net);
    for (const x of t) {
      after.set(x.from, after.get(x.from)! + x.amount);
      after.set(x.to, after.get(x.to)! - x.amount);
    }
    expect([...after.values()].every((v) => v === 0)).toBe(true);
  });
});

describe('quick add', () => {
  const members = [
    { id: 'me', name: 'Hareeshwar C' },
    { id: 'r', name: 'Rahul Sharma' },
    { id: 'k', name: 'Karthik' },
  ];
  it('amount, title and participants', () => {
    const r = parseQuickAdd('1200 dinner with Rahul and Karthik', members, 'me');
    expect(r).toMatchObject({ amount_paise: 120000, title: 'Dinner', payer: null, participants: ['r', 'k'] });
  });
  it('payer and rupee formatting', () => {
    const r = parseQuickAdd('Rahul paid ₹2,340.50 for groceries with me, karthik', members, 'me');
    expect(r).toMatchObject({ amount_paise: 234050, title: 'Groceries', payer: 'r', participants: ['me', 'k'] });
  });
  it('paid by + unknown names', () => {
    const r = parseQuickAdd('cab 450 paid by kar with Priya', members, 'me');
    expect(r.payer).toBe('k');
    expect(r.unmatched).toEqual(['Priya']);
    expect(r.title).toBe('Cab');
  });
});

describe('splitwise csv', () => {
  const csv = `Date,Description,Category,Cost,Currency,Asha,Ben,Chitra

2024-01-05,Dinner,Dining out,300.00,INR,200.00,-100.00,-100.00
2024-01-06,Hotel,Hotel,600.00,INR,100.00,100.00,-200.00
2024-01-09,Payment,Payment,100.00,INR,-100.00,100.00,0.00

2024-02-01,Total balance, , ,INR,200.00,100.00,-300.00
`;
  const mapping = { Asha: 'a', Ben: 'b', Chitra: 'c' };

  it('parses and skips the total row', () => {
    const p = parseSplitwiseCsv(csv);
    expect(p.people).toEqual(['Asha', 'Ben', 'Chitra']);
    expect(p.rows).toHaveLength(3);
  });
  it('history import reproduces Splitwise balances exactly', () => {
    const plan = buildImportPlan(parseSplitwiseCsv(csv), mapping, 'history');
    const net = netBalances(
      ['a', 'b', 'c'],
      plan.expenses.map((e) => ({ ...e, expense_splits: e.splits })),
      plan.settlements,
    );
    expect(Object.fromEntries(net)).toEqual({ a: 20000, b: 10000, c: -30000 });
    for (const e of plan.expenses) expect(sum(e.splits.map((s) => s.owed_paise))).toBe(e.amount_paise);
  });
  it('balances-only import', () => {
    const plan = buildImportPlan(parseSplitwiseCsv(csv), mapping, 'balances');
    const net = netBalances(['a', 'b', 'c'], plan.expenses.map((e) => ({ ...e, expense_splits: e.splits })), []);
    expect(Object.fromEntries(net)).toEqual({ a: 20000, b: 10000, c: -30000 });
  });
});

describe('upi', () => {
  it('builds an intent link', () => {
    expect(upiLink({ upiId: 'rahul@okicici', name: 'Rahul S', amountPaise: 45050, note: 'Goa trip' })).toBe(
      'upi://pay?pa=rahul%40okicici&pn=Rahul%20S&am=450.50&cu=INR&tn=Goa%20trip',
    );
  });
});

import { extractUpiId, isValidUpiId as validUpi } from '../lib/upi';

describe('extractUpiId', () => {
  it('reads the pa= field from a UPI QR payload', () => {
    expect(extractUpiId('upi://pay?pa=Rahul.Naik@okaxis&pn=Rahul%20Naik&mc=0000&mode=02')).toBe('rahul.naik@okaxis');
  });
  it('decodes percent-encoded IDs and accepts bare IDs', () => {
    expect(extractUpiId('upi://pay?pn=X&pa=priya%40ybl')).toBe('priya@ybl');
    expect(extractUpiId('  karthik@oksbi ')).toBe('karthik@oksbi');
  });
  it('rejects things that are not UPI IDs', () => {
    expect(extractUpiId('https://example.com')).toBeNull();
    expect(extractUpiId('hello')).toBeNull();
  });
  it('accepts the longest allowed local part', () => {
    expect(validUpi('a'.repeat(255) + '@ybl')).toBe(true);
    expect(validUpi('a'.repeat(256) + '@ybl')).toBe(false);
  });
});

import { receiptTitle } from '../lib/receiptTitle';
import { normalizeCategory } from '../types';

describe('receipt titles and categories', () => {
  it('names fuel bills with the pump and place', () => {
    expect(receiptTitle({ merchant: 'HP Petrol Pump', location: 'Mapusa', category: 'fuel' })).toBe('Fuel · HP Petrol Pump, Mapusa');
    expect(receiptTitle({ merchant: null, location: null, category: 'fuel' })).toBe('Fuel');
  });
  it('uses the restaurant name and skips a repeated town', () => {
    expect(receiptTitle({ merchant: 'Ritz Classic', location: 'Panaji', category: 'food' })).toBe('Ritz Classic, Panaji');
    expect(receiptTitle({ merchant: 'Cafe Mapusa', location: 'Mapusa', category: 'food' })).toBe('Cafe Mapusa');
  });
  it('maps old categories onto the new list', () => {
    expect(normalizeCategory('transport')).toBe('fuel');
    expect(normalizeCategory('rent')).toBe('stay');
    expect(normalizeCategory('entertainment')).toBe('general');
    expect(normalizeCategory('food')).toBe('food');
  });
});

describe('percent rounding', () => {
  it('accepts thirds that add to 99.99% and still splits the full amount', () => {
    const r = computeSplits({ type: 'percent', total: 100000, participants: ['a', 'b', 'c'], values: { a: 33.33, b: 33.33, c: 33.33 } });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.splits.reduce((s, x) => s + x.owed_paise, 0)).toBe(100000);
  });
});
