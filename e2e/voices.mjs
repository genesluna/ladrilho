// Uso: node voices.mjs [12] — enche a mesa, põe todo mundo na voz ao mesmo tempo e confere se cada um ouve todos os outros.
import { chromium } from '@playwright/test';
const n = +(process.argv[2] ?? 12);
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const closed = [];
const open = async (i, url = 'http://localhost:5173/') => {
  const p = await (
    await browser.newContext({
      permissions: ['microphone'],
      viewport: { width: 1200, height: 700 },
    })
  ).newPage();
  p.setDefaultTimeout(20000);
  // A cena 3D não interessa aqui, e doze delas pesariam mais que a voz.
  await p.route('**/scene/Scene.tsx*', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: 'export default () => null;' }),
  );
  await p.addInitScript(() => {
    const Native = RTCPeerConnection;
    window.pcs = [];
    window.RTCPeerConnection = class extends Native {
      constructor(...a) {
        super(...a);
        window.pcs.push(this);
      }
    };
    const Socket = WebSocket;
    window.sent = 0;
    window.codes = [];
    window.WebSocket = class extends Socket {
      constructor(...a) {
        super(...a);
        this.addEventListener('close', (e) => window.codes.push(e.code));
      }
      send(m) {
        window.sent++;
        super.send(m);
      }
    };
  });
  p.on('pageerror', (e) => closed.push(`P${i}: ${e.message}`));
  await p.goto(url);
  await p.fill('#name', `P${i}`);
  await p.click(i ? 'text=Entrar na mesa' : 'text=Abrir uma mesa');
  await p.waitForSelector('text=Entrar na voz');
  return p;
};
const first = await open(0);
const url = first.url();
const all = [
  first,
  ...(await Promise.all(Array.from({ length: n - 1 }, (_, i) => open(i + 1, url)))),
];
const before = await Promise.all(all.map((p) => p.evaluate(() => window.sent)));
const t0 = Date.now();
await Promise.all(all.map((p) => p.click('text=Entrar na voz')));
const up = (p) =>
  p.evaluate(() => window.pcs.filter((c) => c.connectionState === 'connected').length);
let counts = [];
while (Date.now() - t0 < 25000) {
  counts = await Promise.all(all.map(up));
  if (counts.every((c) => c === n - 1)) break;
  await first.waitForTimeout(300);
}
console.log('conexões por pessoa:', counts.join(' '), `em ${Date.now() - t0} ms`);
console.log(
  'mensagens ao entrar na voz:',
  (await Promise.all(all.map((p) => p.evaluate(() => window.sent))))
    .map((s, i) => s - before[i])
    .join(' '),
);
const bytes = () =>
  first.evaluate(async () => {
    let [o, i] = [0, 0];
    for (const c of window.pcs)
      for (const s of (await c.getStats()).values()) {
        if (s.type === 'outbound-rtp') o += s.bytesSent + (s.headerBytesSent ?? 0);
        if (s.type === 'inbound-rtp') i += s.bytesReceived + (s.headerBytesReceived ?? 0);
      }
    return [o, i];
  });
const a = await bytes();
await first.waitForTimeout(5000);
const b = await bytes();
console.log(
  `banda de uma pessoa: envia ${Math.round(((b[0] - a[0]) * 8) / 5000)} kbps, recebe ${Math.round(((b[1] - a[1]) * 8) / 5000)} kbps`,
);
const codes = (await Promise.all(all.map((p) => p.evaluate(() => window.codes)))).flat();
console.log(
  'quedas:',
  codes.length ? codes : 'nenhuma',
  'erros:',
  closed.length ? closed : 'nenhum',
);
await browser.close();
process.exitCode = codes.length || closed.length || counts.some((c) => c !== n - 1) ? 1 : 0;
