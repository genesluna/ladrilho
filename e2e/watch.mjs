// Uso: node watch.mjs [ms por letra] [pasta] — partida para assistir: abre duas janelas e joga devagar.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
const [pace = '130', out] = process.argv.slice(2);
const BEAT = +pace;
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
const bank = new Map();
for (const f of readdirSync('../apps/nest-server/words').filter((f) => f.endsWith('.txt')))
  for (const l of readFileSync(`../apps/nest-server/words/${f}`, 'utf8').split('\n'))
    if (l.includes('|')) {
      const [a, c] = l.split('|');
      bank.set(`${c.trim()}/${plain(a).length}`, plain(a));
    }

// Sem estas opções o Chrome congela a janela que fica atrás de outra.
const browser = await chromium.launch({
  channel: 'chrome',
  headless: false,
  args: [
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-background-timer-throttling',
    '--mute-audio',
  ],
});
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(name, avatar, color, url) {
  const page = await (await browser.newContext({ viewport: null })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.addInitScript(
    ([a, c]) => {
      localStorage.setItem('ladrilho.bicho', a);
      localStorage.setItem('ladrilho.cor', c);
    },
    [String(avatar), String(color)],
  );
  await page.goto(url);
  await page.fill('#name', '');
  await page.type('#name', name, { delay: 90 });
  return page;
}
async function place(page, left, top, width, height) {
  const cdp = await page.context().newCDPSession(page);
  const { windowId } = await cdp.send('Browser.getWindowForTarget');
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left, top, width, height } });
}
const state = (p) =>
  p.evaluate(() => {
    const s = window.ladrilho.useStore.getState();
    return {
      phase: s.phase,
      reveal: !!s.reveal,
      game: s.game,
      open: s.game?.puzzle.grids.at(-1).page,
    };
  });
const calm = (p) =>
  p.waitForFunction(() => !window.ladrilho.useStore.getState().reveal, null, { timeout: 120000 });

async function write(p, id, text) {
  await p.evaluate((id) => {
    const { useStore, send } = window.ladrilho;
    const { puzzle } = useStore.getState().game;
    const w = puzzle.words[id];
    const g = puzzle.grids[w.on];
    const sel = { cell: g.at + w.row * g.w + w.col, dir: w.dir };
    useStore.setState({ sel });
    send({ t: 'cursor', ...sel });
  }, id);
  await sleep(BEAT * 2);
  for (const c of text) {
    await p.keyboard.press(c);
    await sleep(BEAT * (0.7 + Math.random() * 0.6));
  }
}

const ana = await open('Ana', 23, 0, 'http://localhost:5173/');
const { w, h } = await ana.evaluate(() => ({ w: screen.availWidth, h: screen.availHeight }));
const side = Math.min(460, Math.round(w * 0.3));
await place(ana, 0, 0, w - side, h);
await sleep(800);
await ana.click('text=Abrir uma mesa');
await ana.waitForSelector('text=Copiar convite');
await ana.evaluate(() => {
  const { useStore, send } = window.ladrilho;
  send({
    t: 'options',
    themes: useStore.getState().themes,
    pages: ['dividida', 'dividida'],
    level: 3,
  });
});
const bia = await open('Bia', 41, 5, ana.url());
await place(bia, w - side, 0, side, h);
await sleep(2500);
await bia.click('text=Entrar na mesa');
await sleep(2000);
await ana.click('text=Começar');
await ana.waitForSelector('.cluebar', { timeout: 60000 });
await sleep(3000);

for (let page = 0; ; page++) {
  const { game } = await state(ana);
  const mine = game.puzzle.words.filter((x) => game.puzzle.grids[x.on].page === page);
  const text = (x) => bank.get(`${x.clue}/${x.len}`);
  // Na primeira página, um palpite errado de propósito e uma conferência votada.
  if (page === 0) {
    const [a, b] = mine.filter((x) => x.len > 4).sort((x, y) => y.len - x.len);
    const slip = text(b).slice(0, -1) + (text(b).at(-1) === 'A' ? 'E' : 'A');
    await Promise.all([write(ana, a.id, text(a)), write(bia, b.id, slip)]);
    await sleep(1200);
    await ana.click('.check');
    await sleep(1800);
    await bia.click('.vote .primary');
    await sleep(500);
    await calm(ana);
    await calm(bia);
    await sleep(1500);
    await write(bia, b.id, text(b));
  }
  const queue = mine.slice();
  const play = async (p) => {
    for (let x; (x = queue.shift());) {
      const now = (await state(p)).game;
      const g = now.puzzle.grids[x.on];
      const cells = Array.from(
        { length: x.len },
        (_, k) => g.at + x.row * g.w + x.col + k * (x.dir === 'A' ? 1 : g.w),
      );
      if (cells.some((i) => now.cells[i].ch !== text(x)[cells.indexOf(i)]))
        await write(p, x.id, text(x));
    }
  };
  await Promise.all([play(ana), play(bia)]);
  if (page + 1 >= game.puzzle.pages.length) break;
  const turned = await ana
    .waitForFunction(
      (n) => {
        const s = window.ladrilho.useStore.getState();
        return !s.reveal && s.game.puzzle.grids.at(-1).page === n;
      },
      page + 1,
      { timeout: 120000 },
    )
    .catch(() => null);
  if (!turned) {
    errors.push('a página não virou');
    break;
  }
  await calm(bia);
  await sleep(3000);
  if (out) await ana.screenshot({ path: `${out}/virou.png` });
}
await ana
  .waitForFunction(() => window.ladrilho.useStore.getState().phase === 'finished', null, {
    timeout: 120000,
  })
  .catch(() => errors.push('não terminou'));
await sleep(5000);
if (out) {
  await ana.screenshot({ path: `${out}/fim.png` });
  await bia.screenshot({ path: `${out}/fim-bia.png` });
}
console.log('fase:', (await state(ana)).phase, '| erros:', errors);
await sleep(12000);
await browser.close();
