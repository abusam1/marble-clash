import { useEffect, useRef, useState } from 'react';
import type { Difficulty } from './game/engine';
import { LocalMatch } from './game/systems/LocalMatch';
import type { MatchSource } from './game/systems/MatchSource';
import { AdSlot } from './components/AdSlot';
import { ConsentBanner } from './components/ConsentBanner';
import { Nav } from './components/Nav';
import { net, onlineEnabled, useNet } from './multiplayer/NetClient';
import { OnlineMatch } from './multiplayer/OnlineMatch';
import { accountStore } from './services/account';
import { GamePage } from './pages/GamePage';
import { HelpPage } from './pages/HelpPage';
import { HomePage } from './pages/HomePage';
import { InvitePage } from './pages/InvitePage';
import { JoinPage, parseInvite } from './pages/JoinPage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { OnlinePage } from './pages/OnlinePage';
import { PrivacyPage } from './pages/PrivacyPage';
import { PrivateRoomPage } from './pages/PrivateRoomPage';
import { ProfilePage } from './pages/ProfilePage';
import { QuickMatchPage } from './pages/QuickMatchPage';
import { SettingsPage } from './pages/SettingsPage';

export type Screen =
  | { name: 'home' } | { name: 'ai'; difficulty: Difficulty } | { name: 'practice' } | { name: 'local2p' }
  | { name: 'online' } | { name: 'room' } | { name: 'join' } | { name: 'invite'; code: string } | { name: 'quick' }
  | { name: 'settings' } | { name: 'leaderboard' } | { name: 'profile' } | { name: 'privacy' } | { name: 'help' };
export type Go = (s: Screen) => void;

interface ActiveGame {
  source: MatchSource;
  key: number;
  replay?: Screen;
  difficulty?: string;
}

function initialScreen(): Screen {
  const code = parseInvite(window.location.href);
  return code && onlineEnabled ? { name: 'invite', code } : { name: 'home' };
}

export function App() {
  const [screen, setScreen] = useState<Screen>(initialScreen);
  const [game, setGame] = useState<ActiveGame | null>(null);
  const netState = useNet();
  const roomState = useRef<string | undefined>();
  const gameKey = useRef(0);
  const current = useRef<ActiveGame | null>(null);

  /** Swaps the active match, always releasing the previous one (timers, socket listeners). */
  const replaceGame = (next: ActiveGame | null) => {
    current.current?.source.destroy();
    current.current = next;
    setGame(next);
  };

  useEffect(() => {
    if (onlineEnabled) net.connect().catch(() => {}); // also restores a match after a page reload
  }, []);

  // the server decides when an online match starts (both ready, quick match found, rematch)
  useEffect(() => {
    const room = netState.room;
    const prev = roomState.current;
    roomState.current = room?.state;
    if (room?.state === 'playing' && (prev !== 'playing' || current.current?.source.kind !== 'online')) {
      replaceGame({ source: new OnlineMatch(room), key: ++gameKey.current });
    }
  }, [netState.room]);

  const startLocal = (s: Screen) => {
    const acc = accountStore.get();
    const me = { name: acc.name || 'You', avatar: acc.avatar };
    let source: MatchSource;
    if (s.name === 'ai') source = new LocalMatch('ai', [me, { name: `Computer (${s.difficulty})`, avatar: 'marble:4', isAI: true }], s.difficulty);
    else if (s.name === 'practice') source = new LocalMatch('practice', [me]);
    else source = new LocalMatch('local2p', [{ name: 'Player 1', avatar: 'marble:0' }, { name: 'Player 2', avatar: 'marble:1' }]);
    replaceGame({ source, key: ++gameKey.current, replay: s, difficulty: s.name === 'ai' ? s.difficulty : undefined });
  };

  const go: Go = (s) => {
    if (s.name === 'ai' || s.name === 'practice' || s.name === 'local2p') return startLocal(s);
    if (screen.name === 'invite' && s.name !== 'invite') window.history.replaceState(null, '', window.location.pathname);
    if (s.name === 'home') net.clearNotice();
    setScreen(s);
    window.scrollTo(0, 0);
  };

  if (game) {
    return (
      <GamePage
        key={game.key}
        source={game.source}
        difficulty={game.difficulty}
        onExit={() => {
          replaceGame(null);
          go({ name: 'home' });
        }}
        onRestart={() => game.replay && startLocal(game.replay)}
      />
    );
  }

  const page = (() => {
    switch (screen.name) {
      case 'online': return <OnlinePage go={go} />;
      case 'room': return <PrivateRoomPage go={go} />;
      case 'join': return <JoinPage go={go} />;
      case 'invite': return <InvitePage code={screen.code} go={go} />;
      case 'quick': return <QuickMatchPage go={go} />;
      case 'settings': return <SettingsPage go={go} />;
      case 'leaderboard': return <LeaderboardPage go={go} />;
      case 'profile': return <ProfilePage go={go} />;
      case 'privacy': return <PrivacyPage go={go} />;
      case 'help': return <HelpPage go={go} />;
      default: return <HomePage go={go} />;
    }
  })();

  return (
    <div className="app">
      <Nav onHome={() => go({ name: 'home' })} onProfile={() => go({ name: 'profile' })} />
      <main style={{ flex: 1 }}>{page}</main>
      <AdSlot placement="footer" />
      <footer className="footer">
        Marble Clash · an original game inspired by classic marble-matching arcade games ·{' '}
        <button onClick={() => go({ name: 'privacy' })}>Privacy</button> · <button onClick={() => go({ name: 'help' })}>How to play</button>
      </footer>
      <ConsentBanner onPrivacy={() => go({ name: 'privacy' })} />
    </div>
  );
}
