/** Ponte entre a interface e a câmera: onde o tabuleiro cabe e o que enquadrar. */
export const view = {
  /** Área livre da tela, em pixels, medida pelo layout. */
  stage: { x: 0, y: 0, w: 1, h: 1 },
  /** 1 mostra o tabuleiro inteiro. */
  zoom: 1,
  /** Centro do enquadramento, em casas. */
  cx: 0,
  cz: 0,
  /** Tamanho atual de uma casa na tela, com o tabuleiro inteiro visível. */
  fitPx: 60,
  /** Meia largura e meia altura do tabuleiro ativo, com a moldura. */
  hw: 5,
  hh: 4,
  pointer: { x: 0, y: 0 },
  /** A pessoa escolheu o zoom; o automático não interfere mais. */
  manual: false,
};

export const MAX_ZOOM = 3.2;
/** Menor casa confortável para o toque e a leitura, em pixels. */
const COMFORT = 40;

export function clampView() {
  view.zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom));
  const mx = view.hw - view.hw / view.zoom;
  const mz = view.hh - view.hh / view.zoom;
  view.cx = Math.min(mx, Math.max(-mx, view.cx));
  view.cz = Math.min(mz, Math.max(-mz, view.cz));
}

export const comfortZoom = () => (view.fitPx < COMFORT ? Math.min(2.4, (COMFORT + 4) / view.fitPx) : 1);

export function toggleZoom() {
  view.manual = true;
  view.zoom = view.zoom > 1.05 ? 1 : Math.max(1.6, comfortZoom());
  clampView();
}

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const touch = matchMedia('(pointer: coarse)');
