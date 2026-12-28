// Uso: node phone.mjs [390x664] [pasta] — no celular: as dicas ficam legíveis no zoom máximo, e o teclado abre e recolhe sem tirar o cursor da tela.
import { chromium } from '@playwright/test';
const [size = '390x664', out] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const ctx = await browser.newContext({
  viewport: { width, height },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3,
});
const p = await ctx.newPage();
let bad = 0;
const ok = (what, good, extra = '') => {
  bad += !good;
  console.log(size, good ? 'ok   ' : 'FALHA', what, extra);
};
p.on('pageerror', (e) => ok('erro na página', false, e.message));
await p.goto('http://localhost:5173/');
await p.fill('#name', 'Ana');
await p.click('text=Abrir uma mesa');
await p.waitForSelector('text=Copiar convite');
await p.evaluate(() => {
  const { send } = window.ladrilho;
  send({ t: 'options', themes: ['mistura'], pages: ['inteira'], level: 2 });
  send({ t: 'start' });
});
await p.waitForSelector('.cluebar', { timeout: 30000 });
await p.waitForTimeout(2600);
const cdp = await ctx.newCDPSession(p);
const touch = (type, pts) =>
  cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: pts.map(([x, y], id) => ({ x, y, id })),
  });
const read = () =>
  p.evaluate(() => {
    const { view: v, useStore } = window.ladrilho;
    const { keys, sel, game } = useStore.getState();
    const g = game.puzzle.grids[0];
    const px = v.fitPx * v.zoom;
    const [x, y] = [v.stage.x + v.stage.w / 2, v.stage.y + v.stage.h / 2];
    const spot = (i) => [
      x + ((i % g.w) - (g.w - 1) / 2 - v.cx) * px,
      y + (Math.floor(i / g.w) - (g.h - 1) / 2 - v.cz) * px * 0.92,
    ];
    const [cx, cy] = spot(sel.cell);
    return {
      px,
      keys,
      sel,
      cursor: [cx, cy],
      seen: cx > 0 && cx < innerWidth && cy > v.stage.y && cy < v.stage.y + v.stage.h,
      letters: Object.values(game.cells).filter((c) => c.ch).length,
      stage: v.stage,
    };
  });
const shot = (name) => out && p.screenshot({ path: `${out}/phone-${width}-${name}.png` });
const rest = () => p.waitForTimeout(800);

let s = await read();
ok('começa sem teclado', s.keys === false);
await shot('comeco');
await p.touchscreen.tap(...s.cursor);
await rest();
let n = await read();
ok(
  'tocar na casa abre o teclado sem virar a palavra',
  n.keys === true && n.sel.cell === s.sel.cell && n.sel.dir === s.sel.dir,
);
for (const l of 'AMO') {
  await p.locator('.keyboard button', { hasText: new RegExp(`^${l}$`) }).tap();
  await p.waitForTimeout(80);
}
ok('escreve', (await read()).letters === 3);
await p.tap('[aria-label="Recolher o teclado"]');
await rest();
ok('recolhe', (await read()).keys === false);

s = await read();
const [x, y] = [s.stage.x + s.stage.w * 0.45, s.stage.y + s.stage.h * 0.4];
for (let i = 0; i < 5; i++) {
  await touch('touchStart', [
    [x - 20, y],
    [x + 20, y],
  ]);
  for (let k = 1; k <= 10; k++) {
    await touch('touchMove', [
      [x - 20 - 9 * k, y],
      [x + 20 + 9 * k, y],
    ]);
    await p.waitForTimeout(12);
  }
  await touch('touchEnd', []);
  await p.waitForTimeout(60);
}
await rest();
s = await read();
await shot('maximo');
// 23 em 256 é o menor corpo que uma dica usa; veja `write`, em textures.ts.
ok('menor letra legível', (s.px * 23) / 256 >= 13, `${((s.px * 23) / 256).toFixed(1)}px`);
await p.tap('[aria-label="Abrir o teclado"]');
await rest();
n = await read();
await shot('teclado');
ok('abrir o teclado mantém o tamanho', Math.abs(n.px / s.px - 1) < 0.05);
ok('a casa em que se escreve aparece', n.seen);
// Nenhum botão pode cobrir outro, o que já aconteceu com o celular deitado.
const covered = () =>
  p.evaluate(() =>
    [...document.querySelectorAll('.play button')]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const top = r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return r.width && !b.contains(top);
      })
      .map((b) => b.getAttribute('aria-label') ?? b.textContent),
  );
const hid = await covered();
await p.tap('[aria-label="Recolher o teclado"]');
await rest();
hid.push(...(await covered()));
ok('nenhum botão coberto', !hid.length, hid.join(', '));
await p.tap('[aria-label="Abrir o teclado"]');
await rest();

await p.tap('[aria-label="Aproximar ou ver a grade inteira"]');
await rest();
await shot('inteira');
n = await read();
await p.touchscreen.tap(n.stage.x + 6, n.stage.y + n.stage.h - 8);
await rest();
ok('tocar na mesa, fora da grade, recolhe', (await read()).keys === false);
await browser.close();
process.exitCode = bad ? 1 : 0;
