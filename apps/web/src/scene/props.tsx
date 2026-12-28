import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { coverTexture, type Cover } from './newsprint.ts';
import { calm } from './view.ts';

export type Vec = [number, number, number];
const INK = '#1d3f9b';

export const lathe = (points: [number, number][], sides = 56) =>
  new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    sides,
  );
export const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
  }`;

interface PartProps {
  of: THREE.BufferGeometry;
  color: string;
  at?: Vec;
  turn?: Vec;
  scale?: number | Vec;
  rough?: number;
  metal?: number;
  flat?: boolean;
  /** Menos que 1 é vidro: não faz sombra. */
  alpha?: number;
  speckled?: boolean;
}
export function Part({
  of,
  color,
  at,
  turn,
  scale,
  rough = 0.5,
  metal = 0,
  flat = false,
  alpha = 1,
  speckled = false,
}: PartProps) {
  return (
    <mesh
      geometry={of}
      position={at}
      rotation={turn}
      scale={scale}
      castShadow={alpha === 1}
      receiveShadow
    >
      <meshStandardMaterial
        color={color}
        roughness={rough}
        metalness={metal}
        flatShading={flat}
        transparent={alpha < 1}
        opacity={alpha}
        depthWrite={alpha === 1}
        vertexColors={speckled}
      />
    </mesh>
  );
}

/** Relógio de um shader próprio, parado para quem pediu menos movimento. */
export function useTicking(vertexShader: string, fragmentShader: string) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 3 } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
      }),
    [vertexShader, fragmentShader],
  );
  useLayoutEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, dt) => {
    if (!calm.matches) mat.uniforms.time.value += Math.min(dt, 0.1);
  });
  return mat;
}
export const PLAIN = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;

/* Vapor */

const STEAM = new THREE.PlaneGeometry(2, 3.4).translate(0, 1.55, 0);
/** Sobe devagar. A câmera nunca dá a volta na mesa, então um plano virado para ela basta. */
export function Steam({ at, scale = 1 }: { at: Vec; scale?: number }) {
  const mat = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      ${NOISE}
      // Um fio que serpenteia e se abre enquanto sobe.
      float wisp(float seed, float x0) {
        float y = vUv.y;
        float x = (vUv.x - .5) * 2. - x0 * (1. - y * .4);
        x += (noise(vec2(seed, y * 2.6 - time * .32)) - .5) * (.25 + 1.1 * y);
        float wide = .07 + .20 * y;
        float body = exp(-x * x / (wide * wide));
        return body * smoothstep(.2, .75, noise(vec2(seed + x * 1.5, y * 3.4 - time * .55)));
      }
      void main() {
        float a = wisp(3.7, -.22) + wisp(11.3, .16) * .9 + wisp(27.1, .0) * .6;
        a *= smoothstep(.02, .22, vUv.y) * smoothstep(1., .35, vUv.y) * smoothstep(1., .7, abs(vUv.x - .5) * 2.);
        gl_FragColor = vec4(1., .985, .96, min(a * .5, .5));
      }`,
  );
  return <mesh geometry={STEAM} material={mat} position={at} rotation-x={-1.12} scale={scale} />;
}

/* Café */

const SAUCER = lathe([
  [0, 0.02],
  [0.7, 0.02],
  [1.3, 0.16],
  [1.5, 0.24],
  [1.52, 0.28],
  [1.48, 0.3],
  [1.28, 0.23],
  [0.72, 0.1],
  [0, 0.1],
]);
const CUP = lathe([
  [0, 0.12],
  [0.5, 0.12],
  [0.56, 0.18],
  [0.8, 0.45],
  [0.94, 0.85],
  [0.99, 1.14],
  [0.97, 1.18],
  [0.93, 1.16],
  [0.88, 0.9],
  [0, 0.88],
]);
const HANDLE = new THREE.TorusGeometry(0.3, 0.085, 12, 28, 4).rotateZ(-2);
export const hoop = (r: number, tube: number) =>
  new THREE.TorusGeometry(r, tube, 8, 56).rotateX(Math.PI / 2);
const RIM = hoop(0.965, 0.03);
const EDGE = hoop(1.42, 0.022);
const COFFEE = new THREE.CircleGeometry(0.9, 48).rotateX(-Math.PI / 2);
const CREMA = new THREE.RingGeometry(0.8, 0.9, 48).rotateX(-Math.PI / 2);

export const Coffee = () => (
  <>
    <group rotation-y={-2.5}>
      <Part of={SAUCER} color="#e9e6de" rough={0.22} />
      <Part of={CUP} color="#e9e6de" rough={0.22} />
      <Part of={HANDLE} color="#e9e6de" rough={0.22} at={[1.02, 0.7, 0]} />
      <Part of={RIM} color={INK} rough={0.3} at={[0, 1.165, 0]} />
      <Part of={EDGE} color={INK} rough={0.3} at={[0, 0.285, 0]} />
      <Part of={COFFEE} color="#1d0d05" rough={0.12} at={[0, 0.99, 0]} />
      <Part of={CREMA} color="#6d3d17" rough={0.4} alpha={0.7} at={[0, 0.993, 0]} />
    </group>
    <Steam at={[0, 1.15, 0.1]} />
  </>
);

/* Lápis e borracha */

/** Trecho do lápis, deitado ao longo de x, com a ponta à direita. */
const rod = (r0: number, r1: number, from: number, to: number) =>
  new THREE.CylinderGeometry(r1, r0, to - from, 6)
    .rotateZ(-Math.PI / 2)
    .translate((from + to) / 2, 0, 0);
const PENCIL: [THREE.BufferGeometry, string, number][] = [
  [rod(0.17, 0.17, -2.1, 1.6), INK, 0.35],
  [rod(0.172, 0.172, -2.3, -2.1), '#d8a63c', 0.35],
  [rod(0.17, 0.05, 1.6, 2.15), '#d2a873', 0.8],
  [rod(0.05, 0.012, 2.15, 2.33), '#26272b', 0.45],
];
export const Pencil = () =>
  PENCIL.map(([g, color, rough]) => (
    <Part
      key={color}
      of={g}
      color={color}
      rough={rough}
      at={[0, 0.155, 0]}
      turn={[Math.PI / 6, 0, 0]}
      flat
    />
  ));

const RED_END = new RoundedBoxGeometry(0.98, 0.36, 0.62, 4, 0.09).translate(-0.3, 0.18, 0);
const BLUE_END = new RoundedBoxGeometry(0.64, 0.355, 0.615, 4, 0.09).translate(0.44, 0.18, 0);
export const Rubber = () => (
  <>
    <Part of={RED_END} color="#b5382c" rough={0.85} />
    <Part of={BLUE_END} color="#2d5688" rough={0.85} />
  </>
);

/* Revista */

/** Folha que verga: a quina de baixo, à direita, sobe com a brisa. */
const PAGE: [w: number, h: number] = [5.6, 8];
const PULP = new THREE.BoxGeometry(PAGE[0] - 0.06, 0.16, PAGE[1] - 0.06).translate(0, 0.08, 0);
const INNER = new THREE.PlaneGeometry(PAGE[0] - 0.04, PAGE[1] - 0.04)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.165, 0);

export function Magazine({ cover, breezy = false }: { cover: Cover; breezy?: boolean }) {
  const tex = useMemo(() => coverTexture(cover), [cover]);
  const sheet = useMemo(
    () => new THREE.PlaneGeometry(...PAGE, 14, 20).rotateX(-Math.PI / 2).translate(0, 0.18, 0),
    [],
  );
  useLayoutEffect(() => () => (tex.dispose(), sheet.dispose()), [tex, sheet]);
  const clock = useRef(2);
  const last = useRef(-1);
  useFrame((_, dt) => {
    if (!breezy) return;
    if (!calm.matches) clock.current += Math.min(dt, 0.1);
    const t = clock.current;
    // Sopros espaçados, com um tremor pequeno por cima.
    const lift =
      0.22 +
      0.62 * Math.max(0, Math.sin(t * 0.8) * Math.sin(t * 0.31 + 1)) +
      0.05 * Math.sin(t * 2.7);
    if (Math.abs(lift - last.current) < 0.002) return;
    last.current = lift;
    const p = sheet.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // As linhas da folha vêm em ordem, de cima para baixo, com 15 pontos cada.
      const u = (i % 15) / 14;
      const v = Math.floor(i / 15) / 20;
      const bend = Math.max(0, u * 0.75 + v * 0.65 - 0.72) / 0.68;
      const curl = lift * bend * bend;
      // Vergada, a quina sobe e recua, e deixa ver o miolo.
      p.setXYZ(
        i,
        (u - 0.5) * PAGE[0] - curl * 1.5,
        0.18 + curl * 2,
        (v - 0.5) * PAGE[1] - curl * 1.3,
      );
    }
    p.needsUpdate = true;
    sheet.computeVertexNormals();
  });
  return (
    <>
      <Part of={PULP} color="#cbbd98" rough={0.95} />
      <Part of={INNER} color="#d8caa4" rough={0.95} />
      <mesh geometry={sheet} receiveShadow>
        <meshStandardMaterial map={tex} roughness={0.42} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

const tube = (r0: number, r1: number, from: number, to: number, sides = 24) =>
  new THREE.CylinderGeometry(r1, r0, to - from, sides)
    .rotateZ(-Math.PI / 2)
    .translate((from + to) / 2, 0.17, 0);
const PEN_BODY = tube(0.17, 0.17, -2, 1.6, 6);
const PEN_INK = tube(0.07, 0.07, -1.5, 1.7);
const PEN_NOSE = tube(0.13, 0.05, 1.6, 2.05);
const PEN_TIP = tube(0.035, 0.02, 2.05, 2.2);
const PEN_PLUG = tube(0.12, 0.165, -2.14, -2);
const PEN_CAP = tube(0.2, 0.2, -0.55, 0.55);
const PEN_CLIP = new RoundedBoxGeometry(0.95, 0.06, 0.13, 2, 0.025).translate(0.02, 0.42, 0);
const PEN_KNOB = new THREE.SphereGeometry(0.2, 20, 12).scale(0.5, 1, 1).translate(-0.55, 0.17, 0);
/** Caneta esferográfica de corpo transparente; a tampa ficou ao lado. */
export const Pen = () => (
  <>
    <Part of={PEN_INK} color="#142a86" rough={0.4} />
    <mesh geometry={PEN_BODY} castShadow renderOrder={1}>
      <meshStandardMaterial
        color="#eef3f6"
        roughness={0.1}
        transparent
        opacity={0.42}
        depthWrite={false}
        flatShading
      />
    </mesh>
    <Part of={PEN_NOSE} color="#dfe5ea" rough={0.3} />
    <Part of={PEN_TIP} color="#c39a4a" rough={0.3} metal={0.6} />
    <Part of={PEN_PLUG} color="#1a37a0" rough={0.35} />
    <group position={[-0.5, 0, 1.05]} rotation-y={0.7}>
      <Part of={PEN_CAP} color="#1a37a0" rough={0.35} />
      <Part of={PEN_KNOB} color="#1a37a0" rough={0.35} />
      <Part of={PEN_CLIP} color="#1a37a0" rough={0.35} />
    </group>
  </>
);

const LENS_RIM = new THREE.TorusGeometry(0.92, 0.075, 12, 48)
  .rotateX(Math.PI / 2)
  .scale(1, 1, 0.86);
const LENS = new THREE.CircleGeometry(0.9, 40).rotateX(-Math.PI / 2).scale(1, 1, 0.86);
const BRIDGE = new THREE.TorusGeometry(0.28, 0.065, 10, 20, Math.PI).rotateX(-Math.PI / 2);
const TEMPLE = new RoundedBoxGeometry(2.5, 0.1, 0.09, 2, 0.03).translate(1.25, 0, 0);
/** Óculos de leitura com as hastes dobradas. */
export const Glasses = () => (
  <group position-y={0.2}>
    {[-1.13, 1.13].map((x) => (
      <group key={x} position-x={x}>
        <Part of={LENS_RIM} color="#4a1f12" rough={0.2} />
        <Part of={LENS} color="#ffffff" rough={0.03} alpha={0.16} />
      </group>
    ))}
    <Part of={BRIDGE} color="#4a1f12" rough={0.2} at={[0, 0, -0.08]} />
    <Part of={TEMPLE} color="#4a1f12" rough={0.2} at={[-2.02, -0.1, -0.12]} turn={[0, 0.17, 0]} />
    <Part
      of={TEMPLE}
      color="#4a1f12"
      rough={0.2}
      at={[2.02, -0.02, -0.12]}
      turn={[0, Math.PI - 0.1, 0]}
    />
  </group>
);

/* Chopp */

const BEER = lathe([
  [0, 0.14],
  [0.56, 0.14],
  [0.64, 0.8],
  [0.78, 1.95],
  [0, 1.95],
]);
const TUMBLER = lathe(
  [
    [0, 0.02],
    [0.6, 0.02],
    [0.64, 0.06],
    [0.71, 0.8],
    [0.84, 1.8],
    [0.86, 2.3],
    [0.83, 2.3],
  ],
  20,
);
/** Espuma cremosa: a superfície sobe e desce, e passa um pouco da boca do copo. */
const FOAM = (() => {
  const g = lathe(
    [
      [0.77, 1.75],
      [0.815, 1.95],
      [0.83, 2.25],
      [0.86, 2.38],
      [0.8, 2.5],
      [0.62, 2.58],
      [0.4, 2.6],
      [0.2, 2.62],
      [0, 2.62],
    ],
    48,
  );
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    if (y > 2.3)
      p.setY(
        i,
        y + 0.045 * Math.sin(x * 7 + 1) * Math.cos(z * 6) + 0.025 * Math.sin(x * 15 + z * 13),
      );
  }
  g.computeVertexNormals();
  return g;
})();
const FIZZ = new THREE.CylinderGeometry(0.79, 0.6, 1.65, 40, 1, true).translate(0, 1, 0);
const CARD = new THREE.CylinderGeometry(1.35, 1.35, 0.05, 56).translate(0, 0.025, 0);
const CARD_RING = new THREE.RingGeometry(1.12, 1.24, 56)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.053, 0);

function Fizz() {
  const mat = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      ${NOISE}
      // Cada coluna solta bolhas no seu ritmo.
      float column(float n, float speed) {
        float id = floor(vUv.x * n);
        float y = vUv.y * 5. - time * speed * (.6 + .8 * hash(vec2(id, 1.3)));
        vec2 cell = vec2(fract(vUv.x * n) - .5, fract(y) - .5);
        cell.x += (hash(vec2(id, floor(y))) - .5) * .5;
        float r = .10 + .14 * hash(vec2(floor(y), id + 4.));
        return smoothstep(r, r * .4, length(cell * vec2(1., .9))) * step(.35, hash(vec2(id + 9., floor(y) + 2.)));
      }
      void main() { gl_FragColor = vec4(1., .93, .72, (column(26., .8) + column(41., 1.15) * .7) * .75 * smoothstep(0., .1, vUv.y)); }`,
  );
  return <mesh geometry={FIZZ} material={mat} renderOrder={1} />;
}

export const Beer = () => (
  <>
    <Part of={CARD} color="#bda06f" rough={0.95} />
    <Part of={CARD_RING} color="#8c1c12" rough={0.95} />
    <group position-y={0.05}>
      <mesh geometry={BEER} castShadow>
        <meshStandardMaterial
          color="#d98c0f"
          emissive="#a85a00"
          emissiveIntensity={0.55}
          roughness={0.15}
        />
      </mesh>
      <Fizz />
      <mesh geometry={FOAM} castShadow>
        <meshStandardMaterial color="#f3ead6" emissive="#6b6255" roughness={0.9} />
      </mesh>
      <mesh geometry={TUMBLER} renderOrder={2}>
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.04}
          transparent
          opacity={0.16}
          depthWrite={false}
          flatShading
        />
      </mesh>
    </group>
  </>
);

const BOTTLE = lathe([
  [0, 0],
  [0.66, 0],
  [0.72, 0.08],
  [0.72, 2.3],
  [0.64, 2.65],
  [0.4, 3.05],
  [0.27, 3.4],
  [0.24, 4],
  [0.29, 4.02],
  [0.29, 4.18],
  [0.2, 4.18],
  [0.18, 3.7],
  [0, 3.6],
]);
const LABEL = new THREE.CylinderGeometry(0.73, 0.73, 1.15, 48, 1, true).translate(0, 1.35, 0);
const STRIPE = new THREE.CylinderGeometry(0.735, 0.735, 0.34, 48, 1, true).translate(0, 1.35, 0);
export const Bottle = () => (
  <>
    <Part of={BOTTLE} color="#3b1705" rough={0.08} />
    <Part of={LABEL} color="#e2d3ae" rough={0.8} />
    <Part of={STRIPE} color="#94180f" rough={0.8} />
  </>
);

/* Tira-gostos */

const PLATE = lathe([
  [0, 0.03],
  [1, 0.03],
  [1.5, 0.13],
  [1.85, 0.25],
  [1.88, 0.29],
  [1.84, 0.31],
  [1.5, 0.2],
  [1.02, 0.1],
  [0, 0.1],
]);
const PLATE_EDGE = hoop(1.78, 0.02);
const Plate = () => (
  <>
    <Part of={PLATE} color="#e6e2d8" rough={0.25} />
    <Part of={PLATE_EDGE} color="#8c1c12" rough={0.4} at={[0, 0.3, 0]} />
  </>
);

/** Casquinha de fritura: grãos na superfície e na cor. */
function crumbed(g: THREE.BufferGeometry, rough: number) {
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const h =
      Math.abs(
        Math.sin(
          +p.getX(i).toFixed(3) * 91.7 +
            +p.getY(i).toFixed(3) * 47.3 +
            +p.getZ(i).toFixed(3) * 73.1,
        ) * 4375.5,
      ) % 1;
    const d = (h - 0.5) * rough;
    p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
    color.set([0.72 + h * 0.5, 0.68 + h * 0.52, 0.6 + h * 0.5], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.computeVertexNormals();
  return g;
}
const COXINHA = crumbed(
  lathe(
    Array.from({ length: 22 }, (_, k) => {
      const u = k / 21;
      // Gota: bojo embaixo e bico em cima.
      return [0.52 * Math.sin(Math.PI * u ** 0.62) ** 0.85 * (1 - 0.42 * u), 1.2 * u] as [
        number,
        number,
      ];
    }),
    34,
  ),
  0.035,
);

const LIME = new THREE.SphereGeometry(0.4, 28, 12, 0, 6.2832, Math.PI / 2, Math.PI / 2).translate(
  0,
  0.34,
  0,
);
const LIME_FACE = new THREE.CircleGeometry(0.4, 32).rotateX(-Math.PI / 2).translate(0, 0.341, 0);
const LIME_WEDGES = mergeGeometries(
  Array.from({ length: 8 }, (_, k) => {
    const a = (k + 0.5) * (Math.PI / 4);
    return new THREE.CircleGeometry(0.3, 6, a - 0.32, 0.64).translate(
      Math.cos(a) * 0.04,
      Math.sin(a) * 0.04,
      0,
    );
  }),
)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.346, 0);
const Lime = ({ at, turn }: { at: Vec; turn: Vec }) => (
  <group position={at} rotation={turn}>
    <Part of={LIME} color="#3f7a1d" rough={0.45} />
    <Part of={LIME_FACE} color="#dfe6b4" rough={0.5} />
    <Part of={LIME_WEDGES} color="#a3bf47" rough={0.25} />
  </group>
);

const CLOTH = new THREE.BoxGeometry(4.3, 0.03, 4.3).translate(0, 0.015, 0);
/** Paninho xadrez embaixo do prato. */
function Cloth() {
  const tex = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#e4ddd0';
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = 'rgb(150 24 18 / 0.62)';
    const step = 512 / 11;
    for (let k = 0; k < 11; k += 2) {
      c.fillRect(k * step, 0, step, 512);
      c.fillRect(0, k * step, 512, step);
    }
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, []);
  useLayoutEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh geometry={CLOTH} rotation-y={0.35} receiveShadow>
      <meshStandardMaterial map={tex} roughness={0.95} />
    </mesh>
  );
}

export const Coxinhas = () => (
  <>
    <Cloth />
    <group position-y={0.03}>
      <Plate />
      {(
        [
          [-0.55, -0.62, 0.1],
          [0.55, -0.7, -0.12],
          [-0.98, 0.35, 0.16],
          [0.02, 0.2, 0],
        ] as const
      ).map(([x, z, lean], k) => (
        <Part
          key={k}
          of={COXINHA}
          color="#c06a1c"
          rough={0.85}
          speckled
          at={[x, 0.12, z]}
          turn={[lean, k * 1.7, -lean]}
        />
      ))}
      <Part
        of={COXINHA}
        color="#c06a1c"
        rough={0.85}
        speckled
        at={[0.1, 0.52, 1.05]}
        turn={[1.45, 0, 1.1]}
      />
      <Lime at={[1.12, 0.12, 0.35]} turn={[0.25, 0.4, -0.2]} />
      <Lime at={[0.85, 0.12, 1.05]} turn={[0.35, 1.4, 0.15]} />
    </group>
    <Steam at={[-0.1, 1.2, -0.2]} scale={1.15} />
  </>
);

const SLICE = crumbed(new THREE.CylinderGeometry(0.31, 0.31, 0.12, 26, 1), 0.012);
const SLICE_TOP = crumbed(
  new THREE.RingGeometry(0, 0.27, 22, 5).rotateX(-Math.PI / 2).translate(0, 0.063, 0),
  0.008,
);
const ONION = new THREE.TorusGeometry(0.3, 0.035, 8, 30).rotateX(Math.PI / 2).scale(1, 0.8, 0.82);
const OLIVE = new THREE.SphereGeometry(0.19, 20, 14).scale(1, 0.92, 1.25);
const PICK = new THREE.CylinderGeometry(0.018, 0.018, 1.25, 6).translate(0, 0.62, 0);

export const Calabresa = () => (
  <>
    <Plate />
    {(
      [
        [-0.75, -0.6],
        [-0.15, -0.85],
        [0.5, -0.7],
        [-1.05, 0.05],
        [-0.4, -0.15],
        [0.25, -0.2],
        [-0.8, 0.65],
        [-0.15, 0.5],
        [0.45, 0.35],
        [-0.3, 1.05],
        [-0.5, -0.45],
        [0.05, 0.12],
      ] as const
    ).map(([x, z], k) => (
      <group
        key={k}
        position={[x, k < 10 ? 0.2 : 0.34, z]}
        rotation={[Math.sin(k * 5) * 0.2, k, Math.cos(k * 3) * 0.2]}
      >
        <Part of={SLICE} color="#5e1509" rough={0.7} speckled />
        <Part of={SLICE_TOP} color="#a8351f" rough={0.75} speckled />
      </group>
    ))}
    {(
      [
        [-0.6, 0.3, 0.33],
        [0.3, -0.55, 0.32],
        [0.1, 0.8, 0.3],
        [-0.55, -0.85, 0.3],
      ] as const
    ).map(([x, z, y], k) => (
      <Part
        key={k}
        of={ONION}
        color="#e4cdd8"
        rough={0.35}
        at={[x, y, z]}
        turn={[0.2 * Math.sin(k * 4), k * 1.3, 0.2 * Math.cos(k * 7)]}
      />
    ))}
    {(
      [
        [1.1, 0.1],
        [1.25, 0.55],
        [0.95, 0.85],
        [0.55, 1.15],
        [1.2, -0.4],
      ] as const
    ).map(([x, z], k) => (
      <Part
        key={k}
        of={OLIVE}
        color="#75832a"
        rough={0.18}
        at={[x, 0.3, z]}
        turn={[0, k * 1.1, 0]}
      />
    ))}
    <Part of={PICK} color="#d9b983" rough={0.8} at={[0.25, 0.22, -0.2]} turn={[0.15, 0, -0.5]} />
    <Part of={PICK} color="#d9b983" rough={0.8} at={[-0.8, 0.22, 0.65]} turn={[0.45, 0, 0.35]} />
    <Part of={PICK} color="#d9b983" rough={0.8} at={[1.25, 0.3, 0.55]} turn={[-0.1, 0, -0.65]} />
  </>
);

const SHELL = new RoundedBoxGeometry(1.7, 1.25, 0.09, 3, 0.04).translate(0, 0.65, 0);
const TRAY = new RoundedBoxGeometry(1.75, 0.1, 0.95, 3, 0.04).translate(0, 0.05, 0);
const SHEET = new RoundedBoxGeometry(1.5, 1.35, 0.075, 2, 0.02).translate(0, 0.75, 0);
export const Napkins = () => (
  <>
    <Part of={TRAY} color="#d3d5d8" rough={0.32} metal={0.55} />
    {[-0.4, 0.4].map((z) => (
      <Part key={z} of={SHELL} color="#d3d5d8" rough={0.32} metal={0.55} at={[0, 0, z]} />
    ))}
    {[-0.27, -0.18, -0.09, 0, 0.09, 0.18, 0.27].map((z, k) => (
      <Part
        key={z}
        of={SHEET}
        color={k % 2 ? '#ded9cf' : '#eeeae1'}
        rough={0.95}
        at={[Math.sin(k * 9) * 0.04, Math.cos(k * 5) * 0.03, z]}
      />
    ))}
  </>
);
