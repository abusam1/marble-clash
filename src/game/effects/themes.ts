export type ThemeId = 'wood' | 'garden' | 'desert' | 'concrete' | 'neon';

export interface Theme {
  id: ThemeId;
  name: string;
  /** CSS background of the page behind the boards. */
  page: string;
  /** Pitch line colour (0xRRGGBB). */
  pitch: number;
  frame: number;
  draw(ctx: CanvasRenderingContext2D, w: number, h: number): void;
}

function noise(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, light: string, dark: string, size = 2, seed = 3) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rnd() > 0.5 ? light : dark;
    ctx.fillRect(rnd() * w, rnd() * h, size + rnd() * size, size + rnd() * size);
  }
}

function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, a = 0.45) {
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export const THEMES: Record<ThemeId, Theme> = {
  wood: {
    id: 'wood',
    name: 'Wooden Arena',
    page: 'radial-gradient(circle at 50% 30%, #5a3a22, #24150b)',
    pitch: 0xffd27a,
    frame: 0x3a2412,
    draw(ctx, w, h) {
      ctx.fillStyle = '#9a6435';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.strokeStyle = `rgba(${60 + ((y * 37) % 40)},30,10,${0.12 + ((y * 13) % 10) / 60})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 20) ctx.lineTo(x, y + Math.sin(x / 60 + y / 25) * 2.5);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      for (let x = w / 7; x < w; x += w / 7) ctx.fillRect(x - 1, 0, 2, h);
      vignette(ctx, w, h);
    },
  },
  garden: {
    id: 'garden',
    name: 'Green Garden',
    page: 'radial-gradient(circle at 50% 30%, #2f6b33, #0f2a12)',
    pitch: 0xfff3a0,
    frame: 0x1d3d17,
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#4f9a3c');
      g.addColorStop(1, '#2f6b26');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      let s = 11;
      const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < (w * h) / 40; i++) {
        const x = rnd() * w;
        const y = rnd() * h;
        ctx.strokeStyle = rnd() > 0.5 ? 'rgba(140,210,90,0.35)' : 'rgba(20,70,20,0.35)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rnd() - 0.5) * 4, y - 4 - rnd() * 6);
        ctx.stroke();
      }
      vignette(ctx, w, h, 0.4);
    },
  },
  desert: {
    id: 'desert',
    name: 'Desert Ground',
    page: 'radial-gradient(circle at 50% 30%, #c98d4d, #5c3516)',
    pitch: 0xffffff,
    frame: 0x7a4a1f,
    draw(ctx, w, h) {
      ctx.fillStyle = '#d9a866';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) {
        ctx.strokeStyle = 'rgba(150,95,40,0.22)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        const y0 = (i / 14) * h;
        ctx.moveTo(0, y0);
        for (let x = 0; x <= w; x += 10) ctx.lineTo(x, y0 + Math.sin(x / 45 + i) * 8);
        ctx.stroke();
      }
      noise(ctx, w, h, (w * h) / 60, 'rgba(255,235,190,0.3)', 'rgba(120,70,20,0.2)', 1);
      vignette(ctx, w, h, 0.35);
    },
  },
  concrete: {
    id: 'concrete',
    name: 'Concrete Arena',
    page: 'radial-gradient(circle at 50% 30%, #5d6168, #1d1f23)',
    pitch: 0xffc400,
    frame: 0x2a2c30,
    draw(ctx, w, h) {
      ctx.fillStyle = '#8b8f96';
      ctx.fillRect(0, 0, w, h);
      noise(ctx, w, h, (w * h) / 25, 'rgba(255,255,255,0.12)', 'rgba(0,0,0,0.16)', 1.5);
      ctx.strokeStyle = 'rgba(40,40,45,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, 0);
      ctx.lineTo(w * 0.2, h * 0.3);
      ctx.lineTo(w * 0.15, h * 0.55);
      ctx.moveTo(w * 0.85, h);
      ctx.lineTo(w * 0.7, h * 0.7);
      ctx.lineTo(w * 0.78, h * 0.5);
      ctx.stroke();
      vignette(ctx, w, h, 0.4);
    },
  },
  neon: {
    id: 'neon',
    name: 'Neon Arcade',
    page: 'radial-gradient(circle at 50% 30%, #2a0f4d, #07020f)',
    pitch: 0xff3df2,
    frame: 0x16052b,
    draw(ctx, w, h) {
      ctx.fillStyle = '#0b0420';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(80,220,255,0.25)';
      ctx.lineWidth = 1;
      const step = w / 14;
      for (let x = 0; x <= w; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,60,240,0.18)');
      g.addColorStop(1, 'rgba(60,200,255,0.18)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    },
  },
};

export const THEME_LIST = Object.values(THEMES);
