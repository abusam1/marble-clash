import { useEffect, useState } from 'react';
import type { MatchSnapshot } from '../game/engine';
import type { MatchSource } from '../game/systems/MatchSource';

export interface HudState {
  phase: MatchSnapshot['phase'];
  scores: number[];
  alive: boolean[];
  level: number;
  winner: number | null;
  elapsedMs: number;
}

const pick = (s: MatchSnapshot | null): HudState => ({
  phase: s?.phase ?? 'countdown',
  scores: s?.boards.map((b) => b.score) ?? [],
  alive: s?.boards.map((b) => b.alive) ?? [],
  level: s?.boards[0]?.level ?? 1,
  winner: s?.winner ?? null,
  elapsedMs: Math.floor((s?.elapsedMs ?? 0) / 1000) * 1000,
});

/**
 * HUD state with minimal React work: the game renders at 60 FPS in Phaser, while React
 * only re-renders when a displayed value (score, phase, whole seconds) actually changes.
 */
export function useHud(source: MatchSource): HudState {
  const [hud, setHud] = useState(() => pick(source.latest()));
  useEffect(() => {
    let prev = JSON.stringify(hud);
    const check = () => {
      const next = pick(source.latest());
      const key = JSON.stringify(next);
      if (key !== prev) {
        prev = key;
        setHud(next);
      }
    };
    const unsub = source.subscribe(check);
    const t = window.setInterval(check, 250);
    return () => {
      unsub();
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  return hud;
}

export const fmtTime = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
