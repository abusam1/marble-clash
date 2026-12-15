import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { Avatar } from '../components/Avatar';
import { RoomLobby } from '../components/RoomLobby';
import { net, useNet } from '../multiplayer/NetClient';

const REASONS: Record<string, string> = {
  invalid: 'This invitation link is not valid.',
  expired: 'This invitation has expired. Ask your friend for a new link.',
  used: 'This invitation has already been used.',
  own_invite: 'This is your own invitation — send it to a friend.',
};

export function InvitePage({ code, go }: { code: string; go: Go }) {
  const state = useNet();
  const [info, setInfo] = useState<{ inviter: { name: string; avatar: string; rating: number } } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    net
      .connect()
      .then(() => net.call<{ ok: boolean; reason?: string; inviter: { name: string; avatar: string; rating: number } }>('invite:info', { code }))
      .then((r) => (r.ok ? setInfo(r) : setError(REASONS[r.reason ?? 'invalid'] ?? REASONS.invalid)))
      .catch((e: Error) => setError(e.message));
  }, [code]);

  const accept = async () => {
    setBusy(true);
    const r = await net.call<{ ok: boolean; reason?: string }>('invite:accept', { code }).catch(() => ({ ok: false, reason: 'invalid' }));
    setBusy(false);
    if (!r.ok) setError(REASONS[r.reason ?? 'invalid'] ?? 'Could not join the room.');
  };
  const decline = async () => {
    await net.call('invite:decline', { code }).catch(() => {});
    go({ name: 'home' });
  };

  if (state.room && state.room.state !== 'waiting') {
    return (
      <div className="page narrow">
        <h2 className="title">Match Lobby</h2>
        <RoomLobby room={state.room} onLeave={() => { net.emit('room:leave'); go({ name: 'home' }); }} />
      </div>
    );
  }

  return (
    <div className="page narrow">
      <h2 className="title">You're invited!</h2>
      <div className="card stack" style={{ alignItems: 'center', textAlign: 'center' }}>
        {error ? (
          <>
            <p className="error">{error}</p>
            <button className="btn ghost" onClick={() => go({ name: 'home' })}>Main menu</button>
          </>
        ) : !info ? (
          <p className="muted">Checking invitation…</p>
        ) : (
          <>
            <Avatar src={info.inviter.avatar} size={80} />
            <p style={{ margin: 0, fontSize: 20 }}>
              <b>{info.inviter.name}</b> invited you to a Marble Clash match.
            </p>
            <p className="muted" style={{ margin: 0 }}>Rating {info.inviter.rating}</p>
            <div className="row" style={{ width: '100%' }}>
              <button className="btn green" style={{ flex: 1 }} disabled={busy} onClick={accept}>Accept</button>
              <button className="btn red" style={{ flex: 1 }} disabled={busy} onClick={decline}>Decline</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
