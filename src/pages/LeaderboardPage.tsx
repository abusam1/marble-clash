import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { Avatar } from '../components/Avatar';
import { fetchLeaderboard, type LeaderEntry } from '../services/api';
import { onlineEnabled } from '../multiplayer/NetClient';

const PERIODS = [['daily', 'Today'], ['weekly', 'This week'], ['all', 'All time']] as const;

export function LeaderboardPage({ go }: { go: Go }) {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'all'>('weekly');
  const [rows, setRows] = useState<LeaderEntry[] | null>(null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    setRows(null);
    setError(undefined);
    if (!onlineEnabled) return setRows([]);
    fetchLeaderboard(period).then(setRows).catch((e: Error) => setError(e.message));
  }, [period]);

  return (
    <div className="page">
      <h2 className="title">Leaderboard</h2>
      <div className="row center" style={{ marginBottom: 14 }}>
        <div className="seg" role="tablist">
          {PERIODS.map(([id, label]) => (
            <button key={id} role="tab" aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>
          ))}
        </div>
      </div>
      <div className="card">
        {error && <p className="error">{error}</p>}
        {!rows && !error && <p className="muted">Loading…</p>}
        {rows?.length === 0 && <p className="muted">No ranked online matches yet{onlineEnabled ? ' in this period. Play online to get on the board!' : ' (the leaderboard needs the game server).'}</p>}
        {!!rows?.length && (
          <table className="list">
            <thead>
              <tr><th>#</th><th>Player</th><th className="num">Score</th><th className="num">Wins</th><th className="num">Matches</th><th className="num">Rating</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.userId}>
                  <td>{i + 1}</td>
                  <td><span className="row" style={{ flexWrap: 'nowrap' }}><Avatar src={r.avatar} size={28} />{r.name}</span></td>
                  <td className="num">{r.score.toLocaleString()}</td>
                  <td className="num">{r.wins}</td>
                  <td className="num">{r.matches}</td>
                  <td className="num">{r.rating}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Only server-verified online matches count. Games against the computer stay on your device.</p>
      </div>
      <div className="row center" style={{ marginTop: 14 }}>
        <button className="btn ghost" onClick={() => go({ name: 'home' })}>Back</button>
      </div>
    </div>
  );
}
