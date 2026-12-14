import type { ParsedReceipt } from '../types';

/**
 * A ready-to-use expense title from a scanned receipt.
 * Fuel: "Fuel · HP Petrol Pump, Mapusa". Everything else: "Ritz Classic, Panaji".
 */
export function receiptTitle(r: Pick<ParsedReceipt, 'merchant' | 'location' | 'category'>): string {
  const place = [r.merchant?.trim(), r.location?.trim()]
    .filter((x): x is string => !!x)
    // don't repeat the town if the merchant name already contains it
    .filter((x, i, arr) => i === 0 || !arr[0].toLowerCase().includes(x.toLowerCase()))
    .join(', ');
  if (r.category === 'fuel') return place ? `Fuel · ${place}` : 'Fuel';
  return place;
}
