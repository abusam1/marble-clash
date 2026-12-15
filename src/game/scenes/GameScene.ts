import Phaser from 'phaser';
import type { GameEvent, MatchSnapshot } from '../engine';
import { audio } from '../audio/AudioEngine';
import { BoardView } from '../entities/BoardView';
import { createMarbleTextures } from '../effects/textures';
import type { ThemeId } from '../effects/themes';
import type { MatchSource } from '../systems/MatchSource';
import type { PlayerInput } from '../systems/PlayerInput';
import type { KeyBindings } from '../../services/settings';

export interface SceneData {
  source: MatchSource;
  inputs: PlayerInput[];
  theme: ThemeId;
  keys: KeyBindings;
  reducedMotion: boolean;
}

/** Second player's keys in the local two-player test mode. */
const P2_KEYS: KeyBindings = { up: 'KeyW', down: 'KeyS', left: 'KeyZ', right: 'KeyC', shiftLeft: 'KeyA', shiftRight: 'KeyD' };
/** In the test mode player 1 selects columns with , and . so the two key sets never overlap. */
const P1_TEST_KEYS: Partial<KeyBindings> = { left: 'Comma', right: 'Period', shiftLeft: 'ArrowLeft', shiftRight: 'ArrowRight' };

export class GameScene extends Phaser.Scene {
  private d!: SceneData;
  private views: BoardView[] = [];
  /** Board shown large on small portrait screens (tap the mini board to switch). */
  private focus = 0;
  private portrait = false;
  private cleanup: (() => void)[] = [];
  private bigText?: Phaser.GameObjects.Text;
  private drag?: { x: number; y: number; axis?: 'x' | 'y'; board: number };

  constructor() {
    super('game');
  }

  init(data: SceneData) {
    this.d = data;
  }

  create() {
    createMarbleTextures(this);
    const { source } = this.d;
    const snap = source.latest();
    const boards = snap?.boards.length ?? (source.kind === 'practice' ? 1 : 2);
    this.focus = source.me;
    for (let i = 0; i < boards; i++) {
      this.views.push(
        new BoardView(this, {
          cols: source.cols, rows: source.rows, pitchRow: source.pitchRow, theme: this.d.theme,
          own: this.d.inputs.some((inp) => inp.board === i), attackDelay: source.attackDelayTicks,
        }),
      );
    }
    this.layout();
    this.scale.on('resize', () => this.layout());
    if (snap) this.onFrame(snap, []);
    this.cleanup.push(source.subscribe((s, e) => this.onFrame(s, e)));
    for (const inp of this.d.inputs) {
      const sync = () => {
        const v = this.views[inp.board];
        if (v) {
          v.selected = inp.selected;
          v.drawOverlay();
        }
      };
      const offSync = inp.onChange(sync);
      this.cleanup.push(() => void offSync());
      sync();
    }
    this.setupKeyboard();
    this.setupPointer();
    const off = () => this.cleanup.splice(0).forEach((f) => f());
    this.events.once('shutdown', off);
    this.events.once('destroy', off); // game.destroy() (React unmount) does not emit 'shutdown'
  }

  update(time: number) {
    for (const v of this.views) v.drawOverlay(time);
  }

  setTheme(theme: ThemeId) {
    this.views.forEach((v) => v.setTheme(theme));
  }

  // ---------- layout ----------

  private layout() {
    const w = this.scale.width;
    const h = this.scale.height;
    const { cols, rows } = this.d.source;
    const unitW = cols + 0.44; // board width in cells (incl. padding)
    const unitH = rows + 0.44;
    const header = 0.7; // space for the incoming-attack meter above each board
    const n = this.views.length;
    this.portrait = n === 2 && w < h * 0.95;
    if (n === 1) {
      const cell = Math.min((w * 0.96) / unitW, (h * 0.96) / (unitH + header));
      this.views[0].layout((w - cell * unitW) / 2, (h - cell * unitH) / 2 + cell * header * 0.5, cell);
    } else if (!this.portrait) {
      const gap = Math.max(16, w * 0.04);
      const cell = Math.min((w - gap * 3) / (unitW * 2), (h * 0.96) / (unitH + header));
      const bw = cell * unitW;
      const left = (w - bw * 2 - gap) / 2;
      const top = (h - cell * unitH) / 2 + cell * header * 0.5;
      const order = [this.d.source.me, 1 - this.d.source.me]; // own board on the left
      order.forEach((b, i) => this.views[b].layout(left + i * (bw + gap), top, cell));
      this.views.forEach((v) => v.root.setScale(1).setAlpha(1));
    } else {
      // portrait phones: large focused board + mini preview of the other one,
      // stacked above it when the screen is tall enough, otherwise beside it
      const mini = 0.3;
      const gap = 0.3;
      const cellBeside = Math.min((w * 0.97) / (unitW * (1 + mini) + gap), (h * 0.97) / (unitH + header));
      const cellAbove = Math.min((w * 0.97) / unitW, (h * 0.97) / (unitH + header + unitH * mini + header * mini + gap));
      const big = this.views[this.focus];
      const small = this.views[1 - this.focus];
      if (cellAbove >= cellBeside) {
        const cell = cellAbove;
        const total = cell * (unitH + header + unitH * mini + header * mini + gap);
        const top = (h - total) / 2 + cell * header * mini;
        const left = (w - cell * unitW) / 2;
        small.layout(left + cell * unitW * (1 - mini), top, cell * mini);
        big.layout(left, top + cell * (unitH * mini + gap + header), cell);
      } else {
        const cell = cellBeside;
        const bx = (w - cell * unitW * (1 + mini) - cell * gap) / 2;
        const by = (h - cell * unitH) / 2 + cell * header * 0.5;
        big.layout(bx, by, cell);
        small.layout(bx + cell * unitW + cell * gap, by, cell * mini);
      }
    }
  }

  // ---------- input ----------

  private setupKeyboard() {
    const kb = this.input.keyboard;
    if (!kb) return;
    const sets: [PlayerInput, KeyBindings][] = this.d.inputs.map((inp, i) => [inp, i === 1 ? P2_KEYS : this.d.inputs.length === 2 ? { ...this.d.keys, ...P1_TEST_KEYS } : this.d.keys]);
    const handled = new Set(sets.flatMap(([, k]) => Object.values(k)));
    kb.on('keydown', (e: KeyboardEvent) => {
      if (!handled.has(e.code)) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      e.preventDefault(); // stop arrows/space from scrolling the page
      audio.unlock();
      for (const [inp, k] of sets) {
        if (e.code === k.up) inp.move(1);
        else if (e.code === k.down) inp.move(-1);
        else if (e.code === k.left) inp.selectBy(-1);
        else if (e.code === k.right) inp.selectBy(1);
        else if (e.code === k.shiftLeft) inp.shift(-1);
        else if (e.code === k.shiftRight) inp.shift(1);
      }
    });
  }

  private ownInput(board: number) {
    return this.d.inputs.find((i) => i.board === board);
  }

  private setupPointer() {
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      audio.unlock();
      const b = this.views.findIndex((v) => v.contains(p.x, p.y));
      if (b < 0) return;
      if (this.portrait && b !== this.focus) {
        // tapping the mini board swaps which board is large
        this.focus = b;
        this.layout();
        return;
      }
      const inp = this.ownInput(b);
      const cell = this.views[b].hit(p.x, p.y);
      if (!inp || !cell) return;
      // grabbing the horizontal line slides it sideways; grabbing anywhere else moves that column
      const onLine = cell.row === this.d.source.pitchRow;
      if (!onLine) inp.select(cell.col);
      this.drag = { x: p.x, y: p.y, board: b, axis: onLine ? 'x' : 'y' };
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!this.drag || !p.isDown) return;
      const inp = this.ownInput(this.drag.board);
      const cell = this.views[this.drag.board].cell;
      const dx = p.x - this.drag.x;
      const dy = p.y - this.drag.y;
      // the marbles follow the pointer one cell at a time
      if (this.drag.axis === 'y' && Math.abs(dy) >= cell * 0.8) {
        inp?.move(dy < 0 ? 1 : -1); // drag up = column up
        this.drag.y += Math.sign(dy) * cell * 0.8;
      } else if (this.drag.axis === 'x' && Math.abs(dx) >= cell * 0.9) {
        inp?.shift(dx > 0 ? 1 : -1);
        this.drag.x += Math.sign(dx) * cell * 0.9;
      }
    });
    this.input.on('pointerup', () => (this.drag = undefined));
    this.input.on('wheel', (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      const b = this.views.findIndex((v) => v.contains(p.x, p.y));
      const inp = this.ownInput(b);
      const cell = b >= 0 ? this.views[b].hit(p.x, p.y) : null;
      if (!inp || !cell) return;
      inp.select(cell.col);
      inp.move(dy < 0 ? 1 : -1);
    });
  }

  // ---------- frames & effects ----------

  private onFrame(snap: MatchSnapshot, events: GameEvent[]) {
    const me = this.d.source.me;
    const popped = this.views.map(() => new Map<number, { x: number; y: number }>());
    const spawned = this.views.map(() => new Map<number, { from: 'top' | 'bottom'; attack?: boolean }>());
    for (const e of events) {
      // matched marbles are drawn together towards the middle of their line (or the bomb)
      if (e.e === 'match' || e.e === 'explode') {
        const at = this.views[e.p]?.cellCenter(e.col, e.e === 'match' ? this.d.source.pitchRow : e.row);
        if (at) e.ids.forEach((id) => popped[e.p]?.set(id, at));
      }
      if (e.e === 'spawn') spawned[e.p]?.set(e.id, e);
    }
    snap.boards.forEach((b, i) => this.views[i]?.update(b, popped[i], spawned[i], (x, y, tint, big) => this.pop(x, y, tint, big)));

    for (const e of events) {
      const mine = 'p' in e && e.p === me;
      const v = 'p' in e ? this.views[e.p] : undefined;
      switch (e.e) {
        case 'countdown':
          this.big(e.n === 0 ? 'GO!' : String(e.n), e.n === 0 ? '#7CFF6B' : '#ffffff');
          audio.play(e.n === 0 ? 'go' : 'beep');
          break;
        case 'move':
          if (mine) audio.play('roll');
          break;
        case 'shift':
          if (mine) audio.play('shift');
          break;
        case 'match': {
          if (!v) break;
          const pos = v.worldCenter(e.col, this.d.source.pitchRow);
          this.floatText(pos.x, pos.y - v.cell * 0.6, `+${e.points}${e.chain > 1 ? `  ×${e.chain}` : ''}`, e.len >= 5 ? '#ffe14d' : '#ffffff', v.cell);
          if (e.chain > 1) this.floatText(pos.x, pos.y - v.cell * 1.5, `CHAIN ×${e.chain}!`, '#7df9ff', v.cell);
          this.lineFlash(v, e.col, e.len);
          if (mine || this.views.length === 1) {
            audio.play('clink', e.len); // glass marbles knocking together
            this.time.delayedCall(150, () => audio.play(e.len >= 5 ? 'bigMatch' : 'match', e.chain));
          }
          break;
        }
        case 'explode':
          if (v) {
            const pos = v.worldCenter(e.col, e.row);
            this.pop(pos.x, pos.y, 0xffa030, true);
            this.shake(0.006, 160);
          }
          audio.play('bomb');
          break;
        case 'bonus':
          if (v) {
            const pos = v.worldCenter(e.col, this.d.source.pitchRow);
            this.floatText(pos.x, pos.y - v.cell, `BONUS +${e.points}`, '#ffd34d', v.cell);
          }
          if (mine) audio.play('bonus');
          break;
        case 'crack':
          audio.play('crack');
          break;
        case 'thaw':
          if (mine) audio.play('thaw');
          break;
        case 'spawn':
          if (mine) audio.play('spawn');
          break;
        case 'attackSent':
          if (this.views.length === 2) this.projectile(e.p, e.attack.count);
          audio.play('attackSend');
          if (v) this.floatText(v.root.x + v.width / 2, v.root.y + v.height * 0.3, 'ATTACK!', '#ff5a7a', v.cell * 1.3);
          break;
        case 'attackCancelled':
          if (v) this.floatText(v.root.x + v.width / 2, v.root.y + v.height * 0.4, `BLOCKED ${e.amount}`, '#8affc1', v.cell);
          audio.play('blocked');
          break;
        case 'attackLanded':
          if (mine) {
            this.shake(e.attack.count >= 5 ? 0.02 : 0.01, 300); // screen shake for major attacks
            this.cameras.main.flash(150, 255, 40, 60, false);
            audio.play('impact', e.attack.count / 3);
          }
          break;
        case 'end': {
          const won = e.winner === me;
          if (this.views.length === 1) this.big('GAME OVER', '#ff6b6b');
          else if (e.winner === null) this.big('DRAW', '#ffffff');
          else this.big(won ? 'VICTORY!' : 'DEFEAT', won ? '#ffe14d' : '#ff6b6b');
          if (won) this.confetti();
          audio.play(won ? 'win' : 'lose');
          break;
        }
      }
    }
  }

  private pop(x: number, y: number, tint: number, big: boolean) {
    if (this.d.reducedMotion) return;
    const em = this.add.particles(x, y, big ? 'spark' : 'shard', {
      speed: { min: 60, max: big ? 380 : 220 },
      scale: { start: big ? 0.5 : 0.18, end: 0 },
      alpha: { start: 1, end: 0 },
      rotate: { min: 0, max: 360 },
      lifespan: big ? 700 : 480,
      tint: [tint, 0xffffff],
      blendMode: 'ADD',
      emitting: false,
    });
    em.setDepth(50);
    em.explode(big ? 26 : 12);
    this.time.delayedCall(900, () => em.destroy());
  }

  /** A bright streak along the matched part of the pitch line, timed with the clink. */
  private lineFlash(v: BoardView, col: number, len: number) {
    if (this.d.reducedMotion) return;
    const p = v.worldCenter(col, this.d.source.pitchRow);
    const glow = this.add.image(p.x, p.y, 'spark').setBlendMode('ADD').setDepth(55).setAlpha(0);
    glow.setDisplaySize(v.cell * len * 1.2, v.cell * 1.4);
    this.tweens.chain({
      targets: glow,
      tweens: [
        { alpha: 0, duration: 110 },
        { alpha: 1, duration: 60 },
        { alpha: 0, scaleY: glow.scaleY * 0.3, duration: 260, ease: 'Quad.easeOut' },
      ],
      onComplete: () => glow.destroy(),
    });
  }

  private floatText(x: number, y: number, text: string, color: string, cell: number) {
    const t = this.add
      .text(x, y, text, { fontFamily: 'system-ui, sans-serif', fontStyle: 'bold', fontSize: `${Math.max(14, cell * 0.45)}px`, color, stroke: '#000000', strokeThickness: 4 })
      .setOrigin(0.5)
      .setDepth(60);
    this.tweens.add({ targets: t, y: y - cell * 1.2, alpha: 0, duration: 1000, ease: 'Quad.easeOut', onComplete: () => t.destroy() });
  }

  private big(text: string, color: string) {
    this.bigText?.destroy();
    const size = Math.min(this.scale.width, this.scale.height) * 0.16;
    const t = this.add
      .text(this.scale.width / 2, this.scale.height / 2, text, { fontFamily: 'system-ui, sans-serif', fontStyle: '900', fontSize: `${size}px`, color, stroke: '#1a0b2e', strokeThickness: size * 0.12 })
      .setOrigin(0.5)
      .setDepth(100)
      .setScale(0.3);
    this.bigText = t;
    this.tweens.add({ targets: t, scale: 1, duration: 280, ease: 'Back.easeOut' });
    if (text !== 'VICTORY!' && text !== 'DEFEAT' && text !== 'GAME OVER' && text !== 'DRAW') {
      this.tweens.add({ targets: t, alpha: 0, delay: 650, duration: 250, onComplete: () => t.destroy() });
    }
  }

  private shake(intensity: number, duration: number) {
    if (!this.d.reducedMotion) this.cameras.main.shake(duration, intensity);
  }

  private projectile(from: number, count: number) {
    const a = this.views[from];
    const b = this.views[1 - from];
    if (!a || !b) return;
    const start = a.worldCenter(a.opts.cols / 2 - 0.5, a.opts.pitchRow);
    const end = { x: b.root.x + b.width / 2, y: b.root.y };
    const orb = this.add.image(start.x, start.y, 'spark').setTint(0xff3355).setBlendMode('ADD').setScale(0.6 + count * 0.05).setDepth(70);
    const trail = this.add.particles(0, 0, 'spark', {
      follow: orb, scale: { start: 0.35, end: 0 }, lifespan: 300, frequency: 16, tint: 0xff6680, blendMode: 'ADD',
    });
    trail.setDepth(69);
    this.tweens.add({
      targets: orb, x: end.x, y: end.y, duration: 550, ease: 'Sine.easeIn',
      onComplete: () => {
        orb.destroy();
        trail.stop();
        this.time.delayedCall(400, () => trail.destroy());
        this.pop(end.x, end.y, 0xff3355, true);
      },
    });
  }

  private confetti() {
    if (this.d.reducedMotion) return;
    const em = this.add.particles(this.scale.width / 2, -10, 'shard', {
      x: { min: -this.scale.width / 2, max: this.scale.width / 2 },
      speedY: { min: 150, max: 380 },
      speedX: { min: -80, max: 80 },
      rotate: { min: 0, max: 360 },
      scale: { min: 0.12, max: 0.25 },
      lifespan: 3000,
      tint: [0xe8323c, 0x2f6fe8, 0x2fb84a, 0xf2c12e, 0x9b4de0, 0x22c7d8],
      quantity: 4,
      frequency: 30,
    });
    em.setDepth(90);
    this.time.delayedCall(2500, () => em.stop());
  }
}
