import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SPAN, steps } from './dice.ts';
import { lathe, Part, PLAIN } from './props.tsx';
import { calm } from './view.ts';

const BLACK = '#17181b';
const CHROME = '#c3c8cd';
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const ROD = new THREE.CylinderGeometry(1, 1, 1, 40);
const BALL = new THREE.SphereGeometry(1, 32, 22);

/** Anda só com movimento permitido. */
function useClock(each: (t: number, dt: number) => void, start = 0) {
  const clock = useRef(start);
  useFrame((_, dt) => {
    if (calm.matches) return;
    const step = Math.min(dt, 0.1);
    clock.current += step;
    each(clock.current, step);
  });
}

function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Pinta uma vez só: o desenho não muda enquanto o objeto está na cena. */
function usePaint(make: () => THREE.Texture) {
  const [tex] = useState(make);
  useLayoutEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/* Refletor colorido no chão */

const POOL = new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2);
/** Clareia o tablado em vez de cobri-lo: a madeira continua aparecendo. Fica no chão, longe das dicas. */
export function Gel({ color, phase }: { color: string; phase: number }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { tint: { value: new THREE.Color(color) } },
        vertexShader: PLAIN,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.OneFactor,
        fragmentShader:
          'varying vec2 vUv; uniform vec3 tint; void main() { float d = length(vUv - .5) * 2.; gl_FragColor = vec4(tint * 1.15 * smoothstep(1., .2, d), 1.); }',
      }),
    [color],
  );
  useLayoutEffect(() => () => mat.dispose(), [mat]);
  const mesh = useRef<THREE.Mesh>(null);
  useClock((t) =>
    mesh.current?.position.set(
      Math.sin(t * 0.21 + phase) * 1.3,
      0.02,
      Math.cos(t * 0.16 + phase) * 1.7,
    ),
  );
  return <mesh ref={mesh} geometry={POOL} material={mat} position-y={0.02} />;
}

/* Pipoca */

/** Como `dice`, mas podendo dar zero: trocar um pelo outro mudaria o monte de pipoca. */
function random(seed: number) {
  const next = steps(seed);
  return () => (next() - 1) / (SPAN - 1);
}
/** Um milho estourado: quatro gomos claros e um miolo dourado. */
function kernel(rnd: () => number) {
  const lobe = (r: number, x: number, y: number, z: number, color: THREE.Color) => {
    const g = new THREE.IcosahedronGeometry(r, 2).translate(x, y, z);
    const n = g.attributes.position.count;
    g.setAttribute(
      'color',
      new THREE.BufferAttribute(
        new Float32Array(Array.from({ length: n }, () => color.toArray()).flat()),
        3,
      ),
    );
    return g;
  };
  const cream = new THREE.Color('#fff4d6').lerp(new THREE.Color('#ffe08a'), rnd() * 0.6);
  return mergeGeometries([
    ...[0, 1, 2, 3].map((k) =>
      lobe(
        0.14 + rnd() * 0.05,
        Math.cos(k * 1.57 + rnd()) * 0.13,
        rnd() * 0.12,
        Math.sin(k * 1.57 + rnd()) * 0.13,
        cream,
      ),
    ),
    lobe(0.09, 0, 0.17, 0, new THREE.Color('#d9962c')),
  ]);
}
const HEAP = (() => {
  const rnd = random(11);
  const spin = new THREE.Matrix4();
  return mergeGeometries(
    Array.from({ length: 74 }, (_, k) => {
      const r = Math.sqrt((k + 0.5) / 74) * 1.12;
      const a = k * 2.39996;
      spin
        .makeRotationFromEuler(new THREE.Euler(rnd() * 6, rnd() * 6, rnd() * 6))
        .setPosition(
          Math.cos(a) * r,
          2.28 + 0.42 * (1 - (r / 1.2) ** 2) + rnd() * 0.12,
          Math.sin(a) * r,
        );
      return kernel(rnd).applyMatrix4(spin);
    }),
  );
})();
const LOOSE = kernel(random(5));
const BUCKET = new THREE.CylinderGeometry(1.26, 0.92, 2.3, 56, 1, true).translate(0, 1.15, 0);
const RIM = new THREE.TorusGeometry(1.26, 0.05, 10, 56).rotateX(Math.PI / 2).translate(0, 2.3, 0);

/** De tempos em tempos, uma ainda estoura. */
export function Popcorn() {
  const stripes = usePaint(() =>
    paint(1024, 32, (c) => {
      c.fillStyle = '#f6f0e4';
      c.fillRect(0, 0, 1024, 32);
      c.fillStyle = '#c8202c';
      for (let k = 0; k < 14; k++) c.fillRect((k * 1024) / 14, 0, 512 / 14, 32);
    }),
  );
  const jump = useRef<THREE.Group>(null);
  useClock((t) => {
    if (!jump.current) return;
    const u = Math.min(1, (t % 5) / 0.9);
    const n = Math.floor(t / 5);
    const a = n * 2.4;
    jump.current.position.set(
      Math.cos(a) * (0.2 + 0.4 * u),
      2.45 + 4 * 1.3 * u * (1 - u),
      Math.sin(a) * (0.2 + 0.4 * u),
    );
    jump.current.rotation.set(u * 5 + n, u * 3, 0);
  }, 1);
  return (
    <>
      <mesh geometry={BUCKET} castShadow receiveShadow>
        <meshStandardMaterial
          map={stripes}
          emissiveMap={stripes}
          emissive="#ffffff"
          emissiveIntensity={0.16}
          roughness={0.6}
          side={THREE.DoubleSide}
        />
      </mesh>
      <Part of={RIM} color="#f6f0e4" rough={0.6} />
      <Part of={HEAP} color="#ffffff" rough={0.85} speckled />
      <group ref={jump} position={[0.3, 2.45, 0.2]}>
        <Part of={LOOSE} color="#ffffff" rough={0.85} speckled />
      </group>
      {(
        [
          [1.7, 0.7, 1],
          [1.35, 1.35, 4],
          [-1.5, 1.2, 2],
        ] as const
      ).map(([x, z, turn]) => (
        <Part
          key={turn}
          of={LOOSE}
          color="#ffffff"
          rough={0.85}
          speckled
          at={[x, 0.14, z]}
          turn={[turn, turn * 2, 0]}
        />
      ))}
    </>
  );
}

/* Claquete */

const SLATE = new RoundedBoxGeometry(3.7, 0.16, 2.5, 2, 0.05).translate(0, 0.1, 0);
const SLATE_FACE = new THREE.PlaneGeometry(3.6, 2.4).rotateX(-Math.PI / 2).translate(0, 0.184, 0);
const STICK = new RoundedBoxGeometry(3.7, 0.16, 0.42, 2, 0.04).translate(1.85, 0, -0.21);
const STICK_FACE = new THREE.PlaneGeometry(3.66, 0.38)
  .rotateX(-Math.PI / 2)
  .translate(1.85, 0.083, -0.21);

/** Quanto o braço está aberto: abre devagar, espera e bate. */
function openness(u: number): number {
  if (u < 1.2) return (u / 1.2) ** 2 * (3 - (2 * u) / 1.2);
  return u < 6.2 ? 1 : Math.max(0, 1 - ((u - 6.2) / 0.13) ** 2);
}

/** Só as linhas dos campos: nada escrito, para nada parecer dica. */
export function Clapper() {
  const slate = usePaint(() =>
    paint(720, 480, (c) => {
      c.fillStyle = '#1d2023';
      c.fillRect(0, 0, 720, 480);
      // Giz mal apagado.
      const rnd = random(3);
      for (let k = 0; k < 26; k++) {
        c.strokeStyle = `rgba(220,228,232,${0.015 + rnd() * 0.03})`;
        c.lineWidth = 20 + rnd() * 50;
        const y = rnd() * 480;
        c.beginPath();
        c.moveTo(rnd() * 400, y);
        c.lineTo(300 + rnd() * 420, y + (rnd() - 0.5) * 120);
        c.stroke();
      }
      c.strokeStyle = '#dfe4e6';
      c.lineWidth = 5;
      c.strokeRect(24, 24, 672, 432);
      for (const [x0, y0, x1, y1] of [
        [24, 168, 696, 168],
        [24, 312, 696, 312],
        [248, 168, 248, 312],
        [472, 168, 472, 312],
        [400, 312, 400, 456],
      ]) {
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      }
    }),
  );
  const bars = usePaint(() =>
    paint(720, 74, (c) => {
      c.fillStyle = '#f1efe8';
      c.fillRect(0, 0, 720, 74);
      c.fillStyle = '#17181b';
      for (let k = -1; k < 6; k++) {
        c.beginPath();
        c.moveTo(k * 130 + 40, 0);
        c.lineTo(k * 130 + 105, 0);
        c.lineTo(k * 130 + 65, 74);
        c.lineTo(k * 130, 74);
        c.fill();
      }
    }),
  );
  const gl = useThree((s) => s.gl);
  const arm = useRef<THREE.Group>(null);
  useClock((t) => {
    if (!arm.current) return;
    const angle = 0.34 * openness(t % 8);
    if (Math.abs(arm.current.rotation.y - angle) < 1e-9) return;
    arm.current.rotation.y = angle;
    // As sombras ficam guardadas: só se refazem enquanto o braço anda.
    gl.shadowMap.needsUpdate = true;
  }, 2);
  const stick = (flip: boolean) => (
    <>
      <Part of={STICK} color={BLACK} rough={0.5} />
      <mesh geometry={STICK_FACE} scale-z={1} receiveShadow>
        <meshStandardMaterial
          map={bars}
          roughness={0.55}
          side={flip ? THREE.DoubleSide : THREE.FrontSide}
        />
      </mesh>
    </>
  );
  return (
    <>
      <Part of={SLATE} color={BLACK} rough={0.5} />
      <mesh geometry={SLATE_FACE} receiveShadow>
        <meshStandardMaterial map={slate} roughness={0.8} />
      </mesh>
      <group position={[-1.85, 0.1, -1.27]}>{stick(false)}</group>
      <group ref={arm} position={[-1.85, 0.1, -1.71]} rotation-y={0.34}>
        {stick(true)}
      </group>
      <Part
        of={ROD}
        color={CHROME}
        rough={0.25}
        metal={0.7}
        scale={[0.09, 0.06, 0.09]}
        at={[-1.7, 0.21, -1.7]}
      />
    </>
  );
}

/* Toca-discos */

const PLINTH = new RoundedBoxGeometry(4, 0.5, 3.3, 3, 0.1).translate(0, 0.27, 0);
const DISC = new THREE.CircleGeometry(1.42, 72).rotateX(-Math.PI / 2);
const LABEL = new THREE.CircleGeometry(0.5, 48).rotateX(-Math.PI / 2);
const TONEARM = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(
    [
      [0, 0, 0],
      [0, 0.02, 0.9],
      [-0.08, 0, 1.45],
      [-0.34, -0.03, 1.75],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  ),
  30,
  0.045,
  12,
);

export function Turntable() {
  // O reflexo dos sulcos fica parado; quem gira é o selo.
  const vinyl = usePaint(() =>
    paint(768, 768, (c) => {
      const sheen = c.createConicGradient(0.5, 384, 384);
      for (const [at, v] of [
        [0, 20],
        [0.07, 74],
        [0.14, 20],
        [0.36, 18],
        [0.5, 20],
        [0.57, 74],
        [0.64, 20],
        [0.86, 18],
        [1, 20],
      ])
        sheen.addColorStop(at, `rgb(${v},${v},${v + 4})`);
      c.fillStyle = sheen;
      c.fillRect(0, 0, 768, 768);
      for (let r = 142; r < 380; r += 3) {
        c.strokeStyle = r % 60 < 5 ? 'rgba(0,0,0,.75)' : 'rgba(0,0,0,.28)';
        c.lineWidth = r % 60 < 5 ? 4 : 1.2;
        c.beginPath();
        c.arc(384, 384, r, 0, 7);
        c.stroke();
      }
    }),
  );
  const label = usePaint(() =>
    paint(256, 256, (c) => {
      c.fillStyle = '#e8622a';
      c.fillRect(0, 0, 256, 256);
      c.fillStyle = '#f7e6c4';
      c.fillRect(0, 0, 256, 118);
      c.fillStyle = '#1f2d6b';
      c.beginPath();
      c.arc(128, 128, 48, 0, 7);
      c.fill();
      c.fillStyle = '#f7e6c4';
      c.beginPath();
      c.arc(128, 62, 13, 0, 7);
      c.fill();
    }),
  );
  const spin = useRef<THREE.Mesh>(null);
  const arm = useRef<THREE.Group>(null);
  useClock((t) => {
    if (spin.current) spin.current.rotation.y = -t * 1.9;
    // O braço acompanha o empeno do disco.
    if (arm.current) arm.current.rotation.x = Math.sin(t * 1.9) * 0.008;
  });
  return (
    <>
      <Part of={PLINTH} color="#9a5a30" rough={0.45} />
      <Part of={CUBE} color="#24262a" rough={0.5} scale={[3.8, 0.03, 3.1]} at={[0, 0.525, 0]} />
      <Part
        of={ROD}
        color={CHROME}
        rough={0.25}
        metal={0.7}
        scale={[1.5, 0.12, 1.5]}
        at={[-0.42, 0.58, 0]}
      />
      <mesh geometry={DISC} position={[-0.42, 0.66, 0]} receiveShadow>
        <meshStandardMaterial map={vinyl} roughness={0.35} />
      </mesh>
      <mesh ref={spin} geometry={LABEL} position={[-0.42, 0.668, 0]} receiveShadow>
        <meshStandardMaterial map={label} roughness={0.6} />
      </mesh>
      <Part
        of={ROD}
        color={CHROME}
        rough={0.2}
        metal={0.8}
        scale={[0.045, 0.12, 0.045]}
        at={[-0.42, 0.72, 0]}
      />
      <Part of={ROD} color={BLACK} rough={0.4} scale={[0.3, 0.2, 0.3]} at={[1.5, 0.62, -0.95]} />
      <group ref={arm} position={[1.5, 0.84, -0.95]} rotation-y={-0.36}>
        <Part of={TONEARM} color={CHROME} rough={0.2} metal={0.7} />
        <Part
          of={ROD}
          color={CHROME}
          rough={0.25}
          metal={0.7}
          turn={[Math.PI / 2, 0, 0]}
          scale={[0.14, 0.32, 0.14]}
          at={[0, 0, -0.26]}
        />
        <Part
          of={CUBE}
          color={BLACK}
          rough={0.4}
          turn={[0, 0.75, 0]}
          scale={[0.16, 0.1, 0.32]}
          at={[-0.42, -0.05, 1.84]}
        />
      </group>
      <Part
        of={ROD}
        color={CHROME}
        rough={0.25}
        metal={0.7}
        scale={[0.17, 0.12, 0.17]}
        at={[1.5, 0.6, 1.2]}
      />
      <Part
        of={CUBE}
        color={CHROME}
        rough={0.3}
        metal={0.6}
        scale={[0.1, 0.06, 0.5]}
        at={[1.72, 0.57, 0.45]}
      />
    </>
  );
}

/* Microfone */

const GRIP = lathe(
  [
    [0, 0],
    [0.2, 0.02],
    [0.23, 0.12],
    [0.3, 1.9],
    [0.4, 2.35],
    [0.46, 2.5],
    [0, 2.5],
  ],
  40,
).rotateX(-Math.PI / 2);
const BAND = new THREE.TorusGeometry(0.56, 0.07, 12, 48);
const CABLE = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(
    [
      [0, 0.3, 0.1],
      [0, 0.2, 0.5],
      [0.25, 0.09, 1],
      [1.1, 0.08, 1.35],
      [2.1, 0.08, 0.9],
      [3.4, 0.08, 1.2],
      [6, 0.08, 0.6],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  ),
  90,
  0.075,
  10,
);

export function Microphone() {
  const mesh = usePaint(() => {
    const t = paint(32, 32, (c) => {
      c.fillStyle = '#d4d9dd';
      c.fillRect(0, 0, 32, 32);
      c.fillStyle = '#3a4046';
      c.fillRect(6, 6, 20, 20);
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(44, 26);
    return t;
  });
  return (
    <group position-y={0.06}>
      <group position={[0, 0.3, 1.3]} rotation-x={0.1}>
        <Part of={GRIP} color={BLACK} rough={0.4} />
        <Part
          of={CUBE}
          color="#c8202c"
          rough={0.4}
          scale={[0.1, 0.06, 0.26]}
          at={[0, 0.31, -1.55]}
        />
        <mesh geometry={BALL} position={[0, 0, -2.95]} scale={[0.62, 0.62, 0.66]} castShadow>
          <meshStandardMaterial map={mesh} roughness={0.35} metalness={0.5} />
        </mesh>
        <Part of={BAND} color={CHROME} rough={0.22} metal={0.75} at={[0, 0, -2.72]} />
      </group>
      <group position={[0, 0, 1.2]}>
        <Part of={CABLE} color="#222428" rough={0.6} />
      </group>
    </group>
  );
}
