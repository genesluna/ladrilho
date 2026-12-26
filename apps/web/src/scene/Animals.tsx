import { ANIMALS, GLAZES, gridOf } from '@ladrilho/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { onFx, PARTY } from '../game/fx.ts';
import { activeGrid, get, useStore } from '../game/store.ts';
import { levels } from '../game/voice.ts';
import { perch } from './Boards.tsx';
import { glaze } from './tile.ts';
import { calm } from './view.ts';

const SIZE = 1.5;
const BASE = 0.14;
const puck = new THREE.LatheGeometry(
  [[0, 0], [0.5, 0], [0.54, 0.02], [0.55, 0.06], [0.54, 0.11], [0.5, BASE], [0, BASE]].map(([x, y]) => new THREE.Vector2(x, y)), 48,
);
const card = new THREE.PlaneGeometry(SIZE, SIZE).translate(0, SIZE / 2 - 0.1, 0);

const cache = new Map<number, Promise<{ face: THREE.Texture; back: THREE.Texture }>>();
/** Figura recortada, com a margem branca dos displays de acrílico. */
function figure(gl: THREE.WebGLRenderer, id: number) {
  let made = cache.get(id);
  if (!made) {
    made = (async () => {
      const img = new Image();
      img.src = `/avatars/${id}.webp`;
      await img.decode();
      const S = 512;
      const pad = 34;
      const paint = (draw: (c: CanvasRenderingContext2D) => void) => {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = S;
        draw(canvas.getContext('2d')!);
        const t = new THREE.CanvasTexture(canvas);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        return t;
      };
      const outline = (c: CanvasRenderingContext2D, color: string) => {
        for (let a = 0; a < 40; a++) {
          const t = (a / 40) * Math.PI * 2;
          c.drawImage(img, pad + Math.cos(t) * 17, pad + Math.sin(t) * 17, S - pad * 2, S - pad * 2);
        }
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = color;
        c.fillRect(0, 0, S, S);
        c.globalCompositeOperation = 'source-over';
      };
      return {
        face: paint((c) => {
          outline(c, '#fbfaf5');
          c.drawImage(img, pad, pad, S - pad * 2, S - pad * 2);
        }),
        back: paint((c) => outline(c, '#b9b2a4')),
      };
    })();
    cache.set(id, made);
    made.catch(() => cache.delete(id));
  }
  return made;
}

/** Um bicho por pessoa, ao pé da grade em que ela está. Quem fala pula; quem acerta comemora. */
export function Animals({ glaze: color, avatar }: { glaze: number; avatar: number }) {
  const list = useStore((s) => (s.code ? s.players.map((p) => `${p.id}:${p.color}:${p.avatar}:${p.online ? 1 : 0}`).join() : ''));
  const guests = useGuests(color, avatar);
  if (!list) {
    // Quem abriu a página fica no meio da roda.
    const half = guests.length >> 1;
    const me = { id: 'preview', color, avatar, leaving: false };
    const ring = [...guests.slice(0, half), me, ...guests.slice(half)];
    crowd = ring.filter((g) => !g.leaving).map((g) => g.id);
    return ring.map((g) => <Animal key={g.id} {...g} online />);
  }
  return list.split(',').map((x) => x.split(':')).map(([id, c, a, online]) => <Animal key={id} id={id} color={+c} avatar={+a} online={online === '1'} />);
}

interface Guest {
  id: string;
  color: number;
  avatar: number;
  leaving: boolean;
}
/** Quem divide a beirada do tabuleiro na tela inicial, da esquerda para a direita. */
let crowd = ['preview'];
/** Até quando os bichos dançam. */
let dance = 0;

/** Na festa da tela inicial, outros bichos completam os lugares, um de cada cor, e depois vão embora. */
function useGuests(color: number, avatar: number): Guest[] {
  const [guests, setGuests] = useState<Guest[]>([]);
  const me = useRef({ color, avatar });
  me.current = { color, avatar };
  useEffect(() => {
    let timers: number[] = [];
    const later = (s: number, f: () => void) => timers.push(window.setTimeout(f, s * 1000));
    const off = onFx((fx) => {
      if (fx.t !== 'party') return;
      dance = performance.now() + (fx.big ? PARTY - 0.6 : 1.9) * 1000;
      if (!fx.big) return;
      timers.forEach(clearTimeout);
      timers = [];
      setGuests([]);
      const used = new Set([me.current.avatar]);
      GLAZES.map((_, i) => i).filter((i) => i !== me.current.color).forEach((c, k) => {
        let a = 0;
        do a = Math.floor(Math.random() * ANIMALS.length); while (used.has(a));
        used.add(a);
        const id = `guest-${performance.now()}-${k}`;
        later(0.5 + k * 0.24, () => setGuests((g) => [...g, { id, color: c, avatar: a, leaving: false }]));
        later(PARTY - 0.5 + k * 0.1, () => setGuests((g) => g.map((x) => (x.id === id ? { ...x, leaving: true } : x))));
      });
      later(PARTY + 0.8, () => setGuests([]));
    });
    return () => (off(), timers.forEach(clearTimeout));
  }, []);
  return guests;
}

/** Em que grade cada pessoa está trabalhando. */
function whereabouts(): Map<string, number> {
  const s = get();
  const out = new Map<string, number>();
  const grids = s.game?.puzzle.grids ?? [];
  // Quem ainda não escolheu casa espera na página mais nova.
  const home = Math.max(0, grids.findIndex((g) => g.page === grids.at(-1)!.page));
  for (const p of s.players) {
    const cell = p.id === s.me ? undefined : p.cursor?.cell;
    const on = cell === undefined ? -1 : gridOf(cell, grids);
    out.set(p.id, p.id === s.me ? activeGrid(s) : on < 0 ? home : on);
  }
  return out;
}

function Animal({ id, color, avatar, online, leaving = false }: { id: string; color: number; avatar: number; online: boolean; leaving?: boolean }) {
  const gl = useThree((s) => s.gl);
  const group = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const life = useRef({ t: 0, level: 0, seen: false, joy: Infinity, sad: Infinity, out: 0, lift: 0, phase: (id.charCodeAt(0) * 7 + id.charCodeAt(id.length - 1)) % 10 });
  const mats = useMemo(() => {
    const flat = () => new THREE.MeshBasicMaterial({ alphaTest: 0.5, side: THREE.DoubleSide, toneMapped: false, visible: false });
    return { base: new THREE.MeshStandardMaterial({ roughness: 0.25 }), face: flat(), back: flat() };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  useEffect(() => {
    let live = true;
    figure(gl, avatar).then(({ face, back }) => {
      if (!live) return;
      for (const [m, map] of [[mats.face, face], [mats.back, back]] as const) {
        m.map = map;
        m.visible = true;
        m.needsUpdate = true;
      }
      life.current.t = life.current.seen ? 0.2 : 0;
      gl.shadowMap.needsUpdate = true;
    }, () => {});
    return () => void (live = false);
  }, [avatar, gl, mats]);

  useEffect(
    () =>
      onFx((fx) => {
        if (fx.t === 'solve' && fx.color === color) life.current.joy = 0;
        if (fx.t === 'page') life.current.joy = -Math.random() * 0.3;
        if (fx.t === 'finish') life.current.joy = -Math.random() * 0.6;
        if (fx.t === 'wrong') {
          const { reveal } = get();
          if (reveal?.items[reveal.at]?.by === id) life.current.sad = 0;
        }
      }),
    [color, id],
  );

  useFrame(({ camera }, raw) => {
    const g = group.current;
    const b = body.current;
    if (!g || !b) return;
    const dt = Math.min(raw, 0.05);
    const l = life.current;
    // Fila de quem está nesta grade; se apertar, todos encolhem um pouco.
    const where = whereabouts();
    const on = where.get(id) ?? 0;
    const mates = !get().code ? crowd : [...where].filter(([, x]) => x === on).map(([k]) => k);
    const spot = perch(on);
    g.visible = l.seen || !!spot;
    if (!spot) return;
    const { x: cx, z, width } = spot;
    // Mesa cheia na espera: a fila cabe na largura do tabuleiro, sem entrar debaixo do painel.
    const room = Math.max(width, mates.length > 6 ? 5 : 6.4);
    const scale = Math.min(1, room / (mates.length * 1.45));
    const gap = Math.min(2, Math.max(1.45 * scale, room / (mates.length + 1)));
    const seat = mates.indexOf(id);
    // Quem está de saída encolhe onde estava.
    const x = leaving && seat < 0 ? g.position.x : cx + (Math.max(0, seat) - (mates.length - 1) / 2) * gap;
    if (!l.seen) {
      g.position.set(x, 0, z);
      l.seen = true;
    }
    const k = 1 - Math.exp(-dt * 6);
    const dx = x - g.position.x;
    const dz = z - g.position.z;
    const far = Math.hypot(dx, dz);
    g.position.x += dx * k;
    g.position.z += dz * k;
    if (leaving) l.out += dt;
    g.scale.setScalar(Math.max(1e-3, scale * (1 - l.out / 0.35)));

    l.t += dt;
    l.level += ((levels.get(id) ?? 0) - l.level) * (1 - Math.exp(-dt * 14));
    const u = calm.matches ? 1 : Math.min(1, l.t / 0.55);
    let y = u < 0.55 ? 3 * (1 - (u / 0.55) ** 2) : 0.14 * Math.sin(((u - 0.55) / 0.45) * Math.PI);
    // Entre duas grades da mesma página o caminho passa por cima do tabuleiro, nunca por dentro.
    l.lift += (1.1 * Math.min(1, Math.max(0, (far - 0.4) / 1.2)) - l.lift) * (1 - Math.exp(-dt * 30));
    y += l.lift;
    let squash = 1;
    let lean = 0;
    if (!calm.matches) {
      // Mudando de página, vai aos pulinhos.
      if (far > 0.4) y += Math.abs(Math.sin(l.t * 13)) * 0.45;
      const talk = Math.abs(Math.sin(l.t * 9 + l.phase)) * l.level;
      y += talk * 0.28;
      squash += talk * 0.12 + Math.sin(l.t * 2.1 + l.phase) * 0.012;
      lean = Math.sin(l.t * 9 + l.phase) * l.level * 0.09 + Math.sin(l.t * 1.3 + l.phase) * 0.012;
      if (performance.now() < dance && u >= 1) {
        // No compasso da música: meio pulo por tempo, pendendo de um lado para o outro.
        const beat = ((dance - performance.now()) / 1000 / 0.4) * Math.PI;
        y += Math.abs(Math.sin(beat)) * 0.42;
        lean += Math.cos(beat) * 0.17;
      }
      if (l.joy < 1.1) {
        if (l.joy > 0) {
          y += Math.abs(Math.sin((l.joy / 1.1) * Math.PI * 2)) * 0.8 * (1 - l.joy / 1.6);
          lean += Math.sin(l.joy * 17) * 0.13 * (1 - l.joy / 1.1);
        }
        l.joy += dt;
      }
      if (l.sad < 1) {
        lean += Math.sin(l.sad * 24) * 0.2 * (1 - l.sad);
        squash -= Math.sin(l.sad * Math.PI) * 0.14;
        l.sad += dt;
      }
    }
    if (u < 1 || far > 0.01 || y > 0.02) gl.shadowMap.needsUpdate = true;
    g.position.y = y;
    b.scale.set(2 - squash, squash, 1);
    b.rotation.set(0, Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z) * 0.8, lean, 'YXZ');
    // Inclinada para trás, a figura encara a câmera que olha de cima.
    b.rotateX(-0.62);
    mats.base.color.lerp(glaze(color), l.t < 0.1 ? 1 : k);
    const dim = online ? 1 : 0.45;
    for (const m of [mats.face, mats.back]) m.color.setScalar(m.color.r + (dim - m.color.r) * k);
  });

  return (
    <group ref={group}>
      <mesh geometry={puck} material={mats.base} castShadow receiveShadow />
      <group ref={body} position-y={BASE}>
        <mesh geometry={card} material={mats.back} position-z={-0.05} castShadow />
        <mesh geometry={card} material={mats.back} position-z={-0.025} />
        <mesh geometry={card} material={mats.face} />
      </group>
    </group>
  );
}
