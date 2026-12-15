import { useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../game/audio/AudioEngine';
import { THEMES } from '../game/effects/themes';
import type { LoseReason } from '../game/engine';
import type { MatchSource } from '../game/systems/MatchSource';
import { PlayerInput } from '../game/systems/PlayerInput';
import { Avatar } from '../components/Avatar';
import { GameCanvas } from '../components/GameCanvas';
import { MobileControls } from '../components/MobileControls';
import { ResultsScreen, type ResultsData } from '../components/ResultsScreen';
import { fmtTime, useHud } from '../hooks/useHud';
import { net, useNet } from '../multiplayer/NetClient';
import { recordLocalGame } from '../services/localStats';
import { keyLabel, settings, useSettings } from '../services/settings';

interface Props {
  source: MatchSource;
  difficulty?: string;
  onExit: () => void;
  onRestart: () => void;
}

function reasonText(reasons: (LoseReason | undefined)[], me: number) {
  const opp = reasons[1 - me];
  const mine = reasons[me];
  if (opp === 'disconnect') return 'Your opponent disconnected and did not return.';
  if (opp === 'forfeit') return 'Your opponent forfeited.';
  if (mine === 'forfeit') return 'You forfeited the match.';
  if (mine === 'disconnect') return 'You were disconnected for too long.';
  if (mine === 'blocked' || opp === 'blocked') return 'A board was completely blocked.';
  return undefined;
}

export function GamePage({ source, difficulty, onExit, onRestart }: Props) {
  const inputs = useMemo(
    () => (source.kind === 'local2p' ? [new PlayerInput(source, 0), new PlayerInput(source, 1)] : [new PlayerInput(source, source.me)]),
    [source],
  );
  const hud = useHud(source);
  const netState = useNet();
  const s = useSettings();
  const [menu, setMenu] = useState(false);
  const [graceLeft, setGraceLeft] = useState(0);
  const touch = useMemo(() => window.matchMedia('(pointer: coarse)').matches, []);
  const online = source.kind === 'online';
  const oldRating = useRef(online ? netState.room?.players[source.me]?.rating : undefined);
  const me = source.me;
  const opp = 1 - me;

  useEffect(() => {
    audio.unlock();
    audio.startMusic();
    return () => audio.stopMusic(); // the App releases the source itself (safe under StrictMode)
  }, [source]);

  // Escape opens the pause menu
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyP') toggleMenu();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // pause local games automatically when the tab is hidden
  useEffect(() => {
    const onHide = () => {
      if (document.hidden && source.canPause && source.latest()?.phase === 'playing') {
        source.pause();
        setMenu(true);
      }
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [source]);

  // opponent reconnection grace countdown
  useEffect(() => {
    if (!online || netState.opponentConnected) return setGraceLeft(0);
    const until = Date.now() + (netState.graceMs ?? 30000);
    const t = window.setInterval(() => setGraceLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 250);
    return () => window.clearInterval(t);
  }, [online, netState.opponentConnected, netState.graceMs]);

  // local results are stored on this device
  const recorded = useRef(false);
  useEffect(() => {
    if (hud.phase !== 'ended' || online || source.kind === 'local2p' || recorded.current) return;
    recorded.current = true;
    const snap = source.latest()!;
    recordLocalGame({
      at: Date.now(), mode: source.kind === 'practice' ? 'practice' : 'ai', difficulty,
      won: source.kind === 'practice' ? null : snap.winner === me, score: snap.boards[me].score,
      opponentScore: snap.boards[opp]?.score, durationMs: snap.elapsedMs,
    });
  }, [hud.phase, online, source, difficulty, me, opp]);

  function toggleMenu() {
    if (hud.phase === 'ended') return;
    setMenu((open) => {
      if (source.canPause) {
        if (open) source.resume();
        else source.pause();
      }
      return !open;
    });
  }

  const players = source.players;
  let results: ResultsData | null = null;
  if (online && netState.end) {
    const r = netState.end.result;
    results = {
      me, winner: r.winner, names: netState.end.names, scores: r.scores, stats: r.stats, durationMs: r.durationMs,
      ratings: netState.end.ratings, oldRating: oldRating.current, achievements: netState.end.achievements, reason: reasonText(r.reasons, me),
    };
  } else if (!online && hud.phase === 'ended') {
    const snap = source.latest()!;
    results = {
      me, winner: snap.winner, names: players.map((p) => p.name), scores: snap.boards.map((b) => b.score),
      stats: snap.boards.map((b) => b.stats), durationMs: snap.elapsedMs, practice: source.kind === 'practice',
      reason: reasonText(snap.boards.map((b) => b.loseReason), me),
    };
  }

  const rematchVotes = netState.room?.rematch ?? [];
  const rematchLabel = online
    ? rematchVotes.includes(me) ? 'Waiting for opponent…' : rematchVotes.includes(opp) ? 'Accept rematch' : 'Rematch'
    : source.kind === 'practice' ? 'Play again' : 'Rematch';
  const k = s.keys;

  return (
    <div className="game" style={{ background: THEMES[s.theme].page }}>
      <div className="hud">
        <div className="p">
          <Avatar src={players[me]?.avatar} size={36} />
          <div style={{ minWidth: 0 }}>
            <div className="name">{players[me]?.name}{source.kind === 'local2p' ? ' (Arrows)' : ''}</div>
            <div className="score">{(hud.scores[me] ?? 0).toLocaleString()}</div>
          </div>
        </div>
        <div className="mid">
          <div className="clock" aria-label="Match time">{fmtTime(hud.elapsedMs)}</div>
          <div className="conn">
            {online ? (
              <>
                <span className={`status-dot ${netState.status}`} />
                {netState.status === 'online' ? `${netState.latency ?? '–'} ms` : netState.status}
              </>
            ) : (
              <span>Level {hud.level}</span>
            )}
          </div>
        </div>
        {players.length > 1 ? (
          <div className="p right">
            <Avatar src={players[opp]?.avatar} size={36} />
            <div style={{ minWidth: 0 }}>
              <div className="name">
                {players[opp]?.name}
                {source.kind === 'local2p' ? ' (WASD)' : ''}
                {online && !netState.opponentConnected ? ' ⚠' : ''}
              </div>
              <div className="score">{(hud.scores[opp] ?? 0).toLocaleString()}</div>
            </div>
          </div>
        ) : (
          <div />
        )}
      </div>

      <div style={{ position: 'relative', flex: 1, display: 'flex', minHeight: 0 }}>
        <GameCanvas source={source} inputs={inputs} />
        {online && !netState.opponentConnected && hud.phase !== 'ended' && (
          <div className="banner notice" role="status">Opponent disconnected — waiting {graceLeft}s for them to reconnect…</div>
        )}
        {online && netState.status !== 'online' && hud.phase !== 'ended' && (
          <div className="banner notice" role="status" style={{ top: 60 }}>Connection lost — reconnecting…</div>
        )}
        {menu && !results && (
          <div className="overlay">
            <div className="card pop-in stack">
              <h2 className="title" style={{ margin: 0 }}>{source.canPause ? 'Paused' : 'Menu'}</h2>
              {!source.canPause && <p className="muted" style={{ margin: 0 }}>Online matches keep running while this menu is open.</p>}
              <button className="btn green block" onClick={toggleMenu}>{source.canPause ? 'Resume' : 'Continue'}</button>
              {!online && <button className="btn cyan block" onClick={onRestart}>Restart</button>}
              <button className="btn ghost block" onClick={() => settings.set({ musicMuted: !s.musicMuted })}>{s.musicMuted ? 'Music: off' : 'Music: on'}</button>
              <button className="btn ghost block" onClick={() => settings.set({ muted: !s.muted })}>{s.muted ? 'All sound: off' : 'All sound: on'}</button>
              <button
                className="btn red block"
                onClick={() => {
                  if (online) source.forfeit();
                  else onExit();
                  setMenu(false);
                }}
              >
                {online ? 'Forfeit match' : 'Quit to menu'}
              </button>
            </div>
          </div>
        )}
        {results && (
          <ResultsScreen
            data={results}
            rematchLabel={rematchLabel}
            onRematch={() => (online ? void net.call('rematch').catch(() => {}) : onRestart())}
            onMenu={() => {
              if (online) net.emit('room:leave');
              net.clearEnd();
              onExit();
            }}
          />
        )}
      </div>

      <div className="bottom">
        {touch ? (
          <MobileControls input={inputs[0]} />
        ) : (
          <div className="hints">
            <span><kbd>{keyLabel(k.shiftLeft)}</kbd><kbd>{keyLabel(k.shiftRight)}</kbd> slide the line</span>
            <span><kbd>{keyLabel(k.up)}</kbd><kbd>{keyLabel(k.down)}</kbd> move column</span>
            <span><kbd>{source.kind === 'local2p' ? ',' : keyLabel(k.left)}</kbd><kbd>{source.kind === 'local2p' ? '.' : keyLabel(k.right)}</kbd> select column</span>
            <span>Mouse: drag the line sideways, drag a column up/down</span>
            {source.kind === 'local2p' && <span>Player 2: <kbd>A</kbd><kbd>D</kbd> line, <kbd>W</kbd><kbd>S</kbd> column, <kbd>Z</kbd><kbd>C</kbd> select</span>}
          </div>
        )}
        <button className="icon-btn" aria-label={s.musicMuted ? 'Turn background music on' : 'Turn background music off'} aria-pressed={!s.musicMuted} title="Background music" onClick={() => settings.set({ musicMuted: !s.musicMuted })} style={{ opacity: s.musicMuted ? 0.45 : 1 }}>♫</button>
        <button className="icon-btn" aria-label={s.muted ? 'Unmute all sound' : 'Mute all sound'} title="All sound" onClick={() => settings.set({ muted: !s.muted })}>{s.muted ? '🔇' : '🔊'}</button>
        <button className="icon-btn" aria-label="Pause / menu" onClick={toggleMenu}>⏸</button>
      </div>
    </div>
  );
}
