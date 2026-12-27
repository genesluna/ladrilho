// Uso: node scenery.mjs <pasta> [cenário...] — fotografa cada cenário na espera e em jogo, com as doze cores na mesa, no computador e no celular.
import { chromium } from '@playwright/test';
const [out, ...picked] = process.argv.slice(2);
const list = picked.length
  ? picked
  : ['madeira', 'praia', 'boteco', 'revista', 'biblioteca', 'atelie', 'laboratorio', 'palco'];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const sizes = {
  mesa: { viewport: { width: 1440, height: 860 } },
  celular: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};
let bad = 0;
async function run(scenery, size) {
  const name = `${scenery}-${size}`;
  const ctx = await browser.newContext(sizes[size]);
  const p = await ctx.newPage();
  const fail = (m) => (bad++, console.log(name, 'erro:', m));
  p.on('pageerror', (e) => fail(e.message));
  p.on(
    'console',
    (m) =>
      ['error', 'warning'].includes(m.type()) &&
      /THREE|shader|WebGL/i.test(m.text()) &&
      !/ReadPixels|deprecated/.test(m.text()) &&
      fail(m.text()),
  );
  await p.goto('http://localhost:5173/');
  await p.fill('#name', 'Ana');
  await p.click('text=Abrir uma mesa');
  await p.waitForSelector('text=Copiar convite');
  const pick = (s) =>
    p.evaluate(
      (scenery) =>
        window.ladrilho.send({
          t: 'options',
          themes: ['mistura'],
          pages: ['inteira'],
          level: 2,
          scenery,
        }),
      s,
    );
  // Ida e volta: a troca com a mesa já posta não pode deixar resto do cenário anterior.
  for (const s of [...list, scenery]) {
    await pick(s);
    await p.waitForTimeout(250);
  }
  await p
    .waitForFunction((s) => document.documentElement.dataset.scenery === s, scenery, {
      timeout: 5000,
    })
    .catch(() => fail('o cenário não trocou'));
  await p.waitForTimeout(1800);
  await p.screenshot({ path: `${out}/${name}-espera.png` });
  await p.evaluate(() => window.ladrilho.send({ t: 'start' }));
  await p.waitForSelector('.cluebar', { timeout: 30000 });
  await p.waitForTimeout(2600);
  await p.screenshot({ path: `${out}/${name}-jogo.png` });
  // Só nesta tela: palavras a lápis e esmaltadas em todas as cores, e doze pessoas com o cursor na grade.
  await p.evaluate(() => {
    const { useStore } = window.ladrilho;
    const s = useStore.getState();
    const { words, grids } = s.game.puzzle;
    const cells = { ...s.game.cells };
    const at = (w, k) =>
      grids[w.on].at +
      (w.row + (w.dir === 'D' ? k : 0)) * grids[w.on].w +
      w.col +
      (w.dir === 'A' ? k : 0);
    const across = words.filter((w) => w.dir === 'A' && w.len > 2);
    across.slice(0, 18).forEach((w, n) => {
      for (let k = 0; k < w.len; k++)
        cells[at(w, k)] = {
          ...cells[at(w, k)],
          ch: 'LADRILHO'[k % 8],
          pen: n % 12,
          locked: n < 12,
          color: n < 12 ? n : null,
        };
    });
    const w3 = (i) => 2 + (i % 3);
    const spare = words.filter((w) => w.dir === 'D' && w.len > 4);
    const players = Array.from({ length: 12 }, (_, i) => ({
      ...s.players[0],
      id: i ? `x${i}` : s.me,
      name: `Cor ${i}`,
      color: i,
      avatar: i,
      cursor: i ? { cell: at(spare[i % spare.length], w3(i)), dir: 'D' } : null,
    }));
    useStore.setState({
      players,
      game: { ...s.game, cells },
      sel: { cell: at(spare[0], 1), dir: 'D' },
    });
  });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/${name}-cores.png` });
  const fps = await p.evaluate(
    () =>
      new Promise((done) => {
        let n = 0;
        const t = performance.now();
        const f = () => (
          ++n,
          performance.now() - t < 2000 ? requestAnimationFrame(f) : done(Math.round(n / 2))
        );
        f();
      }),
  );
  console.log(name, 'ok', fps, 'quadros por segundo');
  await ctx.close();
}
await Promise.all(
  list.flatMap((s) =>
    Object.keys(sizes).map((size) =>
      run(s, size).catch((e) => (bad++, console.log(s, size, e.message.split('\n')[0]))),
    ),
  ),
);
await browser.close();
process.exitCode = bad ? 1 : 0;
