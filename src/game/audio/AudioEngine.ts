/**
 * Original synthesized sound effects and background music (Web Audio API, no audio files).
 * Browsers only allow audio after a user gesture, so `unlock()` is called on the first click/tap.
 */
export type Sfx =
  | 'roll' | 'shift' | 'match' | 'bigMatch' | 'bomb' | 'attackSend' | 'impact' | 'blocked'
  | 'crack' | 'thaw' | 'spawn' | 'beep' | 'go' | 'win' | 'lose' | 'click' | 'bonus' | 'clink';

class AudioEngine {
  private ctx?: AudioContext;
  private sfxGain?: GainNode;
  private musicGain?: GainNode;
  private musicTimer?: number;
  private nextBar = 0;
  private bar = 0;
  sfxVolume = 0.7;
  musicVolume = 0.35;
  muted = false;
  /** Mutes only the background music; marble sounds keep playing. */
  musicMuted = false;

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      const master = this.ctx.createDynamicsCompressor();
      master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(master);
      this.musicGain.connect(master);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setVolumes(sfx: number, music: number, muted: boolean, musicMuted = false) {
    this.musicMuted = musicMuted;
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.muted = muted;
    this.applyVolumes();
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfxGain!.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, t, 0.02);
    this.musicGain!.gain.setTargetAtTime(this.muted || this.musicMuted ? 0 : this.musicVolume * 0.5, t, 0.05);
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, at = 0, slideTo?: number, dest = this.sfxGain) {
    if (!this.ctx || !dest) return;
    const t = this.ctx.currentTime + at;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /**
   * Glass marble "clack": two inharmonic partials with a very fast decay plus a tiny
   * high click, which reads as glass on glass rather than a musical note.
   */
  // Tuned to a reference recording of glass marbles: a ~40 ms click, energy around 4-6 kHz, noisy not tonal.
  private glass(freq: number, vol: number, at = 0, decay = 0.04) {
    this.noise(decay, vol * 2.4, freq, at, 'bandpass', 4);
    this.tone(freq * 0.9, decay * 0.7, 'sine', vol * 0.3, at);
    this.tone(freq * 1.17, decay * 0.5, 'sine', vol * 0.2, at);
  }

  private noise(dur: number, vol: number, filterFreq: number, at = 0, type: BiquadFilterType = 'lowpass', q = 1) {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime + at;
    const buf = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.sfxGain);
    src.start(t);
  }

  play(s: Sfx, intensity = 1) {
    if (!this.ctx || this.muted) return;
    switch (s) {
      case 'roll':
        // one sharp click as the column moves, then a quick cluster of three as the marbles settle
        this.glass(3900 + Math.random() * 600, 0.32);
        for (let i = 0; i < 3; i++) this.glass(3600 + Math.random() * 1100, 0.2, 0.09 + i * 0.03 + Math.random() * 0.008);
        break;
      case 'shift':
        // the whole line rolls sideways: a ripple of clicks along the row
        this.glass(4000 + Math.random() * 500, 0.3);
        for (let i = 0; i < 4; i++) this.glass(3500 + Math.random() * 1300, 0.18, 0.06 + i * 0.028 + Math.random() * 0.01);
        break;
      case 'clink': {
        // matched marbles knock into each other: one clack per marble, rising, then a bright ring
        const n = Math.max(3, Math.min(7, Math.round(intensity)));
        for (let i = 0; i < n; i++) this.glass(3500 + i * 200 + Math.random() * 150, 0.3, i * 0.03);
        this.glass(5000, 0.22, n * 0.03 + 0.02, 0.12);
        break;
      }
      case 'spawn':
        this.tone(320, 0.05, 'sine', 0.05);
        break;
      case 'match': {
        const base = 520 * 2 ** ((intensity - 1) / 6); // higher with chains
        [0, 4, 7].forEach((st, i) => this.tone(base * 2 ** (st / 12), 0.22, 'sine', 0.18, i * 0.05));
        this.tone(base * 4, 0.3, 'triangle', 0.05, 0.12); // glassy ping
        break;
      }
      case 'bigMatch':
        [0, 4, 7, 12, 16].forEach((st, i) => this.tone(660 * 2 ** (st / 12), 0.3, 'sine', 0.2, i * 0.05));
        break;
      case 'bonus':
        [0, 7, 12, 19].forEach((st, i) => this.tone(880 * 2 ** (st / 12), 0.18, 'square', 0.06, i * 0.04));
        break;
      case 'bomb':
        this.noise(0.6, 0.8, 400);
        this.tone(90, 0.5, 'sine', 0.5, 0, 35);
        break;
      case 'attackSend':
        this.tone(300, 0.35, 'sawtooth', 0.12, 0, 1200);
        this.noise(0.3, 0.2, 3000, 0, 'highpass');
        break;
      case 'impact':
        this.tone(120, 0.4, 'sine', 0.45 * Math.min(2, intensity), 0, 40);
        this.noise(0.3, 0.5, 600);
        break;
      case 'blocked':
        this.tone(700, 0.12, 'square', 0.08);
        this.tone(1050, 0.18, 'square', 0.08, 0.08);
        break;
      case 'crack':
        this.noise(0.12, 0.6, 1800, 0, 'highpass');
        break;
      case 'thaw':
        this.tone(1200, 0.25, 'sine', 0.08, 0, 600);
        break;
      case 'beep':
        this.tone(660, 0.15, 'square', 0.12);
        break;
      case 'go':
        this.tone(990, 0.35, 'square', 0.14);
        break;
      case 'win':
        [0, 4, 7, 12, 7, 12, 16].forEach((st, i) => this.tone(523 * 2 ** (st / 12), 0.3, 'triangle', 0.18, i * 0.12));
        break;
      case 'lose':
        [7, 4, 0, -5].forEach((st, i) => this.tone(392 * 2 ** (st / 12), 0.4, 'triangle', 0.16, i * 0.2));
        break;
      case 'click':
        this.tone(900, 0.04, 'sine', 0.08);
        break;
    }
  }

  /** Simple original loop: soft pad chords + arpeggio, scheduled ahead with the audio clock. */
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.nextBar = this.ctx.currentTime + 0.1;
    const chords = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]]; // I vi IV V
    const beat = 0.42;
    const schedule = () => {
      if (!this.ctx) return;
      while (this.nextBar < this.ctx.currentTime + 1.5) {
        const chord = chords[this.bar % chords.length];
        const at = this.nextBar - this.ctx.currentTime;
        chord.forEach((st) => this.tone(262 * 2 ** (st / 12), beat * 4, 'triangle', 0.05, at, undefined, this.musicGain));
        this.tone(131 * 2 ** (chord[0] / 12), beat * 4, 'sine', 0.08, at, undefined, this.musicGain);
        for (let i = 0; i < 8; i++) {
          const st = chord[i % 3] + (i >= 4 ? 12 : 0);
          this.tone(523 * 2 ** (st / 12), beat * 0.45, 'sine', 0.035, at + i * (beat / 2), undefined, this.musicGain);
        }
        this.nextBar += beat * 4;
        this.bar++;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, 500);
  }

  stopMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = undefined;
  }
}

export const audio = new AudioEngine();
