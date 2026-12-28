import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sceneTurn } from '../src/scene/ready.ts';

/** Navegador de mentira: as fontes e os quadros chegam quando o teste manda. */
let fonts: { font: string; arrive: () => void; fail: () => void }[];
let frame: (() => void) | null;

beforeEach(() => {
  vi.useFakeTimers();
  fonts = [];
  frame = null;
  vi.stubGlobal('document', {
    fonts: {
      load: (font: string) =>
        new Promise<void>((arrive, fail) => fonts.push({ font, arrive, fail })),
    },
  });
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => (frame = run));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Pede a vez da cena e diz, a cada momento, se ela já chegou. */
function ask() {
  const turn = { came: false };
  void sceneTurn().then(() => (turn.came = true));
  return turn;
}

describe('vez da cena', () => {
  it('espera a interface aparecer, mesmo com as fontes já prontas', async () => {
    const turn = ask();
    fonts.forEach((f) => f.arrive());
    await vi.advanceTimersByTimeAsync(10);
    expect(turn.came).toBe(false);
    frame!();
    await vi.advanceTimersByTimeAsync(0);
    expect(turn.came).toBe(true);
  });

  it('espera todas as fontes das peças', async () => {
    const turn = ask();
    frame!();
    const [last, ...others] = fonts;
    others.forEach((f) => f.arrive());
    await vi.advanceTimersByTimeAsync(1000);
    expect(turn.came).toBe(false);
    last.arrive();
    await vi.advanceTimersByTimeAsync(0);
    expect(turn.came).toBe(true);
  });

  it('vem mesmo se uma fonte falhar', async () => {
    const turn = ask();
    frame!();
    const [broken, ...others] = fonts;
    broken.fail();
    others.forEach((f) => f.arrive());
    await vi.advanceTimersByTimeAsync(0);
    expect(turn.came).toBe(true);
  });

  it('não espera uma fonte que não chega por mais de três segundos', async () => {
    const turn = ask();
    frame!();
    await vi.advanceTimersByTimeAsync(2900);
    expect(turn.came).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(turn.came).toBe(true);
  });

  it('vem também numa aba em segundo plano, que não desenha quadros', async () => {
    const turn = ask();
    fonts.forEach((f) => f.arrive());
    await vi.advanceTimersByTimeAsync(500);
    expect(turn.came).toBe(true);
  });
});
