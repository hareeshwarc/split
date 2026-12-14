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

export const isValidUpiId = (v: string) => /^[A-Za-z0-9._-]{2,255}@[A-Za-z]{2,64}$/.test(v.trim());

/** Common UPI handles, most-used first (GPay, PhonePe, Paytm, bank apps). */
export const UPI_HANDLES = ['okaxis', 'okhdfcbank', 'oksbi', 'okicici', 'ybl', 'ibl', 'axl', 'paytm', 'upi'];

/**
 * Pull a UPI ID out of whatever the user has: a scanned/pasted QR payload
 * ("upi://pay?pa=name@bank&pn=…"), a payment link, or a bare ID.
 */
export function extractUpiId(text: string): string | null {
  const t = text.trim();
  const m = /[?&]pa=([^&\s]+)/i.exec(t);
  const candidate = m ? decodeURIComponent(m[1]) : t;
  return isValidUpiId(candidate) ? candidate.trim().toLowerCase() : null;
}

/** Decode a QR code from a photo or screenshot (BarcodeDetector where available, jsQR elsewhere). */
export async function decodeQrImage(file: Blob): Promise<string | null> {
  const bmp = await createImageBitmap(file);
  type Detector = { detect(src: ImageBitmap): Promise<{ rawValue: string }[]> };
  const BD = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
  if (BD) {
    try {
      const found = await new BD({ formats: ['qr_code'] }).detect(bmp);
      if (found[0]?.rawValue) return found[0].rawValue;
    } catch {
      /* fall through to jsQR */
    }
  }
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const { default: jsQR } = await import('jsqr');
  const img = ctx.getImageData(0, 0, w, h);
  return jsQR(img.data, w, h, { inversionAttempts: 'attemptBoth' })?.data ?? null;
}
