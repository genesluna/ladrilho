/**
 * Quanto se espera quando várias mesas começam juntas, e se quem já está jogando sente. O último número é quanto elas ficam na
 * sala de espera antes do clique, em milissegundos: a rodada é montada nesse tempo.
 *
 *   pnpm --filter @ladrilho/nest-server exec tsx ../server-rust/parity/load.ts http://localhost:3102 10 5000
 */
import type { ServerMsg } from '../../../packages/shared/src/index.ts';

const [base, count = '10', lobby = '300'] = process.argv.slice(2);

async function sit(onMessage: (msg: ServerMsg) => void): Promise<(msg: object) => void> {
  const socket = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  const say = (msg: object) => socket.send(JSON.stringify(msg));
  await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = fail)));
  await new Promise<void>((done) => {
    socket.onmessage = (e) => {
      const msg = JSON.parse(String(e.data)) as ServerMsg;
      if (msg.t === 'welcome') done();
      onMessage(msg);
    };
    say({ t: 'join', name: 'Carga' });
  });
  return say;
}

/** Uma mesa que só conversa: o atraso da resposta é o que uma letra digitada sentiria. */
const lags: number[] = [];
let sent = 0;
const chat = await sit((msg) => {
  // A resposta a uma conversa de antes da contagem chega com `sent` zerado, e não mede nada.
  if (sent && msg.t === 'chat' && msg.msg.kind === 'chat') lags.push(performance.now() - sent);
});
const beat = setInterval(() => {
  if (sent && lags.length < asked) return;
  asked++;
  sent = performance.now();
  chat({ t: 'chat', text: 'oi' });
}, 30);
let asked = 0;

const waits: number[] = [];
let begin = 0;
let done: () => void;
const all = new Promise<void>((resolve) => (done = resolve));
const tables = await Promise.all(
  Array.from({ length: Number(count) }, () =>
    sit((msg) => {
      if (msg.t !== 'game') return;
      waits.push(performance.now() - begin);
      if (waits.length === Number(count)) done();
    }),
  ),
);
await new Promise((resolve) => setTimeout(resolve, Number(lobby)));
lags.length = asked = sent = 0;
begin = performance.now();
for (const say of tables) say({ t: 'start' });
await all;
await new Promise((resolve) => setTimeout(resolve, 200));
clearInterval(beat);
const ms = (n: number) => `${Math.round(n)} ms`;
lags.sort((a, b) => a - b);
console.log(
  `${count} mesas: primeira ${ms(waits[0])}, última ${ms(waits.at(-1)!)}; ` +
    `conversa: mediana ${ms(lags[lags.length >> 1])}, pior ${ms(lags.at(-1)!)}`,
);
process.exit(0);
