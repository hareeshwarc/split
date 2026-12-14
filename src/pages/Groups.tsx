import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Block, BlockTitle, Dialog, DialogButton, Fab, List, ListInput, ListItem, Page, Preloader } from 'konsta/react';
import { BeachScene, BeachVignette, GroupTile, SunsetDecor } from '../components/Beach';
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
      <BeachScene height={230} header>
        <div className="flex items-start justify-between px-5 pt-safe-4">
          <div>
            <p className="goa-display text-[13px] font-semibold uppercase tracking-wider text-[#0b4f59]/70 dark:text-white/60">Susegad</p>
            <h1 className="goa-display text-[34px] font-bold leading-tight text-[#0b4f59] dark:text-white">Groups</h1>
          </div>
          {theme === 'ios' && (
            <button
              className="mt-2 flex h-10 w-10 items-center justify-center rounded-full bg-white/70 text-[#0e7f8e] shadow-sm backdrop-blur active:opacity-60 dark:bg-white/15 dark:text-white"
              onClick={() => setCreating(true)}
              aria-label="New group"
            >
              <IconPlus />
            </button>
          )}
        </div>
      </BeachScene>

      {groups && groups.length > 0 && (
        <div className="goa-sunset relative z-10 mx-4 -mt-12 rounded-3xl px-5 py-4">
          <div className="text-sm font-medium text-white/85">Overall</div>
          <div className="goa-display tabular text-[26px] font-bold leading-tight">
            {total === 0 ? 'All settled up 🌅' : total > 0 ? `You are owed ${formatPaise(total)}` : `You owe ${formatPaise(-total)}`}
          </div>
          <div className="mt-0.5 text-sm text-white/85">
            across {groups.length} group{groups.length === 1 ? '' : 's'}
          </div>
          <SunsetDecor />
        </div>
      )}

      {error && <Block className="text-red-500">{error}</Block>}
      {!groups && !error && <Block className="flex justify-center"><Preloader /></Block>}

      {groups && groups.length === 0 && (
        <Block className="text-center">
          <BeachVignette size={180} />
          <p className="goa-display mt-4 text-xl font-semibold">No groups yet</p>
          <p className="mx-auto mt-1 max-w-xs opacity-70">
            Start one for your next Goa trip, your flat or the dinner gang, then share the invite link on WhatsApp.
          </p>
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
                media={<GroupTile seed={g.id} size={42} />}
                title={<span className="font-semibold">{g.name}</span>}
                after={
                  g.net_paise === 0 ? (
                    <span className="text-sm opacity-50">settled 🌴</span>
                  ) : (
                    <span className={`tabular text-right text-xs leading-tight ${g.net_paise > 0 ? 'text-[#0e7f8e] dark:text-[#5fd3dd]' : 'text-[#e4572e] dark:text-[#ff8a5b]'}`}>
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
