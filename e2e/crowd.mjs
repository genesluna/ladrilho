// Uso: node crowd.mjs <pasta> — mesa cheia (12 pessoas) no computador e no celular, e o ranking.
import { chromium } from '@playwright/test';
import { PROTOCOL } from '../packages/shared/src/index.ts';
const out = process.argv[2];
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const errors = [];
const open = async (o, url = 'http://localhost:5173/') => {
  const c = await b.newContext(o);
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.goto(url);
  return p;
};
const a = await open({ viewport: { width: 1440, height: 860 } });
await a.fill('#name', 'Ana');
await a.waitForTimeout(2000);
await a.screenshot({ path: `${out}/c1-home.png` });
await a.click('[aria-label="Ranking histórico"]');
await a.waitForTimeout(900);
await a.screenshot({ path: `${out}/c2-ranking.png` });
await a.click('.topics >> text=Código');
await a.waitForTimeout(700);
await a.screenshot({ path: `${out}/c2-ranking-dev.png` });
await a.keyboard.press('Escape');
await a.click('text=Abrir uma mesa');
await a.waitForSelector('text=Copiar convite');
const code = new URL(a.url()).searchParams.get('mesa');
for (const [i, n] of [
  'Bruno',
  'Carla',
  'Diego',
  'Elisa',
  'Fábio',
  'Maximiliano',
  'Gina',
  'Ivo',
  'Júlia',
  'Kátia',
].entries()) {
  const w = new WebSocket('ws://localhost:3001/ws');
  await new Promise((r) => (w.onopen = r));
  w.send(JSON.stringify({ t: 'join', v: PROTOCOL, name: n, color: i, code }));
}
const p = await open(
  { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  `http://localhost:5173/?mesa=${code}`,
);
await p.fill('#name', 'Hugo');
await p.click('text=Entrar na mesa');
await a.waitForFunction(() => window.ladrilho.useStore.getState().players.length === 12);
const late = new WebSocket('ws://localhost:3001/ws');
await new Promise((r) => (late.onopen = r));
const refused = new Promise((r) => (late.onmessage = (m) => r(JSON.parse(m.data).code)));
late.send(JSON.stringify({ t: 'join', v: PROTOCOL, name: 'Lia', color: 0, code }));
console.log('a pessoa 13:', await Promise.race([refused, a.waitForTimeout(3000)]));
await a.waitForTimeout(2500);
console.log(
  'na mesa:',
  await a.evaluate(() => {
    const { players } = window.ladrilho.useStore.getState();
    return `${players.length} pessoas, ${new Set(players.map((x) => x.color)).size} cores`;
  }),
);
await a.screenshot({ path: `${out}/c3-lobby.png` });
await p.screenshot({ path: `${out}/c3-lobby-phone.png` });
await a.click('text=Começar');
await a.waitForSelector('.cluebar');
await a.waitForTimeout(3000);
await a.screenshot({ path: `${out}/c4-game.png` });
await p.screenshot({ path: `${out}/c4-game-phone.png` });
await p.tap('.faces');
await p.waitForTimeout(600);
await p.screenshot({ path: `${out}/c5-people-phone.png` });
console.log('erros:', errors);
await b.close();
process.exit(0);
