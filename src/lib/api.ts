import { supabase } from './supabase';
import { notifyGroup } from './push';
import type { Expense, ExpenseSplit, Group, Member, ParsedReceipt, ReceiptItem, Settlement, User } from '../types';

const must = <T,>({ data, error }: { data: T | null; error: unknown }): T => {
  if (error) throw error instanceof Error ? error : new Error((error as { message?: string }).message ?? 'Request failed');
  return data as T;
};

export const EXPENSE_SELECT = '*, expense_splits(user_id, owed_paise, split_type, split_value)';

export async function getProfile(id: string): Promise<User | null> {
  return must(await supabase.from('users').select('*').eq('id', id).maybeSingle());
}

export async function updateProfile(id: string, patch: Partial<Pick<User, 'name' | 'upi_id'>>) {
  must(await supabase.from('users').update(patch).eq('id', id).select().single());
}

export async function listGroups(): Promise<(Group & { net_paise: number })[]> {
  const [groups, balances] = await Promise.all([
    supabase.from('groups').select('*').order('created_at', { ascending: false }),
    supabase.rpc('my_group_balances'),
  ]);
  const net = new Map<string, number>((must(balances) as { group_id: string; net_paise: number }[]).map((b) => [b.group_id, Number(b.net_paise)]));
  return (must(groups) as Group[]).map((g) => ({ ...g, net_paise: net.get(g.id) ?? 0 }));
}

export async function createGroup(name: string): Promise<Group> {
  return must(await supabase.rpc('create_group', { p_name: name })) as Group;
}

export async function loadGroup(groupId: string) {
  const [group, members, expenses, settlements] = await Promise.all([
    supabase.from('groups').select('*').eq('id', groupId).single(),
    supabase.from('group_members').select('*, user:users(*)').eq('group_id', groupId).order('joined_at'),
    supabase.from('expenses').select(EXPENSE_SELECT).eq('group_id', groupId)
      .order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
    supabase.from('settlements').select('*').eq('group_id', groupId).order('created_at', { ascending: false }),
  ]);
  return {
    group: must(group) as Group,
    members: must(members) as Member[],
    expenses: (must(expenses) as Expense[]).map(normaliseExpense),
    settlements: (must(settlements) as Settlement[]).map((s) => ({ ...s, amount_paise: Number(s.amount_paise) })),
  };
}

// PostgREST returns bigint as number (or string for huge values); normalise to number.
function normaliseExpense(e: Expense): Expense {
  return {
    ...e,
    amount_paise: Number(e.amount_paise),
    expense_splits: e.expense_splits.map((s) => ({ ...s, owed_paise: Number(s.owed_paise) })),
  };
}

export async function updateGroup(groupId: string, patch: Partial<Pick<Group, 'name' | 'simplify_debts' | 'reminder_days'>>) {
  must(await supabase.from('groups').update(patch).eq('id', groupId).select().single());
}

/** Ask Split to nudge everyone in the group who owes money (sent from Split, not from you). */
export async function remindGroup(groupId: string): Promise<{ sent: number; cooldown_minutes?: number }> {
  const { data, error } = await supabase.functions.invoke('remind', { body: { group_id: groupId } });
  if (error) throw new Error('Couldn’t send reminders right now. Try again in a bit.');
  return data as { sent: number; cooldown_minutes?: number };
}

export async function rotateInvite(groupId: string): Promise<string> {
  return must(await supabase.rpc('rotate_invite_code', { p_group_id: groupId })) as string;
}

export async function leaveGroup(groupId: string, userId: string) {
  must(await supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId).select());
}

export async function invitePreview(code: string) {
  const rows = must(await supabase.rpc('invite_preview', { p_invite_code: code })) as { group_id: string; name: string; member_count: number }[];
  return rows[0] ?? null;
}

export async function joinGroup(code: string): Promise<string> {
  return must(await supabase.rpc('join_group', { p_invite_code: code })) as string;
}

export interface SaveExpenseInput {
  id: string;
  group_id: string;
  paid_by: string;
  amount_paise: number;
  title: string;
  category: string;
  expense_date: string;
  splits: ExpenseSplit[];
  receipt_path?: string | null;
  receipt_raw_text?: string | null;
  receipt_items?: ReceiptItem[] | null;
}

export async function saveExpense(e: SaveExpenseInput, opts: { notify?: boolean } = { notify: true }) {
  const id = must(
    await supabase.rpc('save_expense', {
      p_id: e.id,
      p_group_id: e.group_id,
      p_paid_by: e.paid_by,
      p_amount_paise: e.amount_paise,
      p_title: e.title,
      p_category: e.category,
      p_expense_date: e.expense_date,
      p_splits: e.splits,
      p_receipt_path: e.receipt_path ?? null,
      p_receipt_raw_text: e.receipt_raw_text ?? null,
      p_receipt_items: e.receipt_items ?? null,
    }),
  ) as string;
  if (opts.notify) notifyGroup('expense', id);
  return id;
}

export async function deleteExpense(e: Pick<Expense, 'id' | 'receipt_path'>) {
  must(await supabase.from('expenses').delete().eq('id', e.id).select());
  if (e.receipt_path) await supabase.storage.from('receipts').remove([e.receipt_path]);
}

export async function recordSettlement(s: { group_id: string; from_user: string; to_user: string; amount_paise: number; method: Settlement['method'] }, userId: string, notify = true) {
  const row = must(await supabase.from('settlements').insert({ ...s, created_by: userId }).select().single()) as Settlement;
  if (notify) notifyGroup('settlement', row.id);
  return row;
}

export async function deleteSettlement(id: string) {
  must(await supabase.from('settlements').delete().eq('id', id).select());
}

export async function uploadReceipt(groupId: string, expenseId: string, blob: Blob): Promise<string> {
  const ext = blob.type === 'image/jpeg' ? 'jpg' : 'webp';
  const path = `${groupId}/${expenseId}.${ext}`;
  const { error } = await supabase.storage.from('receipts').upload(path, blob, { contentType: blob.type, upsert: true, cacheControl: '31536000' });
  if (error) throw error;
  return path;
}

const signedCache = new Map<string, { url: string; exp: number }>();
export async function signedReceiptUrl(path: string): Promise<string> {
  const hit = signedCache.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from('receipts').createSignedUrl(path, 3600);
  if (error || !data) throw error ?? new Error('Could not load receipt');
  signedCache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

export async function parseReceipt(imageBase64: string, mime: string): Promise<ParsedReceipt> {
  const { data, error } = await supabase.functions.invoke('parse-receipt', { body: { image_base64: imageBase64, mime_type: mime } });
  if (error) throw error;
  return data as ParsedReceipt;
}

export async function searchExpenses(q: string, groupId?: string): Promise<Expense[]> {
  const rows = must(await supabase.rpc('search_expenses', { p_query: q, p_group_id: groupId ?? null })) as Omit<Expense, 'expense_splits'>[];
  return rows.map((r) => ({ ...r, amount_paise: Number(r.amount_paise), expense_splits: [] }));
}
