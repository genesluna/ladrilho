import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { onFx } from '../game/fx.ts';
import { get, useStore } from '../game/store.ts';
import { cellSpot, pick, refocus, strum, tap } from './Boards.tsx';
import { BOARD_H, deck } from './tile.ts';
import { calm, clampView, maxZoom, view } from './view.ts';

const FOV = 26;
const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

/** Um enquadramento: metade da região e o centro dela, na mesa; o centro da área livre, na tela; e o ponteiro. */
interface Shot {
  hw: number;
  hh: number;
  cx: number;
  cz: number;
  top: number;
  elev: number;
  sx: number;
  sy: number;
  px: number;
  py: number;
}

/** O enquadramento que a vista pede agora. */
function goalOf(playing: boolean, headroom: number): Shot {
  const { stage, pointer } = view;
  return {
    hw: view.hw / view.zoom,
    hh: view.hh / view.zoom,
    cx: view.ox + view.cx,
    cz: view.oz + view.cz,
    top: view.zoom < 1.05 ? headroom : 0,
    elev: playing ? 1.16 : 1.02,
    sx: stage.x + stage.w / 2,
    sy: stage.y + stage.h / 2,
    px: calm.matches ? 0 : pointer.x,
    py: calm.matches ? 0 : pointer.y,
  };
}

/** Aproxima o enquadramento do pedido; o ponteiro, mais devagar. */
function follow(n: Shot, goal: Shot, dt: number) {
  const k = calm.matches ? 1 : 1 - Math.exp(-dt * 6);
  for (const key of Object.keys(goal) as (keyof Shot)[])
    n[key] += (goal[key] - n[key]) * (key[0] === 'p' ? k * 0.4 : k);
}

/** Enquadra o tabuleiro na área livre da interface e cuida dos gestos. */
export function Rig({ glaze }: { glaze: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const dom = useThree((s) => s.gl.domElement);
  const playing = useStore((s) => !!s.game);
  const now = useRef<Shot | null>(null);

  useFrame(({ size }, raw) => {
    const dt = Math.min(raw, 0.05);
    const { stage } = view;
    const roomy = stage.w > 560 && stage.h > 420;
    // Com espaço sobrando, os bichos entram no quadro.
    const headroom = roomy || !playing ? 1.7 : 0;
    const goal = goalOf(playing, headroom);
    if (!now.current) now.current = { ...goal };
    const n = now.current;
    follow(n, goal, dt);

    const aspect = size.width / size.height;
    const hx = Math.max(0.1, stage.w / size.width);
    const hy = Math.max(0.1, stage.h / size.height);
    // Mede com o tabuleiro inteiro e parado: se dependesse da câmera em movimento, o zoom
    // automático perseguiria a si mesmo e nunca assentaria.
    const still = { ...goal, hw: view.hw, hh: view.hh, top: headroom, px: 0, py: 0 };
    const whole = frame(camera, still, aspect, hx, hy);
    const fit = size.height / 2 / (whole * TAN);
    if (playing && view.manual && Math.abs(fit / view.fitPx - 1) > 0.02) {
      // O teclado abriu ou fechou: o que se lia continua do mesmo tamanho.
      view.zoom *= view.fitPx / fit;
      view.fitPx = fit;
      clampView();
      if (get().keys) refocus();
    } else view.fitPx = fit;
    frame(camera, n, aspect, hx, hy);

    if (camera.fov !== FOV) camera.fov = FOV;
    camera.aspect = aspect;
    camera.near = 1;
    camera.far = 200;
    camera.setViewOffset(
      size.width,
      size.height,
      size.width / 2 - n.sx,
      size.height / 2 - n.sy,
      size.width,
      size.height,
    );
  });

  const mine = useRef(glaze);
  mine.current = glaze;
  useEffect(() => gestures(dom, camera, () => mine.current), [dom, camera]);
  useEffect(() => floaters(camera), [camera]);
  return null;
}

const target = new THREE.Vector3();
const v = new THREE.Vector3();

/** Posiciona a câmera para a região caber em (hx, hy) da tela; devolve a distância. */
function frame(
  camera: THREE.PerspectiveCamera,
  n: Omit<Shot, 'sx' | 'sy'>,
  aspect: number,
  hx: number,
  hy: number,
): number {
  const e = n.elev;
  const dir = [0, Math.sin(e), Math.cos(e)];
  target.set(n.cx, 0, n.cz);
  let dist = 24;
  const pts = [
    [n.cx - n.hw, 0, n.cz + n.hh],
    [n.cx + n.hw, 0, n.cz + n.hh],
    [n.cx - n.hw, BOARD_H, n.cz - n.hh],
    [n.cx + n.hw, BOARD_H, n.cz - n.hh],
    [n.cx, n.top * 0.5, n.cz - n.hh - n.top],
  ];
  for (let it = 0; it < 9; it++) {
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const [px, py, pz] of pts) {
      v.set(px, py, pz).sub(target);
      const depth = dist - (v.y * dir[1] + v.z * dir[2]);
      const x = v.x / (depth * TAN * aspect);
      const y = (v.y * dir[2] - v.z * dir[1]) / (depth * TAN);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    target.x += ((x0 + x1) / 2) * dist * TAN * aspect;
    target.z -= (((y0 + y1) / 2) * dist * TAN) / Math.sin(e);
    dist *= Math.max((x1 - x0) / 2 / hx, (y1 - y0) / 2 / hy);
  }
  const az = n.px * 0.05;
  const el = e - n.py * 0.03;
  camera.position.set(
    target.x + Math.sin(az) * Math.cos(el) * dist,
    Math.sin(el) * dist,
    target.z + Math.cos(az) * Math.cos(el) * dist,
  );
  camera.lookAt(target);
  return dist;
}

const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD_H);
const hit = new THREE.Vector3();

function gestures(dom: HTMLElement, camera: THREE.Camera, color: () => number) {
  const active = new Map<number, { x: number; y: number }>();
  let start = { x: 0, y: 0 };
  let dragging = false;
  let spread = 0;
  const px = () => view.fitPx * view.zoom;
  /** Aproxima em volta dos dedos (ou do mouse): o que está embaixo deles fica no lugar. */
  const zoomAt = (x: number, y: number, factor: number) => {
    const { stage } = view;
    const before = 1 / px();
    view.zoom = Math.min(maxZoom(), Math.max(1, view.zoom * factor));
    view.manual = true;
    const shift = before - 1 / px();
    view.cx += (x - stage.x - stage.w / 2) * shift;
    view.cz += (y - stage.y - stage.h / 2) * shift;
    clampView();
  };

  const world = (e: PointerEvent) => {
    const r = dom.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        1 - ((e.clientY - r.top) / r.height) * 2,
      ),
      camera,
    );
    plane.constant = -deck.h;
    return ray.ray.intersectPlane(plane, hit);
  };
  // Letra pequena demais na peça? Parar o mouse em cima mostra a dica inteira.
  const card = document.createElement('div');
  card.className = 'peek';
  document.getElementById('labels')?.append(card);
  const peek = (e: PointerEvent) => {
    const { game, phase } = get();
    const over =
      e.pointerType === 'mouse' && e.target === dom && game && phase === 'playing' && world(e);
    const found = over ? pick(over.x, over.z) : null;
    const id = found?.clue ?? null;
    dom.style.cursor = found ? 'pointer' : '';
    card.classList.toggle('on', id !== null);
    if (id === null) return;
    const w = game!.puzzle.words[id];
    const size = `${w.len} letras`;
    card.textContent = `${w.clue} (${w.answer ?? size})`;
    card.style.left = `${Math.min(innerWidth - 150, Math.max(150, e.clientX))}px`;
    card.style.top = `${e.clientY}px`;
  };

  const down = (e: PointerEvent) => {
    card.classList.remove('on');
    active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    dom.setPointerCapture(e.pointerId);
    if (active.size === 1) {
      start = { x: e.clientX, y: e.clientY };
      dragging = false;
      // Fora da partida o toque só faz som: responde ao apertar, sem esperar o dedo levantar.
      const at = get().phase !== 'playing' && world(e);
      if (at) strum(at.x, at.z, color());
    } else dragging = true;
    spread = 0;
    (document.activeElement as HTMLElement | null)?.blur?.();
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse')
      view.pointer = { x: (e.clientX / innerWidth) * 2 - 1, y: (e.clientY / innerHeight) * 2 - 1 };
    const p = active.get(e.pointerId);
    if (!p) return peek(e);
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (active.size === 2) {
      const [a, b] = [...active.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / spread);
      spread = d;
    }
    if (!dragging && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 9) dragging = true;
    if (dragging) {
      view.cx -= dx / px() / active.size;
      view.cz -= dy / px() / active.size;
      clampView();
    }
  };
  const up = (e: PointerEvent) => {
    if (active.size === 1 && !dragging && e.type === 'pointerup') {
      const at = world(e);
      if (at) tap(at.x, at.z);
    }
    active.delete(e.pointerId);
    spread = 0;
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0014));
  };
  dom.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  dom.addEventListener('pointerup', up);
  dom.addEventListener('pointercancel', up);
  dom.addEventListener('wheel', wheel, { passive: false });
  return () => {
    card.remove();
    dom.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    dom.removeEventListener('pointerup', up);
    dom.removeEventListener('pointercancel', up);
    dom.removeEventListener('wheel', wheel);
  };
}

/** Pontos que sobem da palavra resolvida. */
function floaters(camera: THREE.Camera) {
  return onFx((fx) => {
    if (fx.t !== 'solve' || !fx.points) return;

    const mid = cellSpot(fx.cells[Math.floor(fx.cells.length / 2)]);
    if (!mid) return;
    setTimeout(
      () => {
        v.set(mid.x, BOARD_H + 0.9, mid.z).project(camera);
        const el = document.createElement('div');
        el.className = 'floater';
        el.textContent = `+${fx.points}`;
        el.style.setProperty('--glaze', `var(--glaze-${fx.color})`);
        el.style.left = `${((v.x + 1) / 2) * innerWidth}px`;
        el.style.top = `${((1 - v.y) / 2) * innerHeight}px`;
        el.onanimationend = () => el.remove();
        document.getElementById('labels')?.append(el);
      },
      260 + fx.cells.length * 40,
    );
  });
}
