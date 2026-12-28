import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { lathe, NOISE, Part, PLAIN, useTicking, type Vec } from './props.tsx';
import { calm } from './view.ts';

const STEEL = '#b9c0c6';
const LIQUID = '#5fbf2a';

/* Frasco */

const GLASS = lathe([
  [0, 0.03],
  [1.2, 0.03],
  [1.33, 0.13],
  [1.33, 0.26],
  [0.44, 1.95],
  [0.38, 2.15],
  [0.38, 2.62],
  [0.47, 2.7],
  [0.47, 2.78],
  [0.38, 2.78],
]);
const LIP = new THREE.TorusGeometry(0.43, 0.05, 10, 40).rotateX(Math.PI / 2).translate(0, 2.76, 0);
const BREW = lathe([
  [0, 0.08],
  [1.18, 0.08],
  [1.27, 0.2],
  [1.24, 0.3],
  [0.86, 1.02],
  [0, 1.02],
]);
const TOP = new THREE.PlaneGeometry(1.76, 1.76).rotateX(-Math.PI / 2).translate(0, 1.035, 0);
const SIDE = new THREE.CylinderGeometry(0.875, 1.265, 0.74, 48, 1, true).translate(0, 0.66, 0);

/** Vidro visto de cima quase some: é a borda, onde ele fica de lado para quem olha, que o desenha. */
const CLEAR = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  vertexShader:
    'varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader:
    'varying vec3 vN, vV; void main() { float side = 1. - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(mix(vec3(.92, .98, 1.), vec3(.34, .50, .56), side), .10 + .72 * side * side * side); }',
});

/** Ferve baixinho: as bolhas sobem pela parede e estouram na superfície. */
export function Flask() {
  const rise = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      ${NOISE}
      float column(float n, float speed) {
        float id = floor(vUv.x * n);
        float y = vUv.y * 3. - time * speed * (.6 + .8 * hash(vec2(id, 1.3)));
        vec2 cell = vec2(fract(vUv.x * n) - .5, fract(y) - .5);
        float r = .12 + .20 * hash(vec2(floor(y), id + 4.));
        return smoothstep(r, r * .5, length(cell)) * step(.55, hash(vec2(id + 9., floor(y) + 2.)));
      }
      void main() { gl_FragColor = vec4(.86, 1., .62, (column(24., .45) + column(37., .7) * .7) * .6); }`,
  );
  const pop = useTicking(
    PLAIN,
    /* glsl */ `
      varying vec2 vUv; uniform float time;
      ${NOISE}
      void main() {
        vec2 p = (vUv - .5) * 2.;
        float a = 0.;
        for (int k = 0; k < 9; k++) {
          float id = float(k);
          float t = time * (.22 + .16 * hash(vec2(id, 2.))) + hash(vec2(id, 5.)) * 9.;
          float n = floor(t), u = fract(t);
          float ang = hash(vec2(id, n)) * 6.2832;
          vec2 at = vec2(cos(ang), sin(ang)) * sqrt(hash(vec2(n, id + 7.))) * .8;
          float r = (.05 + .11 * hash(vec2(id + 3., n))) * smoothstep(0., .6, u);
          float d = length(p - at);
          // Cresce, vira um anel fino e some.
          float ring = smoothstep(.030, .008, abs(d - r)) + .30 * smoothstep(r, r - .02, d);
          a = max(a, ring * smoothstep(1., .82, u) * step(.02, r));
        }
        float edge = length(p);
        a = max(a, smoothstep(.88, .97, edge) * .45) * smoothstep(1., .985, edge);
        gl_FragColor = vec4(.90, 1., .68, a * .85);
      }`,
  );
  return (
    <>
      <mesh geometry={BREW} castShadow>
        <meshStandardMaterial
          color={LIQUID}
          emissive="#2f7d10"
          emissiveIntensity={0.35}
          roughness={0.15}
        />
      </mesh>
      <mesh geometry={SIDE} material={rise} renderOrder={1} />
      <mesh geometry={TOP} material={pop} renderOrder={1} />
      <mesh geometry={GLASS} material={CLEAR} renderOrder={2} />
      <Part of={LIP} color="#a9c6d1" rough={0.05} alpha={0.85} />
    </>
  );
}

/* Placa com luzes */

const BOARD: [number, number] = [4, 3];
const PCB = new RoundedBoxGeometry(BOARD[0], 0.12, BOARD[1], 2, 0.05).translate(0, 0.16, 0);
const FACE = new THREE.PlaneGeometry(BOARD[0] - 0.08, BOARD[1] - 0.08)
  .rotateX(-Math.PI / 2)
  .translate(0, 0.223, 0);
const CUBE = new THREE.BoxGeometry(1, 1, 1);
const CHIP = new RoundedBoxGeometry(1.05, 0.17, 1.05, 2, 0.03);
const CAN = new THREE.CylinderGeometry(0.17, 0.17, 0.42, 24);
const LED = new THREE.CapsuleGeometry(0.085, 0.09, 6, 14);
const SPOT = new THREE.CircleGeometry(0.42, 28).rotateX(-Math.PI / 2);

/** Trilhas e furos. Nada escrito: aqui nada pode parecer dica. */
function tracks(): THREE.Texture {
  const [w, h] = [768, 576];
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#7a1420';
  c.fillRect(0, 0, w, h);
  c.lineJoin = 'round';
  c.strokeStyle = '#a5303b';
  c.lineWidth = 7;
  const route = (...p: [number, number][]) => {
    c.beginPath();
    p.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
    const [x, y] = p.at(-1)!;
    c.fillStyle = '#d9b25a';
    c.beginPath();
    c.arc(x, y, 9, 0, 7);
    c.fill();
    c.fillStyle = '#3c0a10';
    c.beginPath();
    c.arc(x, y, 4, 0, 7);
    c.fill();
  };
  // Saem do chip e dobram a 45 graus até os conectores.
  for (let k = 0; k < 7; k++) {
    const x = 340 + k * 26;
    route(
      [x, 230],
      [x, 170 - k * 6],
      [x + (k - 3) * 34, 170 - k * 6 - Math.abs(k - 3) * 22],
      [x + (k - 3) * 34, 74],
    );
    route(
      [x, 390],
      [x, 420 + k * 6],
      [x + (k - 3) * 34, 420 + k * 6 + Math.abs(k - 3) * 12],
      [x + (k - 3) * 34, 506],
    );
  }
  for (let k = 0; k < 5; k++) {
    const y = 262 + k * 26;
    route([320, y], [250 - k * 12, y], [210 - k * 12, y + (k - 2) * 18], [150, y + (k - 2) * 18]);
    route([520, y], [590 + k * 10, y], [620 + k * 10, y + (k - 2) * 22], [694, y + (k - 2) * 22]);
  }
  for (const [x, y] of [
    [34, 34],
    [w - 34, 34],
    [34, h - 34],
    [w - 34, h - 34],
  ]) {
    c.fillStyle = '#d9b25a';
    c.beginPath();
    c.arc(x, y, 20, 0, 7);
    c.fill();
    c.fillStyle = '#14181b';
    c.beginPath();
    c.arc(x, y, 12, 0, 7);
    c.fill();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Cada luz tem o seu compasso: uma respira, outra bate como coração e a terceira pisca de vez em quando. */
const LIGHTS: { color: string; z: number; beat: (t: number) => number }[] = [
  { color: '#43e06a', z: -0.42, beat: (t) => 0.55 + 0.45 * Math.sin(t * 1.3) },
  {
    color: '#ffb52e',
    z: 0,
    beat: (t) =>
      Math.max(
        Math.exp(-(((t % 2.4) - 0.2) ** 2) * 60),
        0.7 * Math.exp(-(((t % 2.4) - 0.5) ** 2) * 60),
      ),
  },
  {
    color: '#4fb4ff',
    z: 0.42,
    beat: (t) => (Math.sin(t * 0.9) > 0.25 ? 0.5 + 0.5 * Math.sign(Math.sin(t * 9) + 0.2) : 0),
  },
];
export function Circuit() {
  const face = useMemo(tracks, []);
  const lights = useMemo(
    () =>
      LIGHTS.map(({ color }) => ({
        bulb: new THREE.MeshStandardMaterial({ color, emissive: color, roughness: 0.25 }),
        halo: new THREE.ShaderMaterial({
          uniforms: { tint: { value: new THREE.Color(color) }, on: { value: 0 } },
          vertexShader: PLAIN,
          transparent: true,
          depthWrite: false,
          fragmentShader:
            'varying vec2 vUv; uniform vec3 tint; uniform float on; void main() { float d = length(vUv - .5) * 2.; gl_FragColor = vec4(tint, on * .55 * pow(max(0., 1. - d), 2.)); }',
        }),
      })),
    [],
  );
  useLayoutEffect(
    () => () => (face.dispose(), lights.forEach((l) => (l.bulb.dispose(), l.halo.dispose()))),
    [face, lights],
  );
  const clock = useRef(1);
  useFrame((_, dt) => {
    if (!calm.matches) clock.current += Math.min(dt, 0.1);
    lights.forEach((l, k) => {
      const on = Math.max(0, Math.min(1, LIGHTS[k].beat(clock.current)));
      l.bulb.emissiveIntensity = 0.08 + 1.5 * on;
      l.halo.uniforms.on.value = on;
    });
  });
  return (
    <>
      <Part of={PCB} color="#5d0f19" rough={0.45} />
      <mesh geometry={FACE} receiveShadow>
        <meshStandardMaterial map={face} roughness={0.4} />
      </mesh>
      <Part of={CHIP} color="#15181b" rough={0.45} at={[0.24, 0.32, 0.12]} />
      <Part
        of={CAN}
        color="#8f979d"
        rough={0.3}
        metal={0.6}
        scale={[0.35, 0.05, 0.35]}
        at={[-0.12, 0.405, -0.24]}
      />
      {[-1, 1].flatMap((s) =>
        [-3, -2, -1, 0, 1, 2, 3].map((n) => (
          <Part
            key={`${s}${n}`}
            of={CUBE}
            color={STEEL}
            rough={0.3}
            metal={0.7}
            scale={[0.06, 0.04, 0.16]}
            at={[0.24 + n * 0.135, 0.245, 0.12 + s * 0.58]}
          />
        )),
      )}
      {/* Conectores em cima e embaixo. */}
      {[-1.18, 1.18].map((z) => (
        <group key={z} position={[0.24, 0.36, z]}>
          <Part of={CUBE} color="#1b1f22" rough={0.6} scale={[2.3, 0.28, 0.24]} />
          {Array.from({ length: 10 }, (_, k) => (
            <Part
              key={k}
              of={CUBE}
              color="#caa24a"
              rough={0.3}
              metal={0.6}
              scale={[0.07, 0.02, 0.07]}
              at={[-1.03 + k * 0.229, 0.145, 0]}
            />
          ))}
        </group>
      ))}
      <Part
        of={CUBE}
        color={STEEL}
        rough={0.28}
        metal={0.7}
        scale={[0.72, 0.36, 0.62]}
        at={[-1.78, 0.4, -0.62]}
      />
      <Part of={CAN} color="#2a3d63" rough={0.35} at={[-1.45, 0.43, 0.35]} />
      <Part of={CAN} color="#2a3d63" rough={0.35} at={[-1.45, 0.43, 0.8]} />
      {lights.map((l, k) => (
        <group key={k} position={[1.62, 0, LIGHTS[k].z]}>
          <mesh geometry={LED} material={l.bulb} position-y={0.33} />
          <mesh geometry={SPOT} material={l.halo} position-y={0.24} renderOrder={1} />
        </group>
      ))}
    </>
  );
}

/* Microscópio */

const WHITE = '#eef1f2';
const DARK = '#23282d';
const FOOT = new RoundedBoxGeometry(2.3, 0.3, 1.5, 3, 0.12).translate(0, 0.16, 0);
/** Achatado de lado, como o braço de ferro fundido. */
const ARM = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(
    [
      [-0.72, 0.2],
      [-0.95, 0.9],
      [-0.98, 1.6],
      [-0.7, 2.25],
      [-0.1, 2.5],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0)),
  ),
  40,
  0.25,
  18,
);
const HEAD = new RoundedBoxGeometry(0.95, 0.42, 0.72, 3, 0.14);
const STAGE = new RoundedBoxGeometry(1.35, 0.1, 1.35, 2, 0.04);
const ROD = new THREE.CylinderGeometry(1, 1, 1, 32);
const NOSE = lathe(
  [
    [0, 0],
    [0.09, 0],
    [0.12, 0.12],
    [0.12, 0.42],
    [0.15, 0.46],
    [0.15, 0.6],
  ],
  24,
);
const BALL = new THREE.SphereGeometry(1, 32, 22);

/** De vez em quando alguém acerta o foco: o botão gira e o tubo desce um fio. */
export function Microscope() {
  const knob = useRef<THREE.Group>(null);
  const tube = useRef<THREE.Group>(null);
  const clock = useRef(0);
  useFrame((_, dt) => {
    if (calm.matches || !knob.current || !tube.current) return;
    clock.current += Math.min(dt, 0.1);
    const t = clock.current * 0.5;
    // Fica parado a maior parte do tempo.
    const now = Math.max(-1, Math.min(1, Math.sin(t) * 2.2));
    knob.current.rotation.z = now * 0.9;
    tube.current.position.y = now * 0.05;
  });
  return (
    <group scale={[1.4, 1.5, 1.4]}>
      <Part of={FOOT} color={WHITE} rough={0.3} />
      <Part of={ARM} color={WHITE} rough={0.3} scale={[1, 1, 1.25]} />
      <Part of={ROD} color={DARK} rough={0.4} scale={[0.36, 0.14, 0.36]} at={[0.42, 0.36, 0]} />
      <mesh geometry={ROD} position={[0.42, 0.44, 0]} scale={[0.26, 0.03, 0.26]}>
        <meshStandardMaterial color="#fff6d8" emissive="#ffe9a8" emissiveIntensity={0.9} />
      </mesh>
      <Part of={CUBE} color={DARK} rough={0.4} scale={[0.6, 0.16, 0.5]} at={[-0.45, 1.12, 0]} />
      <Part of={STAGE} color={DARK} rough={0.4} at={[0.35, 1.2, 0]} />
      <Part of={CUBE} color="#d5ecf5" rough={0.05} scale={[0.36, 0.03, 1.15]} at={[0.5, 1.27, 0]} />
      <Part of={ROD} color="#d0407c" rough={0.3} scale={[0.12, 0.012, 0.12]} at={[0.5, 1.29, 0]} />
      <group ref={knob} position={[-0.92, 1.05, 0]}>
        {[-1, 1].map((s) => (
          <group key={s}>
            <Part
              of={ROD}
              color={DARK}
              rough={0.45}
              turn={[Math.PI / 2, 0, 0]}
              scale={[0.27, 0.22, 0.27]}
              at={[0, 0, s * 0.45]}
            />
            <Part
              of={ROD}
              color={STEEL}
              rough={0.25}
              metal={0.7}
              turn={[Math.PI / 2, 0, 0]}
              scale={[0.15, 0.2, 0.15]}
              at={[0, 0, s * 0.6]}
            />
          </group>
        ))}
      </group>
      <group ref={tube}>
        <Part of={HEAD} color={WHITE} rough={0.3} at={[0.2, 2.6, 0]} />
        <Part
          of={ROD}
          color={STEEL}
          rough={0.25}
          metal={0.7}
          scale={[0.36, 0.16, 0.36]}
          at={[0.42, 2.32, 0]}
        />
        {[0, 1, 2].map((k) => {
          const a = (k * Math.PI * 2) / 3;
          return (
            <group
              key={k}
              position={[0.42 + Math.cos(a) * 0.17, 2.3, Math.sin(a) * 0.17]}
              rotation={[Math.sin(a) * -0.3, 0, Math.cos(a) * 0.3]}
            >
              <group position-y={-0.6}>
                <Part of={NOSE} color={STEEL} rough={0.22} metal={0.75} />
                <Part
                  of={ROD}
                  color={['#d8342c', '#f0b51f', '#2f7fd6'][k]}
                  rough={0.4}
                  scale={[0.128, 0.05, 0.128]}
                  at={[0, 0.32, 0]}
                />
              </group>
            </group>
          );
        })}
        {/* O tubo se inclina para quem olha. */}
        <group position={[0.1, 2.7, 0]} rotation-z={0.78}>
          <Part of={ROD} color={WHITE} rough={0.3} scale={[0.24, 0.9, 0.24]} at={[0, 0.45, 0]} />
          <Part
            of={ROD}
            color={STEEL}
            rough={0.25}
            metal={0.7}
            scale={[0.2, 0.3, 0.2]}
            at={[0, 1.02, 0]}
          />
          <Part of={ROD} color={DARK} rough={0.4} scale={[0.28, 0.42, 0.28]} at={[0, 1.35, 0]} />
          <Part
            of={ROD}
            color="#9fc4d6"
            rough={0.05}
            scale={[0.17, 0.02, 0.17]}
            at={[0, 1.565, 0]}
          />
        </group>
      </group>
    </group>
  );
}

/* Lupa e joaninha */

const RING = new THREE.TorusGeometry(1.32, 0.11, 16, 64).rotateX(Math.PI / 2);
const PANE = new THREE.CircleGeometry(1.3, 48).rotateX(-Math.PI / 2);
const NECK = new THREE.CylinderGeometry(0.1, 0.1, 0.5, 16).rotateX(Math.PI / 2);
const GRIP = lathe(
  [
    [0, 0],
    [0.17, 0.02],
    [0.2, 0.2],
    [0.16, 0.9],
    [0.23, 2],
    [0.2, 2.25],
    [0, 2.32],
  ],
  28,
).rotateX(Math.PI / 2);
const SHELL = new THREE.SphereGeometry(1, 36, 20, 0, Math.PI * 2, 0, Math.PI / 2);
const DOT = new THREE.CircleGeometry(1, 20);
const SHADE = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
const LEG = new THREE.CapsuleGeometry(0.022, 0.26, 4, 8).rotateX(Math.PI / 2);

/** Pinta colada na casca: o ponto e a direção para onde a casca aponta ali. */
const SPOTS = [
  [0.35, 0.5],
  [0.35, -0.5],
  [-0.15, 0.62],
  [-0.15, -0.62],
  [-0.6, 0.34],
  [-0.6, -0.34],
].map(([x, z]) => {
  const y = Math.sqrt(Math.max(0, 1 - x * x - z * z));
  const at: Vec = [x * 0.5, y * 0.34, z * 0.42];
  const out = new THREE.Vector3(x / 0.5, y / 0.34, z / 0.42).normalize();
  return {
    at: at.map((v, k) => v + out.getComponent(k) * 0.006) as Vec,
    quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out),
  };
});

/** O bug sob a lupa. Dá uns passos, para, e continua, sem sair do aro. */
export function Lens() {
  const walk = useRef<THREE.Group>(null);
  const legs = useRef<THREE.Group>(null);
  const clock = useRef(0);
  const gone = useRef(0.6);
  // As sombras ficam guardadas, e a dela ficaria para trás: leva uma mancha própria.
  useLayoutEffect(() => {
    walk.current?.traverse((o) => {
      o.castShadow = false;
    });
  }, []);
  useFrame((_, dt) => {
    if (calm.matches || !walk.current || !legs.current) return;
    const step = Math.min(dt, 0.1);
    clock.current += step;
    const pace = Math.max(0, Math.sin(clock.current * 0.55)) ** 0.5;
    gone.current += step * pace * 0.42;
    walk.current.rotation.y = gone.current;
    legs.current.children.forEach(
      (leg, k) =>
        (leg.rotation.y = leg.userData.rest + 0.24 * Math.sin(gone.current * 34 + k * Math.PI)),
    );
  });
  return (
    <>
      <group ref={walk} rotation-y={0.6}>
        <mesh geometry={SHADE} position={[0.05, 0.015, 0.54]} scale={[0.66, 1, 0.52]}>
          <meshBasicMaterial color="#020c0d" transparent opacity={0.45} depthWrite={false} />
        </mesh>
        <group position={[0, 0.06, 0.5]}>
          <Part of={SHELL} color="#c01f17" rough={0.16} scale={[0.5, 0.34, 0.42]} />
          <Part
            of={CUBE}
            color="#17181a"
            rough={0.4}
            scale={[0.92, 0.02, 0.016]}
            at={[0, 0.332, 0]}
          />
          {SPOTS.map(({ at, quat }, k) => (
            <mesh key={k} geometry={DOT} position={at} quaternion={quat} scale={0.085}>
              <meshStandardMaterial color="#17181a" roughness={0.3} />
            </mesh>
          ))}
          <Part
            of={BALL}
            color="#17181a"
            rough={0.25}
            scale={[0.17, 0.15, 0.23]}
            at={[0.5, 0.09, 0]}
          />
          {[-1, 1].map((s) => (
            <Part
              key={s}
              of={BALL}
              color="#f4f1e6"
              rough={0.3}
              scale={[0.05, 0.04, 0.06]}
              at={[0.52, 0.19, s * 0.13]}
            />
          ))}
          <group ref={legs}>
            {[0.28, 0, -0.28].flatMap((x) =>
              [-1, 1].map((s) => {
                const rest = -s * x * 1.6;
                return (
                  <group
                    key={`${x}${s}`}
                    position={[x, 0.03, s * 0.42]}
                    rotation-y={rest}
                    userData={{ rest }}
                  >
                    <Part of={LEG} color="#17181a" rough={0.5} />
                  </group>
                );
              }),
            )}
          </group>
        </group>
      </group>
      <group position-y={0.42}>
        <Part of={RING} color={STEEL} rough={0.22} metal={0.75} />
        <Part of={PANE} color="#dff1ff" rough={0.02} alpha={0.13} />
        <Part of={NECK} color={STEEL} rough={0.22} metal={0.75} at={[0, 0, 1.62]} />
        <group position={[0, 0, 1.8]} rotation-x={0.1}>
          <Part of={GRIP} color="#1c1f23" rough={0.35} />
        </group>
      </group>
    </>
  );
}
