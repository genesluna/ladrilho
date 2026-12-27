// Uso: node zoom.mjs [pasta] — mede se a câmera fica quieta enquanto se joga, em vários tamanhos de tela.
import { chromium } from '@playwright/test';
const out = process.argv[2];
const SIZES = [
  [390, 844],
  [360, 640],
  [412, 915],
  [460, 991],
  [768, 1024],
  [844, 390],
];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const probe = async (kind, [width, height]) => {
  const p = await (
    await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: true })
  ).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://localhost:5173/');
  await p.fill('#name', 'Ana');
  await p.click('text=Abrir uma mesa');
  await p.waitForSelector('text=Copiar convite');
  await p.evaluate((kind) => {
    const { send } = window.ladrilho;
    send({ t: 'options', themes: ['mistura'], pages: [kind] });
    send({ t: 'start' });
  }, kind);
  await p.waitForSelector('.cluebar', { timeout: 60000 });
  await p.waitForTimeout(3000);
  const watch = (busy) =>
    p.evaluate(async (busy) => {
      const { view, useStore } = window.ladrilho;
      const zooms = [];
      let pans = 0;
      let last = `${view.cx},${view.cz}`;
      const end = performance.now() + 4000;
      let next = 0;
      let id = 0;
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        if (busy && performance.now() > next) {
          next = performance.now() + 500;
          const { puzzle } = useStore.getState().game;
          const w = puzzle.words[(id += 3) % puzzle.words.length];
          const g = puzzle.grids[w.on];
          useStore.setState({ sel: { cell: g.at + w.row * g.w + w.col, dir: w.dir } });
        }
        zooms.push(view.zoom);
        const now = `${view.cx},${view.cz}`;
        if (now !== last) pans++;
        last = now;
      }
      const changes = zooms.filter((z, i) => i && Math.abs(z - zooms[i - 1]) > 1e-4).length;
      return {
        mudancas: changes,
        min: +Math.min(...zooms).toFixed(2),
        max: +Math.max(...zooms).toFixed(2),
        pans,
      };
    }, busy);
  const still = await watch(false);
  const playing = await watch(true);
  if (out) await p.screenshot({ path: `${out}/${kind}-${width}x${height}.png` });
  await p.close();
  return `${kind.padEnd(8)} ${`${width}x${height}`.padEnd(9)} parado: ${still.mudancas} mudanças (${still.min} a ${still.max})  jogando: ${playing.mudancas} (${playing.min} a ${playing.max}), ${playing.pans} deslocamentos ${errors.join()}`;
};
// Poucas de cada vez: muitas cenas 3D juntas atrasariam os quadros e a medida.
for (const kind of ['inteira', 'dividida'])
  for (let i = 0; i < SIZES.length; i += 3)
    console.log((await Promise.all(SIZES.slice(i, i + 3).map((s) => probe(kind, s)))).join('\n'));
await browser.close();
