// Uso: node level.mjs <pasta> — escolhe a dificuldade na sala e confere o que o convidado vê.
import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const open = async (name, opts, url = 'http://localhost:5173/') => {
  const p = await (await browser.newContext(opts)).newPage();
  p.on('pageerror', (e) => console.log('erro:', e.message));
  await p.goto(url);
  await p.fill('#name', name);
  return p;
};
const a = await open('Ana', { viewport: { width: 1440, height: 860 } });
await a.click('text=Abrir uma mesa');
await a.waitForSelector('text=Copiar convite');
await a.click('.levels >> text=Difícil');
await a.waitForTimeout(1500);
await a.screenshot({ path: `${out}/sala.png` });
const b = await open(
  'Bia',
  { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  a.url(),
);
await b.click('text=Entrar na mesa');
await b.waitForSelector('.chosen');
console.log('convidado lê:', await b.textContent('.chosen'));
const c = await open('Caio', {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});
await c.click('text=Abrir uma mesa');
await c.waitForSelector('.levels');
await c.waitForTimeout(1200);
await c.screenshot({ path: `${out}/sala-celular.png` });
await browser.close();
