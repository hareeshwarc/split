import { useEffect, useRef, useState } from 'react';
import { Block, BlockFooter, BlockTitle, List, ListButton, ListInput, ListItem, Navbar, Page, Radio, Toggle } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { updateProfile } from '../lib/api';
import { detectOS, isStandalone, setThemeChoice, useTheme, useThemeChoice, type ThemeChoice } from '../lib/platform';
import { currentSubscription, disablePush, enablePush, notificationsBlocked, pushSupported, sendTestPush, syncPush } from '../lib/push';
import { decodeQrImage, extractUpiId, isValidUpiId, UPI_HANDLES } from '../lib/upi';
import { Avatar } from '../components/Avatar';
import { cheer, cheersEnabled, setCheersEnabled } from '../lib/cheer';

export function SettingsPage() {
  const { profile, session, refreshProfile, signOut } = useAuth();
  const theme = useTheme();
  const choice = useThemeChoice();
  const [name, setName] = useState('');
  const [upi, setUpi] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [push, setPush] = useState(false);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [upiMsg, setUpiMsg] = useState<string | null>(null);
  const qrInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setName(profile?.name ?? '');
    setUpi(profile?.upi_id ?? '');
  }, [profile]);

  useEffect(() => {
    currentSubscription().then((s) => setPush(!!s)).catch(() => {});
    syncPush();
  }, []);

  const [fun, setFun] = useState(cheersEnabled);

  const upiError = upi.trim() && !isValidUpiId(upi) ? 'Looks like name@bank' : undefined;

  const saveProfile = async (nextUpi = upi) => {
    if (!session) return;
    const cleanUpi = nextUpi.trim().toLowerCase();
    if (cleanUpi && !isValidUpiId(cleanUpi)) return;
    if (name.trim() === (profile?.name ?? '') && cleanUpi === (profile?.upi_id ?? '')) return;
    try {
      await updateProfile(session.user.id, { name: name.trim() || profile?.name || '', upi_id: cleanUpi || null });
      await refreshProfile();
      setUpiMsg(null);
      setSaved(cleanUpi && cleanUpi !== profile?.upi_id ? `Saved. Friends can now pay ${cleanUpi} in one tap.` : 'Saved');
      cheer('profile');
      setTimeout(() => setSaved(null), 2500);
    } catch (e) {
      setUpiMsg(`Couldn’t save: ${(e as Error).message}`);
    }
  };

  const applyUpi = (id: string) => {
    setUpi(id);
    saveProfile(id);
  };

  const onPasteUpi = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const found = extractUpiId(e.clipboardData.getData('text'));
    if (found) {
      e.preventDefault();
      applyUpi(found);
    }
  };

  const scanQr = async (file: File) => {
    setUpiMsg('Reading your QR…');
    try {
      const raw = await decodeQrImage(file);
      const found = raw && extractUpiId(raw);
      if (found) applyUpi(found);
      else setUpiMsg('Couldn’t find a UPI QR in that image. Try a clearer screenshot of your “Receive money” QR.');
    } catch {
      setUpiMsg('Couldn’t read that image. Try a screenshot instead of a photo.');
    }
  };

  const handlePrefix = upi.includes('@') ? upi.slice(0, upi.indexOf('@')) : upi;
  const handleTyped = upi.includes('@') ? upi.slice(upi.indexOf('@') + 1).toLowerCase() : '';
  const handleChips =
    handlePrefix.trim().length >= 2 && !isValidUpiId(upi)
      ? UPI_HANDLES.filter((h) => h.startsWith(handleTyped)).slice(0, 6)
      : [];

  const togglePush = async () => {
    if (pushBusy) return;
    setPushMsg(null);
    setPushBusy(true);
    try {
      if (push) {
        await disablePush();
        setPush(false);
      } else {
        await enablePush();
        setPush(true);
        cheer('push');
        setPushMsg('On. Tap “Send a test notification” to check this device.');
      }
    } catch (e) {
      setPushMsg((e as Error).message);
    } finally {
      setPushBusy(false);
    }
  };

  const testPush = async () => {
    setPushMsg('Sending…');
    try {
      const n = await sendTestPush();
      setPushMsg(
        n > 0
          ? `Sent to ${n} device${n === 1 ? '' : 's'}. It should pop up in a few seconds; if not, check your phone’s Focus / Do Not Disturb.`
          : 'No devices are registered. Turn the switch off and on again.',
      );
    } catch (e) {
      setPushMsg((e as Error).message);
    }
  };

  const themes: { id: ThemeChoice; label: string }[] = [
    { id: 'auto', label: `Automatic (${detectOS() === 'ios' ? 'iOS' : 'Material'})` },
    { id: 'ios', label: 'iOS' },
    { id: 'material', label: 'Material 3' },
  ];

  return (
    <Page className="pb-28">
      <Navbar large transparent title="Settings" bgClassName={theme === 'ios' ? 'ios-blur' : undefined} />

      <List strong inset>
        <ListItem media={<Avatar user={profile} size={48} />} title={profile?.name} subtitle={profile?.email} />
      </List>

      <BlockTitle>Profile</BlockTitle>
      <List strong inset>
        <ListInput label="Display name" type="text" value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} onBlur={() => saveProfile()} />
        <ListInput
          label="UPI ID"
          type="text"
          inputMode="email"
          placeholder="yourname@okhdfcbank"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck="false"
          value={upi}
          error={upiError}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUpi(e.target.value.replace(/\s/g, ''))}
          onPaste={onPasteUpi}
          onBlur={() => saveProfile()}
        />
      </List>
      {handleChips.length > 0 && (
        <div className="chip-row chrome -mt-4 mb-2 flex gap-2 overflow-x-auto px-4">
          {handleChips.map((h) => (
            <button
              key={h}
              className="goa-lagoon shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-[#0b4f59] active:opacity-60 dark:text-white"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyUpi(`${handlePrefix.trim()}@${h}`)}
            >
              {handlePrefix.trim()}@<b>{h}</b>
            </button>
          ))}
        </div>
      )}
      <List strong inset className="!mt-0">
        <ListButton onClick={() => qrInput.current?.click()}>📷 Scan my UPI QR (screenshot or photo)</ListButton>
      </List>
      <input
        ref={qrInput}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) scanQr(f);
          e.target.value = '';
        }}
      />
      <BlockFooter>
        {upiMsg ??
          saved ??
          (profile?.upi_id
            ? 'Friends use your UPI ID to pay you back with one tap in GPay, PhonePe or Paytm.'
            : 'Easiest: in GPay / PhonePe / Paytm open “Receive money”, screenshot your QR, then tap Scan. Or paste a UPI link here.')}
      </BlockFooter>

      <BlockTitle>Notifications</BlockTitle>
      <List strong inset>
        <ListItem
          title="New expenses & payments"
          subtitle={pushBusy ? 'Working…' : undefined}
          after={<Toggle checked={push} onChange={togglePush} disabled={!pushSupported() || pushBusy} />}
        />
        {push && <ListButton onClick={testPush}>Send a test notification</ListButton>}
      </List>
      <BlockFooter>
        {pushMsg ??
          (!pushSupported()
            ? /iPhone|iPad/.test(navigator.userAgent) && !isStandalone()
              ? 'On iPhone, add Split to your Home Screen (Share → Add to Home Screen) to turn on notifications.'
              : 'Notifications are not available in this browser.'
            : notificationsBlocked()
              ? 'Notifications are blocked for this site in your browser settings. Allow them there, then flip the switch.'
              : 'Get a notification when someone else in your groups adds an expense or settles up. Your own actions don’t notify you.')}
      </BlockFooter>

      <BlockTitle>Appearance</BlockTitle>
      <List strong inset>
        {themes.map((t) => (
          <ListItem
            key={t.id}
            label
            title={t.label}
            media={<Radio component="div" checked={choice === t.id} onChange={() => setThemeChoice(t.id)} />}
            onClick={() => setThemeChoice(t.id)}
          />
        ))}
      </List>
      <BlockFooter>Split matches your phone’s design language. Override it here for testing.</BlockFooter>

      <BlockTitle>Fun</BlockTitle>
      <List strong inset>
        <ListItem
          title="Telugu & Kannada cheers"
          subtitle={fun ? 'Keka! · Sakkath!' : 'Off'}
          after={
            <Toggle
              checked={fun}
              onChange={() => {
                setCheersEnabled(!fun);
                setFun(!fun);
                if (!fun) setTimeout(() => cheer('profile'), 50);
              }}
            />
          }
        />
      </List>
      <BlockFooter>A little slang pops up when you add an expense, settle up, create a group and more.</BlockFooter>

      <List strong inset>
        <ListButton className="text-red-500" onClick={signOut}>Sign out</ListButton>
      </List>
      <Block className="text-center text-xs opacity-40">Split · ad-free · no tracking</Block>
    </Page>
  );
}
