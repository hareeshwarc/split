import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Block, Button, Page, Preloader } from 'konsta/react';
import { useAuth } from '../hooks/useAuth';
import { invitePreview, joinGroup } from '../lib/api';
import { LoginPage } from './Login';
import { cheer } from '../lib/cheer';

/**
 * /join/:code — signed-out users sign in with Google (and come straight back here);
 * signed-in users see the group name and join with one tap.
 */
export function JoinPage() {
  const { code } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<{ group_id: string; name: string; member_count: number } | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!session || !code) return;
    invitePreview(code).then(setPreview).catch((e) => setError(e.message));
  }, [session, code]);

  if (!session) {
    return <LoginPage title="You’re invited" subtitle="Sign in with Google to join your friends’ group on Split." />;
  }

  const join = async () => {
    if (!code) return;
    setBusy(true);
    try {
      const gid = await joinGroup(code);
      cheer('join');
      navigate(`/g/${gid}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <Page className="flex flex-col items-center justify-center px-6 text-center">
      {preview === undefined && !error && <Preloader />}
      {preview === null && <p className="text-lg">This invite link is invalid or has been reset.</p>}
      {preview && (
        <>
          <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-3xl bg-primary/15 text-4xl font-bold text-primary">
            {preview.name[0]?.toUpperCase()}
          </div>
          <h1 className="text-2xl font-bold">{preview.name}</h1>
          <p className="mt-1 opacity-60">{preview.member_count} member{preview.member_count === 1 ? '' : 's'}</p>
          <Block className="mt-8 w-full max-w-sm">
            <Button large rounded disabled={busy} onClick={join}>{busy ? 'Joining…' : 'Join group'}</Button>
          </Block>
        </>
      )}
      {error && <p className="mt-4 text-red-500">{error}</p>}
      <button className="mt-6 text-primary" onClick={() => navigate('/')}>Not now</button>
    </Page>
  );
}
