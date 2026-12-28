// Uso: node back.mjs [pasta] — no celular: o botão de voltar avisa em vez de sair, e quem fechou o jogo volta para a mesma mesa.
import { chromium } from '@playwright/test';
const [out] = process.argv.slice(2);
const HOME = 'http://localhost:5173/';
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
});
let bad = 0;
const ok = (what, good, extra = '') => {
  bad += !good;
  console.log(good ? 'ok   ' : 'FALHA', what, extra);
};
const watch = (p) => (p.on('pageerror', (e) => ok('erro na página', false, e.message)), p);
const me = (p) =>
  p.evaluate(() => {
    const s = window.ladrilho.useStore.getState();
    return {
      code: s.code,
      id: s.me,
      phase: s.phase,
      letters: s.game && Object.values(s.game.cells).filter((c) => c.ch).length,
      players: s.players.length,
    };
  });
const seated = (p, on = true) =>
  p.waitForFunction((want) => !!window.ladrilho?.useStore.getState().code === want, on, {
    timeout: 8000,
  });
const asking = (p) => p.evaluate(() => document.getElementById('sair')?.open ?? false);
const back = async (p) => {
  await p.evaluate(() => history.back());
  await p.waitForTimeout(250);
};
const table = async (p) => {
  await p.goto(HOME);
  await p.fill('#name', 'Ana');
  await p.click('text=Abrir uma mesa');
  await seated(p);
};

async function phone() {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 664 },
    isMobile: true,
    hasTouch: true,
  });
  let p = watch(await ctx.newPage());
  await table(p);
  await p.tap('text=Copiar convite');
  await back(p);
  ok('na espera, voltar pergunta', await asking(p));
  await p.tap('text=Ficar na mesa');
  await p.evaluate(() => {
    const { send } = window.ladrilho;
    send({ t: 'options', themes: ['mistura'], pages: ['inteira'], level: 2 });
    send({ t: 'start' });
  });
  await p.waitForSelector('.cluebar', { timeout: 30000 });
  await p.waitForTimeout(1500);
  await p.tap('[aria-label="Abrir o teclado"]');
  await p.locator('.keyboard button', { hasText: /^A$/ }).tap();
  await p.tap('[aria-label="Lista de dicas"]');
  await p.waitForSelector('.sheet');
  await back(p);
  ok('voltar fecha a lista de dicas, sem perguntar', !(await p.$('.sheet')) && !(await asking(p)));
  await back(p);
  ok('voltar de novo pergunta', await asking(p));
  if (out) {
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${out}/back.png` });
  }
  await p.tap('text=Continuar jogando');
  const was = await me(p);
  ok('continua na mesa', !!was.code && was.letters === 1);

  await p.close();
  p = watch(await ctx.newPage());
  await p.goto(HOME);
  await seated(p);
  let now = await me(p);
  ok(
    'reabrir volta ao mesmo lugar',
    now.code === was.code && now.id === was.id && now.letters === 1 && now.phase === 'playing',
  );
  const twin = watch(await ctx.newPage());
  await twin.goto(HOME);
  await seated(twin);
  ok(
    'com o jogo antigo ao fundo, o lugar é retomado',
    (await me(twin)).id === was.id && (await me(twin)).players === 1,
  );
  await p.close();
  p = twin;

  await p.close();
  p = watch(await ctx.newPage());
  await p.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('ladrilho.mesa'));
    if (s && !sessionStorage.x) {
      sessionStorage.x = 1;
      localStorage.setItem('ladrilho.mesa', JSON.stringify({ ...s, at: Date.now() - 3600_000 }));
    }
  });
  await p.goto(HOME);
  await p.waitForSelector('text=Entrar na mesa');
  ok('muito depois, a mesa aparece como convite', !(await me(p)).code);
  await p.tap('text=Entrar na mesa');
  await seated(p);
  await p.waitForTimeout(800);
  await p.tap('[aria-label="Sair da mesa"]');
  await p.locator('#sair .primary').tap();
  await seated(p, false);
  await p.waitForTimeout(300);
  ok(
    'sair limpa o endereço e o histórico',
    p.url() === HOME && !(await p.evaluate(() => history.state)),
  );
  await p.reload();
  await p.waitForTimeout(1200);
  ok('quem saiu de propósito não volta sozinho', !(await me(p)).code);
  await ctx.close();
}

async function desk() {
  const ctx = await browser.newContext();
  const a = watch(await ctx.newPage());
  await table(a);
  const { code, id } = await me(a);
  const b = watch(await ctx.newPage());
  await b.goto(`${HOME}?mesa=${code}`);
  await b.waitForTimeout(1200);
  ok('no computador, outra aba é outra pessoa', !(await me(b)).code);
  await a.reload();
  await seated(a);
  ok('recarregar mantém o lugar', (await me(a)).id === id);
  await a.close();
  await b.reload();
  await seated(b);
  ok('fechada a aba, o convite devolve o lugar dela', (await me(b)).id === id);
  await ctx.close();
}
await Promise.all(
  [phone(), desk()].map((x) => x.catch((e) => ok('roteiro interrompido', false, e.message))),
);
await browser.close();
process.exitCode = bad ? 1 : 0;
