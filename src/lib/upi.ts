import { paiseToDecimal } from './money';

/** Build a UPI intent link that GPay / PhonePe / Paytm / BHIM all understand. */
export function upiLink(opts: { upiId: string; name: string; amountPaise: number; note?: string }): string {
  const params = new URLSearchParams({
    pa: opts.upiId,
    pn: opts.name,
    am: paiseToDecimal(opts.amountPaise),
    cu: 'INR',
  });
  if (opts.note) params.set('tn', opts.note.slice(0, 50));
  // URLSearchParams encodes spaces as "+", which some UPI apps show literally.
  return `upi://pay?${params.toString().replace(/\+/g, '%20')}`;
}

export const isValidUpiId = (v: string) => /^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$/.test(v.trim());
