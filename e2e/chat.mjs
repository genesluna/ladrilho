// Uso: node chat.mjs [pasta] [390x844] — confere, em vários tamanhos de tela, se as frases prontas do chat cabem e se não apagam o que se escreve.
import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const probe = async ([width, height]) => {
  const phone = width < 700;
  const p = await (
    await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone })
  ).newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://localhost:5173/');
  await p.fill('#name', 'Ana');
  await p.click('text=Abrir uma mesa');
  await p.waitForSelector('text=Copiar convite');
  await p.evaluate(() => {
    const { send } = window.ladrilho;
    send({ t: 'options', themes: ['mistura'], pages: ['inteira'], level: 1 });
    send({ t: 'start' });
  });
  await p.waitForSelector('.cluebar', { timeout: 60000 });
  await p.waitForTimeout(1500);
  if (!(await p.$('.quick'))) await p.click('button[aria-label*="onversa"]');
  await p.waitForSelector('.quick');
  await p.waitForTimeout(600);
  await p.fill('#chat-input', '');
  if (out) await p.screenshot({ path: `${out}/chat-${width}.png` });
  const fit = await p.evaluate(() => {
    const box = document.querySelector('.quick').getBoundingClientRect();
    const chips = [...document.querySelectorAll('.quick .chip')].map((c) =>
      c.getBoundingClientRect(),
    );
    return {
      cortadas: chips.filter((c) => c.right > box.right + 0.5 || c.left < box.left - 0.5).length,
      linhas: new Set(chips.map((c) => Math.round(c.top))).size,
      largura: Math.round(box.width),
      altura: Math.round(chips[0].height),
    };
  });
  await p.fill('#chat-input', 'rascunho');
  await p.waitForTimeout(400);
  if (out) await p.screenshot({ path: `${out}/chat-${width}-texto.png` });
  await p.click('.quick .chip >> nth=0');
  await p.waitForTimeout(400);
  const cor = await p.$eval(
    'button[aria-label="Enviar"]',
    (b) => getComputedStyle(b).backgroundColor,
  );
  const kept = await p.inputValue('#chat-input');
  await p.click('button[aria-label="Enviar"]');
  await p.waitForTimeout(400);
  const sent = await p.$$eval('.messages .msg p', (l) => l.map((x) => x.textContent));
  const after = await p.inputValue('#chat-input');
  await p.close();
  return (
    `${width}x${height}`.padEnd(10) +
    JSON.stringify({ ...fit, cor, guardou: kept, enviadas: sent, depois: after, errors })
  );
};
const SIZES = [
  [1440, 860],
  [1920, 1000],
  [1100, 700],
  [820, 1180],
  [390, 844],
  [320, 640],
];
if (process.argv[3]) SIZES.splice(0, 9, process.argv[3].split('x').map(Number));
for (let i = 0; i < SIZES.length; i += 3)
  console.log(
    (
      await Promise.all(
        SIZES.slice(i, i + 3).map((s) => probe(s).catch((e) => `${s}: ${e.message.slice(0, 200)}`)),
      )
    ).join('\n'),
  );
await browser.close();
