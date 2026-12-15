import { net, type RoomView } from '../multiplayer/NetClient';
import { Avatar } from './Avatar';

/** Match lobby: both players must click READY; the server starts the match. */
export function RoomLobby({ room, onLeave }: { room: RoomView; onLeave: () => void }) {
  const me = room.players[room.you];
  const slot = (i: number) => {
    const p = room.players[i];
    if (!p) return <div className="player-slot muted">Waiting for opponent…</div>;
    return (
      <div className="player-slot">
        <Avatar src={p.avatar} size={64} />
        <b>{p.name}{i === room.you ? ' (you)' : ''}</b>
        <span className="muted">Rating {p.rating}{p.guest ? ' · guest' : ''}</span>
        <span className={`ready-badge ${p.ready ? 'on' : ''}`}>{!p.connected ? 'RECONNECTING…' : p.ready ? 'READY' : 'NOT READY'}</span>
      </div>
    );
  };
  return (
    <div className="card stack">
      <div className="players">
        {slot(0)}
        <div className="vs">VS</div>
        {slot(1)}
      </div>
      {room.state === 'lobby' && (
        <button className={`btn block ${me?.ready ? 'gray' : 'green'}`} onClick={() => void net.call('room:ready', { ready: !me?.ready })}>
          {me?.ready ? 'Cancel ready' : 'Ready'}
        </button>
      )}
      {room.state === 'lobby' && <p className="muted" style={{ margin: 0, textAlign: 'center' }}>The match starts when both players are ready.</p>}
      <button className="btn ghost block" onClick={onLeave}>Leave room</button>
    </div>
  );
}
