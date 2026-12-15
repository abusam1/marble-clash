import Phaser from 'phaser';

/** Marble colours (index = engine colour index). Original palette. */
// ruby, sapphire, emerald, sunflower, amethyst, tangerine, turquoise
export const MARBLE_HEX = ['#ff2a4a', '#1f6bff', '#10c75a', '#ffcc00', '#b04dff', '#ff7b1a', '#00d2c8'];
export const MARBLE_TINT = MARBLE_HEX.map((h) => parseInt(h.slice(1), 16));

const SIZE = 128; // texture resolution; sprites are scaled down to the cell size
const R = SIZE / 2 - 3;

function shade(hex: string, amt: number): string {
  // amt > 0 lightens towards white, < 0 darkens towards black
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt)));
  return `rgb(${ch.join(',')})`;
}

function canvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d')!;
  ctx.translate(SIZE / 2, SIZE / 2);
  return [c, ctx];
}

function clipCircle(ctx: CanvasRenderingContext2D, r = R) {
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
}

/**
 * Glass body: tinted transparent sphere with an internal pattern. Each colour has its own
 * pattern (swirl, cat's eye, spiral, stripes, bubbles, twist, petals) so colours are easy to
 * tell apart, also for colour-blind players. The body rotates when the marble rolls.
 */
function drawBody(ctx: CanvasRenderingContext2D, color: number, seed = color) {
  const hex = MARBLE_HEX[color % MARBLE_HEX.length];
  ctx.save();
  clipCircle(ctx);
  const g = ctx.createRadialGradient(-R * 0.25, -R * 0.3, R * 0.1, 0, 0, R);
  g.addColorStop(0, shade(hex, 0.5));
  g.addColorStop(0.5, hex);
  g.addColorStop(1, shade(hex, -0.55));
  ctx.globalAlpha = 0.92; // slightly see-through glass
  ctx.fillStyle = g;
  ctx.fillRect(-R, -R, R * 2, R * 2);

  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  if ('filter' in ctx) ctx.filter = 'blur(1.2px)';
  ctx.rotate(seed * 1.3);
  const light = shade(hex, 0.8);
  const dark = shade(hex, -0.45);
  const line = (color: string, width: number, alpha: number, path: () => void) => {
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = R * width;
    ctx.beginPath();
    path();
    ctx.stroke();
  };
  switch (color % 7) {
    case 0: // triple swirl
      [[light, 0.17, 0.85], [dark, 0.1, 0.6], ['#fff', 0.05, 0.6]].forEach(([c, w, a], i) => {
        ctx.rotate(2.1 * (i ? 1 : 0));
        line(c as string, w as number, a as number, () => {
          ctx.moveTo(-R * 0.75, R * 0.15);
          ctx.bezierCurveTo(-R * 0.3, -R * 0.55, R * 0.25, R * 0.55, R * 0.75, -R * 0.15);
        });
      });
      break;
    case 1: // cat's eye vane
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.moveTo(-R * 0.9, 0);
      ctx.quadraticCurveTo(0, -R * 0.75, R * 0.9, 0);
      ctx.quadraticCurveTo(0, R * 0.75, -R * 0.9, 0);
      ctx.fill();
      line(dark, 0.08, 0.7, () => { ctx.moveTo(-R * 0.7, 0); ctx.lineTo(R * 0.7, 0); });
      break;
    case 2: // spiral
      line(light, 0.1, 0.85, () => {
        for (let a = 0; a < Math.PI * 4; a += 0.1) ctx.lineTo(Math.cos(a) * a * R * 0.065, Math.sin(a) * a * R * 0.065);
      });
      break;
    case 3: // candy stripes
      [-0.45, 0, 0.45].forEach((y, i) =>
        line(i === 1 ? '#fff' : light, i === 1 ? 0.08 : 0.15, 0.75, () => {
          ctx.moveTo(-R, R * y + R * 0.2);
          ctx.quadraticCurveTo(0, R * y - R * 0.25, R, R * y + R * 0.2);
        }),
      );
      break;
    case 4: // air bubbles
      ctx.fillStyle = light;
      [[-0.35, -0.2, 0.2], [0.3, 0.25, 0.15], [0.05, -0.45, 0.1], [-0.15, 0.45, 0.12], [0.45, -0.25, 0.08]].forEach(([x, y, r]) => {
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(R * x, R * y, R * r, 0, Math.PI * 2);
        ctx.fill();
      });
      break;
    case 5: // twin twist
      for (const k of [1, -1]) {
        line(k > 0 ? light : '#fff', k > 0 ? 0.13 : 0.06, 0.8, () => {
          ctx.moveTo(-R * 0.8, -R * 0.4 * k);
          ctx.bezierCurveTo(-R * 0.2, R * 0.9 * k, R * 0.2, -R * 0.9 * k, R * 0.8, R * 0.4 * k);
        });
      }
      break;
    default: // petals
      ctx.fillStyle = light;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.ellipse(0, -R * 0.38, R * 0.12, R * 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
      }
  }
  ctx.restore();
}

/** Static glass shading: depth, rim refraction, specular highlights. Never rotates. */
function drawGloss(ctx: CanvasRenderingContext2D) {
  ctx.save();
  clipCircle(ctx);
  const depth = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
  depth.addColorStop(0, 'rgba(0,0,0,0)');
  depth.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = depth;
  ctx.fillRect(-R, -R, R * 2, R * 2);

  const caustic = ctx.createRadialGradient(R * 0.35, R * 0.45, 0, R * 0.35, R * 0.45, R * 0.55);
  caustic.addColorStop(0, 'rgba(255,255,255,0.35)');
  caustic.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = caustic;
  ctx.fillRect(-R, -R, R * 2, R * 2);

  ctx.save();
  ctx.translate(-R * 0.33, -R * 0.42);
  ctx.rotate(-0.6);
  ctx.scale(1, 0.55);
  const spec = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.42);
  spec.addColorStop(0, 'rgba(255,255,255,0.95)');
  spec.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(R * 0.42, -R * 0.12, R * 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, R - 1, 0, Math.PI * 2);
  ctx.stroke();
}

function drawStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

function drawBombCore(ctx: CanvasRenderingContext2D) {
  const g = ctx.createRadialGradient(-R * 0.1, -R * 0.1, 0, 0, 0, R * 0.42);
  g.addColorStop(0, '#666');
  g.addColorStop(1, '#0d0d12');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, R * 0.05, R * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9a25a';
  ctx.lineWidth = R * 0.07;
  ctx.beginPath();
  ctx.moveTo(0, -R * 0.33);
  ctx.quadraticCurveTo(R * 0.1, -R * 0.55, R * 0.28, -R * 0.55);
  ctx.stroke();
  const spark = ctx.createRadialGradient(R * 0.3, -R * 0.55, 0, R * 0.3, -R * 0.55, R * 0.22);
  spark.addColorStop(0, 'rgba(255,255,220,1)');
  spark.addColorStop(0.4, 'rgba(255,170,40,0.9)');
  spark.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = spark;
  ctx.beginPath();
  ctx.arc(R * 0.3, -R * 0.55, R * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawStone(ctx: CanvasRenderingContext2D, cracked: boolean) {
  ctx.save();
  clipCircle(ctx);
  const g = ctx.createRadialGradient(-R * 0.3, -R * 0.35, R * 0.1, 0, 0, R);
  g.addColorStop(0, '#b9b4ab');
  g.addColorStop(0.6, '#7a756d');
  g.addColorStop(1, '#3b3833');
  ctx.fillStyle = g;
  ctx.fillRect(-R, -R, R * 2, R * 2);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect((rnd() * 2 - 1) * R, (rnd() * 2 - 1) * R, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  if (cracked) {
    ctx.strokeStyle = 'rgba(20,15,10,0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-R * 0.6, -R * 0.5);
    ctx.lineTo(-R * 0.1, -R * 0.05);
    ctx.lineTo(-R * 0.25, R * 0.3);
    ctx.lineTo(R * 0.2, R * 0.65);
    ctx.moveTo(-R * 0.1, -R * 0.05);
    ctx.lineTo(R * 0.5, -R * 0.25);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, R - 1, 0, Math.PI * 2);
  ctx.stroke();
}

function drawIce(ctx: CanvasRenderingContext2D) {
  ctx.save();
  clipCircle(ctx, R + 2);
  const g = ctx.createLinearGradient(-R, -R, R, R);
  g.addColorStop(0, 'rgba(230,248,255,0.75)');
  g.addColorStop(1, 'rgba(140,200,240,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(-R - 2, -R - 2, R * 2 + 4, R * 2 + 4);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -R * 0.75);
    ctx.moveTo(0, -R * 0.45);
    ctx.lineTo(R * 0.15, -R * 0.6);
    ctx.moveTo(0, -R * 0.45);
    ctx.lineTo(-R * 0.15, -R * 0.6);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Builds every marble and particle texture procedurally (no image assets needed). */
export function createMarbleTextures(scene: Phaser.Scene) {
  if (scene.textures.exists('gloss')) return;
  const add = (key: string, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const [c, ctx] = canvas();
    draw(ctx);
    scene.textures.addCanvas(key, c);
  };
  MARBLE_HEX.forEach((hex, i) => {
    add(`body-${i}`, (ctx) => drawBody(ctx, i));
    add(`bomb-${i}`, (ctx) => {
      drawBody(ctx, i, i + 3);
      drawBombCore(ctx);
    });
    add(`bonus-${i}`, (ctx) => {
      drawBody(ctx, i, i + 5);
      ctx.shadowColor = 'rgba(255,230,120,0.9)';
      ctx.shadowBlur = 12;
      const g = ctx.createLinearGradient(0, -R * 0.5, 0, R * 0.5);
      g.addColorStop(0, '#fff6c0');
      g.addColorStop(1, '#f0a800');
      ctx.fillStyle = g;
      drawStar(ctx, R * 0.5);
      ctx.fill();
    });
  });
  add('rainbow', (ctx) => {
    ctx.save();
    clipCircle(ctx);
    MARBLE_HEX.forEach((hex, i) => {
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, (i / 7) * Math.PI * 2, ((i + 1) / 7) * Math.PI * 2 + 0.02);
      ctx.fill();
    });
    const w = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    w.addColorStop(0, 'rgba(255,255,255,0.85)');
    w.addColorStop(0.35, 'rgba(255,255,255,0.15)');
    w.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = w;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  });
  add('gloss', drawGloss);
  add('stone', (ctx) => drawStone(ctx, false));
  add('stone-cracked', (ctx) => drawStone(ctx, true));
  add('ice', drawIce);
  add('shadow', (ctx) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(0,0,0,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);
  });
  add('spark', (ctx) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-R, -R, R * 2, R * 2);
  });
  add('shard', (ctx) => {
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.6);
    ctx.lineTo(R * 0.3, R * 0.4);
    ctx.lineTo(-R * 0.35, R * 0.2);
    ctx.closePath();
    ctx.fill();
  });
}

/** Texture for a marble's body given its kind/colour/hp. */
export function bodyKey(kind: string, color: number, hp?: number): string {
  if (kind === 'stone') return hp !== undefined && hp <= 1 ? 'stone-cracked' : 'stone';
  if (kind === 'rainbow') return 'rainbow';
  if (kind === 'bomb') return `bomb-${color}`;
  if (kind === 'bonus') return `bonus-${color}`;
  return `body-${Math.max(0, color) % MARBLE_HEX.length}`;
}

/** Renders a single marble to a data URL (used for avatars and menu decorations in React). */
export function marbleDataUrl(color: number, size = 96): string {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d')!;
  ctx.translate(SIZE / 2, SIZE / 2);
  drawBody(ctx, color);
  drawGloss(ctx);
  if (size === SIZE) return c.toDataURL();
  const out = document.createElement('canvas');
  out.width = out.height = size;
  out.getContext('2d')!.drawImage(c, 0, 0, size, size);
  return out.toDataURL();
}
