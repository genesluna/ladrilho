// Uso: node pinch.mjs [pasta] — pinça com dois dedos no celular: aproxima, afasta e confere se o ponto entre os dedos fica no lugar.
import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('erro:', e.message));
await p.goto('http://localhost:5173/');
await p.fill('#name', 'Ana');
await p.click('text=Abrir uma mesa');
await p.waitForSelector('text=Copiar convite');
await p.evaluate(() => {
  const { send } = window.ladrilho;
  send({ t: 'options', themes: ['mistura'], pages: ['inteira'], level: 2 });
  send({ t: 'start' });
});
await p.waitForSelector('.cluebar', { timeout: 60000 });
await p.waitForTimeout(3000);
const cdp = await ctx.newCDPSession(p);
const touch = (type, pts) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
  });
const state = () =>
  p.evaluate(() => {
    const { view: v } = window.ladrilho;
    return {
      zoom: v.zoom,
      cx: v.cx,
      cz: v.cz,
      px: v.fitPx,
      sx: v.stage.x + v.stage.w / 2,
      sy: v.stage.y + v.stage.h / 2,
    };
  });
const under = (s, x, y) =>
  [s.cx + (x - s.sx) / (s.px * s.zoom), s.cz + (y - s.sy) / (s.px * s.zoom)].map(
    (n) => +n.toFixed(2),
  );
async function pinch(x, y, from, to) {
  await touch('touchStart', [
    [x - from, y],
    [x + from, y],
  ]);
  for (let k = 1; k <= 15; k++) {
    const d = from + ((to - from) * k) / 15;
    await touch('touchMove', [
      [x - d, y],
      [x + d, y],
    ]);
    await p.waitForTimeout(16);
  }
  await touch('touchEnd', []);
  await p.waitForTimeout(500);
}
const show = async (name, x, y) => {
  const s = await state();
  console.log(
    name.padEnd(9),
    'zoom',
    s.zoom.toFixed(2),
    'casa entre os dedos',
    under(s, x, y).join(' '),
  );
  if (out) await p.screenshot({ path: `${out}/${name}.png` });
};
const [x, y] = [150, 260];
await show('antes', x, y);
await pinch(x, y, 40, 75);
await show('abriu', x, y);
await pinch(x, y, 90, 25);
await show('fechou', x, y);
console.log('página do navegador ampliada?', await p.evaluate(() => visualViewport.scale));
await browser.close();
