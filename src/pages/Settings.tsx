import { useEffect, useState } from 'react';
import { Block, BlockFooter, BlockTitle, List, ListButton, ListInput, ListItem, Navbar, Page, Radio, Toggle } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { updateProfile } from '../lib/api';
import { detectOS, isStandalone, setThemeChoice, useTheme, useThemeChoice, type ThemeChoice } from '../lib/platform';
import { currentSubscription, disablePush, enablePush, pushSupported } from '../lib/push';
import { isValidUpiId } from '../lib/upi';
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

  useEffect(() => {
    setName(profile?.name ?? '');
    setUpi(profile?.upi_id ?? '');
  }, [profile]);

  useEffect(() => {
    currentSubscription().then((s) => setPush(!!s)).catch(() => {});
  }, []);

  const [fun, setFun] = useState(cheersEnabled);

  const upiError = upi.trim() && !isValidUpiId(upi) ? 'Looks like name@bank' : undefined;

  const saveProfile = async () => {
    if (!session || upiError) return;
    if (name.trim() === (profile?.name ?? '') && upi.trim() === (profile?.upi_id ?? '')) return;
    await updateProfile(session.user.id, { name: name.trim() || profile?.name || '', upi_id: upi.trim() || null });
    await refreshProfile();
    setSaved('Saved');
    cheer('profile');
    setTimeout(() => setSaved(null), 1500);
  };

  const togglePush = async () => {
    setPushMsg(null);
    try {
      if (push) {
        await disablePush();
        setPush(false);
      } else {
        await enablePush();
        setPush(true);
        cheer('push');
      }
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
        <ListInput label="Display name" type="text" value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} onBlur={saveProfile} />
        <ListInput
          label="UPI ID"
          type="text"
          placeholder="yourname@okhdfcbank"
          autoCapitalize="off"
          autoCorrect="off"
          value={upi}
          error={upiError}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setUpi(e.target.value)}
          onBlur={saveProfile}
        />
      </List>
      <BlockFooter>{saved ?? 'Friends use your UPI ID to pay you back with one tap in GPay, PhonePe or Paytm.'}</BlockFooter>

      <BlockTitle>Notifications</BlockTitle>
      <List strong inset>
        <ListItem
          title="New expenses & payments"
          after={<Toggle checked={push} onChange={togglePush} disabled={!pushSupported()} />}
        />
      </List>
      <BlockFooter>
        {pushMsg ??
          (!pushSupported()
            ? /iPhone|iPad/.test(navigator.userAgent) && !isStandalone()
              ? 'On iPhone, add Split to your Home Screen (Share → Add to Home Screen) to turn on notifications.'
              : 'Notifications are not available in this browser.'
            : 'Get a notification when someone in your groups adds an expense or settles up.')}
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
