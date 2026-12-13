import imageCompression from 'browser-image-compression';

/**
 * Shrink a camera photo to ~150–300 KB WebP (JPEG fallback on browsers that
 * can't encode WebP, e.g. older iOS Safari) while keeping text legible for OCR.
 */
export async function compressReceipt(file: File): Promise<Blob> {
  const webp = supportsWebpEncode();
  const out = await imageCompression(file, {
    maxSizeMB: 0.28,
    maxWidthOrHeight: 1600,
    initialQuality: 0.8,
    fileType: webp ? 'image/webp' : 'image/jpeg',
    useWebWorker: true,
  });
  return out;
}

let webpSupport: boolean | null = null;
function supportsWebpEncode(): boolean {
  if (webpSupport !== null) return webpSupport;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  webpSupport = c.toDataURL('image/webp').startsWith('data:image/webp');
  return webpSupport;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
