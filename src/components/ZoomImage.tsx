import { useRef, useState, type TouchEvent } from 'react';

/** Pinch-to-zoom + pan + double-tap image viewer. */
export function ZoomImage({ src, alt }: { src: string; alt: string }) {
  const [t, setT] = useState({ s: 1, x: 0, y: 0 });
  const g = useRef<{ dist: number; s: number; x: number; y: number; px: number; py: number } | null>(null);
  const lastTap = useRef(0);

  const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);

  const onStart = (e: TouchEvent) => {
    const now = Date.now();
    if (e.touches.length === 1 && now - lastTap.current < 280) {
      setT((p) => (p.s > 1 ? { s: 1, x: 0, y: 0 } : { s: 2.5, x: 0, y: 0 }));
      lastTap.current = 0;
      return;
    }
    lastTap.current = now;
    g.current = {
      dist: e.touches.length === 2 ? dist(e) : 0,
      s: t.s,
      x: t.x,
      y: t.y,
      px: e.touches[0].clientX,
      py: e.touches[0].clientY,
    };
  };
  const onMove = (e: TouchEvent) => {
    const s0 = g.current;
    if (!s0) return;
    if (e.touches.length === 2 && s0.dist) {
      const s = Math.min(6, Math.max(1, (s0.s * dist(e)) / s0.dist));
      setT((p) => ({ ...p, s }));
    } else if (e.touches.length === 1 && t.s > 1) {
      setT((p) => ({ ...p, x: s0.x + e.touches[0].clientX - s0.px, y: s0.y + e.touches[0].clientY - s0.py }));
    }
  };
  const onEnd = () => {
    g.current = null;
    setT((p) => (p.s <= 1.02 ? { s: 1, x: 0, y: 0 } : p));
  };

  return (
    <div
      className="relative h-[70vh] w-full touch-none overflow-hidden bg-black"
      onTouchStart={onStart}
      onTouchMove={onMove}
      onTouchEnd={onEnd}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="h-full w-full select-none object-contain"
        style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.s})`, transition: g.current ? 'none' : 'transform 0.2s' }}
      />
    </div>
  );
}
