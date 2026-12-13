import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Block, List, Navbar, Page, Searchbar } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { listGroups, searchExpenses } from '../lib/api';
import { useTheme } from '../lib/platform';
import { ExpenseRow } from '../components/ExpenseRow';
import type { Expense } from '../types';

/** Search every group's expenses by title, category and receipt text ("paneer", "Indiranagar"). */
export function SearchPage() {
  const { session } = useAuth();
  const theme = useTheme();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Expense[] | null>(null);
  const [groupNames, setGroupNames] = useState<Map<string, string>>(new Map());

  useEffect(() => {
    listGroups().then((gs) => setGroupNames(new Map(gs.map((g) => [g.id, g.name])))).catch(() => {});
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) return setResults(null);
    const t = setTimeout(() => searchExpenses(q).then(setResults).catch(() => setResults([])), 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <Page className="pb-28">
      <Navbar
        large
        transparent
        title="Search"
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
        subnavbar={
          <Searchbar
            placeholder="Paneer, Indiranagar, Uber…"
            value={q}
            clearButton
            onInput={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
            onClear={() => setQ('')}
          />
        }
      />
      {!results && <Block className="text-center opacity-60">Search titles and the text on every receipt you’ve scanned.</Block>}
      {results && results.length === 0 && <Block className="text-center opacity-60">Nothing found for “{q}”.</Block>}
      {results && results.length > 0 && (
        <List strong inset dividers>
          {results.map((e) => (
            <ExpenseRow
              key={e.id}
              e={e}
              people={new Map()}
              meId={session!.user.id}
              showGroup={`${groupNames.get(e.group_id) ?? 'Group'}${e.receipt_path ? ' · receipt' : ''}`}
              onClick={() => navigate(`/g/${e.group_id}`)}
            />
          ))}
        </List>
      )}
    </Page>
  );
}
