import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Block, BlockTitle, Button, Link, List, ListInput, Navbar, NavbarBackLink, Page, Preloader, Segmented, SegmentedButton, Toast,
} from 'konsta/react';
import { CategoryPicker, ExactPanel, ItemsPanel, PaidByPicker, PeoplePicker, PercentPanel, SharesPanel } from '../components/SplitPickers';
import { receiptTitle } from '../lib/receiptTitle';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { parseReceipt, saveExpense, uploadReceipt } from '../lib/api';
import { blobToBase64, compressReceipt } from '../lib/compress';
import { formatPaise, paiseToDecimal, parsePaise } from '../lib/money';
import { haptic, useTheme } from '../lib/platform';
import { parseQuickAdd } from '../lib/quickAdd';
import { computeSplits } from '../lib/splits';
import { firstName } from '../components/Avatar';
import { IconCamera, IconCheck } from '../components/Icons';
import { normalizeCategory, type ReceiptItem, type SplitType } from '../types';
import { cheer } from '../lib/cheer';

const MODES: { id: SplitType; label: string }[] = [
  { id: 'equal', label: 'Equal' },
  { id: 'percent', label: '%' },
  { id: 'shares', label: 'Shares' },
  { id: 'itemized', label: 'Items' },
  { id: 'exact', label: '₹' },
];

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

export function ExpenseFormPage() {
  const { groupId, expenseId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation() as ReturnType<typeof useLocation> & { state?: { quick?: string; receipt?: File } | null };
  const { data, derived } = useGroup(groupId);
  const editing = data?.expenses.find((e) => e.id === expenseId);

  const [id] = useState(() => expenseId ?? crypto.randomUUID());
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('general');
  const [date, setDate] = useState(today());
  const [paidBy, setPaidBy] = useState(me);
  const [participants, setParticipants] = useState<string[]>([]);
  const [mode, setMode] = useState<SplitType>('equal');
  const [values, setValues] = useState<Record<string, string>>({});
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [receipt, setReceipt] = useState<{ blob: Blob; preview: string } | null>(null);
  const [receiptText, setReceiptText] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [initialised, setInitialised] = useState(false);
  const camera = useRef<HTMLInputElement>(null);

  const members = data?.members ?? [];
  const name = (uid: string) => firstName(derived?.people.get(uid), me, uid);

  // ── Initialise once group data arrives: edit mode, quick-add text, or a captured receipt ──
  useEffect(() => {
    if (!data || initialised) return;
    setInitialised(true);
    const everyone = data.members.map((m) => m.user_id);
    if (editing) {
      setTitle(editing.title);
      setAmount(paiseToDecimal(editing.amount_paise));
      setCategory(normalizeCategory(editing.category));
      setDate(editing.expense_date);
      setPaidBy(editing.paid_by);
      setParticipants(editing.expense_splits.map((s) => s.user_id));
      const type = editing.expense_splits[0]?.split_type ?? 'equal';
      setMode(type);
      setValues(Object.fromEntries(editing.expense_splits.map((s) => [
        s.user_id,
        type === 'exact' ? paiseToDecimal(s.owed_paise) : String(s.split_value ?? ''),
      ])));
      setItems(editing.receipt_items ?? []);
      return;
    }
    setParticipants(everyone);
    const st = location.state;
    if (st?.quick) {
      const q = parseQuickAdd(st.quick, data.members.map((m) => ({ id: m.user_id, name: m.user.name })), me);
      if (q.amount_paise) setAmount(paiseToDecimal(q.amount_paise));
      if (q.title) setTitle(q.title);
      if (q.payer) setPaidBy(q.payer);
      if (q.participants.length) setParticipants([...new Set([me, q.payer ?? me, ...q.participants])]);
      if (q.unmatched.length) setToast(`Not in this group: ${q.unmatched.join(', ')}`);
    }
    if (st?.receipt) void handleReceipt(st.receipt);
    // Drop the one-shot state so a reload doesn't re-scan or re-parse.
    if (st) navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function handleReceipt(file: File) {
    setScanning(true);
    try {
      const blob = await compressReceipt(file);
      setReceipt({ blob, preview: URL.createObjectURL(blob) });
      const parsed = await parseReceipt(await blobToBase64(blob), blob.type);
      if (parsed.total_amount != null) setAmount(paiseToDecimal(parsePaise(parsed.total_amount) ?? 0));
      const cat = normalizeCategory(parsed.category);
      const auto = receiptTitle({ ...parsed, category: cat });
      if (auto) setTitle((t) => (t && t !== 'Fuel' ? t : auto));
      if (parsed.date) setDate(parsed.date);
      setCategory(cat);
      setReceiptText([parsed.merchant, parsed.location, parsed.raw_text].filter(Boolean).join('\n'));
      const li = parsed.line_items
        .map((i) => ({ name: i.name, quantity: i.quantity, amount_paise: parsePaise(i.amount) ?? 0, claimed_by: [] as string[] }))
        .filter((i) => i.amount_paise > 0);
      setItems(li);
      setToast(
        cat === 'fuel'
          ? `⛽ ${auto || 'Fuel'} — ready to split`
          : li.length
            ? `Read ${li.length} items. Tap “Items” to split by what each person had`
            : 'Receipt scanned',
      );
    } catch (e) {
      setToast(`Couldn't read receipt: ${(e as Error).message}. You can still fill it in.`);
    } finally {
      setScanning(false);
    }
  }

  const total = parsePaise(amount) ?? 0;

  const split = useMemo(() => {
    const vals: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) {
      vals[k] = mode === 'exact' ? parsePaise(v) ?? 0 : Number(v) || 0;
    }
    // Shares start at 1 each until changed (matches what the pie shows).
    if (mode === 'shares') for (const u of participants) if (values[u] === undefined) vals[u] = 1;
    return computeSplits({ type: mode, total, participants, values: vals, items });
  }, [mode, total, participants, values, items]);

  // Fuel needs no description: an empty title saves as "Fuel".
  const finalTitle = title.trim() || (category === 'fuel' ? 'Fuel' : '');
  const people = members.map((m) => ({ id: m.user_id, user: m.user, label: name(m.user_id) }));
  const chosen = people.filter((p) => participants.includes(p.id));
  const switchMode = (m: SplitType) => {
    haptic();
    if (m !== mode) setValues({});
    setMode(m);
  };

  const save = async () => {
    if (!split.ok || !finalTitle || !groupId) return;
    setSaving(true);
    try {
      const receipt_path = receipt ? await uploadReceipt(groupId, id, receipt.blob) : undefined;
      await saveExpense({
        id,
        group_id: groupId,
        paid_by: paidBy,
        amount_paise: total,
        title: finalTitle,
        category,
        expense_date: date,
        splits: split.splits,
        receipt_path,
        receipt_raw_text: receiptText,
        receipt_items: items.length ? items : null,
      });
      haptic(15);
      cheer(editing ? 'edit' : 'expense');
      navigate(`/g/${groupId}`, { replace: true });
    } catch (e) {
      setToast((e as Error).message);
      setSaving(false);
    }
  };

  if (!data) return <Page className="flex items-center justify-center"><Preloader /></Page>;

  const canSave = split.ok && finalTitle.length > 0 && !saving && !scanning;

  return (
    <Page className="pb-safe-8">
      <Navbar
        title={editing ? 'Edit expense' : 'Add expense'}
        left={<NavbarBackLink showText={theme === 'ios'} text="Cancel" onClick={() => navigate(-1)} />}
        right={
          <Link onClick={save} className={canSave ? '' : 'pointer-events-none opacity-40'} aria-label="Save">
            {saving ? <Preloader className="h-5 w-5" /> : theme === 'ios' ? <b>Save</b> : <IconCheck />}
          </Link>
        }
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      />

      {/* Receipt capture */}
      <Block className="flex items-center gap-3">
        {receipt ? (
          <img src={receipt.preview} alt="Receipt" className="h-16 w-12 rounded-lg object-cover" />
        ) : null}
        <Button tonal rounded inline onClick={() => camera.current?.click()} disabled={scanning}>
          <IconCamera size={20} /> <span className="ml-2">{receipt ? 'Retake receipt' : 'Scan receipt'}</span>
        </Button>
        {scanning && <span className="flex items-center gap-2 text-sm opacity-70"><Preloader className="h-4 w-4" /> Reading…</span>}
        <input
          ref={camera}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleReceipt(f);
            e.target.value = '';
          }}
        />
      </Block>

      <List strong inset>
        <ListInput
          label="Description"
          type="text"
          placeholder={category === 'fuel' ? 'Fuel (optional: pump & place)' : 'Dinner at Curlies'}
          value={title}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)}
        />
        <ListInput
          label="Amount (₹)"
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={amount}
          inputClassName="tabular text-2xl font-semibold"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
        />
        <ListInput label="Date" type="date" value={date} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDate(e.target.value)} />
      </List>

      <BlockTitle>Category</BlockTitle>
      <CategoryPicker value={category} onChange={setCategory} />

      <BlockTitle className="!mt-7">Paid by</BlockTitle>
      <PaidByPicker people={people} value={paidBy} onChange={setPaidBy} />

      <BlockTitle className="!mt-7">
        Split between <span className="ml-1 font-normal normal-case opacity-60">{participants.length} of {people.length}</span>
      </BlockTitle>
      <PeoplePicker people={people} selected={participants} onChange={setParticipants} />

      <Block className="chrome !mt-6">
        <Segmented strong rounded={theme === 'material'}>
          {MODES.map((m) => (
            <SegmentedButton key={m.id} active={mode === m.id} onClick={() => switchMode(m.id)}>
              {m.label}
            </SegmentedButton>
          ))}
        </Segmented>
      </Block>

      {mode === 'percent' && <PercentPanel people={chosen} values={values} onChange={setValues} total={total} />}
      {mode === 'shares' && <SharesPanel people={chosen} values={values} onChange={setValues} total={total} />}
      {mode === 'exact' && <ExactPanel people={chosen} values={values} onChange={setValues} total={total} />}
      {mode === 'itemized' && (
        <ItemsPanel
          people={chosen}
          items={items}
          onChange={setItems}
          total={total}
          scanning={scanning}
          onScan={() => camera.current?.click()}
          onUseItemsTotal={(p) => setAmount(paiseToDecimal(p))}
        />
      )}

      {/* Live preview of who owes what */}
      <Block strong inset className="tabular text-[15px]">
        {split.ok ? (
          <ul className="space-y-1">
            {split.splits.map((s) => (
              <li key={s.user_id} className="flex justify-between">
                <span>{name(s.user_id)}</span>
                <span>{formatPaise(s.owed_paise)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-orange-600 dark:text-orange-400">{split.error}</span>
        )}
      </Block>

      <Block>
        <Button large rounded disabled={!canSave} onClick={save}>
          {saving ? 'Saving…' : editing ? 'Save changes' : `Add ${total ? formatPaise(total) : 'expense'}`}
        </Button>
      </Block>

      <Toast opened={!!toast} button={<Button clear small inline onClick={() => setToast(null)}>OK</Button>}>
        <div className="shrink">{toast}</div>
      </Toast>
    </Page>
  );
}
