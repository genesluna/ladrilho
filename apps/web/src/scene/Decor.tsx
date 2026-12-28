import type { SceneryId } from '@ladrilho/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { Circuit, Flask, Lens, Microscope } from './lab.tsx';
import { Books, Dust, Inkwell, Lamp, Spine, Watch } from './library.tsx';
import { gridPage, puzzlePage } from './newsprint.ts';
import {
  Beer,
  Bottle,
  Calabresa,
  Coffee,
  Coxinhas,
  Glasses,
  Magazine,
  Napkins,
  Pen,
  Pencil,
  Rubber,
} from './props.tsx';
import { useLook, useScenery } from './scenery.ts';
import { MARGIN } from './tile.ts';
import { Clapper, Gel, Microphone, Popcorn, Turntable } from './stage.tsx';
import { Fan, Jar, Notes, Palette, Tubes } from './studio.tsx';
import { calm } from './view.ts';

type Spot = [x: number, z: number, turn?: number];
interface Prop {
  what: ReactNode;
  /** Na partida, a partir do meio da beirada: à esquerda da primeira página ou à direita da última. */
  play: Spot;
  /** Na espera a câmera está perto e só sobra mesa acima do tabuleiro, atrás dos bichos: a partir da quina de cima. */
  wait?: Spot;
}
/** Tamanho dos objetos na espera. */
const NEAR = 0.55;

const PINK = { back: '#d8336f', ray: '#e5608f', title: '#c21f5d', issue: 'Nº 12' };
const BLUE = { back: '#1583b5', ray: '#3a9fca', title: '#0f6a96', issue: 'Nº 11' };

const PROPS: Partial<Record<SceneryId, { left: Prop[]; right: Prop[] }>> = {
  madeira: {
    left: [{ what: <Coffee />, play: [-3, -2.4], wait: [0.75, -2.2] }],
    right: [
      { what: <Pencil />, play: [2.7, 1.6, 1.05], wait: [-1.1, -2.25, 1.05] },
      { what: <Rubber />, play: [4.05, 3.5, 0.45], wait: [-0.35, -1.25, 0.45] },
    ],
  },
  boteco: {
    left: [
      { what: <Beer />, play: [-2.5, -3.4], wait: [1.3, -2] },
      { what: <Bottle />, play: [-4.7, -4.9], wait: [0.1, -2.6] },
      { what: <Coxinhas />, play: [-3.4, 3] },
    ],
    right: [
      { what: <Calabresa />, play: [3, -2.6], wait: [-0.9, -2.1] },
      { what: <Napkins />, play: [3.1, 3.6, -0.5] },
    ],
  },
  revista: {
    left: [
      { what: <Magazine cover={BLUE} />, play: [-6.6, 5.4, -0.2] },
      {
        what: (
          <group position-y={0.19}>
            <Magazine cover={PINK} breezy />
          </group>
        ),
        play: [-6, 5, 0.16],
      },
    ],
    right: [
      { what: <Glasses />, play: [3.4, -3.6, -0.35], wait: [-3.6, -2.1, 0.3] },
      { what: <Pen />, play: [3, 2.2, 1], wait: [-1.2, -2.1, 0.75] },
    ],
  },
  biblioteca: {
    left: [
      { what: <Lamp />, play: [-3.1, -3.9, 0.25], wait: [0.9, -2.5, 0.2] },
      { what: <Dust />, play: [-3.9, -1.5], wait: [1.2, -1.8] },
      { what: <Books />, play: [-3.5, 3.4, 0.12] },
    ],
    right: [
      { what: <Inkwell />, play: [2.4, -2.2], wait: [-1.5, -2, 0] },
      { what: <Watch />, play: [2.7, 3, 0.3], wait: [-0.2, -1.5, 0.3] },
    ],
  },
  atelie: {
    left: [
      { what: <Jar />, play: [-2.6, -4.2], wait: [1, -1.8] },
      { what: <Palette />, play: [-3.5, 3, 0.25] },
    ],
    right: [
      { what: <Notes />, play: [3, -5, -0.12] },
      { what: <Tubes />, play: [2.9, 0, 0.35] },
      { what: <Fan />, play: [3.1, 5.7, -0.08], wait: [-0.8, -1.15, 0] },
    ],
  },
  laboratorio: {
    left: [
      { what: <Flask />, play: [-2.9, -4], wait: [1, -1.75] },
      { what: <Lens />, play: [-3.1, 3.4, 0.5] },
    ],
    right: [
      { what: <Circuit />, play: [3.2, -3.8, -0.14], wait: [-0.7, -2.1, -0.14] },
      { what: <Microscope />, play: [2.9, 4.1, 0.35] },
    ],
  },
  palco: {
    left: [
      { what: <Gel color="#f0307c" phase={0} />, play: [-3.4, -2.6], wait: [1.2, -1.9] },
      { what: <Popcorn />, play: [-2.8, -4], wait: [1, -1.7] },
      { what: <Clapper />, play: [-3.1, 3.4, 0.16] },
    ],
    right: [
      { what: <Gel color="#2f7dff" phase={2.4} />, play: [3.6, 2.4], wait: [-1.2, -1.8] },
      { what: <Turntable />, play: [3.1, -3.6, -0.1], wait: [-0.7, -2, -0.1] },
      { what: <Microphone />, play: [2.8, 3.2, 0.5] },
    ],
  },
};

interface Placed {
  x: number;
  z: number;
  w: number;
  h: number;
  /** A grade na mesa: a folha entra deslizando junto com ela. */
  group: THREE.Group;
}
/** Sobra de papel em volta da grade: dos lados, em cima, com o cabeçalho acima dos bichos, e embaixo. */
const SIDE = 0.65;
const HEAD = 2.75;
const FOOT = 0.75;
/** Papel, logo abaixo do fundo das casas. */
const SHEET_Y = 0.04;

/** Com `page`, a folha de uma página da partida; sem, a de passatempos. */
function Leaf({
  page,
  of,
  x,
  z,
  w,
  h,
}: {
  page?: number;
  of: Placed;
  x: number;
  z: number;
  w: number;
  h: number;
}) {
  const gl = useThree((s) => s.gl);
  const mesh = useRef<THREE.Mesh>(null);
  const [tex, geo] = useMemo(
    () => [
      page === undefined ? puzzlePage(gl) : gridPage(gl, w, h, 43 + page, !page),
      new THREE.BoxGeometry(w, SHEET_Y, h).translate(0, SHEET_Y / 2, 0),
    ],
    [gl, page, w, h],
  );
  useLayoutEffect(() => () => (tex.dispose(), geo.dispose()), [tex, geo]);
  useFrame(() => {
    if (mesh.current) mesh.current.position.x = of.group.position.x + x - of.x;
  });
  return (
    <mesh ref={mesh} geometry={geo} position={[x, 0, z]} castShadow receiveShadow>
      {[0, 1, 2, 3, 4, 5].map((k) => (
        <meshStandardMaterial
          key={k}
          attach={`material-${k}`}
          map={k === 2 ? tex : null}
          color={k === 2 ? '#ffffff' : '#b9ae92'}
          roughness={0.95}
        />
      ))}
    </mesh>
  );
}

/** A lombada acompanha a capa: cada grade é um volume. */
function Bound({ of }: { of: Placed }) {
  const group = useRef<THREE.Group>(null);
  const left = -of.w / 2 - MARGIN;
  useFrame(() => {
    if (group.current) group.current.position.x = of.group.position.x + left;
  });
  return (
    <group ref={group} position={[of.x + left, 0, of.z]}>
      <Spine length={of.h + MARGIN * 2} />
    </group>
  );
}

/** Uma folha por página, com as duas grades quando ela é dividida, e a folha de passatempos que faz par com a primeira. */
function Pages({ boards }: { boards: Placed[] }) {
  const sheets = [...new Set(boards.map((b) => b.x))].map((x) => {
    const mine = boards.filter((b) => b.x === x);
    const top = Math.min(...mine.map((b) => b.z - b.h / 2)) - MARGIN - HEAD;
    const bottom = Math.max(...mine.map((b) => b.z + b.h / 2)) + MARGIN + FOOT;
    return {
      of: mine[0],
      x,
      z: (top + bottom) / 2,
      w: Math.max(...mine.map((b) => b.w)) + (MARGIN + SIDE) * 2,
      h: bottom - top,
    };
  });
  const [first] = sheets;
  // A proporção é a do desenho: 11,7 por 17.
  const width = (first.h * 11.7) / 17;
  return (
    <>
      <Leaf of={first.of} x={first.x - first.w / 2 - width / 2} z={first.z} w={width} h={first.h} />
      {sheets.map((s, k) => (
        <Leaf key={k} {...s} page={k} />
      ))}
    </>
  );
}

/** Objetos soltos em volta das grades. Viajam com a mesa, e os da direita abrem espaço quando chega outra página. */
export function Decor({ boards, playing }: { boards: Placed[]; playing: boolean }) {
  const gl = useThree((s) => s.gl);
  const props = PROPS[useScenery()];
  const { cover } = useLook();
  const paper = cover === 'paper';
  const rest = paper ? SHEET_Y : 0;
  const right = useRef<THREE.Group>(null);
  const first = boards[0];
  const from = first.x - first.w / 2 - MARGIN;
  const goal = Math.max(...boards.map((b) => b.x + b.w / 2)) + MARGIN;
  const top = playing ? 0 : -first.h / 2 - MARGIN;
  const trip = useRef({ from: goal, to: goal, t: 1 });
  if (trip.current.to !== goal)
    trip.current = { from: right.current?.position.x ?? goal, to: goal, t: 0 };

  useLayoutEffect(() => {
    gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.needsUpdate = true;
    };
  }, [gl, props]);
  useFrame((_, dt) => {
    const t = trip.current;
    if (!right.current || t.t >= 1) return;
    t.t = calm.matches ? 1 : Math.min(1, t.t + Math.min(dt, 0.05) / 0.8);
    const k = 1 - (1 - t.t) ** 3;
    // Passa por cima da página que está chegando.
    right.current.position.set(t.from + (t.to - t.from) * k, Math.sin(Math.PI * t.t) * 2.4, top);
    gl.shadowMap.needsUpdate = true;
  });

  if (!props) return null;
  const place = (list: Prop[]) =>
    list.map(({ what, play, wait }, k) => {
      const spot = playing ? play : wait;
      return (
        spot && (
          <group
            key={k}
            position={[spot[0], 0, spot[1]]}
            rotation-y={spot[2] ?? 0}
            scale={playing ? 1 : NEAR}
          >
            {what}
          </group>
        )
      );
    });
  // As geometrias são de todos os tabuleiros: ninguém as descarta ao sair.
  return (
    <group dispose={null}>
      {paper && <Pages boards={boards} />}
      {cover === 'book' && boards.map((b, k) => <Bound key={k} of={b} />)}
      <group position={[from, rest, top]}>{place(props.left)}</group>
      <group ref={right} position={[trip.current.t < 1 ? trip.current.from : goal, rest, top]}>
        {place(props.right)}
      </group>
    </group>
  );
}
