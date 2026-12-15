import { useState } from 'react';
import type { Difficulty } from '../game/engine';
import { AdSlot } from '../components/AdSlot';
import { Logo } from '../components/Logo';
import { onlineEnabled, useNet } from '../multiplayer/NetClient';
import type { Go } from '../App';

const DIFFS: { id: Difficulty; title: string; text: string; cls: string }[] = [
  { id: 'easy', title: 'Easy', text: 'Relaxed pace, 4 colours. The computer thinks slowly and makes mistakes.', cls: 'green' },
  { id: 'medium', title: 'Medium', text: 'Looks for matches, spots danger and attacks when it can.', cls: 'yellow' },
  { id: 'hard', title: 'Hard', text: 'Plans two moves ahead, hunts five-marble attacks and defends.', cls: 'red' },
];

export function HomePage({ go }: { go: Go }) {
  const [picking, setPicking] = useState(false);
  const net = useNet();
  const offlineNote = !onlineEnabled ? 'Online play needs the game server (not available in this offline demo).' : net.status === 'error' ? net.error : undefined;

  return (
    <div className="page">
      <AdSlot placement="home" />
      <Logo />
      {net.notice && (
        <div className="notice" style={{ maxWidth: 640, margin: '0 auto 14px' }} role="status">
          <span style={{ flex: 1 }}>{net.notice}</span>
        </div>
      )}
      {picking ? (
        <div className="card" style={{ maxWidth: 760, margin: '0 auto' }}>
          <h2 className="title">Choose difficulty</h2>
          <div className="diffs">
            {DIFFS.map((d) => (
              <button key={d.id} className="diff" onClick={() => go({ name: 'ai', difficulty: d.id })}>
                <b>{d.title}</b>
                <span className="muted">{d.text}</span>
                <div style={{ marginTop: 12 }}><span className={`btn small ${d.cls}`}>Play</span></div>
              </button>
            ))}
          </div>
          <div className="row center" style={{ marginTop: 14 }}>
            <button className="btn ghost small" onClick={() => setPicking(false)}>Back</button>
          </div>
        </div>
      ) : (
        <>
          <nav className="menu" aria-label="Game modes">
            <button className="btn green wide" onClick={() => setPicking(true)}>Play vs Computer</button>
            <button className="btn wide" onClick={() => go({ name: 'online' })} disabled={!onlineEnabled}>Play Online</button>
            <button className="btn purple" onClick={() => go({ name: 'room' })} disabled={!onlineEnabled}>Create Private Room</button>
            <button className="btn cyan" onClick={() => go({ name: 'join' })} disabled={!onlineEnabled}>Join with Invitation</button>
            <button className="btn orange" onClick={() => go({ name: 'quick' })} disabled={!onlineEnabled}>Quick Match</button>
            <button className="btn yellow" onClick={() => go({ name: 'practice' })}>Practice Mode</button>
          </nav>
          {offlineNote && <p className="muted" style={{ textAlign: 'center' }}>{offlineNote}</p>}
          <AdSlot placement="menu" />
          <div className="menu-secondary">
            <button className="btn ghost" onClick={() => go({ name: 'settings' })}>Settings</button>
            <button className="btn ghost" onClick={() => go({ name: 'leaderboard' })}>Leaderboard</button>
            <button className="btn ghost" onClick={() => go({ name: 'profile' })}>Player Profile</button>
            <button className="btn ghost" onClick={() => go({ name: 'help' })}>How to play</button>
          </div>
        </>
      )}
    </div>
  );
}
