import { useEffect, useRef, useState } from 'react';
import type { Go } from '../App';
import { RoomLobby } from '../components/RoomLobby';
import { inviteUrl, net, useNet } from '../multiplayer/NetClient';

export function PrivateRoomPage({ go }: { go: Go }) {
  const state = useNet();
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const create = async () => {
    setBusy(true);
    setError(undefined);
    net.clearNotice();
    try {
      await net.connect();
      const r = await net.call<{ ok: boolean; reason?: string }>('room:create');
      if (!r.ok) setError(r.reason === 'rate_limited' ? 'Slow down a little and try again.' : 'Could not create the room.');
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!net.get().room) void create();
  }, []);

  const leave = () => {
    net.emit('room:leave');
    go({ name: 'home' });
  };

  const room = state.room;
  const link = room?.invite ? inviteUrl(room.invite.code) : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      const el = document.getElementById('invite-link') as HTMLInputElement | null;
      el?.select();
      document.execCommand('copy');
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`Play Marble Clash with me! ${link}`)}`;
  const minutes = room?.invite ? Math.max(0, Math.round((room.invite.expiresAt - Date.now()) / 60000)) : 0;

  return (
    <div className="page narrow">
      <h2 className="title">Private Room</h2>
      {error && <p className="error">{error}</p>}
      {state.notice && !room && (
        <div className="notice" style={{ marginBottom: 14 }}>
          <span style={{ flex: 1 }}>{state.notice}</span>
        </div>
      )}
      {!room && (
        <div className="card stack">
          <button className="btn purple block" disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create new invitation'}</button>
          <button className="btn ghost block" onClick={() => go({ name: 'home' })}>Back</button>
        </div>
      )}
      {room?.state === 'waiting' && room.invite && (
        <div className="card stack">
          <p style={{ margin: 0 }}>Send this personal invitation link to a friend. It works once and expires in about <b>{minutes} min</b>.</p>
          <div className="linkbox">
            <input id="invite-link" className="input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Invitation link" />
          </div>
          <div className="row">
            <button className="btn cyan" style={{ flex: 1 }} onClick={copy}>{copied ? 'Copied!' : 'Copy invitation link'}</button>
            <a className="btn green" style={{ flex: 1, textDecoration: 'none' }} href={whatsapp} target="_blank" rel="noopener noreferrer">Share via WhatsApp</a>
          </div>
          {'share' in navigator && (
            <button className="btn ghost block" onClick={() => void navigator.share({ title: 'Marble Clash', text: 'Play Marble Clash with me!', url: link }).catch(() => {})}>
              More sharing options…
            </button>
          )}
        </div>
      )}
      {room && <div style={{ marginTop: 14 }}><RoomLobby room={room} onLeave={leave} /></div>}
    </div>
  );
}
