import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lathe, NOISE, Part, PLAIN, useTicking, type Vec } from './props.tsx';
import { calm } from './view.ts';

const COBALT = '#1c4fb4';
const VERMILION = '#cf3d22';
const YELLOW = '#e3a51c';
const TEAL = '#128577';
const PINK = '#c23a68';
const WOOD = '#c08d55';
const STEEL = '#b9bcc2';

/* Pincéis */

const HANDLE = new THREE.LatheGeometry(
  [
    [0.02, 0],
    [0.05, 0.1],
    [0.075, 0.9],
    [0.115, 2.1],
    [0.085, 2.7],
  ].map(([x, y]) => new THREE.Vector2(x, y)),
  14,
);
const FERRULE = new THREE.CylinderGeometry(0.105, 0.085, 0.55, 16).translate(0, 2.95, 0);
const HAIR = lathe(
  [
    [0.1, 3.2],
    [0.145, 3.4],
    [0.13, 3.6],
    [0.07, 3.82],
    [0, 3.95],
  ],
  16,
);
const TIP = lathe(
  [
    [0.14, 3.44],
    [0.137, 3.56],
    [0.077, 3.82],
    [0, 3.97],
  ],
  16,
);
function Brush({
  handle,
  tint,
  ...at
}: {
  handle: string;
  tint: string;
  position?: Vec;
  rotation?: Vec;
  scale?: number;
}) {
  return (
    <group {...at}>
      <Part of={HANDLE} color={handle} rough={0.3} />
      <Part of={FERRULE} color={STEEL} rough={0.25} metal={0.7} />
      <Part of={HAIR} color="#4a3323" rough={0.9} />
      <Part of={TIP} color={tint} rough={0.45} />
    </group>
  );
}

/* Pote de água */

const GLASS = lathe(
  [
    [0, 0.03],
    [0.95, 0.03],
    [1.04, 0.14],
    [1.06, 1.75],
    [0.98, 1.95],
    [1, 2.15],
    [0.95, 2.15],
  ],
  48,
);
const MOUTH = new THREE.TorusGeometry(0.985, 0.045, 10, 56)
  .rotateX(Math.PI / 2)
  .translate(0, 2.15, 0);
const WATER = new THREE.CylinderGeometry(1, 0.95, 1.5, 48).translate(0, 0.83, 0);
const SURFACE = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2).translate(0, 1.59, 0);

/** A tinta do pincel ainda está se abrindo na água. */
export function Jar() {
  const swirl = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      ${NOISE}
      void main() {
        vec2 p = (vUv - .5) * 2.;
        float r = length(p);
        // O meio gira mais depressa que a beirada, e por isso a tinta forma espiral.
        float a = time * .16 + (1. - r) * 2.6 + .5 * sin(time * .11);
        p = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
        vec2 q = p * 2.1 + vec2(noise(p * 2.6 + 11.), noise(p * 2.6 + 31.)) * 1.5;
        float blue = smoothstep(.38, .78, noise(q + 7.) * .7 + noise(q * 2.3 + 3.) * .3);
        float rose = smoothstep(.44, .80, noise(q * 1.1 + 53.) * .7 + noise(q * 2.7 + 19.) * .3);
        vec3 c = vec3(.50, .66, .72);
        c = mix(c, vec3(.03, .14, .55), blue * .88);
        c = mix(c, vec3(.60, .08, .32), rose * (1. - blue * .6) * .75);
        gl_FragColor = vec4(c, .93 * smoothstep(1., .97, r));
        #include <colorspace_fragment>
      }`,
  );
  return (
    <>
      <Part of={WATER} color="#5f83b4" rough={0.1} alpha={0.75} />
      <mesh geometry={SURFACE} material={swirl} renderOrder={1} />
      <Brush
        handle="#8f2a22"
        tint={COBALT}
        position={[0.25, 0.2, 0.3]}
        rotation={[-0.42, 0, 0.3]}
      />
      <Brush
        handle="#1f2f57"
        tint={YELLOW}
        position={[-0.3, 0.2, 0.25]}
        rotation={[-0.36, 0, -0.22]}
        scale={0.92}
      />
      <Brush
        handle={WOOD}
        tint={PINK}
        position={[0, 0.2, 0.4]}
        rotation={[-0.62, 0, 0.02]}
        scale={1.04}
      />
      <Part of={GLASS} color="#ffffff" rough={0.04} alpha={0.2} />
      <Part of={MOUTH} color="#f4fbff" rough={0.05} alpha={0.6} />
    </>
  );
}

/* Paleta */

const BOARD = (() => {
  const s = new THREE.Shape();
  s.moveTo(-2.3, 0.2);
  s.bezierCurveTo(-2.4, 1.6, -0.9, 2.3, 0.6, 2.1);
  s.bezierCurveTo(2.2, 1.9, 2.8, 0.7, 2.5, -0.5);
  s.bezierCurveTo(2.2, -1.8, 0.8, -2.2, 0.1, -1.8);
  // Entrada da mão, ao lado do furo do polegar.
  s.bezierCurveTo(-0.5, -1.45, -0.5, -0.95, -1.1, -0.95);
  s.bezierCurveTo(-1.8, -0.95, -2.25, -0.6, -2.3, 0.2);
  s.holes.push(
    new THREE.Path().absellipse(0.95, -1.05, 0.42, 0.3, 0, Math.PI * 2, false, 0.5) as THREE.Path,
  );
  return new THREE.ExtrudeGeometry(s, {
    depth: 0.1,
    bevelSize: 0.05,
    bevelThickness: 0.04,
    bevelSegments: 3,
    curveSegments: 28,
  })
    .rotateX(-Math.PI / 2)
    .translate(0, 0.05, 0);
})();
/** Monte de tinta recém-saída do tubo: achatado, com a ponta puxada para um lado. */
const DAB = (() => {
  const g = new THREE.SphereGeometry(1, 40, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const wide = 1 + 0.13 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5);
    const peak = Math.max(0, y) ** 6 * 0.55;
    p.setXYZ(
      i,
      x * wide + peak * 0.35,
      Math.max(0, y) * 0.55 + peak + 0.06 * Math.sin(a * 2 + y * 9) * Math.max(0, y) * (1 - y),
      z * wide,
    );
  }
  g.computeVertexNormals();
  return g;
})();
const SMEAR = (() => {
  const s = new THREE.Shape();
  s.moveTo(-1, -0.1);
  s.bezierCurveTo(-0.9, 0.35, -0.3, 0.42, 0.1, 0.3);
  s.bezierCurveTo(0.5, 0.2, 0.8, 0.4, 1.05, 0.12);
  s.bezierCurveTo(0.8, 0, 0.7, -0.25, 0.2, -0.28);
  s.bezierCurveTo(-0.3, -0.32, -0.8, -0.4, -1, -0.1);
  return new THREE.ShapeGeometry(s, 16).rotateX(-Math.PI / 2);
})();
const DABS: [string, number, number, number][] = [
  ['#f1eee4', -1.72, -0.55, 0.3],
  [YELLOW, -1.1, -1.32, 0.34],
  [VERMILION, -0.18, -1.62, 0.36],
  [PINK, 0.8, -1.52, 0.31],
  [COBALT, 1.68, -1, 0.36],
  [TEAL, 2.02, -0.12, 0.3],
];
export const Palette = () => (
  <>
    <Part of={BOARD} color={WOOD} rough={0.45} />
    {DABS.map(([color, x, z, r], k) => (
      <Part
        key={color}
        of={DAB}
        color={color}
        rough={0.22}
        at={[x, 0.18, z]}
        turn={[0, k * 1.3, 0]}
        scale={[r, r * 0.9, r]}
      />
    ))}
    <Part
      of={SMEAR}
      color="#7a4aa0"
      rough={0.35}
      at={[-0.25, 0.194, -0.35]}
      turn={[0, 0.35, 0]}
      scale={0.75}
    />
    <Part
      of={SMEAR}
      color="#e08a3a"
      rough={0.35}
      at={[0.75, 0.195, -0.42]}
      turn={[0, -0.5, 0]}
      scale={0.55}
    />
    <Brush
      handle="#26282e"
      tint="#7a4aa0"
      position={[1.75, 0.28, 2.5]}
      rotation={[-Math.PI / 2 - 0.02, 0, 0.62]}
      scale={0.95}
    />
  </>
);

/* Tubos de tinta */

/** Bisnaga: redonda no bico e achatada na dobra do fundo. */
const TUBE = (() => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 32, 24, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) + 0.5;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const flat = Math.min(1, u * 1.15) ** 0.7;
    const dent = 1 - 0.12 * Math.sin(u * Math.PI * 3) * Math.max(0, Math.sin(a)) * (1 - u);
    p.setXYZ(
      i,
      u * 2.6,
      (0.03 + 0.34 * flat) * Math.sin(a) * dent + 0.37 * flat + 0.03,
      Math.cos(a) * (0.5 - 0.13 * flat),
    );
  }
  g.computeVertexNormals();
  return g;
})();
const LABEL = (() => {
  const g = TUBE.clone();
  const p = g.attributes.position;
  // O rótulo cobre o meio da bisnaga, um fio para fora do metal.
  for (let i = 0; i < p.count; i++)
    p.setXYZ(i, 0.62 + (p.getX(i) / 2.6) * 1.5, p.getY(i), p.getZ(i));
  const q = TUBE.attributes.position;
  const [n, rows] = [33, 25];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < n; c++) {
      const x = p.getX(r * n + c);
      const at = (1 - x / 2.6) * 24;
      const [a, f] = [Math.min(23, Math.floor(at)), at - Math.floor(at)];
      const y = q.getY(a * n + c) * (1 - f) + q.getY((a + 1) * n + c) * f;
      const z = q.getZ(a * n + c) * (1 - f) + q.getZ((a + 1) * n + c) * f;
      const mid = 0.37 * Math.min(1, (x / 2.6) * 1.15) ** 0.7 + 0.03;
      p.setXYZ(r * n + c, x, mid + (y - mid) * 1.035, z * 1.035);
    }
  }
  g.computeVertexNormals();
  return g;
})();
const CRIMP = new RoundedBoxGeometry(0.22, 0.09, 1.04, 2, 0.03).translate(0, 0.05, 0);
const SHOULDER = new THREE.CylinderGeometry(0.17, 0.38, 0.22, 28)
  .rotateZ(-Math.PI / 2)
  .translate(2.7, 0.4, 0);
const CAP = new THREE.CylinderGeometry(0.24, 0.27, 0.42, 14).rotateZ(-Math.PI / 2);
const Tube = ({ color, capped = false }: { color: string; capped?: boolean }) => (
  <>
    <Part of={TUBE} color="#c9ccd1" rough={0.32} metal={0.6} />
    <Part of={LABEL} color={color} rough={0.4} />
    <Part of={CRIMP} color="#c9ccd1" rough={0.32} metal={0.6} />
    <Part of={SHOULDER} color="#c9ccd1" rough={0.32} metal={0.6} />
    {capped && <Part of={CAP} color="#f0ece2" rough={0.5} at={[3, 0.4, 0]} flat />}
  </>
);
const WORM = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(
    [
      [2.8, 0.36, 0],
      [3.05, 0.2, 0.05],
      [3.3, 0.12, 0.25],
      [3.62, 0.12, 0.2],
      [3.8, 0.13, -0.08],
      [3.62, 0.15, -0.3],
    ].map((p) => new THREE.Vector3(...p)),
  ),
  40,
  0.115,
  12,
);
const BEAD = new THREE.SphereGeometry(0.115, 14, 10);
export const Tubes = () => (
  <>
    <group position={[-1.6, 0, -0.55]} rotation-y={0.12}>
      <Tube color={COBALT} />
      <Part of={WORM} color={COBALT} rough={0.22} />
      <Part of={BEAD} color={COBALT} rough={0.22} at={[3.62, 0.15, -0.3]} />
    </group>
    <group position={[1.5, 0, 0.75]} rotation-y={Math.PI + 0.3}>
      <Tube color={VERMILION} capped />
    </group>
  </>
);

/* Papeizinhos de recado */

const SIDE = 2.3;
const PAD = new THREE.BoxGeometry(SIDE, 0.22, SIDE).translate(0, 0.11, 0);
const NOTE = new THREE.PlaneGeometry(SIDE, SIDE).rotateX(-Math.PI / 2);

/** Rabiscos de projeto, sem nenhuma palavra: nada aqui pode parecer dica. */
function noteTexture(kind: 'tasks' | 'boxes' | 'chart', paper: string): THREE.Texture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const c = canvas.getContext('2d')!;
  const shade = c.createLinearGradient(0, 0, 0, s);
  shade.addColorStop(0, 'rgb(0 0 0 / 0.09)');
  shade.addColorStop(0.2, 'rgb(0 0 0 / 0)');
  c.fillStyle = paper;
  c.fillRect(0, 0, s, s);
  c.fillStyle = shade;
  c.fillRect(0, 0, s, s);
  c.strokeStyle = '#2b3350';
  c.lineWidth = 6;
  c.lineCap = c.lineJoin = 'round';
  const path = (...points: [number, number][]) => {
    c.beginPath();
    points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  if (kind === 'tasks') {
    [70, 128, 186].forEach((y, k) => {
      path([38, y - 14], [66, y - 15], [67, y + 13], [39, y + 14], [38, y - 14]);
      if (k < 2) path([43, y - 2], [52, y + 9], [74, y - 22]);
      path([90, y], [120, y - 5], [150, y + 3], [180, y - 4], [k === 1 ? 190 : 218, y]);
    });
  } else if (kind === 'boxes') {
    path([30, 60], [100, 58], [101, 112], [31, 113], [30, 60]);
    path([152, 146], [224, 144], [226, 200], [153, 202], [152, 146]);
    path([104, 88], [186, 90], [187, 136]);
    path([174, 122], [187, 138], [201, 121]);
  } else {
    path([40, 40], [40, 212], [220, 212]);
    path([52, 190], [92, 150], [124, 168], [168, 98], [210, 58]);
    path([186, 58], [211, 57], [210, 84]);
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function Notes() {
  const [tasks, boxes, chart] = useMemo(
    () => [
      noteTexture('tasks', '#f4d653'),
      noteTexture('boxes', '#f29bb8'),
      noteTexture('chart', '#8fd0e6'),
    ],
    [],
  );
  const sheet = useMemo(
    () => new THREE.PlaneGeometry(SIDE, SIDE, 12, 12).rotateX(-Math.PI / 2),
    [],
  );
  useLayoutEffect(
    () => () => [tasks, boxes, chart, sheet].forEach((x) => x.dispose()),
    [tasks, boxes, chart, sheet],
  );
  const clock = useRef(4);
  const last = useRef(-1);
  useFrame((_, dt) => {
    if (!calm.matches) clock.current += Math.min(dt, 0.1);
    const t = clock.current;
    // A cola segura a beirada de cima; a de baixo respira com a brisa da janela.
    const lift =
      0.2 +
      0.4 * Math.max(0, Math.sin(t * 0.7) * Math.sin(t * 0.27 + 0.8)) +
      0.04 * Math.sin(t * 2.9);
    if (Math.abs(lift - last.current) < 0.002) return;
    last.current = lift;
    const p = sheet.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = (i % 13) / 12;
      const v = Math.floor(i / 13) / 12;
      const curl = lift * Math.max(0, v - 0.2) ** 2 * (0.75 + 0.7 * u);
      p.setXYZ(i, (u - 0.5) * SIDE, 0.235 + curl * 1.7, (v - 0.5) * SIDE - curl * 0.7);
    }
    p.needsUpdate = true;
    sheet.computeVertexNormals();
  });
  return (
    <>
      <mesh
        geometry={NOTE}
        position={[-1.35, 0.03, 1.75]}
        rotation-y={0.3}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={boxes} roughness={0.9} />
      </mesh>
      <mesh
        geometry={NOTE}
        position={[0.95, 0.04, 2.1]}
        rotation-y={-0.16}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial map={chart} roughness={0.9} />
      </mesh>
      <Part of={PAD} color="#d9b93a" rough={0.9} />
      <mesh geometry={sheet} castShadow receiveShadow>
        <meshStandardMaterial map={tasks} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}

/* Leque de cores */

const STRIP = new RoundedBoxGeometry(1.05, 0.05, 3.7, 2, 0.024).translate(0, 0, -1.6);
const CHIP = new THREE.PlaneGeometry(0.93, 0.62).rotateX(-Math.PI / 2);
const RIVET = new THREE.CylinderGeometry(0.13, 0.13, 0.5, 20).translate(0, 0.25, 0);
const HUES = [348, 18, 42, 160, 205, 268];
/** Mostruário aberto: cada lâmina vai do tom claro ao escuro. */
export const Fan = () => (
  <>
    {HUES.map((hue, k) => (
      <group key={hue} position-y={0.05 + k * 0.055} rotation-y={0.62 - k * 0.27}>
        <Part of={STRIP} color="#f3f1ea" rough={0.5} />
        {[0, 1, 2, 3].map((n) => (
          <Part
            key={n}
            of={CHIP}
            color={`hsl(${hue}, ${68 - n * 3}%, ${32 + n * 13}%)`}
            rough={0.45}
            at={[0, 0.027, -3.05 + n * 0.72]}
          />
        ))}
      </group>
    ))}
    <Part of={RIVET} color={STEEL} rough={0.25} metal={0.7} />
  </>
);
