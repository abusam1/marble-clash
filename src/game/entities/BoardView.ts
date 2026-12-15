import Phaser from 'phaser';
import type { BoardSnapshot, Marble } from '../engine';
import { bodyKey, MARBLE_TINT } from '../effects/textures';
import { THEMES, type ThemeId } from '../effects/themes';

interface MarbleSprite {
  c: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  gloss: Phaser.GameObjects.Image;
  ice: Phaser.GameObjects.Image;
  id: number;
  key: string;
  col: number;
  row: number;
  size: number; // per-marble size variation
}

export interface BoardViewOptions {
  cols: number;
  rows: number;
  pitchRow: number;
  theme: ThemeId;
  own: boolean;
  attackDelay: number;
}

/** Renders one board: themed playfield, pitch line, selection, danger, incoming attacks and pooled marble sprites. */
export class BoardView {
  readonly root: Phaser.GameObjects.Container;
  cell = 40;
  pad = 10;
  private bg: Phaser.GameObjects.Image;
  private frame: Phaser.GameObjects.Graphics;
  private overlay: Phaser.GameObjects.Graphics;
  private layer: Phaser.GameObjects.Container;
  private attackText: Phaser.GameObjects.Text;
  private sprites = new Map<number, MarbleSprite>();
  private pool: MarbleSprite[] = [];
  private last?: BoardSnapshot;
  private pulse = 0;
  selected = -1;
  dead = false;

  constructor(private scene: Phaser.Scene, readonly opts: BoardViewOptions) {
    this.frame = scene.add.graphics();
    this.bg = scene.add.image(0, 0, '__WHITE').setOrigin(0);
    this.overlay = scene.add.graphics();
    this.layer = scene.add.container(0, 0);
    this.attackText = scene.add
      .text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontStyle: 'bold', fontSize: '16px', color: '#ffffff', stroke: '#7a0010', strokeThickness: 4 })
      .setOrigin(0.5, 1);
    this.root = scene.add.container(0, 0, [this.frame, this.bg, this.overlay, this.layer, this.attackText]);
  }

  get width() {
    return this.opts.cols * this.cell + this.pad * 2;
  }
  get height() {
    return this.opts.rows * this.cell + this.pad * 2;
  }

  setTheme(theme: ThemeId) {
    this.opts.theme = theme;
    this.drawBackground();
  }

  /** Positions the board (top-left at x,y) with a given cell size. */
  layout(x: number, y: number, cell: number) {
    const changed = Math.abs(cell - this.cell) > 0.01;
    this.root.setPosition(x, y);
    this.cell = cell;
    this.pad = Math.round(cell * 0.22);
    if (changed || this.bg.texture.key === '__WHITE') {
      this.drawBackground();
      for (const s of this.sprites.values()) this.place(s, s.col, s.row, false);
    }
    this.attackText.setPosition(this.width / 2, -4).setFontSize(Math.max(11, cell * 0.34));
    this.drawOverlay();
  }

  private drawBackground() {
    const w = Math.round(this.opts.cols * this.cell);
    const h = Math.round(this.opts.rows * this.cell);
    if (w < 4 || h < 4) return;
    const key = `board-${this.opts.theme}-${w}x${h}`;
    if (!this.scene.textures.exists(key)) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      THEMES[this.opts.theme].draw(c.getContext('2d')!, w, h);
      this.scene.textures.addCanvas(key, c);
    }
    this.bg.setTexture(key).setPosition(this.pad, this.pad).setDisplaySize(w, h);
    const t = THEMES[this.opts.theme];
    this.frame.clear();
    this.frame.fillStyle(0x000000, 0.35).fillRoundedRect(4, 6, this.width, this.height, this.pad);
    this.frame.fillStyle(t.frame, 1).fillRoundedRect(0, 0, this.width, this.height, this.pad);
    this.frame.lineStyle(2, 0xffffff, 0.18).strokeRoundedRect(1, 1, this.width - 2, this.height - 2, this.pad);
  }

  cellCenter(col: number, row: number) {
    return { x: this.pad + (col + 0.5) * this.cell, y: this.pad + (this.opts.rows - 1 - row + 0.5) * this.cell };
  }

  worldCenter(col: number, row: number) {
    const p = this.cellCenter(col, row);
    return { x: this.root.x + p.x, y: this.root.y + p.y };
  }

  /** Column/row under a world point, or null if outside the playfield. */
  hit(wx: number, wy: number): { col: number; row: number } | null {
    const x = wx - this.root.x - this.pad;
    const y = wy - this.root.y - this.pad;
    if (x < 0 || y < 0 || x >= this.opts.cols * this.cell || y >= this.opts.rows * this.cell) return null;
    return { col: Math.floor(x / this.cell), row: this.opts.rows - 1 - Math.floor(y / this.cell) };
  }

  contains(wx: number, wy: number) {
    return wx >= this.root.x && wy >= this.root.y && wx <= this.root.x + this.width && wy <= this.root.y + this.height;
  }

  // ---------- marbles ----------

  private obtain(): MarbleSprite {
    const s = this.pool.pop();
    if (s) {
      s.c.setVisible(true).setAlpha(1).setScale(1);
      s.body.clearTint();
      return s;
    }
    const shadow = this.scene.add.image(0, 0, 'shadow');
    const body = this.scene.add.image(0, 0, 'body-0');
    const gloss = this.scene.add.image(0, 0, 'gloss');
    const ice = this.scene.add.image(0, 0, 'ice');
    const c = this.scene.add.container(0, 0, [shadow, body, gloss, ice]);
    this.layer.add(c);
    return { c, shadow, body, gloss, ice, id: 0, key: '', col: 0, row: 0, size: 1 };
  }

  private release(s: MarbleSprite) {
    this.scene.tweens.killTweensOf([s.c, s.body]);
    s.c.setVisible(false);
    this.sprites.delete(s.id);
    this.pool.push(s); // object pooling: sprites are reused instead of re-created
  }

  private skin(s: MarbleSprite, m: Marble) {
    const key = `${m.kind}:${m.color}:${m.hp ?? ''}`;
    if (key === s.key) return;
    s.key = key;
    const base = m.kind === 'frozen' ? bodyKey('normal', m.color) : bodyKey(m.kind, m.color, m.hp);
    s.body.setTexture(base);
    s.gloss.setVisible(m.kind !== 'stone');
    s.ice.setVisible(m.kind === 'frozen');
    this.size(s);
  }

  private size(s: MarbleSprite) {
    const d = this.cell * 0.98 * s.size; // marbles nearly touch, like a packed tray
    s.body.setDisplaySize(d, d);
    s.gloss.setDisplaySize(d, d);
    s.ice.setDisplaySize(d * 1.04, d * 1.04);
    s.shadow.setDisplaySize(d * 1.05, d * 0.6).setPosition(this.cell * 0.07, this.cell * 0.36);
  }

  private place(s: MarbleSprite, col: number, row: number, animate: boolean, from?: { x: number; y: number }) {
    const p = this.cellCenter(col, row);
    this.size(s);
    const moveRows = row - s.row;
    // wrap-around: across the pitch line, or from the top cell of a column to the bottom one
    const wrap = Math.abs(col - s.col) > 1 || Math.abs(row - s.row) === this.opts.rows - 1;
    s.col = col;
    s.row = row;
    if (!animate) {
      this.scene.tweens.killTweensOf(s.c);
      s.c.setPosition(p.x, p.y);
      return;
    }
    if (from) s.c.setPosition(from.x, from.y);
    this.scene.tweens.killTweensOf(s.c);
    if (wrap) {
      // pitch line wrap-around: shrink out, reappear on the other side
      this.scene.tweens.chain({
        targets: s.c,
        tweens: [
          { scale: 0.4, alpha: 0, duration: 70 },
          { x: p.x, y: p.y, duration: 0 },
          { scale: 1, alpha: 1, duration: 110, ease: 'Back.easeOut' },
        ],
      });
      return;
    }
    const dist = Math.hypot(p.x - s.c.x, p.y - s.c.y) / this.cell;
    this.scene.tweens.add({
      targets: s.c,
      x: p.x,
      y: p.y,
      duration: from ? 260 + dist * 25 : 110 + Math.min(dist, 4) * 25,
      ease: from ? (from.y < p.y ? 'Bounce.easeOut' : 'Back.easeOut') : 'Quad.easeOut',
    });
    // rolling: the glass body (with its inner pattern) rotates while highlights stay fixed
    const roll = (p.x - s.c.x) / this.cell + moveRows;
    if (roll) this.scene.tweens.add({ targets: s.body, angle: s.body.angle + roll * 70, duration: 160, ease: 'Quad.easeOut' });
  }

  /**
   * Syncs sprites with an authoritative board snapshot.
   * `popped` = ids removed by matches/explosions (they get an elimination effect).
   */
  update(b: BoardSnapshot, popped: Map<number, { x: number; y: number }>, spawned: Map<number, { from: 'top' | 'bottom'; attack?: boolean }>, onPop: (x: number, y: number, tint: number, big: boolean) => void) {
    const seen = new Set<number>();
    const first = !this.last;
    b.cols.forEach((col, c) =>
      col.forEach((m, r) => {
        if (!m) return;
        seen.add(m.id);
        let s = this.sprites.get(m.id);
        if (!s) {
          s = this.obtain();
          s.id = m.id;
          s.key = '';
          s.size = 0.95 + ((m.id * 7919) % 6) / 100; // slight natural size variation
          s.col = c;
          s.row = r;
          s.body.angle = (m.id * 47) % 360;
          this.sprites.set(m.id, s);
          this.skin(s, m);
          if (first) this.place(s, c, r, false);
          else {
            const info = spawned.get(m.id);
            // marbles enter from the side they were added on: above the board or below it
            this.place(s, c, r, true, this.cellCenter(c, info?.from === 'bottom' ? -2 : this.opts.rows + 1));
            if (info?.attack) s.body.setTint(0xff9a9a); // attack marbles flash red briefly
            this.scene.time.delayedCall(450, () => s!.body.clearTint());
          }
          return;
        }
        this.skin(s, m);
        if (s.col !== c || s.row !== r) this.place(s, c, r, true);
      }),
    );
    for (const s of [...this.sprites.values()]) {
      if (seen.has(s.id)) continue;
      if (popped.has(s.id)) {
        const tint = s.key.startsWith('rainbow') ? 0xffffff : MARBLE_TINT[Math.max(0, Number(s.key.split(':')[1])) % MARBLE_TINT.length] ?? 0xffffff;
        const to = popped.get(s.id)!;
        const big = s.key.startsWith('bomb');
        this.scene.tweens.killTweensOf(s.c);
        this.sprites.delete(s.id);
        // the matched marbles roll together and clink, flash white, then burst
        this.scene.tweens.chain({
          targets: s.c,
          tweens: [
            { x: s.c.x + (to.x - s.c.x) * 0.45, y: s.c.y + (to.y - s.c.y) * 0.45, scale: 1.1, duration: 130, ease: 'Quad.easeIn' },
            {
              scale: 1.5, alpha: 0, duration: 150, ease: 'Quad.easeOut',
              onStart: () => {
                s.body.setTintFill(0xffffff);
                onPop(this.root.x + s.c.x, this.root.y + s.c.y, tint, big);
              },
            },
          ],
          onComplete: () => {
            s.c.setVisible(false);
            this.pool.push(s);
          },
        });
      } else this.release(s);
    }
    this.last = b;
    this.dead = !b.alive;
    this.drawOverlay();
  }

  /** Pitch line, selected column, near-full columns and the incoming-attack meter. */
  drawOverlay(time = this.pulse) {
    this.pulse = time;
    const g = this.overlay;
    const { cols, rows, pitchRow } = this.opts;
    const cell = this.cell;
    const pad = this.pad;
    const t = THEMES[this.opts.theme];
    g.clear();
    const wave = 0.5 + 0.5 * Math.sin(time / 220);

    // pitch line
    const py = pad + (rows - 1 - pitchRow) * cell;
    g.fillStyle(t.pitch, 0.2 + wave * 0.06).fillRect(pad, py, cols * cell, cell);
    g.lineStyle(Math.max(2, cell * 0.06), t.pitch, 0.9);
    g.lineBetween(pad, py, pad + cols * cell, py).lineBetween(pad, py + cell, pad + cols * cell, py + cell);
    const a = cell * 0.18; // wrap-around arrows at both ends
    g.fillStyle(t.pitch, 0.9);
    g.fillTriangle(pad * 0.15, py + cell / 2, pad * 0.85, py + cell / 2 - a, pad * 0.85, py + cell / 2 + a);
    const rx = pad + cols * cell;
    g.fillTriangle(rx + pad * 0.85, py + cell / 2, rx + pad * 0.15, py + cell / 2 - a, rx + pad * 0.15, py + cell / 2 + a);

    // danger: columns close to overflowing
    this.last?.cols.forEach((col, c) => {
      const n = col.filter(Boolean).length;
      if (n >= rows - 1) {
        g.fillStyle(0xff1030, (n >= rows ? 0.35 : 0.18) + wave * 0.15).fillRect(pad + c * cell, pad, cell, cell * 2);
      }
    });

    // selected column
    if (this.opts.own && this.selected >= 0 && !this.dead) {
      g.fillStyle(0xffffff, 0.1).fillRect(pad + this.selected * cell, pad, cell, rows * cell);
      g.lineStyle(Math.max(2, cell * 0.07), 0xffffff, 0.85).strokeRoundedRect(pad + this.selected * cell + 1, pad + 1, cell - 2, rows * cell - 2, cell * 0.2);
    }

    // incoming attacks
    const pending = this.last?.pending ?? [];
    if (pending.length) {
      const total = pending.reduce((s, p) => s + p.count, 0);
      const soonest = Math.min(...pending.map((p) => p.ticksLeft));
      const types = [...new Set(pending.map((p) => (p.type === 'marbles' ? 'MARBLES' : p.type === 'stone' ? 'STONE' : 'FREEZE')))].join(' + ');
      this.attackText.setText(`⚠ INCOMING ${types} ×${total}`).setAlpha(0.7 + wave * 0.3);
      const w = this.width * Math.max(0, Math.min(1, soonest / this.opts.attackDelay));
      g.fillStyle(0x000000, 0.4).fillRect(0, -3, this.width, 5);
      g.fillStyle(0xff2040, 1).fillRect(0, -3, w, 5);
    } else this.attackText.setText('');

    if (this.dead) g.fillStyle(0x000000, 0.45).fillRoundedRect(0, 0, this.width, this.height, pad);
  }

  destroy() {
    this.root.destroy(true);
  }
}
