// Uso: node pages.mjs <pasta> — duas pessoas jogam uma página dividida e uma inteira, e a virada é fotografada.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
const out = process.argv[2];
const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
/** A mesma dica pode servir a mais de uma palavra: o tamanho desempata. */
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
const errors = [];
const open = async (name, opts, url = 'http://localhost:5173/') => {
  const p = await (await browser.newContext(opts)).newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await p.goto(url);
  await p.fill('#name', name);
  return p;
};
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const ana = await open('Ana', { viewport: { width: 1440, height: 860 } });
await ana.click('text=Abrir uma mesa');
await ana.waitForSelector('text=Copiar convite');
const bia = await open(
  'Bia',
  { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  ana.url(),
);
await bia.waitForTimeout(1500);
await shot(bia, '0-convite-celular');
await bia.click('text=Entrar na mesa');
await ana.evaluate(() => {
  const { useStore, send } = window.ladrilho;
  send({ t: 'options', themes: useStore.getState().themes, pages: ['dividida', 'inteira'] });
});
await ana.waitForTimeout(500);
await ana.evaluate(() => document.querySelector('.lobby .scroll').scrollTo(0, 9999));
await ana.waitForTimeout(1200);
await shot(ana, '1-sala');
await ana.click('text=Começar');
await ana.waitForSelector('.cluebar', { timeout: 60000 });
await ana.waitForTimeout(3000);
await shot(ana, '2-pagina1');
await shot(bia, '2-pagina1-celular');
const look = () =>
  ana.evaluate(() => {
    const s = window.ladrilho.useStore.getState();
    return {
      phase: s.phase,
      reveal: !!s.reveal,
      puzzle: s.game?.puzzle,
      sel: s.sel,
      last: s.chat.at(-1)?.text,
    };
  });
const fill = async () =>
  ana.evaluate(
    async (list) => {
      const { useStore, send } = window.ladrilho;
      const { puzzle } = useStore.getState().game;
      for (const { id, text } of list) {
        const w = puzzle.words[id];
        const g = puzzle.grids[w.on];
        for (let k = 0; k < text.length; k++) {
          const cell = g.at + w.row * g.w + w.col + k * (w.dir === 'A' ? 1 : g.w);
          if (!useStore.getState().game.cells[cell].ch) {
            send({ t: 'set', cell, ch: text[k] });
            await new Promise((r) => setTimeout(r, 30));
          }
        }
      }
    },
    (await look()).puzzle.words
      .filter((w) => !w.answer)
      .map((w) => ({ id: w.id, text: bank.get(`${w.clue}/${w.len}`) })),
  );
let s = await look();
console.log(
  'começo: páginas',
  s.puzzle.pages,
  '| grades recebidas',
  s.puzzle.grids.length,
  '| palavras',
  s.puzzle.words.length,
);
await fill();
await ana.waitForTimeout(800);
await shot(ana, '3-cheia');
await ana.waitForFunction(
  () => {
    const { reveal } = window.ladrilho.useStore.getState();
    return reveal && reveal.at >= reveal.items.length;
  },
  null,
  { timeout: 60000 },
);
await ana.waitForTimeout(500);
await shot(ana, '4-completa');
await shot(bia, '4-completa-celular');
await ana.waitForFunction(
  () => window.ladrilho.useStore.getState().game.puzzle.grids.length > 2,
  null,
  { timeout: 10000 },
);
await ana.waitForTimeout(450);
await shot(ana, '5-chegando');
await ana.waitForTimeout(2800);
await shot(ana, '6-pagina2');
await shot(bia, '6-pagina2-celular');
s = await look();
console.log(
  'depois: grades',
  s.puzzle.grids.length,
  '| palavras',
  s.puzzle.words.length,
  '| cursor na casa',
  s.sel?.cell,
  '|',
  s.last,
);
await ana.click('.pagenav button >> nth=0');
await ana.waitForTimeout(1500);
await shot(ana, '7-relendo');
await fill();
await ana
  .waitForFunction(() => window.ladrilho.useStore.getState().phase === 'finished', null, {
    timeout: 90000,
  })
  .catch(() => errors.push('não terminou'));
await ana.waitForTimeout(4500);
await shot(ana, '8-fim');
console.log('erros:', errors);
await browser.close();
