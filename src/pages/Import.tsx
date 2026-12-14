import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Block, BlockFooter, BlockTitle, Button, List, ListInput, ListItem, Navbar, NavbarBackLink, Page, Preloader, Radio } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { recordSettlement, saveExpense } from '../lib/api';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/platform';
import { buildImportPlan, parseSplitwiseCsv, type SplitwiseParse } from '../lib/splitwiseCsv';
import { cheer } from '../lib/cheer';

/** Client-side Splitwise CSV importer: nothing leaves the device until you confirm. */
export function ImportPage() {
  const { groupId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const { data } = useGroup(groupId);
  const [parsed, setParsed] = useState<SplitwiseParse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<'history' | 'balances'>('balances');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  if (!data) return <Page className="flex items-center justify-center"><Preloader /></Page>;

  const onFile = async (f: File) => {
    setError(null);
    try {
      const p = parseSplitwiseCsv(await f.text());
      setParsed(p);
      // Auto-match Splitwise names to members by full or first name.
      const auto: Record<string, string> = {};
      for (const person of p.people) {
        const lc = person.toLowerCase();
        const m = data.members.find((x) => x.user.name.toLowerCase() === lc) ??
          data.members.find((x) => x.user.name.toLowerCase().split(' ')[0] === lc.split(' ')[0]);
        if (m) auto[person] = m.user_id;
      }
      setMapping(auto);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  let plan: ReturnType<typeof buildImportPlan> | null = null;
  let planError: string | null = null;
  if (parsed) {
    try {
      plan = buildImportPlan(parsed, mapping, mode);
    } catch (e) {
      planError = (e as Error).message;
    }
  }

  const run = async () => {
    if (!plan || !groupId) return;
    const total = plan.expenses.length + plan.settlements.length;
    setProgress({ done: 0, total });
    let done = 0;
    try {
      for (const e of plan.expenses) {
        await saveExpense({ ...e, id: crypto.randomUUID(), group_id: groupId }, { notify: false });
        setProgress({ done: ++done, total });
      }
      for (const s of plan.settlements) {
        await recordSettlement({ ...s, group_id: groupId, method: 'import' }, me, false);
        setProgress({ done: ++done, total });
      }
      cheer('import');
      navigate(`/g/${groupId}`, { replace: true });
    } catch (e) {
      setError(`Stopped after ${done} of ${total}: ${(e as Error).message}`);
      setProgress(null);
    }
  };

  return (
    <Page className="pb-safe-8">
      <Navbar
        title="Import from Splitwise"
        left={<NavbarBackLink showText={theme === 'ios'} text="Back" onClick={() => navigate(-1)} />}
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      />
      <Block>
        In Splitwise, open the group → Settings → <b>Export as spreadsheet</b>, then choose the CSV file here. It is read on your phone; nothing is uploaded until you tap Import.
      </Block>
      <Block>
        <label className="block">
          <span className="sr-only">Choose CSV</span>
          <input type="file" accept=".csv,text/csv" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} className="w-full" />
        </label>
      </Block>
      {error && <Block className="text-red-500">{error}</Block>}

      {parsed && (
        <>
          <BlockTitle>Match people ({parsed.rows.length} rows found)</BlockTitle>
          <List strong inset>
            {parsed.people.map((p) => (
              <ListInput
                key={p}
                label={p}
                type="select"
                dropdown
                value={mapping[p] ?? ''}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setMapping((m) => ({ ...m, [p]: e.target.value }))}
              >
                <option value="">Choose a member…</option>
                {data.members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.user.name}</option>
                ))}
              </ListInput>
            ))}
          </List>
          <BlockFooter>Everyone in the CSV must already have joined this group.</BlockFooter>

          <BlockTitle>What to import</BlockTitle>
          <List strong inset>
            <ListItem label title="Balances only" subtitle="One opening-balance entry per debt. Cleanest." media={<Radio component="div" checked={mode === 'balances'} onChange={() => setMode('balances')} />} onClick={() => setMode('balances')} />
            <ListItem label title="Full history" subtitle="Every expense and payment, with dates." media={<Radio component="div" checked={mode === 'history'} onChange={() => setMode('history')} />} onClick={() => setMode('history')} />
          </List>

          {parsed.warnings.length > 0 && (
            <Block className="text-sm text-orange-600 dark:text-orange-400">{parsed.warnings.map((w) => <p key={w}>{w}</p>)}</Block>
          )}

          {planError && <Block className="text-orange-600 dark:text-orange-400">{planError}</Block>}
          {plan && (
            <Block strong inset className="text-[15px]">
              Will create <b>{plan.expenses.length}</b> expense{plan.expenses.length === 1 ? '' : 's'} totalling{' '}
              <b>{formatPaise(plan.expenses.reduce((a, e) => a + e.amount_paise, 0))}</b>
              {plan.settlements.length > 0 && <> and <b>{plan.settlements.length}</b> payment{plan.settlements.length === 1 ? '' : 's'}</>}.
            </Block>
          )}

          <Block>
            <Button large rounded disabled={!plan || !!progress} onClick={run}>
              {progress ? `Importing ${progress.done}/${progress.total}…` : 'Import'}
            </Button>
          </Block>
        </>
      )}
    </Page>
  );
}
