import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { BlockFooter, BlockTitle, Dialog, DialogButton, List, ListButton, ListInput, ListItem, Navbar, NavbarBackLink, Page, Preloader, Radio, Toggle } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { leaveGroup, rotateInvite, updateGroup } from '../lib/api';
import { formatPaise } from '../lib/money';
import { useTheme } from '../lib/platform';
import { Avatar } from '../components/Avatar';
import { cheer } from '../lib/cheer';

const REMINDER_OPTIONS: { days: 0 | 1 | 3 | 7; label: string }[] = [
  { days: 1, label: 'Daily until settled' },
  { days: 3, label: 'Every 3 days (recommended)' },
  { days: 7, label: 'Weekly' },
  { days: 0, label: 'Off' },
];

export function GroupSettingsPage() {
  const { groupId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const { data, derived, refresh } = useGroup(groupId);
  const [name, setName] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!data || !derived) return <Page className="flex items-center justify-center"><Preloader /></Page>;
  const { group } = data;
  const isAdmin = data.members.some((m) => m.user_id === me && m.role === 'admin');
  const link = `${location.origin}/join/${group.invite_code}`;
  const myNet = derived.net.get(me) ?? 0;

  const share = async () => {
    const text = `Join “${group.name}” on Split to share expenses: ${link}`;
    if (navigator.share) {
      await navigator.share({ title: group.name, text, url: link }).then(() => cheer('invite'), () => {});
    } else {
      await navigator.clipboard.writeText(link);
      setMsg('Invite link copied');
      cheer('invite');
    }
  };

  return (
    <Page className="pb-safe-8">
      <Navbar
        title="Group settings"
        left={<NavbarBackLink showText={theme === 'ios'} text="Back" onClick={() => navigate(`/g/${group.id}`)} />}
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      />

      <List strong inset>
        <ListInput
          label="Group name"
          type="text"
          value={name ?? group.name}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)}
          onBlur={async () => {
            if (name && name.trim() && name !== group.name) {
              await updateGroup(group.id, { name: name.trim() });
              void refresh();
            }
          }}
        />
        <ListItem
          title="Simplify debts"
          after={
            <Toggle
              checked={group.simplify_debts}
              onChange={async () => {
                await updateGroup(group.id, { simplify_debts: !group.simplify_debts });
                void refresh();
              }}
            />
          }
        />
      </List>
      <BlockFooter>Combines debts so the group settles with the fewest payments. Balances stay exactly the same.</BlockFooter>

      <BlockTitle>Settle-up reminders</BlockTitle>
      <List strong inset>
        {REMINDER_OPTIONS.map((o) => (
          <ListItem
            key={o.days}
            label
            title={o.label}
            media={
              <Radio
                component="div"
                checked={(group.reminder_days ?? 3) === o.days}
                onChange={async () => {
                  await updateGroup(group.id, { reminder_days: o.days });
                  void refresh();
                }}
              />
            }
            onClick={async () => {
              await updateGroup(group.id, { reminder_days: o.days });
              void refresh();
            }}
          />
        ))}
      </List>
      <BlockFooter>
        Split sends a friendly push to anyone who owes money, with a one-tap UPI link, so nobody has to chase anyone. Reminders come from Split,
        never from a person, and stop as soon as they’re settled.
      </BlockFooter>

      <BlockTitle>Invite friends</BlockTitle>
      <List strong inset>
        <ListButton onClick={share}>Share invite link (WhatsApp…)</ListButton>
        <ListButton onClick={async () => { await navigator.clipboard.writeText(link); setMsg('Invite link copied'); }}>Copy link</ListButton>
        {isAdmin && (
          <ListButton
            onClick={async () => {
              await rotateInvite(group.id);
              void refresh();
              setMsg('Old invite link disabled; a new one was created');
            }}
          >
            Reset invite link
          </ListButton>
        )}
      </List>
      {msg && <BlockFooter>{msg}</BlockFooter>}

      <BlockTitle>Members</BlockTitle>
      <List strong inset dividers>
        {data.members.map((m) => {
          const n = derived.net.get(m.user_id) ?? 0;
          return (
            <ListItem
              key={m.user_id}
              media={<Avatar user={m.user} size={36} />}
              title={m.user_id === me ? `${m.user.name} (you)` : m.user.name}
              subtitle={m.role === 'admin' ? 'Admin' : m.user.upi_id ? `UPI: ${m.user.upi_id}` : undefined}
              after={
                <span className={`tabular text-sm ${n > 0 ? 'text-emerald-600 dark:text-emerald-400' : n < 0 ? 'text-orange-600 dark:text-orange-400' : 'opacity-50'}`}>
                  {n === 0 ? 'settled' : formatPaise(n, { sign: true })}
                </span>
              }
            />
          );
        })}
      </List>

      <BlockTitle>Data</BlockTitle>
      <List strong inset>
        <ListButton onClick={() => navigate(`/g/${group.id}/import`)}>Import from Splitwise CSV</ListButton>
        <ListButton className="text-red-500" onClick={() => setLeaving(true)}>Leave group</ListButton>
      </List>

      <Dialog
        opened={leaving}
        onBackdropClick={() => setLeaving(false)}
        title="Leave group?"
        content={myNet !== 0 ? `You still have a balance of ${formatPaise(myNet, { sign: true })}. Settle up first so nobody is left out of pocket.` : 'You can rejoin later with an invite link.'}
        buttons={
          <>
            <DialogButton onClick={() => setLeaving(false)}>Cancel</DialogButton>
            <DialogButton
              strong
              disabled={myNet !== 0}
              className="text-red-500"
              onClick={async () => {
                await leaveGroup(group.id, me);
                cheer('leave');
                navigate('/', { replace: true });
              }}
            >
              Leave
            </DialogButton>
          </>
        }
      />
    </Page>
  );
}
