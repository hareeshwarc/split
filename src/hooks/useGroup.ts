import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { loadGroup } from '../lib/api';
import { groupDebts, netBalances } from '../lib/ledger';
import type { Expense, Group, Member, Settlement } from '../types';

export interface GroupData {
  group: Group;
  members: Member[];
  expenses: Expense[];
  settlements: Settlement[];
}

/**
 * Loads a group and keeps it live: any insert/update/delete on its expenses,
 * settlements or members (by anyone) triggers a debounced refetch.
 */
export function useGroup(groupId: string | undefined) {
  const [data, setData] = useState<GroupData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    if (!groupId) return;
    try {
      setData(await loadGroup(groupId));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [groupId]);

  useEffect(() => {
    if (!groupId) return;
    setData(null);
    void refresh();
    const soon = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void refresh(), 250);
    };
    const filter = `group_id=eq.${groupId}`;
    const channel = supabase
      .channel(`group:${groupId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settlements', filter }, soon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_members', filter }, soon)
      .subscribe();
    // Catch up after the app was backgrounded (sockets get suspended on mobile).
    const onVisible = () => document.visibilityState === 'visible' && soon();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, [groupId, refresh]);

  const derived = useMemo(() => {
    if (!data) return null;
    const ids = data.members.map((m) => m.user_id);
    const people = new Map(data.members.map((m) => [m.user_id, m.user]));
    // Include people who left but still appear in the ledger.
    for (const e of data.expenses) for (const s of e.expense_splits) if (!people.has(s.user_id)) ids.push(s.user_id);
    return {
      people,
      net: netBalances([...new Set(ids)], data.expenses, data.settlements),
      debts: groupDebts([...new Set(ids)], data.expenses, data.settlements, data.group.simplify_debts),
    };
  }, [data]);

  return { data, derived, error, refresh };
}
