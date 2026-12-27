// Uso: node shots.mjs <pasta> — joga uma partida com 3 pessoas e fotografa cada etapa.
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
const out = process.argv[2];
const words = new Map();
for (const f of readdirSync('../apps/server/words').filter((f) => f.endsWith('.txt')))
  for (const l of readFileSync(`../apps/server/words/${f}`, 'utf8').split('\n'))
    if (l.includes('|')) {
      const [a, c] = l.split('|');
      words.set(
        c.trim(),
        a
          .normalize('NFD')
          .replace(/[^A-Za-z]/g, '')
          .toUpperCase(),
      );
    }
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--use-gl=angle',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const errors = [];
const open = async (name, opts, url = 'http://localhost:5173/') => {
  const ctx = await browser.newContext({ permissions: ['microphone'], ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await p.goto(url);
  await p.fill('#name', name);
  return p;
};
const wide = { viewport: { width: 1440, height: 860 } };
const phone = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const ana = await open('Ana', wide);
await ana.waitForTimeout(2500);
await ana.screenshot({ path: `${out}/1-home.png` });
await ana.click('text=Abrir uma mesa');
await ana.waitForSelector('text=Copiar convite');
const code = new URL(ana.url()).searchParams.get('mesa');
const url = `http://localhost:5173/?mesa=${code}`;
const bia = await open('Bia', phone, url);
await bia.waitForTimeout(2000);
await bia.screenshot({ path: `${out}/2-home-phone.png` });
await bia.click('.look-btn');
await bia.waitForTimeout(700);
await bia.screenshot({ path: `${out}/2-zoo-phone.png` });
await bia.click('.looks .primary');
await bia.click(`text=Entrar na mesa`);
const caio = await open('Caio', wide, url);
await caio.click('text=Entrar na mesa');
await caio.waitForSelector('text=Esperando Ana');
await ana.waitForTimeout(1800);
await ana.screenshot({ path: `${out}/3-lobby.png` });
await bia.screenshot({ path: `${out}/3-lobby-phone.png` });
await ana.click('text=Trocar bicho');
await ana.waitForTimeout(700);
await ana.screenshot({ path: `${out}/3-zoo.png` });
await ana.click('.looks .primary');
await ana.evaluate(() => document.querySelector('.lobby .scroll').scrollTo(0, 9999));
await ana.waitForTimeout(300);
await ana.screenshot({ path: `${out}/3-lobby-b.png` });
if (process.argv[3] === 'curta') {
  await ana.click('[aria-label="Tirar a página 1"]');
  await ana.waitForTimeout(300);
}
const t0 = Date.now();
await ana.click('text=Começar');
for (const p of [ana, bia, caio]) await p.waitForSelector('.cluebar', { timeout: 60000 });
console.log('montou em', Date.now() - t0, 'ms');
const state = (p) =>
  p.evaluate(() => {
    const s = window.ladrilho.useStore.getState();
    return {
      phase: s.phase,
      game: s.game,
      reveal: !!s.reveal,
      players: s.players,
      sel: s.sel,
      view: window.ladrilho.view,
    };
  });
await ana.waitForTimeout(2600);
await ana.screenshot({ path: `${out}/4-game.png` });
await bia.screenshot({ path: `${out}/4-game-phone.png` });
const pickWord = (p, id) =>
  p.evaluate(async (id) => {
    const { useStore } = window.ladrilho;
    const s = useStore.getState();
    const w = s.game.puzzle.words[id];
    const g = s.game.puzzle.grids[w.on];
    useStore.setState({ sel: { cell: g.at + w.row * g.w + w.col, dir: w.dir } });
  }, id);
const g = (await state(ana)).game.puzzle;
const long = g.words.filter((w) => w.len > 3 && w.on === 0 && words.has(w.clue));
const typeWord = async (p, w, text) => {
  await pickWord(p, w.id);
  for (const c of text) {
    await p.keyboard.press(c);
    await p.waitForTimeout(25);
  }
};
await typeWord(ana, long[0], words.get(long[0].clue));
const bad = words
  .get(long[1].clue)
  .split('')
  .map((c, i) => (i === 1 ? (c === 'E' ? 'A' : 'E') : c))
  .join('');
await typeWord(caio, long[1], bad);
await pickWord(caio, g.words.find((w) => w.on === 1).id);
await caio.fill('#chat-input', 'essa eu tenho certeza');
await caio.keyboard.press('Enter');
await pickWord(ana, long[2].id);
await ana.keyboard.press('3');
await ana.click('text=Entrar na voz');
await caio.click('text=Entrar na voz');
await bia.click('[aria-label="Entrar na voz"]');
await ana.waitForTimeout(1500);
await ana.screenshot({ path: `${out}/5-pencil.png` });
await bia.screenshot({ path: `${out}/5-pencil-phone.png` });
await ana.click('.check');
await ana.waitForTimeout(500);
await caio.screenshot({ path: `${out}/6-vote.png` });
await bia.screenshot({ path: `${out}/6-vote-phone.png` });
await caio.click('.vote .primary');
await ana.waitForTimeout(2550);
await ana.screenshot({ path: `${out}/7-reveal-a.png` });
await ana.waitForTimeout(550);
await ana.screenshot({ path: `${out}/7-reveal-b.png` });
await ana.waitForTimeout(1900);
await ana.screenshot({ path: `${out}/7-reveal-c.png` });
await bia.screenshot({ path: `${out}/7-reveal-phone.png` });
await ana.waitForFunction(() => !window.ladrilho.useStore.getState().reveal, null, {
  timeout: 60000,
});
await ana.waitForTimeout(600);
await ana.screenshot({ path: `${out}/8-after.png` });
for (let done = 0; ;) {
  const { pages, words: all } = (await state(ana)).game.puzzle;
  for (const w of all) {
    const s = await state(ana);
    if (s.phase !== 'playing') break;
    if (!s.game.puzzle.words[w.id].answer)
      await typeWord(w.id % 2 ? ana : caio, w, words.get(w.clue));
  }
  if (++done >= pages.length) break;
  await ana.waitForFunction(
    (n) => {
      const s = window.ladrilho.useStore.getState();
      return !s.reveal && s.game.puzzle.grids.at(-1).page === n;
    },
    done,
    { timeout: 60000 },
  );
}
await ana.waitForTimeout(700);
await ana.screenshot({ path: `${out}/9-full.png` });
await ana
  .waitForFunction(() => window.ladrilho.useStore.getState().phase === 'finished', null, {
    timeout: 90000,
  })
  .catch(() => errors.push('não terminou'));
await ana.waitForTimeout(4500);
await ana.screenshot({ path: `${out}/10-finish.png` });
await bia.screenshot({ path: `${out}/10-finish-phone.png` });
console.log('erros:', errors);
console.log(
  (await state(ana)).players.map(
    (p) => `${p.name} ${p.score} ${p.words}p ${p.assists}a ${p.misses}x voz:${p.voice}`,
  ),
);
await browser.close();
