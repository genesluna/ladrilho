/** Ponte entre a interface e a câmera: onde o tabuleiro cabe e o que enquadrar. */
export const view = {
  /** Área livre da tela, em pixels, medida pelo layout. */
  stage: { x: 0, y: 0, w: 1, h: 1 },
  /** 1 mostra o tabuleiro inteiro. */
  zoom: 1,
  /** Onde está, na mesa, o centro da grade em foco. */
  ox: 0,
  oz: 0,
  /** Centro do enquadramento, em casas, a partir do centro da grade. */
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

/** Folga, em casas, entre a palavra e a borda do que está visível. */
const EDGE = 1.6;

/** Anda só o bastante para o ponto aparecer; se já aparece, a câmera fica quieta. */
export function keepInView(x: number, z: number) {
  const rx = Math.max(0, view.hw / view.zoom - EDGE);
  const rz = Math.max(0, view.hh / view.zoom - EDGE);
  view.cx = Math.min(x + rx, Math.max(x - rx, view.cx));
  view.cz = Math.min(z + rz, Math.max(z - rz, view.cz));
}

export function toggleZoom() {
  view.manual = true;
  view.zoom = view.zoom > 1.05 ? 1 : Math.max(1.6, comfortZoom());
  clampView();
}

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const touch = matchMedia('(pointer: coarse)');
