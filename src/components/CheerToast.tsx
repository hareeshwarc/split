import { useEffect, useState } from 'react';
import { onCheer, type CheerShow } from '../lib/cheer';

/** Floating slang toast + emoji bubbles. Mounted once in App. */
export function CheerToast() {
  const [c, setC] = useState<CheerShow | null>(null);

  useEffect(
    () =>
      onCheer((next) => {
        setC(next);
        window.setTimeout(() => setC((cur) => (cur?.id === next.id ? null : cur)), 2600);
      }),
    [],
  );

  if (!c) return null;
  const bubbles = Array.from({ length: 9 }, (_, i) => ({
    e: c.burst[i % c.burst.length],
    left: 8 + ((i * 37 + c.id * 13) % 84),
    delay: (i % 5) * 70,
    drift: ((i * 29 + c.id * 7) % 60) - 30,
  }));

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-safe-24 z-50 flex justify-center px-4" role="status" aria-live="polite">
      <div key={c.id} className="cheer-pop relative">
        {bubbles.map((b, i) => (
          <span
            key={i}
            className="cheer-bubble absolute bottom-6 text-xl"
            style={{ left: `${b.left}%`, animationDelay: `${b.delay}ms`, ['--drift' as string]: `${b.drift}px` }}
            aria-hidden
          >
            {b.e}
          </span>
        ))}
        <div className="goa-lagoon flex items-center gap-3 rounded-full py-2 pl-2 pr-5 shadow-lg">
          <span
            className={`goa-display shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white ${
              c.phrase.lang === 'Telugu' ? 'bg-[#f2643f]' : 'bg-[#0e7f8e]'
            }`}
          >
            {c.phrase.lang === 'Telugu' ? 'తెలుగు' : 'ಕನ್ನಡ'}
          </span>
          <span className="min-w-0">
            <span className="goa-display block text-[17px] font-bold leading-tight text-[#0b4f59] dark:text-white">{c.phrase.text}</span>
            <span className="block text-xs italic leading-tight text-[#3d5a5f]/80 dark:text-white/60">{c.phrase.means}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
