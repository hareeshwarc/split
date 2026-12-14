import { useState } from 'react';
import type { ReceiptItem, User } from '../types';
import { CATEGORIES } from '../types';
import { formatPaise, parsePaise } from '../lib/money';
import { haptic } from '../lib/platform';
import { Avatar } from './Avatar';
import { SwipeSheet } from './SwipeSheet';

type Person = { id: string; user: User; label: string };

/* Colours used for people in the shares pie and legend. */
export const PERSON_COLORS = ['#0e7f8e', '#f2643f', '#ffb547', '#23845a', '#d9487a', '#2bb3c0', '#7c5cff', '#8b5e34', '#5aa58a', '#e4572e'];

const Check = () => (
  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden>
    <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ── Paid by: one tap row that opens a sheet of everyone ───────────── */

export function PaidByPicker({ people, value, onChange }: { people: Person[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = people.find((p) => p.id === value);
  return (
    <>
      <button
        type="button"
        className="goa-lagoon chrome mx-4 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl px-4 py-3 text-left active:opacity-70"
        onClick={() => setOpen(true)}
      >
        <Avatar user={current?.user} size={36} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium uppercase tracking-wide opacity-60">Paid by</span>
          <span className="block truncate text-[17px] font-semibold">{current?.label ?? 'Choose'}</span>
        </span>
        <span className="text-sm font-medium text-primary">Change</span>
      </button>
      <SwipeSheet opened={open} onClose={() => setOpen(false)}>
        <div className="px-4 pb-safe-4 pt-1">
          <p className="goa-display mb-3 text-center text-lg font-semibold">Who paid?</p>
          <div className="grid grid-cols-3 gap-x-2 gap-y-4 sm:grid-cols-4">
            {people.map((p) => {
              const on = p.id === value;
              return (
                <button
                  key={p.id}
                  type="button"
                  className="flex flex-col items-center gap-1.5 active:opacity-60"
                  onClick={() => {
                    haptic();
                    onChange(p.id);
                    setOpen(false);
                  }}
                >
                  <span className={`relative rounded-full p-0.5 ${on ? 'ring-[3px] ring-primary' : ''}`}>
                    <Avatar user={p.user} size={52} />
                    {on && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-primary ring-2 ring-white dark:ring-[#0f2a42]">
                        <Check />
                      </span>
                    )}
                  </span>
                  <span className={`max-w-full truncate text-sm ${on ? 'font-semibold' : ''}`}>{p.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </SwipeSheet>
    </>
  );
}

/* ── Split between: avatar grid with an "Everyone" tile ───────────── */

export function PeoplePicker({ people, selected, onChange }: { people: Person[]; selected: string[]; onChange: (ids: string[]) => void }) {
  const all = people.length > 0 && people.every((p) => selected.includes(p.id));
  const toggle = (id: string) => {
    haptic();
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };
  return (
    <div className="chrome grid grid-cols-5 gap-x-1 gap-y-4 px-3 pt-1">
      <button
        type="button"
        className="flex flex-col items-center gap-1.5 active:opacity-60"
        onClick={() => {
          haptic();
          onChange(all ? [] : people.map((p) => p.id));
        }}
        aria-pressed={all}
      >
        <span
          className={`flex h-12 w-12 items-center justify-center rounded-full text-xl ${
            all ? 'bg-primary text-white' : 'bg-black/5 dark:bg-white/10'
          }`}
        >
          👥
        </span>
        <span className={`text-xs leading-tight ${all ? 'font-semibold text-primary' : ''}`}>Everyone</span>
      </button>
      {people.map((p) => {
        const on = selected.includes(p.id);
        return (
          <button key={p.id} type="button" className="flex min-w-0 flex-col items-center gap-1.5 active:opacity-60" onClick={() => toggle(p.id)} aria-pressed={on}>
            <span className={`relative rounded-full ${on ? '' : 'opacity-35 grayscale'}`}>
              <Avatar user={p.user} size={48} />
              {on && (
                <span className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-primary ring-2 ring-white dark:ring-[#0f2a42]">
                  <Check />
                </span>
              )}
            </span>
            <span className={`w-full truncate text-center text-xs leading-tight ${on ? 'font-medium' : 'opacity-50'}`}>{p.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Category: tappable chips instead of a dropdown ───────────────── */

export function CategoryPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div className="chrome flex flex-wrap gap-2 px-4">
      {CATEGORIES.map((c) => {
        const on = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              haptic();
              onChange(c.id);
            }}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
              on ? 'bg-primary text-white shadow-sm' : 'goa-lagoon text-[#0b4f59] dark:text-white'
            }`}
          >
            {c.emoji} {c.label}
          </button>
        );
      })}
    </div>
  );
}

/* ── Percent: per-person quick picks + "rest" + even split ─────────── */

const QUICK_PCT: { label: string; value: number }[] = [
  { label: '10', value: 10 },
  { label: '25', value: 25 },
  { label: '33⅓', value: 33.33 },
  { label: '50', value: 50 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export function PercentPanel({
  people,
  values,
  onChange,
  total,
}: {
  people: Person[];
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  total: number;
}) {
  const num = (id: string) => Number(values[id]) || 0;
  const sum = round2(people.reduce((s, p) => s + num(p.id), 0));
  const left = round2(100 - sum);
  const set = (id: string, v: number | string) => {
    haptic();
    onChange({ ...values, [id]: String(v) });
  };
  const even = () => {
    // basis points, largest remainder: 3 people → 33.34 / 33.33 / 33.33
    const n = people.length;
    if (!n) return;
    const base = Math.floor(10000 / n);
    let extra = 10000 - base * n;
    const next: Record<string, string> = {};
    for (const p of people) next[p.id] = String((base + (extra-- > 0 ? 1 : 0)) / 100);
    haptic();
    onChange(next);
  };
  const pct = Math.max(0, Math.min(100, sum));
  return (
    <div className="mx-4 space-y-3">
      <div className="goa-lagoon rounded-2xl p-3">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className={`tabular font-semibold ${Math.abs(left) <= 0.02 ? 'text-primary' : left < 0 ? 'text-[#e4572e]' : ''}`}>
            {Math.abs(left) <= 0.02 ? '100% assigned ✓' : left > 0 ? `${left}% left to assign` : `${-left}% too much`}
          </span>
          <span className="flex gap-2">
            <button type="button" className="rounded-full bg-primary/10 px-3 py-1 font-medium text-primary active:opacity-60" onClick={even}>
              Even split
            </button>
            <button type="button" className="rounded-full px-2 py-1 opacity-60 active:opacity-30" onClick={() => onChange({})}>
              Clear
            </button>
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
          <div className={`h-full rounded-full transition-all ${left < -0.02 ? 'bg-[#e4572e]' : 'bg-primary'}`} style={{ width: `${pct}%` }} />
        </div>
      </div>

      {people.map((p) => {
        const v = num(p.id);
        const restFor = round2(Math.max(0, 100 - (sum - v)));
        return (
          <div key={p.id} className="goa-lagoon rounded-2xl px-3 py-2.5">
            <div className="flex items-center gap-2.5">
              <Avatar user={p.user} size={30} />
              <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
              <span className="tabular text-sm opacity-60">{total ? formatPaise(Math.round((total * v) / 100)) : ''}</span>
              <label className="flex items-center rounded-xl bg-black/5 px-2 dark:bg-white/10">
                <input
                  className="tabular w-14 bg-transparent py-1 text-right font-semibold outline-none"
                  inputMode="decimal"
                  placeholder="0"
                  value={values[p.id] ?? ''}
                  onChange={(e) => onChange({ ...values, [p.id]: e.target.value.replace(/[^\d.]/g, '') })}
                  aria-label={`${p.label} percent`}
                />
                <span className="opacity-60">%</span>
              </label>
            </div>
            <div className="mt-2 flex gap-1.5 pl-10">
              {QUICK_PCT.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => set(p.id, q.value)}
                  className={`tabular flex-1 rounded-lg py-1 text-sm font-medium active:opacity-60 ${
                    v === q.value ? 'bg-primary text-white' : 'bg-black/5 dark:bg-white/10'
                  }`}
                >
                  {q.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => set(p.id, restFor)}
                disabled={restFor === 0 || restFor === v}
                className="flex-1 rounded-lg bg-[#f2643f]/15 py-1 text-sm font-semibold text-[#e4572e] active:opacity-60 disabled:opacity-30"
              >
                Rest
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ── Shares: live pie + steppers ───────────────────────────────────── */

function Pie({ slices, size = 140 }: { slices: { value: number; color: string }[]; size?: number }) {
  const sum = slices.reduce((s, x) => s + x.value, 0);
  const r = 15.9155; // circumference = 100
  let offset = 25; // start at 12 o'clock
  return (
    <svg viewBox="0 0 42 42" width={size} height={size} aria-hidden className="shrink-0">
      <circle cx="21" cy="21" r={r} fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="7" />
      {sum > 0 &&
        slices.map((s, i) => {
          const pct = (s.value / sum) * 100;
          const el = (
            <circle
              key={i}
              cx="21"
              cy="21"
              r={r}
              fill="none"
              stroke={s.color}
              strokeWidth="7"
              strokeDasharray={`${Math.max(0, pct - (slices.length > 1 ? 0.6 : 0))} ${100 - pct + (slices.length > 1 ? 0.6 : 0)}`}
              strokeDashoffset={offset}
              style={{ transition: 'stroke-dasharray .3s, stroke-dashoffset .3s' }}
            />
          );
          offset -= pct;
          return el;
        })}
    </svg>
  );
}

export function SharesPanel({
  people,
  values,
  onChange,
  total,
}: {
  people: Person[];
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  total: number;
}) {
  const num = (id: string) => (values[id] === undefined ? 1 : Number(values[id]) || 0);
  const sum = people.reduce((s, p) => s + num(p.id), 0);
  const step = (id: string, d: number) => {
    haptic();
    onChange({ ...values, [id]: String(Math.max(0, num(id) + d)) });
  };
  return (
    <div className="mx-4 space-y-3">
      <div className="goa-lagoon flex items-center gap-4 rounded-2xl p-3">
        <div className="relative">
          <Pie slices={people.map((p, i) => ({ value: num(p.id), color: PERSON_COLORS[i % PERSON_COLORS.length] }))} />
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="goa-display tabular text-2xl font-bold leading-none">{sum}</span>
            <span className="text-xs opacity-60">shares</span>
          </div>
        </div>
        <p className="text-sm opacity-70">
          Give more shares to people who used more: 2 nights vs 1, two people on one scooty. Each share is{' '}
          <b className="tabular">{sum && total ? formatPaise(Math.round(total / sum)) : '—'}</b>.
        </p>
      </div>
      {people.map((p, i) => {
        const v = num(p.id);
        return (
          <div key={p.id} className="goa-lagoon flex items-center gap-2.5 rounded-2xl px-3 py-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: PERSON_COLORS[i % PERSON_COLORS.length] }} />
            <Avatar user={p.user} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{p.label}</span>
              <span className="tabular block text-xs opacity-60">{sum && total ? formatPaise(Math.round((total * v) / sum)) : '₹0'}</span>
            </span>
            <span className="flex items-center rounded-full bg-black/5 dark:bg-white/10">
              <button type="button" className="h-9 w-9 rounded-full text-xl font-semibold active:bg-black/10 disabled:opacity-30" onClick={() => step(p.id, -1)} disabled={v <= 0} aria-label={`Fewer shares for ${p.label}`}>
                −
              </button>
              <span className="tabular w-7 text-center font-semibold">{v}</span>
              <button type="button" className="h-9 w-9 rounded-full text-xl font-semibold text-primary active:bg-black/10" onClick={() => step(p.id, 1)} aria-label={`More shares for ${p.label}`}>
                +
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ── Exact ₹ amounts with a "left to assign" readout ──────────────── */

export function ExactPanel({
  people,
  values,
  onChange,
  total,
}: {
  people: Person[];
  values: Record<string, string>;
  onChange: (v: Record<string, string>) => void;
  total: number;
}) {
  const assigned = people.reduce((s, p) => s + (parsePaise(values[p.id] ?? '') ?? 0), 0);
  const left = total - assigned;
  return (
    <div className="mx-4 space-y-2">
      <p className={`tabular px-1 text-sm font-semibold ${left === 0 ? 'text-primary' : left < 0 ? 'text-[#e4572e]' : 'opacity-70'}`}>
        {left === 0 ? 'Adds up ✓' : left > 0 ? `${formatPaise(left)} left to assign` : `${formatPaise(-left)} too much`}
      </p>
      {people.map((p) => (
        <label key={p.id} className="goa-lagoon flex items-center gap-2.5 rounded-2xl px-3 py-2">
          <Avatar user={p.user} size={28} />
          <span className="min-w-0 flex-1 truncate font-medium">{p.label}</span>
          <span className="opacity-60">₹</span>
          <input
            className="tabular w-24 bg-transparent py-1 text-right font-semibold outline-none"
            inputMode="decimal"
            placeholder="0.00"
            value={values[p.id] ?? ''}
            onChange={(e) => onChange({ ...values, [p.id]: e.target.value.replace(/[^\d.,]/g, '') })}
          />
        </label>
      ))}
    </div>
  );
}

/* ── Items: claim by tapping faces; add items by hand or scan ─────── */

export function ItemsPanel({
  people,
  items,
  onChange,
  total,
  onScan,
  scanning,
  onUseItemsTotal,
}: {
  people: Person[];
  items: ReceiptItem[];
  onChange: (items: ReceiptItem[]) => void;
  total: number;
  onScan: () => void;
  scanning: boolean;
  onUseItemsTotal: (paise: number) => void;
}) {
  const [name, setName] = useState('');
  const [amt, setAmt] = useState('');
  const itemsTotal = items.reduce((s, i) => s + i.amount_paise, 0);
  const add = () => {
    const p = parsePaise(amt);
    if (!name.trim() || !p) return;
    haptic();
    onChange([...items, { name: name.trim(), quantity: null, amount_paise: p, claimed_by: [] }]);
    setName('');
    setAmt('');
  };
  const update = (i: number, next: ReceiptItem) => onChange(items.map((x, j) => (j === i ? next : x)));
  return (
    <div className="mx-4 space-y-3">
      {items.length === 0 && (
        <div className="goa-lagoon rounded-2xl p-4 text-center">
          <p className="font-semibold">Split by what each person had</p>
          <p className="mt-1 text-sm opacity-70">Scan the bill to pull in every item, or add a few by hand.</p>
          <button
            type="button"
            onClick={onScan}
            disabled={scanning}
            className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white active:opacity-70 disabled:opacity-50"
          >
            {scanning ? 'Reading receipt…' : '📷 Scan receipt'}
          </button>
        </div>
      )}

      {items.map((it, i) => {
        const everyone = it.claimed_by.length === 0;
        return (
          <div key={i} className="goa-lagoon rounded-2xl px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate font-medium">
                {it.quantity && it.quantity > 1 ? <span className="opacity-60">{it.quantity}× </span> : null}
                {it.name}
              </span>
              <span className="tabular font-semibold">{formatPaise(it.amount_paise)}</span>
              <button type="button" className="px-1 text-lg opacity-40 active:opacity-80" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${it.name}`}>
                ×
              </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className={`rounded-full px-2.5 py-1 text-xs font-medium ${everyone ? 'bg-primary text-white' : 'bg-black/5 dark:bg-white/10'}`}
                onClick={() => update(i, { ...it, claimed_by: [] })}
              >
                Shared by all
              </button>
              {people.map((p) => {
                const on = it.claimed_by.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      haptic();
                      update(i, { ...it, claimed_by: on ? it.claimed_by.filter((u) => u !== p.id) : [...it.claimed_by, p.id] });
                    }}
                    className={`flex items-center gap-1 rounded-full py-0.5 pl-0.5 pr-2 text-xs ${on ? 'bg-primary/15 font-semibold text-primary ring-1 ring-primary' : 'bg-black/5 opacity-70 dark:bg-white/10'}`}
                  >
                    <Avatar user={p.user} size={20} />
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}

      <div className="goa-lagoon flex items-center gap-2 rounded-2xl px-3 py-2">
        <input className="min-w-0 flex-1 bg-transparent py-1 outline-none" placeholder="Add item (e.g. Kingfisher)" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="opacity-60">₹</span>
        <input
          className="tabular w-20 bg-transparent py-1 text-right outline-none"
          inputMode="decimal"
          placeholder="0"
          value={amt}
          onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ''))}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button type="button" onClick={add} className="rounded-full bg-primary px-3 py-1 text-sm font-semibold text-white active:opacity-70 disabled:opacity-40" disabled={!name.trim() || !parsePaise(amt)}>
          Add
        </button>
      </div>

      {items.length > 0 && (
        <p className="px-1 text-sm opacity-70">
          Items {formatPaise(itemsTotal)}
          {total > itemsTotal && ` · ${formatPaise(total - itemsTotal)} tax/service shared in proportion`}
          {total > 0 && total < itemsTotal && ' · items add up to more than the bill'}
          {total === 0 && (
            <>
              {' · '}
              <button type="button" className="font-semibold text-primary" onClick={() => onUseItemsTotal(itemsTotal)}>
                Use as bill amount
              </button>
            </>
          )}
          . Untagged items are shared by everyone.
        </p>
      )}
    </div>
  );
}
