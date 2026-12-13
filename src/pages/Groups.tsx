import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Block, BlockTitle, Dialog, DialogButton, Fab, Link, List, ListInput, ListItem, Navbar, Page, Preloader } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { createGroup, listGroups } from '../lib/api';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/platform';
import { IconPlus } from '../components/Icons';
import type { Group } from '../types';

export function GroupsPage() {
  const { session } = useAuth();
  const theme = useTheme();
  const navigate = useNavigate();
  const [groups, setGroups] = useState<(Group & { net_paise: number })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listGroups().then(setGroups).catch((e) => setError(e.message));
  }, []);

  const total = groups?.reduce((a, g) => a + g.net_paise, 0) ?? 0;

  const create = async () => {
    if (!name.trim() || !session) return;
    setBusy(true);
    try {
      const g = await createGroup(name.trim());
      setCreating(false);
      setName('');
      navigate(`/g/${g.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page className="pb-28">
      <Navbar
        large
        transparent
        centerTitle={theme === 'ios'}
        title="Groups"
        right={theme === 'ios' ? <Link onClick={() => setCreating(true)} aria-label="New group"><IconPlus /></Link> : undefined}
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      />

      {groups && groups.length > 0 && (
        <Block strong inset className="text-center">
          <div className="text-sm opacity-60">Overall</div>
          <div className={`tabular text-2xl font-semibold ${total > 0 ? 'text-emerald-600 dark:text-emerald-400' : total < 0 ? 'text-orange-600 dark:text-orange-400' : ''}`}>
            {total === 0 ? 'All settled up' : total > 0 ? `You are owed ${formatPaise(total)}` : `You owe ${formatPaise(-total)}`}
          </div>
        </Block>
      )}

      {error && <Block className="text-red-500">{error}</Block>}
      {!groups && !error && <Block className="flex justify-center"><Preloader /></Block>}

      {groups && groups.length === 0 && (
        <Block className="text-center opacity-70">
          <p className="text-lg">No groups yet</p>
          <p className="mt-1">Create one for your flat, trip or dinner club, then share the invite link on WhatsApp.</p>
        </Block>
      )}

      {groups && groups.length > 0 && (
        <>
          <BlockTitle>Your groups</BlockTitle>
          <List strong inset dividers>
            {groups.map((g) => (
              <ListItem
                key={g.id}
                link
                onClick={() => navigate(`/g/${g.id}`)}
                media={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-lg font-semibold text-primary">{g.name[0]?.toUpperCase()}</span>}
                title={g.name}
                after={
                  g.net_paise === 0 ? (
                    <span className="text-sm opacity-50">settled</span>
                  ) : (
                    <span className={`tabular text-right text-xs leading-tight ${g.net_paise > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-orange-600 dark:text-orange-400'}`}>
                      {g.net_paise > 0 ? 'you are owed' : 'you owe'}
                      <br />
                      <b className="text-sm">{formatPaise(Math.abs(g.net_paise))}</b>
                    </span>
                  )
                }
              />
            ))}
          </List>
        </>
      )}

      {theme === 'material' && (
        <Fab className="fixed right-safe-4 bottom-safe-24 z-20" icon={<IconPlus />} text="New group" onClick={() => setCreating(true)} />
      )}

      <Dialog
        opened={creating}
        onBackdropClick={() => setCreating(false)}
        title="New group"
        content={
          <List nested className="-mx-4 mt-2">
            <ListInput
              type="text"
              placeholder="Goa trip, Flat 302…"
              value={name}
              autoFocus
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && create()}
            />
          </List>
        }
        buttons={
          <>
            <DialogButton onClick={() => setCreating(false)}>Cancel</DialogButton>
            <DialogButton strong disabled={busy || !name.trim()} onClick={create}>Create</DialogButton>
          </>
        }
      />
    </Page>
  );
}
