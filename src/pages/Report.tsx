import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Block, BlockFooter, BlockTitle, List, ListItem, Navbar, NavbarBackLink, Page, Preloader } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { Avatar, firstName } from '../components/Avatar';
import { SunsetDecor } from '../components/Beach';
import { formatPaise } from '../lib/money';
import { haptic, useTheme } from '../lib/platform';
import { categoryTotals, personTotals } from '../lib/report';

const day = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const percent = (part: number, total: number) => {
  const p = (part / total) * 100;
  return p < 1 ? '<1%' : `${Math.round(p)}%`;
};

/** Trip report: what everyone spent together, or one person's own share, by category. */
export function ReportPage() {
  const { groupId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const { data, derived, error } = useGroup(groupId);
  const [who, setWho] = useState<string | null>(null); // null = everyone
  const [open, setOpen] = useState<string | null>(null);

  const totals = useMemo(() => (data ? personTotals(data.members.map((m) => m.user_id), data.expenses) : []), [data]);
  const cats = useMemo(() => (data ? categoryTotals(data.expenses, who ?? undefined) : []), [data, who]);

  const back = <NavbarBackLink showText={theme === 'ios'} text="Back" onClick={() => navigate(`/g/${groupId}`)} />;
  if (error) return <Page><Navbar left={back} title="Trip report" /><Block className="text-red-500">{error}</Block></Page>;
  if (!data || !derived) return <Page className="flex items-center justify-center"><Preloader /></Page>;

  const { people, net } = derived;
  const name = (id: string) => firstName(people.get(id), me, id);
  const total = cats.reduce((s, c) => s + c.total, 0);
  const person = who ? totals.find((t) => t.id === who) : undefined;
  const balance = who ? net.get(who) ?? 0 : 0;
  const dates = data.expenses.map((e) => e.expense_date).sort();
  const span = dates.length ? (dates[0] === dates[dates.length - 1] ? day(dates[0]) : `${day(dates[0])} – ${day(dates[dates.length - 1])}`) : '';

  const pick = (id: string | null) => {
    haptic();
    setWho(id);
    setOpen(null);
  };

  const chip = (active: boolean) =>
    `flex shrink-0 items-center gap-1.5 rounded-full py-1.5 pl-1.5 pr-3 text-[15px] font-medium ${active ? 'bg-primary text-white' : 'goa-lagoon'}`;

  return (
    <Page className="pb-safe-8">
      <Navbar title="Trip report" subtitle={data.group.name} left={back} bgClassName={theme === 'ios' ? 'ios-blur' : undefined} />

      {data.expenses.length === 0 ? (
        <Block className="text-center opacity-70">No expenses yet. The report fills in as you add them.</Block>
      ) : (
        <>
          <div className="chip-row chrome flex gap-2 overflow-x-auto px-4 pt-4">
            <button type="button" aria-pressed={!who} className={`${chip(!who)} !pl-3`} onClick={() => pick(null)}>👥 Everyone</button>
            {[...totals].sort((a, b) => Number(b.id === me) - Number(a.id === me)).map((t) => (
              <button key={t.id} type="button" aria-pressed={who === t.id} className={chip(who === t.id)} onClick={() => pick(t.id)}>
                <Avatar user={people.get(t.id)} size={24} />
                {name(t.id)}
              </button>
            ))}
          </div>

          <div className="goa-sunset mx-4 mt-4 rounded-3xl px-5 py-4">
            <div className="relative z-10">
              <div className="text-sm font-medium text-white/85">{who ? (who === me ? 'Your spend' : `${name(who)}’s spend`) : 'Total group spend'}</div>
              <div className="goa-display tabular text-[30px] font-bold leading-tight">{formatPaise(total)}</div>
              <div className="tabular mt-1 text-sm text-white/90">
                {person
                  ? `Paid ${formatPaise(person.paid)} · ${balance === 0 ? 'settled up' : balance > 0 ? `gets back ${formatPaise(balance)}` : `owes ${formatPaise(-balance)}`}`
                  : `${data.expenses.length} expense${data.expenses.length === 1 ? '' : 's'} · ${span}`}
              </div>
            </div>
            <SunsetDecor />
          </div>

          <BlockTitle>By category</BlockTitle>
          {cats.length === 0 && <Block className="opacity-70">Not part of any expense yet.</Block>}
          <div className="mx-4 mt-3 space-y-2">
            {cats.map((c) => (
              <div key={c.id} className="goa-lagoon overflow-hidden rounded-2xl">
                <button type="button" aria-expanded={open === c.id} className="w-full px-4 py-3 text-left" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{c.emoji} {c.label}</span>
                    <span className="tabular font-semibold">{formatPaise(c.total)}</span>
                    <span className="tabular w-10 text-right text-sm opacity-60">{percent(c.total, total)}</span>
                  </span>
                  <span className="mt-2 block h-1.5 rounded-full bg-black/5 dark:bg-white/10">
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${(c.total / cats[0].total) * 100}%` }} />
                  </span>
                </button>
                {open === c.id && (
                  <ul className="space-y-1.5 border-t border-black/5 px-4 py-3 text-sm dark:border-white/10">
                    {c.lines.map(({ expense: e, amount }) => (
                      <li key={e.id} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{e.title} <span className="opacity-60">· {day(e.expense_date)}</span></span>
                        <span className="tabular shrink-0">{formatPaise(amount)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <BlockFooter>
            Tap a category to see what’s in it. Expenses left on General are sorted by their name; edit an expense’s category to move it.
          </BlockFooter>

          {!who && (
            <>
              <BlockTitle>By person</BlockTitle>
              <List strong inset dividers>
                {totals.map((t) => (
                  <ListItem
                    key={t.id}
                    link
                    onClick={() => pick(t.id)}
                    media={<Avatar user={people.get(t.id)} size={36} />}
                    title={name(t.id)}
                    subtitle={`Paid ${formatPaise(t.paid)}`}
                    after={<span className="tabular font-semibold">{formatPaise(t.share)}</span>}
                  />
                ))}
              </List>
              <BlockFooter>The bold amount is each person’s own share. “Paid” is what they put down for the group.</BlockFooter>
            </>
          )}
        </>
      )}
    </Page>
  );
}
