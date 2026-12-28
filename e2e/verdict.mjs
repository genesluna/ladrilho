// Uso: node verdict.mjs [ms por letra] [pasta] — partida para assistir à conferência: poucos palpites, página cheia com erros e página certa.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
const [pace = '60', out] = process.argv.slice(2);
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
  ],
});
const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(name, avatar, color, url) {
  const page = await (await browser.newContext({ viewport: null })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.addInitScript(
    ([a, c, quiet]) => {
      localStorage.setItem('ladrilho.bicho', a);
      localStorage.setItem('ladrilho.cor', c);
      if (quiet) localStorage.setItem('ladrilho.som', '{"volume":0,"muted":true}');
    },
    [String(avatar), String(color), name === 'Bia'],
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
  send({ t: 'options', themes: useStore.getState().themes, pages: ['inteira'], level: 2 });
});
const bia = await open('Bia', 41, 5, ana.url());
await place(bia, w - side, 0, side, h);
await sleep(2500);
await bia.click('text=Entrar na mesa');
await sleep(2000);
await ana.click('text=Começar');
await ana.waitForSelector('.cluebar', { timeout: 60000 });
await sleep(3000);

const text = (x) => bank.get(`${x.clue}/${x.len}`);
const { game } = await state(ana);
const words = game.puzzle.words;
const cellsOf = (x) => {
  const g = game.puzzle.grids[x.on];
  return Array.from(
    { length: x.len },
    (_, k) => g.at + x.row * g.w + x.col + k * (x.dir === 'A' ? 1 : g.w),
  );
};
const slip = (t) => t.slice(0, -1) + (t.at(-1) === 'A' ? 'E' : 'A');
const right = async (p, x) => {
  const now = (await state(p)).game.cells;
  return cellsOf(x).every((i, k) => now[i].ch === text(x)[k]);
};
const took = async (what) => {
  await ana.waitForFunction(() => window.ladrilho.useStore.getState().reveal, null, {
    timeout: 30000,
  });
  const from = Date.now();
  if (out) setTimeout(() => ana.screenshot({ path: `${out}/${what}.png` }).catch(() => {}), 1500);
  await calm(ana);
  console.log(what, ((Date.now() - from) / 1000).toFixed(1), 's');
  await calm(bia);
};

// 1. Dois palpites, um errado, e a votação.
const [a, b] = words.filter((x) => x.len > 4).sort((x, y) => y.len - x.len);
await Promise.all([write(ana, a.id, text(a)), write(bia, b.id, slip(text(b)))]);
await sleep(1500);
await ana.click('.check');
await sleep(2000);
const first = took('dois-palpites');
await bia.click('.vote .primary');
await first;
await sleep(3500);
await write(bia, b.id, text(b));

// 2. A página inteira, com dois deslizes de propósito em palavras que não se cruzam.
const free = words.filter((x) => x.len > 3 && x.id !== a.id && x.id !== b.id);
const one = free[2];
const two = free
  .slice(3)
  .reverse()
  .find((x) => !cellsOf(x).some((i) => cellsOf(one).includes(i)));
const wrong = [one, two];
const bad = new Set(wrong.map((x) => cellsOf(x).at(-1)));
const queue = words.filter((x) => !wrong.includes(x));
const play = async (p) => {
  for (let x; (x = queue.shift());) if (!(await right(p, x))) await write(p, x.id, text(x));
};
// Enquanto se escreve, os deslizes ainda não existem: entram no fim, junto com a última letra.
const last = queue.pop();
await Promise.all([play(ana), play(bia)]);
for (const x of wrong) await write(x === one ? ana : bia, x.id, slip(text(x)));
if (!(await right(ana, last))) await write(ana, last.id, text(last));
await took('pagina-com-erros');
await sleep(4000);

// 3. Corrige e fecha.
for (const x of words)
  if (cellsOf(x).some((i) => bad.has(i)) && !(await right(ana, x)))
    await write(wrong.indexOf(x) === 1 ? bia : ana, x.id, text(x));
await took('pagina-certa');
await ana
  .waitForFunction(() => window.ladrilho.useStore.getState().phase === 'finished', null, {
    timeout: 30000,
  })
  .catch(() => errors.push('não terminou'));
await sleep(3000);
if (out) await ana.screenshot({ path: `${out}/fim.png` });
console.log('fase:', (await state(ana)).phase, '| erros:', errors);
await sleep(15000);
await browser.close();
