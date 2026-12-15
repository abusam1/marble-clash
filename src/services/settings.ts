import { useSyncExternalStore } from 'react';
import type { ThemeId } from '../game/effects/themes';
import { audio } from '../game/audio/AudioEngine';

export interface KeyBindings {
  up: string;
  down: string;
  left: string;
  right: string;
  shiftLeft: string;
  shiftRight: string;
}

export interface Settings {
  theme: ThemeId;
  sfx: number;
  music: number;
  muted: boolean;
  /** Background music off, marble sounds stay on. */
  musicMuted: boolean;
  keys: KeyBindings;
  reducedMotion: boolean;
  name: string;
  avatar: string;
  /** Cookie/ads consent: 'unset' shows the banner. */
  consent: 'unset' | 'all' | 'necessary';
  keysVersion?: number;
}

export const DEFAULT_KEYS: KeyBindings = {
  // like the classic game: left/right slide the horizontal line, up/down move the selected column
  up: 'ArrowUp', down: 'ArrowDown', left: 'KeyA', right: 'KeyD', shiftLeft: 'ArrowLeft', shiftRight: 'ArrowRight',
};

const KEY = 'marble-clash:settings';
const defaults: Settings = {
  theme: 'wood', sfx: 0.7, music: 0.35, muted: false, musicMuted: false, keys: DEFAULT_KEYS, reducedMotion: false,
  name: '', avatar: 'marble:0', consent: 'unset',
};

function load(): Settings {
  try {
    const stored = localStorage.getItem(KEY);
    // first visit: give each new player a random marble avatar
    const raw = stored ? JSON.parse(stored) : { avatar: `marble:${Math.floor(Math.random() * 7)}` };
    // keysVersion 2 = arrows slide the line; older saved layouts are reset to the new defaults
    const keys = raw.keysVersion === 2 ? { ...DEFAULT_KEYS, ...(raw.keys ?? {}) } : DEFAULT_KEYS;
    return { ...defaults, ...raw, keys, keysVersion: 2 };
  } catch {
    return defaults;
  }
}

let current = load();
try {
  if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(current));
} catch { /* storage unavailable */ }
const listeners = new Set<() => void>();
audio.setVolumes(current.sfx, current.music, current.muted, current.musicMuted);

export const settings = {
  get: () => current,
  set(patch: Partial<Settings>) {
    current = { ...current, ...patch };
    try {
      localStorage.setItem(KEY, JSON.stringify(current));
    } catch {
      /* storage may be unavailable (private mode): settings stay in memory */
    }
    audio.setVolumes(current.sfx, current.music, current.muted, current.musicMuted);
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const useSettings = () => useSyncExternalStore(settings.subscribe, settings.get);

/** Readable key name for UI hints. */
export const keyLabel = (code: string) =>
  code.replace(/^Key/, '').replace(/^Digit/, '').replace('Arrow', '').replace('Space', 'Space');
