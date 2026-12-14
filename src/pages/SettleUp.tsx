import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Block, BlockTitle, Button, Dialog, DialogButton, List, ListItem, Navbar, NavbarBackLink, Page, Preloader } from 'konsta/react';
import { BeachVignette } from '../components/Beach';
import { useAuth } from '../hooks/useAuth';
import { useGroup } from '../hooks/useGroup';
import { recordSettlement, remindGroup } from '../lib/api';
import { formatPaise } from '../lib/money';
import { haptic, useTheme } from '../lib/platform';
import { upiLink } from '../lib/upi';
import { Avatar, firstName } from '../components/Avatar';
import type { Settlement, Transfer } from '../types';
import { cheer } from '../lib/cheer';

export function SettleUpPage() {
  const { groupId } = useParams();
  const { session } = useAuth();
  const me = session!.user.id;
  const theme = useTheme();
  const navigate = useNavigate();
  const { data, derived } = useGroup(groupId);
  const [confirm, setConfirm] = useState<{ t: Transfer; method: Settlement['method'] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [nudge, setNudge] = useState<string | null>(null);

  if (!data || !derived) return <Page className="flex items-center justify-center"><Preloader /></Page>;
  const { people, debts } = derived;
  const name = (id: string) => firstName(people.get(id), me, id);
  const mine = debts.filter((d) => d.from === me || d.to === me);
  const others = debts.filter((d) => d.from !== me && d.to !== me);

  const payViaUpi = (t: Transfer) => {
    const to = people.get(t.to);
    if (!to?.upi_id) return;
    haptic();
    // Hand off to GPay / PhonePe / Paytm. When the user comes back, ask whether it went through.
    window.location.href = upiLink({ upiId: to.upi_id, name: to.name, amountPaise: t.amount, note: `Split · ${data.group.name}` });
    setTimeout(() => setConfirm({ t, method: 'upi' }), 800);
  };

  const markSettled = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await recordSettlement(
        { group_id: data.group.id, from_user: confirm.t.from, to_user: confirm.t.to, amount_paise: confirm.t.amount, method: confirm.method },
        me,
      );
      haptic(20);
      cheer('settle');
      setConfirm(null);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remindAll = async () => {
    haptic();
    setNudge('Sending…');
    try {
      const r = await remindGroup(data.group.id);
      setNudge(
        r.cooldown_minutes
          ? `Someone already sent reminders recently. You can send again in ${Math.ceil(r.cooldown_minutes / 60)} h.`
          : r.sent
            ? `Split nudged ${r.sent} ${r.sent === 1 ? 'person' : 'people'} with a UPI link. The message comes from Split, not you. 🌴`
            : 'Nobody who owes has notifications on yet. Share the group link and ask them to turn notifications on in Settings.',
      );
      if (r.sent) cheer('invite');
    } catch (e) {
      setNudge((e as Error).message);
    }
  };

  const Row = ({ t }: { t: Transfer }) => {
    const iOwe = t.from === me;
    const creditor = people.get(t.to);
    return (
      <ListItem
        media={<Avatar user={people.get(iOwe ? t.to : t.from)} size={40} />}
        title={iOwe ? `You owe ${name(t.to)}` : t.to === me ? `${name(t.from)} owes you` : `${name(t.from)} owes ${name(t.to)}`}
        after={<b className="tabular">{formatPaise(t.amount)}</b>}
        footer={
          <div className="mt-2 flex flex-wrap gap-2">
            {iOwe && creditor?.upi_id && (
              <Button inline small rounded onClick={() => payViaUpi(t)}>Pay with UPI</Button>
            )}
            <Button inline small rounded tonal onClick={() => setConfirm({ t, method: 'cash' })}>
              {iOwe ? 'Paid in cash' : 'Mark as received'}
            </Button>
            {iOwe && !creditor?.upi_id && <span className="self-center text-xs opacity-60">{name(t.to)} hasn’t added a UPI ID</span>}
          </div>
        }
      />
    );
  };

  return (
    <Page>
      <Navbar
        title="Settle up"
        left={<NavbarBackLink showText={theme === 'ios'} text="Back" onClick={() => navigate(-1)} />}
        bgClassName={theme === 'ios' ? 'ios-blur' : undefined}
      />
      {!people.get(me)?.upi_id && debts.some((d) => d.to === me) && (
        <button
          className="goa-sunset mx-4 mt-4 block w-[calc(100%-2rem)] rounded-2xl px-4 py-3 text-left active:opacity-80"
          onClick={() => navigate('/settings')}
        >
          <span className="relative z-10 block font-semibold">Get paid back in one tap 💸</span>
          <span className="relative z-10 block text-sm text-white/90">
            Add your UPI ID so friends see a “Pay with UPI” button. Takes 10 seconds with a QR screenshot →
          </span>
        </button>
      )}
      {debts.length === 0 && (
        <Block className="text-center">
          <BeachVignette size={180} variant="hammock" />
          <p className="goa-display mt-4 text-xl font-semibold">Everyone is settled up</p>
          <p className="mt-1 opacity-70">Nothing to do but relax in the hammock. 🌴</p>
        </Block>
      )}
      {data.group.simplify_debts && debts.length > 0 && (
        <Block className="text-sm opacity-60">Debts are simplified to the fewest payments. Turn this off in group settings.</Block>
      )}
      {mine.length > 0 && (
        <>
          <BlockTitle>You</BlockTitle>
          <List strong inset dividers>{mine.map((t) => <Row key={t.from + t.to} t={t} />)}</List>
        </>
      )}
      {others.length > 0 && (
        <>
          <BlockTitle>Others in the group</BlockTitle>
          <List strong inset dividers>{others.map((t) => <Row key={t.from + t.to} t={t} />)}</List>
        </>
      )}

      {debts.some((d) => d.from !== me) && (
        <Block className="text-center">
          <Button rounded tonal onClick={remindAll} className="mx-auto !w-auto px-5">
            🔔 Remind everyone who owes
          </Button>
          <p className="mt-2 text-sm opacity-70">
            {nudge ??
              (data.group.reminder_days
                ? `Split also reminds automatically every ${data.group.reminder_days === 1 ? 'day' : `${data.group.reminder_days} days`}. Change it in group settings.`
                : 'Automatic reminders are off for this group. Turn them on in group settings.')}
          </p>
        </Block>
      )}

      <Dialog
        opened={!!confirm}
        onBackdropClick={() => setConfirm(null)}
        title={confirm?.method === 'upi' ? 'Did the payment go through?' : 'Record this payment?'}
        content={confirm && `${name(confirm.t.from)} paid ${name(confirm.t.to)} ${formatPaise(confirm.t.amount)}`}
        buttons={
          <>
            <DialogButton onClick={() => setConfirm(null)}>{confirm?.method === 'upi' ? 'Not yet' : 'Cancel'}</DialogButton>
            <DialogButton strong disabled={busy} onClick={markSettled}>Mark as settled</DialogButton>
          </>
        }
      />
    </Page>
  );
}
