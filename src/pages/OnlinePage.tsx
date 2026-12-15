import type { Go } from '../App';
import { useNet } from '../multiplayer/NetClient';

export function OnlinePage({ go }: { go: Go }) {
  const net = useNet();
  return (
    <div className="page narrow">
      <h2 className="title">Play Online</h2>
      <div className="card stack">
        <p className="muted" style={{ margin: 0 }}>
          Real-time matches against other players on any device. Server status: <b>{net.status}</b>
          {net.error ? ` — ${net.error}` : ''}
        </p>
        <button className="btn orange block" onClick={() => go({ name: 'quick' })}>Quick Match</button>
        <button className="btn purple block" onClick={() => go({ name: 'room' })}>Create Private Room</button>
        <button className="btn cyan block" onClick={() => go({ name: 'join' })}>Join with Invitation</button>
        <button className="btn ghost block" onClick={() => go({ name: 'home' })}>Back</button>
      </div>
    </div>
  );
}
