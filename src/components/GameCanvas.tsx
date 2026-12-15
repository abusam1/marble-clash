import { useEffect, useRef } from 'react';
import type Phaser from 'phaser';
import { createGame, getScene } from '../game/createGame';
import type { MatchSource } from '../game/systems/MatchSource';
import type { PlayerInput } from '../game/systems/PlayerInput';
import { settings, useSettings } from '../services/settings';

/** Mounts the Phaser game for a match source. Phaser owns rendering; React never re-renders it. */
export function GameCanvas({ source, inputs }: { source: MatchSource; inputs: PlayerInput[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const game = useRef<Phaser.Game>();
  const { theme } = useSettings();

  useEffect(() => {
    const s = settings.get();
    game.current = createGame(ref.current!, { source, inputs, theme: s.theme, keys: s.keys, reducedMotion: s.reducedMotion });
    return () => {
      game.current?.destroy(true);
      game.current = undefined;
    };
  }, [source, inputs]);

  useEffect(() => {
    if (game.current) getScene(game.current)?.setTheme(theme);
  }, [theme]);

  return <div ref={ref} className="stage" />;
}
