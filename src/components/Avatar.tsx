import type { User } from '../types';

const PALETTE = ['#FF9F0A', '#30D158', '#64D2FF', '#BF5AF2', '#FF375F', '#5E5CE6', '#FFD60A', '#0A84FF'];

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  return ((parts[0]?.[0] ?? '?') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function firstName(u: Pick<User, 'name'> | undefined | null, meId?: string, id?: string) {
  if (id && meId && id === meId) return 'You';
  const words = u?.name?.trim().split(/\s+/) ?? [];
  // Skip a leading initial: "P Saiprakash" → "Saiprakash".
  return words.find((w) => w.replace(/\./g, '').length > 1) || words[0] || 'Former member';
}

export function Avatar({ user, size = 36 }: { user?: Pick<User, 'id' | 'name' | 'avatar_url'> | null; size?: number }) {
  const name = user?.name ?? '?';
  const color = PALETTE[[...(user?.id ?? name)].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  if (user?.avatar_url) {
    return (
      <img
        src={user.avatar_url}
        alt=""
        width={size}
        height={size}
        referrerPolicy="no-referrer"
        className="shrink-0 rounded-full object-cover"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.4 }}
    >
      {initials(name)}
    </span>
  );
}
