// Uso: node look.mjs <pasta> — sala com vários temas e janela de áudio.
import { chromium } from '@playwright/test';
const out = process.argv[2];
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
const p = await (
  await browser.newContext({ permissions: ['microphone'], viewport: { width: 1440, height: 860 } })
).newPage();
p.on('pageerror', (e) => console.log('erro:', e.message));
p.on('console', (m) => m.type() === 'error' && console.log('erro:', m.text()));
await p.goto('http://localhost:5173/');
await p.fill('#name', 'Ana');
await p.click('text=Abrir uma mesa');
await p.waitForSelector('text=Copiar convite');
for (const t of ['Filosofia', 'Música', 'Código']) await p.click(`.themes >> text="${t}"`);
await p.waitForTimeout(1500);
await p.screenshot({ path: `${out}/temas.png` });
console.log('temas:', await p.evaluate(() => window.ladrilho.useStore.getState().themes.join()));
await p.click('text=Microfone e fone');
await p.waitForTimeout(400);
await p.screenshot({ path: `${out}/audio-antes.png` });
await p.click('text=Testar microfone');
await p.waitForSelector('.meter');
await p.screenshot({ path: `${out}/audio.png` });
console.log(
  'microfones:',
  await p.$$eval('#audio-mic option', (o) => o.map((x) => x.textContent)),
  'saídas:',
  await p.$$eval('#audio-out option', (o) => o.map((x) => x.textContent)),
);
await p.click('text=Gravar 3 segundos');
await p.waitForSelector('text=Tocando de volta', { timeout: 6000 });
await p.waitForSelector('text=Gravar 3 segundos', { timeout: 9000 });
console.log('gravou e tocou');
const mics = await p.$$eval('#audio-mic option', (o) => o.map((x) => x.value));
if (mics[1]) {
  await p.selectOption('#audio-mic', mics[1]);
  await p.waitForSelector('.meter');
}
await p.click('.audio [aria-label=Fechar]');
await p.click('text=Entrar na voz');
await p.waitForTimeout(800);
console.log('voz:', await p.evaluate(() => window.ladrilho.useStore.getState().players[0].voice));
await browser.close();
