import { useId, type ReactNode } from 'react';
import { useDarkMode } from '../lib/platform';

/* ════════════════════════════════════════════════════════════════════
   Goa beach illustrations — hand-drawn SVG, no image assets.
   Day: sunny sky, Arabian Sea, sand, palms, striped umbrellas.
   Night (dark mode): moon, stars, moonlit sea, shack lights.
   ════════════════════════════════════════════════════════════════════ */

type Mood = { night: boolean };

const SKY = {
  day: ['#7fd1f0', '#bfe9f7', '#ffe6bd'],
  night: ['#06152a', '#0f2c4f', '#24486e'],
};
const SEA = { day: ['#36bcc6', '#0e7f8e'], night: ['#1b4a6e', '#08243c'] };
const SAND = { day: ['#fbe3b4', '#f0c98a'], night: ['#6b5a45', '#4a3d30'] };

/* ── Building blocks ──────────────────────────────────────────────── */

function Palm({ x, y, s = 1, flip = false, night }: { x: number; y: number; s?: number; flip?: boolean } & Mood) {
  const trunk = night ? '#2b2118' : '#8b5e34';
  const leafA = night ? '#123528' : '#23845a';
  const leafB = night ? '#0d2a20' : '#1b6b48';
  const leaf = 'M0,0 C18,-14 46,-12 66,8 C52,0 40,-1 30,2 C20,4 10,3 0,0 Z';
  const fronds = [-168, -132, -96, -58, -22, 12];
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M0,0 C4,-30 10,-62 26,-96" fill="none" stroke={trunk} strokeWidth={7} strokeLinecap="round" />
      {[0.2, 0.4, 0.6, 0.8].map((t) => (
        <path key={t} d={`M${2 + t * 22 - 4},${-t * 96} l8,-2`} stroke={night ? '#1d160f' : '#6d4826'} strokeWidth={2} strokeLinecap="round" />
      ))}
      <g transform="translate(26 -96)">
        {fronds.map((r, i) => (
          <path key={r} d={leaf} fill={i % 2 ? leafB : leafA} transform={`rotate(${r})`} />
        ))}
        <circle cx={-3} cy={4} r={4} fill={night ? '#22180f' : '#6b4226'} />
        <circle cx={4} cy={6} r={4} fill={night ? '#1a120b' : '#5a371f'} />
      </g>
    </g>
  );
}

function Umbrella({
  x,
  y,
  s = 1,
  tilt = -10,
  stripe = '#f2643f',
  night,
}: { x: number; y: number; s?: number; tilt?: number; stripe?: string } & Mood) {
  const clip = useId().replace(/:/g, '');
  const light = night ? '#c9b8a0' : '#fff6e6';
  const accent = night ? '#9c4a3a' : stripe;
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <ellipse cx={4} cy={2} rx={34} ry={4} fill="#000" opacity={night ? 0.25 : 0.12} />
      <g transform={`rotate(${tilt})`}>
        <line x1={0} y1={0} x2={0} y2={-66} stroke={night ? '#3d3026' : '#6b4f3a'} strokeWidth={3} strokeLinecap="round" />
        <g transform="translate(0 -66)">
          <clipPath id={clip}>
            <path d="M-48,8 Q-46,-26 0,-28 Q46,-26 48,8 Q36,16 24,8 Q12,16 0,8 Q-12,16 -24,8 Q-36,16 -48,8 Z" />
          </clipPath>
          <g clipPath={`url(#${clip})`}>
            <rect x={-50} y={-30} width={100} height={50} fill={light} />
            {[-48, -24, 0, 24].map((sx, i) =>
              i % 2 === 0 ? <path key={sx} d={`M0,-30 L${sx},20 L${sx + 24},20 Z`} fill={accent} /> : null,
            )}
          </g>
          <circle cx={0} cy={-29} r={3} fill={accent} />
        </g>
      </g>
    </g>
  );
}

function Boat({ x, y, s = 1, night }: { x: number; y: number; s?: number } & Mood) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} className="goa-bob">
      <path d="M-18,0 L18,0 L12,7 L-12,7 Z" fill={night ? '#2a1d14' : '#9b4a2c'} />
      <path d="M-2,-1 L-2,-22 L12,-2 Z" fill={night ? '#9fb3c8' : '#fffaf0'} />
      <path d="M-4,-1 L-4,-16 L-14,-2 Z" fill={night ? '#7e93a8' : '#ffd07a'} />
    </g>
  );
}

function Starfish({ x, y, s = 1, night }: { x: number; y: number; s?: number } & Mood) {
  return (
    <path
      transform={`translate(${x} ${y}) scale(${s}) rotate(12)`}
      d="M0,-8 L2.4,-2.6 L8,-2.5 L3.6,1.2 L5,7 L0,3.8 L-5,7 L-3.6,1.2 L-8,-2.5 L-2.4,-2.6 Z"
      fill={night ? '#8a5446' : '#ff8a5b'}
      stroke={night ? '#6e4034' : '#ee6c3e'}
      strokeWidth={0.8}
      strokeLinejoin="round"
    />
  );
}

function Shell({ x, y, night }: { x: number; y: number } & Mood) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M-5,2 Q0,-7 5,2 Z" fill={night ? '#a8988a' : '#fff1e6'} stroke={night ? '#857567' : '#f3c9b0'} strokeWidth={0.8} />
      <path d="M0,2 L0,-4 M-2.5,2 L-1.4,-3 M2.5,2 L1.4,-3" stroke={night ? '#857567' : '#f3c9b0'} strokeWidth={0.6} />
    </g>
  );
}

function SkyBodies({ w, night, sunX = 0.8 }: { w: number; sunX?: number } & Mood) {
  const gid = useId().replace(/:/g, '');
  if (night) {
    const mx = w * (sunX - 0.02);
    const stars = [
      [0.08, 18], [0.18, 40], [0.27, 14], [0.4, 30], [0.52, 12], [0.6, 46], [0.7, 22], [0.9, 34], [0.95, 12], [0.33, 54],
    ];
    return (
      <g>
        {stars.map(([fx, y], i) => (
          <circle key={i} cx={fx * w} cy={y} r={i % 3 ? 0.9 : 1.4} fill="#fff7d6" opacity={0.85} />
        ))}
        <defs>
          <mask id={gid}>
            <circle cx={mx} cy={44} r={13} fill="#fff" />
            <circle cx={mx + 6} cy={40} r={11} fill="#000" />
          </mask>
        </defs>
        <circle cx={mx} cy={44} r={22} fill="#fff3c4" opacity={0.12} />
        <circle cx={mx} cy={44} r={13} fill="#fff3c4" mask={`url(#${gid})`} />
      </g>
    );
  }
  return (
    <g>
      <defs>
        <radialGradient id={gid}>
          <stop offset="0" stopColor="#fff2b0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff2b0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={w * sunX} cy={48} r={46} fill={`url(#${gid})`} />
      <circle cx={w * sunX} cy={48} r={19} fill="#ffd45c" />
      <g fill="#fff" opacity={0.9}>
        <ellipse cx={w * 0.2} cy={36} rx={22} ry={7} />
        <ellipse cx={w * 0.2 + 14} cy={31} rx={12} ry={7} />
        <ellipse cx={w * 0.5} cy={22} rx={16} ry={5} opacity={0.7} />
      </g>
      <path
        d={`M${w * 0.36},44 q4,-4 8,0 q4,-4 8,0 M${w * 0.44},34 q3,-3 6,0 q3,-3 6,0`}
        fill="none"
        stroke="#355c6b"
        strokeWidth={1.3}
        strokeLinecap="round"
        opacity={0.55}
      />
    </g>
  );
}

/** Repeating wave edge path across width w at baseline y. */
const wavePath = (w: number, y: number, amp: number, len: number, bottom: number) => {
  let d = `M-40,${y}`;
  for (let x = -40; x < w + 40; x += len) d += ` q${len / 4},${-amp} ${len / 2},0 q${len / 4},${amp} ${len / 2},0`;
  return `${d} L${w + 40},${bottom} L-40,${bottom} Z`;
};

/* ── Scenes ───────────────────────────────────────────────────────── */

/**
 * Full beach panorama. `height` is the rendered height in px; the scene
 * stretches to any width and keeps its details anchored to the edges.
 * `header` keeps the top-left clear for a title: palms move to the right.
 */
export function BeachScene({ height = 220, className = '', header = false, children }: { height?: number; className?: string; header?: boolean; children?: ReactNode }) {
  const night = useDarkMode();
  const ids = useId().replace(/:/g, '');
  const W = 400;
  const H = 240;
  const sky = night ? SKY.night : SKY.day;
  const sea = night ? SEA.night : SEA.day;
  const sand = night ? SAND.night : SAND.day;
  return (
    <div className={`relative w-full overflow-hidden ${className}`} style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" className="absolute inset-0 h-full w-full" aria-hidden>
        <defs>
          <linearGradient id={`${ids}sky`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sky[0]} />
            <stop offset="0.6" stopColor={sky[1]} />
            <stop offset="1" stopColor={sky[2]} />
          </linearGradient>
          <linearGradient id={`${ids}sea`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sea[0]} />
            <stop offset="1" stopColor={sea[1]} />
          </linearGradient>
          <linearGradient id={`${ids}sand`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={sand[0]} />
            <stop offset="1" stopColor={sand[1]} />
          </linearGradient>
        </defs>

        <rect width={W} height={H} fill={`url(#${ids}sky)`} />
        <SkyBodies w={W} night={night} sunX={header ? 0.62 : 0.8} />

        {/* Headland on the horizon */}
        <path d="M-10,140 C30,122 70,118 110,132 C125,137 140,139 150,140 Z" fill={night ? '#0e2a2a' : '#5aa58a'} opacity={0.85} />
        <path d="M300,140 C330,130 370,126 420,134 L420,140 Z" fill={night ? '#0c2424' : '#6cb597'} opacity={0.7} />

        {/* Sea */}
        <rect y={139} width={W} height={H - 139} fill={`url(#${ids}sea)`} />
        {night && <path d={`M${W * 0.78 - 10},142 h20 l-6,40 h-8 Z`} fill="#fff3c4" opacity={0.12} />}
        <Boat x={130} y={146} s={0.9} night={night} />
        <g className="goa-wave-slow" opacity={0.45}>
          <path d={wavePath(W, 158, 2.5, 40, 162)} fill="#fff" opacity={0.5} />
        </g>
        <g className="goa-wave" opacity={0.6}>
          <path d={wavePath(W, 172, 3, 52, 176)} fill="#fff" opacity={0.45} />
        </g>

        {/* Shore: foam then sand */}
        <path d={`M-10,192 C60,180 120,186 200,182 C280,178 340,186 410,180 L410,${H} L-10,${H} Z`} fill={night ? '#9fb7c9' : '#ffffff'} opacity={0.85} />
        <path d={`M-10,198 C60,187 130,193 200,189 C280,185 340,192 410,187 L410,${H} L-10,${H} Z`} fill={`url(#${ids}sand)`} />

        {/* Beach life */}
        {header ? (
          <>
            <Palm x={W - 30} y={238} s={0.95} flip night={night} />
            <Palm x={W - 72} y={234} s={0.62} night={night} />
            <Umbrella x={262} y={230} s={0.8} tilt={-8} night={night} />
          </>
        ) : (
          <>
            <Palm x={34} y={236} s={1.05} night={night} />
            <Palm x={78} y={232} s={0.72} flip night={night} />
            <Umbrella x={292} y={226} s={0.95} tilt={-8} night={night} />
            <Umbrella x={350} y={232} s={0.7} tilt={10} stripe="#0e7f8e" night={night} />
          </>
        )}
        {/* Beach towel */}
        <g transform="translate(232 224) rotate(-6)">
          <rect x={-22} y={-6} width={44} height={12} rx={2} fill={night ? '#3d5566' : '#2bb3c0'} />
          <rect x={-22} y={-2} width={44} height={4} fill={night ? '#6d6040' : '#ffd07a'} />
        </g>
        <Starfish x={180} y={222} s={0.9} night={night} />
        <Shell x={200} y={232} night={night} />
        {night && (
          <g>
            {/* Shack fairy lights */}
            <path d="M92,150 Q140,162 190,150" fill="none" stroke="#3a3a3a" strokeWidth={0.6} />
            {[100, 115, 130, 145, 160, 175].map((cx, i) => (
              <circle key={cx} cx={cx} cy={152 + Math.sin(i) * 2 + 3} r={1.6} fill={['#ffd45c', '#ff8a5b', '#7fe0d0'][i % 3]} />
            ))}
          </g>
        )}
      </svg>
      {children && <div className="relative h-full">{children}</div>}
    </div>
  );
}

/** Compact vignette for empty states: sea, umbrella, deck chair, sun or moon. */
export function BeachVignette({ size = 160, variant = 'umbrella' }: { size?: number; variant?: 'umbrella' | 'hammock' | 'island' }) {
  const night = useDarkMode();
  const ids = useId().replace(/:/g, '');
  const sea = night ? SEA.night : SEA.day;
  const sand = night ? SAND.night : SAND.day;
  return (
    <svg viewBox="0 0 200 140" width={size} height={(size * 140) / 200} aria-hidden className="mx-auto block">
      <defs>
        <clipPath id={`${ids}c`}>
          <circle cx={100} cy={70} r={68} />
        </clipPath>
        <linearGradient id={`${ids}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={night ? SKY.night[0] : SKY.day[0]} />
          <stop offset="1" stopColor={night ? SKY.night[2] : SKY.day[2]} />
        </linearGradient>
      </defs>
      <g clipPath={`url(#${ids}c)`}>
        <rect width={200} height={140} fill={`url(#${ids}s)`} />
        {night ? (
          <>
            <circle cx={140} cy={36} r={10} fill="#fff3c4" />
            <circle cx={145} cy={33} r={9} fill={SKY.night[0]} />
            {[[60, 24], [80, 40], [110, 18], [165, 55]].map(([x, y]) => (
              <circle key={x} cx={x} cy={y} r={1} fill="#fff7d6" />
            ))}
          </>
        ) : (
          <>
            <circle cx={140} cy={38} r={22} fill="#fff2b0" opacity={0.6} />
            <circle cx={140} cy={38} r={12} fill="#ffd45c" />
          </>
        )}
        <rect y={74} width={200} height={70} fill={sea[1]} />
        <path d={wavePath(200, 74, 3, 30, 92)} fill={sea[0]} className="goa-wave" />
        <path d="M0,104 C50,94 120,100 200,95 L200,140 L0,140 Z" fill={night ? '#9fb7c9' : '#fff'} opacity={0.8} />
        <path d="M0,108 C50,99 120,104 200,100 L200,140 L0,140 Z" fill={sand[0]} />
        {variant === 'umbrella' && (
          <>
            <Umbrella x={112} y={124} s={0.85} tilt={-8} night={night} />
            {/* Deck chair */}
            <g transform="translate(66 124)" stroke={night ? '#3d3026' : '#8b5e34'} strokeWidth={2} strokeLinecap="round">
              <path d="M-12,0 L4,-16 M4,0 L-6,-10" />
              <path d="M-11,-2 L3,-16 L8,-12 L-6,2 Z" fill={night ? '#3d5566' : '#2bb3c0'} stroke="none" />
            </g>
            <Starfish x={150} y={124} s={0.8} night={night} />
          </>
        )}
        {variant === 'hammock' && (
          <>
            <Palm x={34} y={134} s={0.85} night={night} />
            <Palm x={170} y={134} s={0.85} flip night={night} />
            <path d="M58,52 Q100,96 144,52" fill="none" stroke={night ? '#9c4a3a' : '#f2643f'} strokeWidth={6} strokeLinecap="round" />
            <path d="M58,52 Q100,96 144,52" fill="none" stroke={night ? '#c9b8a0' : '#fff6e6'} strokeWidth={2} strokeDasharray="4 5" />
          </>
        )}
        {variant === 'island' && (
          <>
            <ellipse cx={100} cy={82} rx={34} ry={6} fill={sand[1]} />
            <Palm x={92} y={82} s={0.6} night={night} />
            <Boat x={156} y={86} s={0.8} night={night} />
          </>
        )}
      </g>
    </svg>
  );
}

/** Thin animated wave strip used as a section divider. */
export function WaveDivider({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 16" preserveAspectRatio="none" className={`block h-3 w-full overflow-visible ${className}`} aria-hidden>
      <path d={wavePath(400, 8, 3, 40, 8).replace(/ L.*$/, '')} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" className="goa-wave" opacity={0.35} />
    </svg>
  );
}

/** Sun-and-waves decoration for the corner of sunset cards. */
export function SunsetDecor() {
  return (
    <svg viewBox="0 0 160 80" className="pointer-events-none absolute -bottom-1 right-0 h-20 w-40" aria-hidden>
      <circle cx={112} cy={58} r={26} fill="#fff" opacity={0.22} />
      <circle cx={112} cy={58} r={16} fill="#fff" opacity={0.35} />
      <path d={wavePath(160, 62, 3, 32, 80)} fill="#fff" opacity={0.18} className="goa-wave-slow" />
      <path d={wavePath(160, 70, 3, 26, 80)} fill="#fff" opacity={0.22} className="goa-wave" />
    </svg>
  );
}

/* ── Small beach glyphs ───────────────────────────────────────────── */

const GROUP_EMOJI = ['🏖️', '🌴', '⛱️', '🐚', '🦀', '🥥', '🌅', '⛵', '🐠', '🍹', '🦩', '🏝️', '🍤', '🛶'];
export function groupEmoji(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return GROUP_EMOJI[h % GROUP_EMOJI.length];
}

/** Rounded "beach tile" avatar for a group. */
export function GroupTile({ seed, size = 40 }: { seed: string; size?: number }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#bfe9f7] to-[#fbe3b4] shadow-sm dark:from-[#1b4a6e] dark:to-[#4a3d30]"
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      aria-hidden
    >
      {groupEmoji(seed)}
    </span>
  );
}

/** Beach umbrella icon for the Groups tab. */
export function IconUmbrella({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 12a9 9 0 0 1 18 0c-1.5-1.3-3-1.3-4.5 0-1.5-1.3-3-1.3-4.5 0-1.5-1.3-3-1.3-4.5 0C6 10.7 4.5 10.7 3 12Z" />
      <path d="M12 3v1M12 12v7.5a1.5 1.5 0 0 0 3 0" />
    </svg>
  );
}
