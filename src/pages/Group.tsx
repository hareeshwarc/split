import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Block, BlockTitle, Button, Chip, Dialog, DialogButton, Fab, Link, List, ListItem, Navbar, NavbarBackLink, Page, Popup, Preloader, Searchbar,
} from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { deleteExpense, deleteSettlement, searchExpenses, signedReceiptUrl } from '../lib/api';
import { formatPaise } from '../lib/money';
import { haptic, useTheme } from '../lib/platform';
import { firstName } from '../components/Avatar';
import { BeachScene, BeachVignette, SunsetDecor } from '../components/Beach';
import { ExpenseRow } from '../components/ExpenseRow';
import { NotifyPrompt } from '../components/NotifyPrompt';
import { IconCamera, IconClose, IconPlus, IconSettings, IconSparkle } from '../components/Icons';
import { SwipeSheet } from '../components/SwipeSheet';
import { ZoomImage } from '../components/ZoomImage';
import { categoryEmoji, type Expense, type Settlement } from '../types';
import { cheer } from '../lib/cheer';

type FeedItem = { kind: 'expense'; e: Expense; at: string } | { kind: 'settlement'; s: Settlement; at: string };

export function GroupPage() {
  const { groupId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const { data, derived, error } = useGroup(groupId);

  const [filter, setFilter] = useState<'all' | 'receipts'>('all');
  const [quick, setQuick] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Expense[] | null>(null);
  const [openExpense, setOpenExpense] = useState<Expense | null>(null);
  const [openSettlement, setOpenSettlement] = useState<Settlement | null>(null);
  const camera = useRef<HTMLInputElement>(null);

  // Debounced full-text search within this group (title + receipt text).
  useEffect(() => {
    if (query.trim().length < 2) return setResults(null);
    const t = setTimeout(() => searchExpenses(query, groupId).then(setResults).catch(() => setResults([])), 250);
    return () => clearTimeout(t);
  }, [query, groupId]);

  const feed = useMemo<FeedItem[]>(() => {
    if (!data) return [];
    const ex: FeedItem[] = data.expenses
      .filter((e) => filter === 'all' || e.receipt_path)
      .map((e) => ({ kind: 'expense', e, at: e.expense_date + 'T' + e.created_at.slice(11) }));
    const st: FeedItem[] = filter === 'all' ? data.settlements.map((s) => ({ kind: 'settlement', s, at: s.created_at })) : [];
    return [...ex, ...st].sort((a, b) => b.at.localeCompare(a.at));
  }, [data, filter]);

  if (error) return <Page><Navbar left={<NavbarBackLink onClick={() => navigate('/')} />} title="Group" /><Block className="text-red-500">{error}</Block></Page>;
  if (!data || !derived) return <Page className="flex items-center justify-center"><Preloader /></Page>;

  const { group } = data;
  const { people, net, debts } = derived;
  const myNet = net.get(me) ?? 0;
  const myDebts = debts.filter((d) => d.from === me || d.to === me);
  const name = (id: string) => firstName(people.get(id), me, id);

  const addExpense = (state?: object) => {
    haptic();
    navigate(`/g/${group.id}/add`, { state });
  };

  return (
    <Page className="pb-32">
      <Navbar
        title={group.name}
        subtitle={`${data.members.length} member${data.members.length === 1 ? '' : 's'}`}
        left={<NavbarBackLink showText={theme === 'ios'} text="Groups" onClick={() => navigate('/')} />}
        right={
          <>
            {theme === 'ios' && <Link iconOnly onClick={() => addExpense()} aria-label="Add expense"><IconPlus /></Link>}
            <Link iconOnly onClick={() => navigate(`/g/${group.id}/settings`)} aria-label="Group settings"><IconSettings /></Link>
          </>
        }
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
        subnavbar={
          <Searchbar
            placeholder="Search expenses & receipts"
            value={query}
            clearButton
            disableButton={theme === 'ios'}
            disableButtonLabel="Cancel"
            onInput={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
            onDisable={() => setQuery('')}
          />
        }
      />

      {results ? (
        <>
          <BlockTitle>{results.length ? `${results.length} match${results.length === 1 ? '' : 'es'}` : 'No matches'}</BlockTitle>
          <List strong inset dividers>
            {results.map((r) => {
              const full = data.expenses.find((e) => e.id === r.id) ?? r;
              return <ExpenseRow key={r.id} e={full} people={people} meId={me} onClick={() => setOpenExpense(full)} />;
            })}
          </List>
        </>
      ) : (
        <>
          <BeachScene height={110} header className="-mt-px" />

          {/* Natural-language quick add */}
          <form
            className="goa-lagoon chrome relative z-10 mx-4 -mt-6 flex items-center gap-2 rounded-2xl px-3 py-2 material:rounded-full"
            onSubmit={(e) => {
              e.preventDefault();
              if (quick.trim()) addExpense({ quick: quick.trim() });
            }}
          >
            <IconSparkle size={18} className="shrink-0 text-primary" />
            <input
              className="min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-50"
              placeholder="1200 dinner with Rahul and Karthik"
              value={quick}
              enterKeyHint="go"
              onChange={(e) => setQuick(e.target.value)}
            />
            <button type="button" className="p-1 text-primary" aria-label="Scan a receipt" onClick={() => camera.current?.click()}>
              <IconCamera size={22} />
            </button>
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) addExpense({ receipt: f });
                e.target.value = '';
              }}
            />
          </form>

          {/* Balances */}
          <div className="goa-sunset mx-4 mt-4 rounded-3xl px-5 py-4">
            <div className="relative z-10 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-medium text-white/85">Your balance</div>
                <div className="goa-display tabular text-[22px] font-bold leading-tight">
                  {myNet === 0 ? 'Settled up 🌅' : myNet > 0 ? `You are owed ${formatPaise(myNet)}` : `You owe ${formatPaise(-myNet)}`}
                </div>
              </div>
              <button
                className="shrink-0 rounded-full bg-white px-4 py-2 text-[15px] font-semibold text-[#e4572e] shadow-sm active:opacity-70 disabled:opacity-50"
                disabled={debts.length === 0}
                onClick={() => navigate(`/g/${group.id}/settle`)}
              >
                Settle up
              </button>
            </div>
            {myDebts.length > 0 && (
              <ul className="tabular relative z-10 mt-3 space-y-1 text-[15px] text-white/95">
                {myDebts.map((d) => (
                  <li key={d.from + d.to}>
                    {d.from === me ? <>You owe <b>{name(d.to)}</b></> : <><b>{name(d.from)}</b> owes you</>}{' '}
                    <b>{formatPaise(d.amount)}</b>
                  </li>
                ))}
              </ul>
            )}
            <SunsetDecor />
          </div>

          {data.expenses.length > 0 && (
            <button
              type="button"
              className="goa-lagoon chrome mx-4 mt-3 flex w-[calc(100%-2rem)] items-center gap-3 rounded-2xl px-4 py-3 text-left active:opacity-70"
              onClick={() => navigate(`/g/${group.id}/report`)}
            >
              <span className="text-2xl">📊</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Trip report</span>
                <span className="block text-sm opacity-60">Spend by person and category</span>
              </span>
              <span className="tabular font-semibold">{formatPaise(data.expenses.reduce((s, e) => s + e.amount_paise, 0))}</span>
            </button>
          )}

          <NotifyPrompt />

          {/* Filter chips */}
          <div className="chip-row chrome flex gap-2 overflow-x-auto px-4 pt-2">
            <Chip outline={filter !== 'all'} onClick={() => setFilter('all')} className="cursor-pointer">All activity</Chip>
            <Chip outline={filter !== 'receipts'} onClick={() => setFilter('receipts')} className="cursor-pointer">🧾 Receipts</Chip>
          </div>

          {feed.length === 0 ? (
            <Block className="text-center">
              <BeachVignette size={150} variant={filter === 'receipts' ? 'island' : 'hammock'} />
              <p className="mt-3 opacity-70">
                {filter === 'receipts' ? 'No receipts yet. Tap the camera to scan one.' : 'No expenses yet. Add the first one — feni’s on you.'}
              </p>
            </Block>
          ) : filter === 'receipts' ? (
            <ReceiptGrid expenses={feed.flatMap((f) => (f.kind === 'expense' ? [f.e] : []))} onOpen={setOpenExpense} />
          ) : (
            <List strong inset dividers className="mt-3">
              {feed.map((f) =>
                f.kind === 'expense' ? (
                  <ExpenseRow key={f.e.id} e={f.e} people={people} meId={me} onClick={() => setOpenExpense(f.e)} />
                ) : (
                  <ListItem
                    key={f.s.id}
                    link
                    onClick={() => setOpenSettlement(f.s)}
                    media={<span className="flex w-10 justify-center text-xl">💸</span>}
                    title={`${name(f.s.from_user)} paid ${name(f.s.to_user)}`}
                    subtitle={`${new Date(f.s.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} · ${f.s.method.toUpperCase()}`}
                    after={<span className="tabular text-sm font-semibold">{formatPaise(f.s.amount_paise)}</span>}
                  />
                ),
              )}
            </List>
          )}
        </>
      )}

      {theme === 'material' && (
        <Fab className="fixed right-safe-4 bottom-safe-6 z-20" icon={<IconPlus />} text="Add expense" onClick={() => addExpense()} />
      )}

      <ExpenseSheet
        expense={openExpense}
        onClose={() => setOpenExpense(null)}
        name={name}
        onEdit={(e) => navigate(`/g/${group.id}/e/${e.id}/edit`)}
      />

      <Dialog
        opened={!!openSettlement}
        onBackdropClick={() => setOpenSettlement(null)}
        title="Settlement"
        content={openSettlement && `${name(openSettlement.from_user)} paid ${name(openSettlement.to_user)} ${formatPaise(openSettlement.amount_paise)}. Delete this record?`}
        buttons={
          <>
            <DialogButton onClick={() => setOpenSettlement(null)}>Keep</DialogButton>
            <DialogButton
              strong
              className="text-red-500"
              onClick={async () => {
                if (openSettlement) await deleteSettlement(openSettlement.id).then(() => cheer('delete'), (e) => alert(e.message));
                setOpenSettlement(null);
              }}
            >
              Delete
            </DialogButton>
          </>
        }
      />
    </Page>
  );
}

function ReceiptGrid({ expenses, onOpen }: { expenses: Expense[]; onOpen: (e: Expense) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2 p-4">
      {expenses.map((e) => (
        <button key={e.id} className="overflow-hidden rounded-xl bg-black/5 text-left dark:bg-white/10" onClick={() => onOpen(e)}>
          <ReceiptThumb path={e.receipt_path!} className="aspect-[3/4] w-full object-cover" />
          <div className="truncate px-2 py-1 text-xs">{e.title}</div>
          <div className="px-2 pb-1 text-[11px] opacity-60">{new Date(e.expense_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit' })}</div>
        </button>
      ))}
    </div>
  );
}

function ReceiptThumb({ path, className }: { path: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    signedReceiptUrl(path).then(setUrl).catch(() => setUrl(null));
  }, [path]);
  return url ? <img src={url} alt="Receipt" loading="lazy" className={className} /> : <div className={`${className} animate-pulse bg-black/10`} />;
}

function ExpenseSheet({
  expense,
  onClose,
  name,
  onEdit,
}: {
  expense: Expense | null;
  onClose: () => void;
  name: (id: string) => string;
  onEdit: (e: Expense) => void;
}) {
  const [viewer, setViewer] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const e = expense;

  return (
    <>
      <SwipeSheet opened={!!e} onClose={onClose}>
        {e && (
          <div className="px-4 pb-6">
            <div className="flex items-start gap-3 pt-2">
              <span className="text-3xl">{categoryEmoji(e.category)}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-semibold">{e.title}</h2>
                <p className="opacity-60">
                  {new Date(e.expense_date + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
              </div>
              <div className="tabular text-xl font-semibold">{formatPaise(e.amount_paise)}</div>
            </div>

            <p className="mt-4 text-[15px]">
              <b>{name(e.paid_by)}</b> paid {formatPaise(e.amount_paise)}
            </p>
            <ul className="mt-2 space-y-1">
              {e.expense_splits.map((s) => (
                <li key={s.user_id} className="tabular flex justify-between text-[15px]">
                  <span>{name(s.user_id)}</span>
                  <span className="opacity-70">{formatPaise(s.owed_paise)}</span>
                </li>
              ))}
            </ul>

            {e.receipt_path && (
              <button className="mt-4 block w-full overflow-hidden rounded-xl" onClick={() => signedReceiptUrl(e.receipt_path!).then(setViewer)}>
                <ReceiptThumb path={e.receipt_path} className="max-h-48 w-full object-cover object-top" />
                <span className="block bg-black/5 py-1.5 text-center text-sm dark:bg-white/10">Tap to zoom receipt</span>
              </button>
            )}

            {e.receipt_items && e.receipt_items.length > 0 && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm opacity-70">{e.receipt_items.length} line items</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {e.receipt_items.map((it, i) => (
                    <li key={i} className="tabular flex justify-between gap-2">
                      <span className="truncate">{it.name}{it.claimed_by.length ? ` · ${it.claimed_by.map(name).join(', ')}` : ''}</span>
                      <span>{formatPaise(it.amount_paise)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            <div className="mt-6 flex gap-3">
              <Button tonal rounded onClick={() => { onClose(); onEdit(e); }}>Edit</Button>
              <Button tonal rounded className="text-red-500" onClick={() => setConfirm(true)}>Delete</Button>
            </div>
          </div>
        )}
      </SwipeSheet>

      <Popup opened={!!viewer} onBackdropClick={() => setViewer(null)} className="bg-black">
        <div className="relative pt-safe">
          <button className="absolute right-3 top-safe-3 z-10 rounded-full bg-white/20 p-2 text-white" onClick={() => setViewer(null)} aria-label="Close">
            <IconClose />
          </button>
          {viewer && <ZoomImage src={viewer} alt="Receipt" />}
          <p className="py-3 text-center text-sm text-white/60">Pinch or double-tap to zoom</p>
        </div>
      </Popup>

      <Dialog
        opened={confirm}
        onBackdropClick={() => setConfirm(false)}
        title="Delete expense?"
        content="This removes it for everyone in the group, along with its receipt photo."
        buttons={
          <>
            <DialogButton onClick={() => setConfirm(false)}>Cancel</DialogButton>
            <DialogButton
              strong
              className="text-red-500"
              onClick={async () => {
                if (e) await deleteExpense(e).then(() => cheer('delete'), (err) => alert(err.message));
                setConfirm(false);
                onClose();
              }}
            >
              Delete
            </DialogButton>
          </>
        }
      />
    </>
  );
}
