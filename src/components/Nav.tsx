import { useNet, onlineEnabled } from '../multiplayer/NetClient';
import { useAccount } from '../services/account';
import { Avatar } from './Avatar';
import { Logo } from './Logo';

export function Nav({ onHome, onProfile }: { onHome: () => void; onProfile: () => void }) {
  const acc = useAccount();
  const net = useNet();
  return (
    <header className="nav">
      <button className="brand" onClick={onHome} aria-label="Main menu">
        <Logo small />
      </button>
      <button className="who" onClick={onProfile} aria-label="Player profile">
        <Avatar src={acc.avatar} size={30} />
        <span style={{ fontWeight: 800 }}>{acc.name || net.name || 'Guest'}</span>
        {onlineEnabled && <span className={`status-dot ${net.status}`} title={`Server: ${net.status}`} />}
      </button>
    </header>
  );
}
