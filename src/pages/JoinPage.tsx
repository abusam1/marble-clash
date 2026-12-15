import { useState } from 'react';
import type { Go } from '../App';

/** Extracts an invitation code from a pasted link or a bare code. */
export function parseInvite(text: string): string | null {
  const t = text.trim();
  try {
    const u = new URL(t);
    const c = u.searchParams.get('invite') ?? u.pathname.match(/\/invite\/([A-Za-z0-9_-]+)/)?.[1];
    if (c) return c;
  } catch {
    /* not a URL */
  }
  return /^[A-Za-z0-9_-]{16,64}$/.test(t) ? t : null;
}

export function JoinPage({ go }: { go: Go }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = parseInvite(text);
    if (!code) return setError('Paste the full invitation link your friend sent you.');
    go({ name: 'invite', code });
  };
  return (
    <div className="page narrow">
      <h2 className="title">Join with Invitation</h2>
      <form className="card stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="inv">Invitation link</label>
          <input id="inv" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="https://…/?invite=…" autoFocus />
        </div>
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
        <button className="btn cyan block" type="submit">Open invitation</button>
        <button className="btn ghost block" type="button" onClick={() => go({ name: 'home' })}>Back</button>
      </form>
    </div>
  );
}
