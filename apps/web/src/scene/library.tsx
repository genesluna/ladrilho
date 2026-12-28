import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dice } from './dice.ts';
import { Glasses, hoop, lathe, Part, PLAIN, useTicking } from './props.tsx';
import { calm } from './view.ts';

const BRASS = '#b8893a';
const GILT = '#c89a45';

/* Lombada do livro que é o próprio tabuleiro */

const SPINE = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, Math.PI, Math.PI).rotateX(
  Math.PI / 2,
);
const BAND = new THREE.CylinderGeometry(1, 1, 0.09, 24, 1, false, Math.PI, Math.PI).rotateX(
  Math.PI / 2,
);
const THREAD = new THREE.CylinderGeometry(1, 1, 0.028, 24, 1, false, Math.PI, Math.PI).rotateX(
  Math.PI / 2,
);

/** Meia-cana de couro encostada à esquerda, com nervuras e fios dourados. */
export function Spine({ length }: { length: number }) {
  const ribs = Math.max(2, Math.round(length / 3.2));
  const at = (k: number) => ((k + 0.5) / ribs - 0.5) * length;
  return (
    <group position-y={0.15}>
      <Part of={SPINE} color="#0f3a26" rough={0.55} scale={[0.3, 0.17, length - 0.5]} />
      {Array.from({ length: ribs }, (_, k) => (
        <group key={k} position-z={at(k)}>
          <Part of={BAND} color="#164a31" rough={0.5} scale={[0.35, 0.21, 1]} />
          {[-0.13, 0.13].map((z) => (
            <Part
              key={z}
              of={THREAD}
              color={GILT}
              rough={0.35}
              metal={0.5}
              scale={[0.312, 0.182, 1]}
              at={[0, 0, z]}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

/* Abajur de banqueiro */

const FOOT = lathe([
  [0, 0.02],
  [1, 0.02],
  [1.04, 0.08],
  [0.98, 0.17],
  [0.6, 0.24],
  [0.3, 0.34],
  [0, 0.34],
]);
const STEM = lathe(
  [
    [0, 0.3],
    [0.17, 0.3],
    [0.1, 0.5],
    [0.08, 1.1],
    [0.15, 1.2],
    [0.08, 1.3],
    [0.08, 2.35],
    [0, 2.35],
  ],
  20,
);
const SHADE = new THREE.CylinderGeometry(0.82, 0.82, 3.3, 40, 1, true, 0, Math.PI)
  .rotateZ(Math.PI / 2)
  .scale(1, 0.8, 1);
const CHEEK = new THREE.CircleGeometry(0.82, 32, 0, Math.PI).rotateY(Math.PI / 2).scale(1, 0.8, 1);
const LIP = new RoundedBoxGeometry(3.36, 0.07, 0.07, 2, 0.03);
const KNOB = new THREE.SphereGeometry(0.13, 20, 14);
const BEAD = new THREE.SphereGeometry(0.036, 10, 8);
const POOL = new THREE.PlaneGeometry(9, 8).rotateX(-Math.PI / 2);

export function Lamp() {
  const chain = useRef<THREE.Group>(null);
  const clock = useRef(0);
  useFrame((_, dt) => {
    if (calm.matches || !chain.current) return;
    const t = (clock.current += Math.min(dt, 0.1));
    // Balança como se alguém tivesse acabado de puxar, e quase para antes do próximo.
    const swing = 0.07 + 0.2 * Math.exp(-((t % 14) / 4));
    chain.current.rotation.set(0.5 * swing * Math.sin(t * 2.3), 0, swing * Math.sin(t * 2.9));
  });
  const pool = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      void main() {
        float d = length((vUv - .5) * 2.);
        gl_FragColor = vec4(1., .80, .48, .85 * pow(max(0., 1. - d), 1.5) * (.985 + .015 * sin(time * 1.7)));
      }`,
  );
  return (
    <>
      <mesh geometry={POOL} material={pool} position={[0, 0.02, 0.9]} />
      <Part of={FOOT} color={BRASS} rough={0.28} metal={0.7} />
      <Part of={STEM} color={BRASS} rough={0.28} metal={0.7} />
      <group position={[0, 1.95, 0.25]} rotation-x={0.12}>
        <mesh geometry={SHADE} castShadow>
          <meshStandardMaterial
            color="#0b5a39"
            emissive="#2fbf74"
            emissiveIntensity={0.42}
            roughness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>
        {[-1.65, 1.65].map((x) => (
          <mesh key={x} geometry={CHEEK} position-x={x}>
            <meshStandardMaterial
              color="#0b5a39"
              emissive="#1f9a5e"
              emissiveIntensity={0.3}
              roughness={0.12}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
        {/* A lâmpada, vista só pela fresta da frente. */}
        <mesh geometry={LIP} position={[0, -0.06, 0.74]} scale={[0.94, 1.6, 1.6]}>
          <meshBasicMaterial color="#ffe9b8" />
        </mesh>
        {[-0.82, 0.82].map((z) => (
          <Part key={z} of={LIP} color={BRASS} rough={0.28} metal={0.7} at={[0, 0, z]} />
        ))}
        <Part of={KNOB} color={BRASS} rough={0.25} metal={0.7} at={[0, 0.68, 0]} />
        <group ref={chain} position={[1.15, 0, 0.9]}>
          {Array.from({ length: 11 }, (_, k) => (
            <Part
              key={k}
              of={BEAD}
              color={GILT}
              rough={0.3}
              metal={0.6}
              at={[0, -0.09 * k, 0.012 * k]}
            />
          ))}
          <Part of={KNOB} color={GILT} rough={0.3} metal={0.6} scale={0.75} at={[0, -1.06, 0.14]} />
        </group>
      </group>
    </>
  );
}

/* Poeira na luz */

/** Pontinhos que sobem devagar em volta do abajur; nenhum passa por cima da grade. */
export function Dust() {
  const geo = useMemo(() => {
    const n = 46;
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(n * 3);
    const rnd = dice(91);
    for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 6, rnd(), (rnd() - 0.5) * 8], i * 3);
    return g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  }, []);
  useLayoutEffect(() => () => geo.dispose(), [geo]);
  const mat = useTicking(
    /* glsl */ `
      uniform float time; varying float vGlow;
      void main() {
        vec3 p = position;
        float seed = fract(p.x * 7.31 + p.z * 3.17);
        float rise = fract(p.y + time * (.012 + .014 * seed));
        p.y = .3 + rise * 3.2;
        p.x += .35 * sin(time * (.16 + .1 * seed) + seed * 40.);
        p.z += .30 * cos(time * (.13 + .1 * seed) + seed * 23.);
        // Acende e apaga ao girar na luz.
        vGlow = smoothstep(0., .15, rise) * smoothstep(1., .7, rise) * (.45 + .55 * sin(time * (.5 + seed) + seed * 60.));
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.6 + 1.8 * seed) * projectionMatrix[1][1] * 14. / -mv.z;
      }`,
    /* glsl */ `
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.;
        gl_FragColor = vec4(1., .88, .62, max(vGlow, 0.) * smoothstep(1., .1, d) * .75);
      }`,
  );
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />;
}

/* Pilha de livros */

const LID = new RoundedBoxGeometry(1, 0.075, 1, 2, 0.03);
const LEAVES = new THREE.BoxGeometry(1, 1, 1);
const BACK = new THREE.CylinderGeometry(1, 1, 1, 20, 1, false, 0, Math.PI).rotateX(Math.PI / 2);

function Book({
  w,
  h,
  thick,
  color,
  y,
  turn = 0,
  x = 0,
}: {
  w: number;
  h: number;
  thick: number;
  color: string;
  y: number;
  turn?: number;
  x?: number;
}) {
  return (
    <group position={[x, y, 0]} rotation-y={turn}>
      <Part
        of={LEAVES}
        color="#cdb98c"
        rough={0.95}
        scale={[w - 0.16, thick - 0.1, h - 0.2]}
        at={[-0.04, thick / 2, 0]}
      />
      <Part of={LID} color={color} rough={0.55} scale={[w, 1, h]} at={[0, 0.04, 0]} />
      <Part of={LID} color={color} rough={0.55} scale={[w, 1, h]} at={[0, thick - 0.04, 0]} />
      <Part
        of={BACK}
        color={color}
        rough={0.55}
        scale={[0.15, thick / 2, h]}
        at={[w / 2 - 0.02, thick / 2, 0]}
      />
      {[-0.36, -0.3, 0.3, 0.36].map((z) => (
        <Part
          key={z}
          of={BACK}
          color={GILT}
          rough={0.35}
          metal={0.5}
          scale={[0.158, thick / 2 + 0.008, 0.045]}
          at={[w / 2 - 0.02, thick / 2, z * h]}
        />
      ))}
      {/* Filete na capa. */}
      {[-1, 1].map((s) => (
        <Part
          key={s}
          of={LEAVES}
          color={GILT}
          rough={0.35}
          metal={0.5}
          scale={[w - 0.5, 0.006, 0.03]}
          at={[0, thick, s * (h / 2 - 0.25)]}
        />
      ))}
      {[-1, 1].map((s) => (
        <Part
          key={s}
          of={LEAVES}
          color={GILT}
          rough={0.35}
          metal={0.5}
          scale={[0.03, 0.006, h - 0.5]}
          at={[s * (w / 2 - 0.25), thick, 0]}
        />
      ))}
    </group>
  );
}
export const Books = () => (
  <>
    <Book w={3.6} h={5} thick={0.62} color="#5a1420" y={0} />
    <Book w={3.2} h={4.5} thick={0.5} color="#1c2f55" y={0.62} turn={0.2} x={-0.1} />
    <Book w={2.8} h={3.9} thick={0.44} color="#8a5a1c" y={1.12} turn={-0.14} x={0.1} />
    <group position={[0.05, 1.56, 0.2]} rotation-y={0.35} scale={0.72}>
      <Glasses />
    </group>
  </>
);

/* Tinteiro e pena */

const WELL = new RoundedBoxGeometry(1.5, 0.85, 1.5, 4, 0.16).translate(0, 0.43, 0);
const COLLAR = lathe(
  [
    [0.3, 0.84],
    [0.46, 0.84],
    [0.46, 0.98],
    [0.38, 1.02],
    [0.3, 0.98],
  ],
  32,
);
const INK = new THREE.CircleGeometry(0.32, 28).rotateX(-Math.PI / 2);
const SHAFT = new THREE.CylinderGeometry(0.018, 0.05, 4.3, 8).translate(0, 2.05, 0.02);
/** Pena: as barbas se abrem dos dois lados da haste, com falhas na beirada. */
const FEATHER = (() => {
  const n = 60;
  const [pos, tint, index]: [number[], number[], number[]] = [[], [], []];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    const y = 1.05 + u * 3.35;
    const wide = 0.52 * Math.sin(Math.PI * Math.min(1, 0.08 + u * 0.92)) ** 0.7;
    const nick = k % 13 === 5 || k % 17 === 11 ? 0.72 : 1;
    const tone = 0.86 + 0.14 * Math.sin(k * 2.4);
    pos.push(-wide * nick * 0.72, y - 0.16, -0.05, 0, y, 0.02, wide * nick, y - 0.24, -0.07);
    for (const t of [tone, 0.97, tone * 0.95]) tint.push(t, t * 0.97, t * 0.9);
    if (k < n)
      for (const s of [0, 1])
        index.push(
          k * 3 + s,
          k * 3 + s + 1,
          k * 3 + s + 4,
          k * 3 + s,
          k * 3 + s + 4,
          k * 3 + s + 3,
        );
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
})();
export const Inkwell = () => (
  <>
    <Part of={WELL} color="#101c33" rough={0.08} />
    <Part of={COLLAR} color={BRASS} rough={0.28} metal={0.7} />
    <Part of={INK} color="#05070d" rough={0.1} at={[0, 0.9, 0]} />
    <group position={[0, 0.7, 0.05]} rotation={[-0.95, 0, -0.5]}>
      <mesh geometry={FEATHER} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.85} side={THREE.DoubleSide} />
      </mesh>
      <Part of={SHAFT} color="#e2d6b8" rough={0.6} />
    </group>
  </>
);

/* Relógio de bolso */

const CASE = lathe([
  [0, 0.03],
  [0.9, 0.03],
  [1.12, 0.12],
  [1.18, 0.22],
  [1.12, 0.32],
  [1.02, 0.36],
  [0.99, 0.3],
  [0, 0.3],
]);
const DIAL = new THREE.CircleGeometry(0.99, 56).rotateX(-Math.PI / 2).translate(0, 0.305, 0);
const CROWN = new THREE.CylinderGeometry(0.13, 0.13, 0.24, 16).rotateX(Math.PI / 2);
const BOW = new THREE.TorusGeometry(0.24, 0.045, 10, 28).rotateX(Math.PI / 2);
const LINK = hoop(0.1, 0.03).scale(1.35, 1, 0.85);
const HANDS = {
  hour: new THREE.BoxGeometry(0.075, 0.02, 0.56).translate(0, 0, -0.22),
  minute: new THREE.BoxGeometry(0.05, 0.02, 0.84).translate(0, 0, -0.34),
  second: new THREE.BoxGeometry(0.022, 0.02, 1.02).translate(0, 0, -0.33),
};
const CHAIN = Array.from({ length: 19 }, (_, k): [number, number, number] => {
  const u = k / 18;
  return [0.15 + 1.75 * u + 0.35 * Math.sin(u * 5), -1.62 - 0.75 * Math.sin(u * 3.1) + 0.2 * u, 0];
});

function dialTexture(): THREE.Texture {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#efe6cf';
  c.fillRect(0, 0, s, s);
  c.translate(s / 2, s / 2);
  c.fillStyle = c.strokeStyle = '#2a2018';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '54px "Young Serif", serif';
  for (let k = 0; k < 60; k++) {
    c.save();
    c.rotate((k / 60) * Math.PI * 2);
    c.fillRect(k % 5 ? -1.5 : -4, -236, k % 5 ? 3 : 8, k % 5 ? 12 : 20);
    if (k % 5 === 0)
      c.fillText(
        ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'][k / 5],
        0,
        -178,
      );
    c.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Marca a hora de verdade, e o ponteiro dos segundos anda aos saltos. */
export function Watch() {
  const face = useMemo(dialTexture, []);
  useLayoutEffect(() => () => face.dispose(), [face]);
  const hour = useRef<THREE.Group>(null);
  const minute = useRef<THREE.Group>(null);
  const second = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!hour.current || !minute.current || !second.current) return;
    const now = new Date();
    const m = now.getMinutes() + now.getSeconds() / 60;
    const turn = -Math.PI * 2;
    hour.current.rotation.y = (((now.getHours() % 12) + m / 60) / 12) * turn;
    minute.current.rotation.y = (m / 60) * turn;
    if (calm.matches) return;
    // Salta, passa um pouco e assenta.
    const since = now.getMilliseconds() / 1000;
    const settle = 1 - Math.exp(-since * 26) * Math.cos(since * 70);
    second.current.rotation.y = ((now.getSeconds() - 1 + settle) / 60) * turn;
  });
  return (
    <>
      <Part of={CASE} color={GILT} rough={0.24} metal={0.75} />
      <mesh geometry={DIAL} receiveShadow>
        <meshStandardMaterial map={face} roughness={0.5} />
      </mesh>
      <group ref={hour} position-y={0.325}>
        <Part of={HANDS.hour} color="#1c1a24" rough={0.4} />
      </group>
      <group ref={minute} position-y={0.34}>
        <Part of={HANDS.minute} color="#1c1a24" rough={0.4} />
      </group>
      <group ref={second} position-y={0.355}>
        <Part of={HANDS.second} color="#a32018" rough={0.4} />
      </group>
      <Part of={CROWN} color={GILT} rough={0.24} metal={0.75} at={[0, 0.2, -1.26]} />
      <Part of={BOW} color={GILT} rough={0.24} metal={0.75} at={[0, 0.2, -1.5]} />
      {CHAIN.map(([x, z], k) => (
        <Part
          key={k}
          of={LINK}
          color={GILT}
          rough={0.3}
          metal={0.7}
          at={[x, 0.05, z]}
          turn={[
            k % 2 ? 0.9 : 0,
            Math.atan2(
              CHAIN[Math.min(17, k)][1] - CHAIN[Math.min(17, k) + 1][1],
              CHAIN[Math.min(17, k) + 1][0] - CHAIN[Math.min(17, k)][0],
            ),
            0,
          ]}
        />
      ))}
    </>
  );
}
