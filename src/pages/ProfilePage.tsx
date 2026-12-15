import { useEffect, useState } from 'react';
import type { Go } from '../App';
import { Avatar } from '../components/Avatar';
import { fmtTime } from '../hooks/useHud';
import { net, onlineEnabled } from '../multiplayer/NetClient';
import { accountStore, useAccount } from '../services/account';
import { ACHIEVEMENT_INFO } from '../services/achievements';
import { loadLocalGames } from '../services/localStats';
import { settings } from '../services/settings';
import { accountsEnabled, loadAccountStats, signIn, signOut, signUp, updateProfile, uploadAvatar } from '../services/supabase';

interface Summary {
  wins: number;
  losses: number;
  totalMatches: number;
  totalScore: number;
  rating: number;
  achievements: { id: string; unlockedAt: number }[];
  history: { at: number; opponent: string; score: number; opponentScore: number; won: boolean | null; mode: string }[];
}

const validName = (n: string) => /^[\p{L}\p{N}_\- ]{2,20}$/u.test(n.trim());

function AuthForm() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(undefined);
    if (mode === 'up' && !validName(username)) return setMsg('Username: 2–20 letters, numbers, spaces, - or _.');
    if (password.length < 8) return setMsg('Password must have at least 8 characters.');
    setBusy(true);
    try {
      if (mode === 'up') {
        await signUp(email, password, username.trim());
        setMsg('Check your email to confirm your account, then sign in.');
      } else {
        await signIn(email, password);
        await accountStore.refresh();
        net.reauth();
      }
    } catch (err) {
      setMsg((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <form className="stack" onSubmit={submit}>
      <div className="seg" role="tablist">
        <button type="button" aria-pressed={mode === 'in'} onClick={() => setMode('in')}>Sign in</button>
        <button type="button" aria-pressed={mode === 'up'} onClick={() => setMode('up')}>Register</button>
      </div>
      {mode === 'up' && (
        <div className="field">
          <label htmlFor="u">Username</label>
          <input id="u" className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} autoComplete="username" />
        </div>
      )}
      <div className="field">
        <label htmlFor="e">Email</label>
        <input id="e" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </div>
      <div className="field">
        <label htmlFor="p">Password</label>
        <input id="p" className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
      </div>
      {msg && <p className="muted" style={{ margin: 0 }}>{msg}</p>}
      <button className="btn green block" disabled={busy}>{mode === 'up' ? 'Create account' : 'Sign in'}</button>
    </form>
  );
}

export function ProfilePage({ go }: { go: Go }) {
  const acc = useAccount();
  const [name, setName] = useState(acc.name);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [msg, setMsg] = useState<string>();
  const local = loadLocalGames();

  useEffect(() => setName(acc.name), [acc.name]);
  useEffect(() => {
    if (acc.userId) void loadAccountStats(acc.userId).then(setSummary);
    else if (onlineEnabled)
      void net.connect().then(() => net.call<{ ok: boolean; summary: Summary }>('profile:summary')).then((r) => r.ok && setSummary(r.summary)).catch(() => {});
  }, [acc.userId]);

  const saveName = async () => {
    if (!validName(name)) return setMsg('Name: 2–20 letters, numbers, spaces, - or _.');
    try {
      if (acc.userId) {
        await updateProfile(acc.userId, { username: name.trim() });
        await accountStore.refresh();
      } else settings.set({ name: name.trim() });
      net.reauth();
      setMsg('Saved.');
    } catch (e) {
      setMsg((e as Error).message.includes('duplicate') ? 'That username is taken.' : (e as Error).message);
    }
  };

  const setAvatar = async (avatar: string) => {
    if (acc.userId) {
      await updateProfile(acc.userId, { avatar_url: avatar }).catch((e: Error) => setMsg(e.message));
      await accountStore.refresh();
    } else settings.set({ avatar });
    net.reauth();
  };

  const upload = async (f?: File) => {
    if (!f || !acc.userId) return;
    try {
      await setAvatar(await uploadAvatar(acc.userId, f));
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const achieved = new Map(summary?.achievements.map((a) => [a.id, a.unlockedAt]));

  return (
    <div className="page">
      <h2 className="title">Player Profile</h2>
      <div className="card stack">
        <div className="row">
          <Avatar src={acc.avatar} size={72} />
          <div className="stack" style={{ flex: 1, minWidth: 220, gap: 8 }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input className="input" aria-label="Player name" value={name} placeholder="Choose a username" maxLength={20} onChange={(e) => setName(e.target.value)} />
              <button className="btn small green" onClick={saveName}>Save</button>
            </div>
            <span className="muted">{acc.userId ? `Signed in as ${acc.email}` : 'Playing as a guest'}</span>
          </div>
        </div>
        <div className="avatars" role="group" aria-label="Choose an avatar">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <button key={i} aria-pressed={acc.avatar === `marble:${i}`} aria-label={`Marble avatar ${i + 1}`} onClick={() => void setAvatar(`marble:${i}`)}>
              <Avatar src={`marble:${i}`} size={40} />
            </button>
          ))}
          {acc.userId && (
            <label className="btn ghost small" style={{ cursor: 'pointer' }}>
              Upload…
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => void upload(e.target.files?.[0])} />
            </label>
          )}
        </div>
        {msg && <p className="muted" style={{ margin: 0 }}>{msg}</p>}
        {acc.userId && (
          <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={async () => { await signOut(); await accountStore.refresh(); net.reauth(); }}>
            Sign out
          </button>
        )}
      </div>

      {!acc.userId && (
        <div className="card">
          <h3>Account</h3>
          {accountsEnabled ? (
            <>
              <p className="muted" style={{ marginTop: 0 }}>Register to keep your rating, statistics and achievements across devices.</p>
              <AuthForm />
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Accounts are not enabled on this server yet. Guest progress is kept for this session.</p>
          )}
        </div>
      )}

      <div className="card">
        <h3>Online statistics</h3>
        <div className="stats-grid">
          <div className="stat"><b>{summary?.wins ?? 0}</b><span>Wins</span></div>
          <div className="stat"><b>{summary?.losses ?? 0}</b><span>Losses</span></div>
          <div className="stat"><b>{summary?.totalMatches ?? 0}</b><span>Matches</span></div>
          <div className="stat"><b>{(summary?.totalScore ?? 0).toLocaleString()}</b><span>Total score</span></div>
          <div className="stat"><b>{summary?.rating ?? 1000}</b><span>Rating</span></div>
        </div>
      </div>

      <div className="card">
        <h3>Achievements</h3>
        <div className="achievements">
          {Object.entries(ACHIEVEMENT_INFO).map(([id, a]) => (
            <div key={id} className={`ach ${achieved.has(id) ? 'on' : ''}`}>
              <div style={{ fontSize: 24 }}>{a.icon}</div>
              <b>{a.name}</b>
              <div className="muted" style={{ fontSize: 13 }}>{a.description}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Match history</h3>
        {!summary?.history.length && <p className="muted">No online matches yet.</p>}
        {!!summary?.history.length && (
          <table className="list">
            <thead><tr><th>Date</th><th>Opponent</th><th>Result</th><th className="num">Score</th></tr></thead>
            <tbody>
              {summary.history.map((h, i) => (
                <tr key={i}>
                  <td>{new Date(h.at).toLocaleString()}</td>
                  <td>{h.opponent}</td>
                  <td>{h.won === null ? 'Draw' : h.won ? 'Win' : 'Loss'}</td>
                  <td className="num">{h.score.toLocaleString()} – {h.opponentScore.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <h3>Games on this device</h3>
        {!local.length && <p className="muted">No games against the computer yet.</p>}
        {!!local.length && (
          <table className="list">
            <thead><tr><th>Date</th><th>Mode</th><th>Result</th><th className="num">Score</th><th className="num">Time</th></tr></thead>
            <tbody>
              {local.slice(0, 15).map((g, i) => (
                <tr key={i}>
                  <td>{new Date(g.at).toLocaleString()}</td>
                  <td>{g.mode === 'ai' ? `vs Computer (${g.difficulty})` : 'Practice'}</td>
                  <td>{g.won === null ? '—' : g.won ? 'Win' : 'Loss'}</td>
                  <td className="num">{g.score.toLocaleString()}</td>
                  <td className="num">{fmtTime(g.durationMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="row center" style={{ marginTop: 14 }}>
        <button className="btn ghost" onClick={() => go({ name: 'home' })}>Back</button>
      </div>
    </div>
  );
}
