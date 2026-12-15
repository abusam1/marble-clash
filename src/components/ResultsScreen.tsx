import { ACHIEVEMENT_INFO } from '../services/achievements';
import type { BoardStats } from '../game/engine';
import { fmtTime } from '../hooks/useHud';
import { AdSlot } from './AdSlot';

export interface ResultsData {
  me: number;
  winner: number | null;
  names: string[];
  scores: number[];
  stats: BoardStats[];
  durationMs: number;
  ratings?: number[];
  oldRating?: number;
  achievements?: string[];
  reason?: string;
  practice?: boolean;
}

export function ResultsScreen({ data, onRematch, onMenu, rematchLabel }: { data: ResultsData; onRematch: () => void; onMenu: () => void; rematchLabel?: string }) {
  const { me, winner, names, scores, stats } = data;
  const won = winner === me;
  const title = data.practice ? 'Game Over' : winner === null ? 'Draw' : won ? 'Victory!' : 'Defeat';
  const delta = data.ratings && data.oldRating !== undefined ? data.ratings[me] - data.oldRating : undefined;
  const rows: [string, (i: number) => string | number][] = [
    ['Final score', (i) => scores[i].toLocaleString()],
    ['Matches', (i) => stats[i].matches],
    ['Best line', (i) => stats[i].bestRun || '-'],
    ['Best chain', (i) => (stats[i].maxChain ? `×${stats[i].maxChain}` : '-')],
    ['Attacks sent', (i) => stats[i].attacksSent],
  ];
  const cols = data.practice ? [0] : [me, 1 - me];
  return (
    <div className="overlay">
      <div className="card results pop-in">
        <h2 className={won || data.practice ? 'win' : 'lose'}>{title}</h2>
        {!data.practice && winner !== null && (
          <p className="row center" style={{ marginTop: -6 }}>
            <span>Winner: <b>{names[winner]}</b></span>
            <span className="muted">·</span>
            <span>Loser: <b>{names[1 - winner]}</b></span>
          </p>
        )}
        {data.reason && <p className="muted" style={{ textAlign: 'center' }}>{data.reason}</p>}
        <table className="list">
          <thead>
            <tr>
              <th />
              {cols.map((i) => <th key={i} className="num">{names[i]}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label}>
                <td>{label}</td>
                {cols.map((i) => <td key={i} className="num">{f(i)}</td>)}
              </tr>
            ))}
            <tr>
              <td>Match duration</td>
              <td className="num" colSpan={cols.length}>{fmtTime(data.durationMs)}</td>
            </tr>
            {delta !== undefined && (
              <tr>
                <td>Rating</td>
                <td className="num" colSpan={cols.length}>
                  {data.ratings![me]} ({delta >= 0 ? '+' : ''}{delta})
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {!!data.achievements?.length && (
          <div className="notice" style={{ marginTop: 12 }}>
            🏆 Unlocked: {data.achievements.map((a) => ACHIEVEMENT_INFO[a]?.name ?? a).join(', ')}
          </div>
        )}
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn green" style={{ flex: 1 }} onClick={onRematch}>{rematchLabel ?? 'Rematch'}</button>
          <button className="btn gray" style={{ flex: 1 }} onClick={onMenu}>Main menu</button>
        </div>
        <AdSlot placement="results" />
      </div>
    </div>
  );
}
