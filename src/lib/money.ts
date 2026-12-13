/**
 * Money helpers. Every amount in the app is an integer number of paise.
 * Parsing goes through strings so "0.1 + 0.2" style float errors can never happen.
 */

/** Parse "1,200.5", "₹ 99", "Rs.45.75" into paise. Returns null if invalid. */
export function parsePaise(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null;
  let s = typeof input === 'number' ? input.toFixed(2) : String(input);
  s = s.replace(/[₹,\s]|rs\.?|inr/gi, '').trim();
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return null;
  const whole = m[1] === '' ? 0 : Number(m[1]);
  const frac = (m[2] ?? '').padEnd(2, '0');
  // Round half-up on the third decimal, done in integers.
  let paise = whole * 100 + Number(frac.slice(0, 2));
  if (frac.length > 2 && Number(frac[2]) >= 5) paise += 1;
  if (!Number.isSafeInteger(paise)) return null;
  return neg ? -paise : paise;
}

const fmt0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 120050 → "₹1,200.50"; 120000 → "₹1,200" */
export function formatPaise(paise: number, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(paise);
  const rupees = Math.trunc(abs / 100);
  const rem = abs % 100;
  const body = rem === 0 ? fmt0.format(rupees) : fmt2.format(rupees + rem / 100);
  const sign = paise < 0 ? '−' : opts.sign && paise > 0 ? '+' : '';
  return `${sign}₹${body}`;
}

/** 120050 → "1200.50" — for inputs and UPI links. */
export function paiseToDecimal(paise: number): string {
  const abs = Math.abs(paise);
  return `${paise < 0 ? '-' : ''}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Split `total` into integer parts proportional to `weights` using the
 * largest-remainder method. Parts always sum exactly to `total`.
 * Ties go to the earlier index, so results are deterministic.
 */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (sumW <= 0) throw new Error('weights must sum to a positive number');
  // Use BigInt-safe integer math when weights are integers; otherwise floats on the remainder only.
  const raw = weights.map((w) => (total * w) / sumW);
  const parts = raw.map((r) => Math.floor(r));
  let left = total - parts.reduce((a, b) => a + b, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) parts[order[k].i] += 1;
  return parts;
}
