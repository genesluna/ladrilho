import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('matchMedia', () => ({ matches: false }));
const { clampView, comfortZoom, maxZoom, view } = await import('../src/scene/view.ts');

describe('limites do zoom', () => {
  beforeEach(() => Object.assign(view, { zoom: 1, cx: 0, cz: 0, hw: 6.4, hh: 8.4 }));

  it('por menor que seja o tabuleiro na tela, dá para ler uma dica', () => {
    for (const fit of [12, 20, 30, 45]) {
      view.fitPx = fit;
      expect(fit * maxZoom()).toBeGreaterThanOrEqual(144);
    }
  });

  it('na tela grande continua valendo um múltiplo do tabuleiro', () => {
    view.fitPx = 80;
    expect(maxZoom()).toBe(3.2);
  });

  it('respeita os dois extremos', () => {
    view.fitPx = 20;
    view.zoom = 99;
    clampView();
    expect(view.zoom).toBe(maxZoom());
    view.zoom = 0.2;
    clampView();
    expect(view.zoom).toBe(1);
  });

  it('o zoom automático nunca passa do máximo', () => {
    for (const fit of [8, 12, 25, 39]) {
      view.fitPx = fit;
      expect(comfortZoom()).toBeLessThanOrEqual(maxZoom());
    }
  });
});
