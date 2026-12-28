import { describe, expect, it } from 'vitest';
import { Sharpness } from '../src/scene/sharpness.ts';

const FULL = 2;

/** Desenha por `seconds` num aparelho que leva `pace(dpr)` segundos por quadro; devolve as resoluções por que passou. */
function draw(s: Sharpness, seconds: number, pace: (dpr: number) => number, full = FULL): number[] {
  const seen: number[] = [];
  for (let t = 0; t < seconds;) {
    const dpr = Math.min(full, s.limit ?? full);
    if (seen.at(-1) !== dpr) seen.push(dpr);
    const dt = pace(dpr);
    s.tick(dt, dpr);
    t += dt;
  }
  return seen;
}
const now = (s: Sharpness) => s.limit ?? FULL;
/** Placa que gasta tempo proporcional aos pixels, numa tela de 60 quadros por segundo. */
const gpu = (atFull: number) => (dpr: number) => Math.max(1 / 60, atFull * (dpr / FULL) ** 2);
/** Economia de energia: o navegador não passa de 30, seja qual for a resolução. */
const saver = () => 1 / 30;

describe('nitidez da mesa', () => {
  it('não mexe em quem está fluido', () => {
    expect(draw(new Sharpness(), 60, () => 1 / 60)).toEqual([FULL]);
  });

  it('fica cheia em quem só está limitado a 30 quadros por segundo', () => {
    const s = new Sharpness();
    expect(draw(s, 120, saver)).toEqual([FULL, 0.75, FULL]);
    expect(s.limit).toBeNull();
  });

  it('a prova dos 30 quadros borra a mesa por menos de dois segundos', () => {
    const s = new Sharpness();
    let blurred = 0;
    for (let i = 0; i < 3000; i++) {
      if (now(s) < FULL) blurred += 1 / 30;
      s.tick(1 / 30, now(s));
    }
    expect(blurred).toBeGreaterThan(0);
    expect(blurred).toBeLessThan(2);
  });

  it('em quem sofre, desce por degraus só até ficar fluido', () => {
    // A passagem pelo mínimo é a prova: em 1,75 este aparelho cai na faixa dos 30 quadros.
    expect(draw(new Sharpness(), 12, gpu(1 / 25))).toEqual([2, 1.75, 0.75, 1.5]);
  });

  it('prova uma vez só: visto que os pixels pesam, segue por degraus', () => {
    const s = new Sharpness();
    const seen = draw(s, 30, gpu(1 / 22));
    expect(seen.filter((dpr) => dpr === 0.75)).toHaveLength(1);
    expect(gpu(1 / 22)(now(s))).toBeLessThanOrEqual(1 / 42);
  });

  it('nunca passa do mínimo', () => {
    const s = new Sharpness();
    expect(Math.min(...draw(s, 120, () => 1 / 15))).toBe(0.75);
    expect(now(s)).toBe(0.75);
  });

  it('devolve a nitidez depois de um aperto passageiro', () => {
    const s = new Sharpness();
    draw(s, 10, () => 1 / 20);
    expect(now(s)).toBeLessThan(FULL);
    draw(s, 180, () => 1 / 60);
    expect(s.limit).toBeNull();
  });

  it('devolve a nitidez também a quem está limitado a 30', () => {
    const s = new Sharpness();
    draw(s, 10, () => 1 / 20);
    draw(s, 300, saver);
    expect(s.limit).toBeNull();
  });

  it('não fica subindo e descendo: cada resolução pesada só é tentada uma vez', () => {
    const s = new Sharpness();
    draw(s, 120, gpu(1 / 25));
    expect(draw(s, 600, gpu(1 / 25))).toHaveLength(1);
  });

  it('volta à resolução certa numa tela comum, em que a cheia é 1', () => {
    const s = new Sharpness();
    expect(draw(s, 10, () => 1 / 20, 1)).toEqual([1, 0.75]);
    draw(s, 60, () => 1 / 60, 1);
    expect(s.limit).toBeNull();
  });

  it('ignora a pausa de uma aba em segundo plano', () => {
    const s = new Sharpness();
    // Escondida, a aba não desenha: ao voltar vem um quadro longo, e os seguintes são normais.
    for (let i = 0; i < 500; i++) {
      s.tick(60, FULL);
      draw(s, 0.1, () => 1 / 60);
    }
    expect(s.limit).toBeNull();
  });

  it('ignora as travadas da montagem da mesa', () => {
    const s = new Sharpness();
    for (let i = 0; i < 5; i++) s.tick(0.6, FULL);
    expect(draw(s, 60, () => 1 / 60)).toEqual([FULL]);
  });

  it('em quem está quase parado, vai direto ao mínimo', () => {
    expect(draw(new Sharpness(), 15, gpu(1))).toEqual([FULL, 0.75]);
  });

  it('chega ao mínimo em menos de vinte segundos, mesmo a um segundo por quadro', () => {
    for (const pace of [0.1, 0.2, 0.3, 1]) {
      const s = new Sharpness();
      draw(s, 20, () => pace);
      expect(now(s), `${pace} s por quadro`).toBe(0.75);
    }
  });
});
