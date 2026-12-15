import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { marbleImg } from '../components/Avatar';
import { net, useNet } from '../multiplayer/NetClient';
import { fmtTime } from '../hooks/useHud';

export function QuickMatchPage({ go }: { go: Go }) {
  const state = useNet();
  const [since] = useState(Date.now());
  const [now, setNow] = useState(Date.now());
  const [rating, setRating] = useState<number>();
  const [online, setOnline] = useState<number>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let alive = true;
    net
      .connect()
      .then(() => net.call<{ ok: boolean; rating: number; reason?: string }>('queue:join'))
      .then((r) => {
        if (!alive) return;
        if (r.ok) setRating(r.rating);
        else setError('Please wait a moment and try again.');
      })
      .catch((e: Error) => alive && setError(e.message));
    const t = window.setInterval(async () => {
      setNow(Date.now());
      const s = await net.call<{ searching: boolean; online: number }>('queue:status').catch(() => null);
      if (s && alive) setOnline(s.online);
    }, 1000);
    return () => {
      alive = false;
      window.clearInterval(t);
      if (!net.get().room) net.emit('queue:leave');
    };
  }, []);

  const cancel = () => {
    net.emit('queue:leave');
    go({ name: 'home' });
  };

  return (
    <div className="page narrow">
      <h2 className="title">Quick Match</h2>
      <div className="card stack" style={{ textAlign: 'center' }}>
        {error ? (
          <p className="error">{error}</p>
        ) : state.room ? (
          <p>Opponent found! Starting…</p>
        ) : (
          <>
            <div className="searching" aria-hidden>
              {[0, 1, 3, 6].map((c) => <img key={c} src={marbleImg(c)} alt="" />)}
            </div>
            <p style={{ margin: 0, fontSize: 20 }} role="status"><b>Searching for an opponent…</b></p>
            <p className="muted" style={{ margin: 0 }}>
              {fmtTime(now - since)} · your rating {rating ?? '…'} {online ? `· ${online} players online` : ''}
            </p>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>We look for players with a similar rating first, then widen the search.</p>
          </>
        )}
        <button className="btn red block" onClick={cancel}>Cancel</button>
      </div>
    </div>
  );
}
