// Renders the game logo and app icon to PNG (run through Vite + a headless browser, see README).
import { marbleDataUrl } from '../src/game/effects/textures';

const load = (src: string) => new Promise<HTMLImageElement>((r) => { const i = new Image(); i.onload = () => r(i); i.src = src; });

async function drawWord(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, top: string, mid: string, bottom: string, edge: string, tilt: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.font = `${size}px "Archivo Black", "Anton", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  // 3D extrusion
  for (let d = 18; d > 0; d -= 2) {
    ctx.fillStyle = edge;
    ctx.fillText(text, 0, d);
  }
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 22;
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = '#140a26';
  ctx.strokeText(text, 0, 0);
  ctx.shadowColor = 'transparent';
  const g = ctx.createLinearGradient(0, -size * 0.45, 0, size * 0.45);
  g.addColorStop(0, top);
  g.addColorStop(0.5, mid);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillText(text, 0, 0);
  // glossy top highlight
  ctx.save();
  ctx.beginPath();
  ctx.rect(-2000, -size * 0.5, 4000, size * 0.42);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillText(text, 0, 0);
  ctx.restore();
  ctx.restore();
}

async function main() {
  await document.fonts.load('100px "Archivo Black"');
  const c = document.getElementById('c') as HTMLCanvasElement;
  const ctx = c.getContext('2d')!;
  const W = c.width;
  const m = await Promise.all([0, 1, 2, 3, 4, 5, 6].map((i) => load(marbleDataUrl(i, 128))));

  // burst behind the words
  const burst = ctx.createRadialGradient(W / 2, 380, 20, W / 2, 380, 370);
  burst.addColorStop(0, 'rgba(255,230,140,0.55)');
  burst.addColorStop(1, 'rgba(255,230,140,0)');
  ctx.fillStyle = burst;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2, 380);
    const a = (i / 16) * Math.PI * 2;
    ctx.arc(W / 2, 380, 370, a, a + 0.12);
    ctx.fill();
  }

  // marbles scattered around the title
  const spots: [number, number, number, number][] = [
    [140, 170, 150, 0], [1270, 160, 140, 1], [90, 560, 120, 2], [1300, 590, 130, 3],
    [300, 660, 95, 4], [1110, 680, 90, 5], [700, 80, 105, 6], [1190, 390, 80, 0], [215, 390, 78, 1],
  ];
  for (const [x, y, s, i] of spots) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(x + s * 0.08, y + s * 0.42, s * 0.42, s * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(m[i], x - s / 2, y - s / 2, s, s);
    ctx.restore();
  }

  await drawWord(ctx, 'MARBLE', W / 2, 270, 190, '#fff6c8', '#ffc928', '#e8730c', '#7a2e05', -0.04);
  await drawWord(ctx, 'CLASH', W / 2 + 10, 480, 210, '#e6fbff', '#53c8ff', '#1f5fe0', '#0b2468', 0.03);

  // spark where the words collide
  const spark = (x: number, y: number, r: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#fffbe0';
    ctx.shadowColor = '#ffd23a';
    ctx.shadowBlur = 30;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const rr = i % 2 ? r * 0.3 : r;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.fill();
    ctx.restore();
  };
  spark(1030, 372, 46);
  spark(375, 380, 30);

  // app icon: one big marble with a spark
  const ic = (document.getElementById('i') as HTMLCanvasElement).getContext('2d')!;
  const bg = ic.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#1f3b66');
  bg.addColorStop(1, '#0c1424');
  ic.fillStyle = bg;
  ic.beginPath();
  ic.roundRect(0, 0, 512, 512, 110);
  ic.fill();
  ic.drawImage(m[1], 96, 96, 320, 320);
  ic.drawImage(m[0], 300, 280, 150, 150);
  ic.drawImage(m[3], 70, 300, 120, 120);
  (window as unknown as { done: boolean }).done = true;
}
void main();
