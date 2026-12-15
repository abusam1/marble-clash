import { useEffect, useMemo, useState } from 'react';
import type { Go } from '../App';
import { THEME_LIST } from '../game/effects/themes';
import { ADS } from '../components/AdSlot';
import { DEFAULT_KEYS, keyLabel, settings, useSettings, type KeyBindings } from '../services/settings';
import { audio } from '../game/audio/AudioEngine';

const KEY_NAMES: [keyof KeyBindings, string][] = [
  ['shiftLeft', 'Slide line left'], ['shiftRight', 'Slide line right'], ['up', 'Column up'], ['down', 'Column down'],
  ['left', 'Select column left'], ['right', 'Select column right'],
];

function themePreview(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement('canvas');
  c.width = 200;
  c.height = 100;
  draw(c.getContext('2d')!, 200, 100);
  return c.toDataURL();
}

export function SettingsPage({ go }: { go: Go }) {
  const s = useSettings();
  const [binding, setBinding] = useState<keyof KeyBindings | null>(null);
  const previews = useMemo(() => Object.fromEntries(THEME_LIST.map((t) => [t.id, themePreview(t.draw)])), []);

  useEffect(() => {
    if (!binding) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      if (e.code !== 'Escape') settings.set({ keys: { ...settings.get().keys, [binding]: e.code } });
      setBinding(null);
    };
    window.addEventListener('keydown', onKey, { once: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [binding]);

  return (
    <div className="page narrow">
      <h2 className="title">Settings</h2>

      <div className="card">
        <h3>Board theme</h3>
        <div className="themes">
          {THEME_LIST.map((t) => (
            <button key={t.id} className="theme" aria-pressed={s.theme === t.id} onClick={() => settings.set({ theme: t.id })}>
              <img src={previews[t.id]} alt="" />
              <span>{t.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="card stack">
        <h3 style={{ margin: 0 }}>Sound</h3>
        <label className="field">
          <span>Sound effects: {Math.round(s.sfx * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={s.sfx} onChange={(e) => settings.set({ sfx: Number(e.target.value) })} onPointerUp={() => { audio.unlock(); audio.play('match'); }} />
        </label>
        <label className="field">
          <span>Music: {Math.round(s.music * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={s.music} onChange={(e) => settings.set({ music: Number(e.target.value) })} />
        </label>
        <label className="row">
          <input type="checkbox" checked={s.musicMuted} onChange={(e) => settings.set({ musicMuted: e.target.checked })} /> Mute background music (keep marble sounds)
        </label>
        <label className="row">
          <input type="checkbox" checked={s.muted} onChange={(e) => settings.set({ muted: e.target.checked })} /> Mute all sound
        </label>
        <label className="row">
          <input type="checkbox" checked={s.reducedMotion} onChange={(e) => settings.set({ reducedMotion: e.target.checked })} /> Reduce motion (no screen shake or particles)
        </label>
      </div>

      <div className="card">
        <h3>Keyboard controls</h3>
        <div className="keymap">
          {KEY_NAMES.map(([k, label]) => (
            <div key={k} style={{ display: 'contents' }}>
              <span>{label}</span>
              <button className="btn ghost small" onClick={() => setBinding(k)}>{binding === k ? 'Press a key…' : keyLabel(s.keys[k])}</button>
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn ghost small" onClick={() => settings.set({ keys: DEFAULT_KEYS })}>Reset to defaults</button>
        </div>
      </div>

      {ADS.enabled && (
        <div className="card stack">
          <h3 style={{ margin: 0 }}>Privacy</h3>
          <p className="muted" style={{ margin: 0 }}>Advertising cookies: <b>{s.consent === 'all' ? 'personalised ads allowed' : s.consent === 'necessary' ? 'non-personalised ads only' : 'not answered'}</b></p>
          <div className="row">
            <button className="btn ghost small" onClick={() => settings.set({ consent: 'all' })}>Allow personalised ads</button>
            <button className="btn ghost small" onClick={() => settings.set({ consent: 'necessary' })}>Necessary only</button>
          </div>
        </div>
      )}

      <div className="card stack">
        <h3 style={{ margin: 0 }}>Developer test mode</h3>
        <p className="muted" style={{ margin: 0 }}>
          Two local players on one keyboard, to test versus rules quickly. Player 1 uses the arrows (select columns with , and .), player 2 uses A/D (line), W/S (column), Z/C (select).
          This is only a test tool — real online play always goes through the server.
        </p>
        <button className="btn gray" onClick={() => go({ name: 'local2p' })}>Start local 2-player test</button>
      </div>

      <div className="row center" style={{ marginTop: 14 }}>
        <button className="btn ghost" onClick={() => go({ name: 'privacy' })}>Privacy policy</button>
        <button className="btn green" onClick={() => go({ name: 'home' })}>Done</button>
      </div>
    </div>
  );
}
