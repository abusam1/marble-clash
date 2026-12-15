import type { Go } from '../App';

export function PrivacyPage({ go }: { go: Go }) {
  return (
    <div className="page narrow">
      <h2 className="title">Privacy &amp; Cookies</h2>
      <div className="card stack">
        <p style={{ margin: 0 }}>
          <b>What we store on your device.</b> Your settings, guest name, a signed guest token (so you can reconnect to a match) and the results of
          games against the computer are kept in your browser's local storage. They never leave your device except the guest token and name,
          which are sent to our game server to identify you in online matches.
        </p>
        <p style={{ margin: 0 }}>
          <b>Accounts.</b> If you register, your email, username, avatar and online match statistics are stored with our database provider (Supabase).
          You can ask us to delete your account at any time.
        </p>
        <p style={{ margin: 0 }}>
          <b>Advertising.</b> If advertising is enabled, Google AdSense may use cookies to serve ads. If you choose "necessary only", we request
          non-personalised ads. Learn how Google uses data at{' '}
          <a href="https://policies.google.com/technologies/partner-sites" target="_blank" rel="noopener noreferrer">policies.google.com/technologies/partner-sites</a>.
        </p>
        <p className="muted" style={{ margin: 0, fontSize: 13 }}>Site owners: replace this text with your own reviewed privacy policy and contact details before launch.</p>
        <button className="btn ghost" onClick={() => go({ name: 'home' })}>Back</button>
      </div>
    </div>
  );
}
