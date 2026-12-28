// Uso: node pace.mjs [pasta] — cronometra a conferência no navegador: um palpite, poucos com erro e a página cheia com erro.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
const out = process.argv[2];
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
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const p = await (await browser.newContext({ viewport: { width: 1440, height: 860 } })).newPage();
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
await p.waitForTimeout(2500);
await p.evaluate(() => {
  window.log = [];
  let from = 0;
  let frames = 0;
  let worst = 0;
  let last = 0;
  window.ladrilho.useStore.subscribe((s, o) => {
    if (s.reveal && !o.reveal) {
      from = performance.now();
      frames = worst = 0;
      last = from;
      const f = (t) => {
        frames++;
        worst = Math.max(worst, t - last);
        last = t;
        if (from) requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    }
    if (!s.reveal && o.reveal) {
      const ms = performance.now() - from;
      from = 0;
      window.log.push({
        palpites: o.reveal.items.length,
        erros: o.reveal.items.filter((v) => !v.ok).length,
        segundos: +(ms / 1000).toFixed(1),
        quadrosPorSegundo: Math.round(frames / (ms / 1000)),
        piorQuadroMs: Math.round(worst),
      });
    }
  });
});
/** Escreve as palavras pedidas; `slip` troca a primeira letra livre da primeira. */
const write = async (n, slip) =>
  p.evaluate(
    async ({ list, slip }) => {
      const { useStore, send } = window.ladrilho;
      const { puzzle } = useStore.getState().game;
      for (const [at, { id, text }] of list.entries()) {
        const w = puzzle.words[id];
        const g = puzzle.grids[w.on];
        for (let k = 0; k < text.length; k++) {
          const cell = g.at + w.row * g.w + w.col + k * (w.dir === 'A' ? 1 : g.w);
          const c = useStore.getState().game.cells[cell];
          if (c.locked) continue;
          const wrong = slip && at === 0 && k === text.length - 1;
          if (wrong) {
            send({ t: 'set', cell, ch: text[k] === 'X' ? 'Z' : 'X' });
            window.slip = cell;
          } else if (cell !== window.slip && c.ch !== text[k])
            send({ t: 'set', cell, ch: text[k] });
          await new Promise((r) => setTimeout(r, 28));
        }
      }
    },
    {
      slip,
      list: await p
        .evaluate(() =>
          window.ladrilho.useStore
            .getState()
            .game.puzzle.words.filter((w) => !w.answer)
            .map((w) => ({ id: w.id, clue: w.clue, len: w.len })),
        )
        .then((l) =>
          l
            .map((w) => ({ id: w.id, text: bank.get(`${w.clue}/${w.len}`) }))
            .filter((w) => w.text)
            .slice(0, n),
        ),
    },
  );
const done = (n) => p.waitForFunction((n) => window.log.length >= n, n, { timeout: 45000 });
const ask = () => p.evaluate(() => window.ladrilho.send({ t: 'check' }));
await write(1, false);
await ask();
await done(1);
await write(3, true);
await ask();
await done(2);
await p.evaluate(() => {
  window.slip = -1;
});
await write(999, true);
await p.waitForFunction(() => window.ladrilho.useStore.getState().reveal?.at > 8, null, {
  timeout: 15000,
});
if (out) await p.screenshot({ path: `${out}/varredura.png` });
await p.waitForFunction(
  () => {
    const r = window.ladrilho.useStore.getState().reveal;
    return !r || (r.shown && r.items[r.at] && !r.items[r.at].ok);
  },
  null,
  { timeout: 15000 },
);
await p.waitForTimeout(150);
if (out) await p.screenshot({ path: `${out}/erro.png` });
await done(3);
console.table(await p.evaluate(() => window.log));
await browser.close();
