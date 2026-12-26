import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useStore } from '../game/store.ts';
import { levels } from '../game/voice.ts';
import { glaze } from './tile.ts';
import { calm, view } from './view.ts';

const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48);
const outside = lathe([[0, 0.05], [0.26, 0.05], [0.29, 0.02], [0.33, 0.04], [0.4, 0.16], [0.5, 0.36], [0.55, 0.58], [0.565, 0.78], [0.55, 0.8]]);
const inside = lathe([[0.55, 0.8], [0.53, 0.78], [0.51, 0.58], [0.46, 0.38], [0.3, 0.16], [0, 0.12]]);
const saucer = lathe([[0, 0.05], [0.34, 0.05], [0.42, 0.06], [0.72, 0.13], [0.86, 0.19], [0.88, 0.18], [0.74, 0.08], [0.46, 0.0], [0, 0.0]]);
const handle = new THREE.TorusGeometry(0.2, 0.05, 12, 28, Math.PI * 1.15).rotateZ(-Math.PI * 0.58).translate(0.57, 0.46, 0);
const coffee = new THREE.CircleGeometry(0.525, 40).rotateX(-Math.PI / 2).translate(0, 0.66, 0);
const steamPlane = new THREE.PlaneGeometry(0.95, 1.7).translate(0, 0.85, 0);

const white = new THREE.MeshStandardMaterial({ color: '#eceee9', roughness: 0.2, side: THREE.DoubleSide });
const brew = new THREE.MeshStandardMaterial({ color: '#2b1408', roughness: 0.08 });

/** Uma xícara por pessoa à mesa. O vapor sobe mais forte quando ela fala. */
export function Cups({ preview }: { preview: number }) {
  const list = useStore((s) => (s.code ? s.players.map((p) => `${p.id}:${p.color}:${p.online ? 1 : 0}`).join() : ''));
  const cups = list ? list.split(',').map((x) => x.split(':')) : [['preview', String(preview), '1']];
  return cups.map(([id, color, online], k) => <Cup key={id} id={id} color={+color} online={online === '1'} slot={k} total={cups.length} />);
}

function Cup({ id, color, online, slot, total }: { id: string; color: number; online: boolean; slot: number; total: number }) {
  const gl = useThree((s) => s.gl);
  const group = useRef<THREE.Group>(null);
  const cup = useRef<THREE.Group>(null);
  const steam = useRef<THREE.Mesh>(null);
  const life = useRef({ t: 0, level: 0, seen: false });
  const paint = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.22 }), []);
  const vapor = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: slot * 7.3 }, power: { value: 0.4 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform float time, power;
          float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
          float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.), f.x), f.y); }
          void main() {
            float bend = (n(vec2(vUv.y * 1.6 - time * .35, 2.)) - .5) * .7 * vUv.y;
            float x = (vUv.x - .5 + bend) * 2.;
            float wisps = n(vec2(x * 2.4 + 5., vUv.y * 2.2 - time * .55)) * n(vec2(x * 5., vUv.y * 4. - time * .9));
            float body = smoothstep(.75, .0, abs(x)) * smoothstep(0., .16, vUv.y) * smoothstep(1., .35, vUv.y);
            gl_FragColor = vec4(1., .97, .92, clamp(wisps * body * 1.9 * power, 0., .7));
          }`,
      }),
    [slot],
  );
  useEffect(() => () => (paint.dispose(), vapor.dispose()), [paint, vapor]);

  const target = useMemo(() => new THREE.Color(), []);
  useFrame(({ camera }, raw) => {
    const g = group.current;
    if (!g || !cup.current || !steam.current) return;
    const dt = Math.min(raw, 0.05);
    const l = life.current;
    // Em fila atrás do tabuleiro; no celular ficam fora do quadro.
    const gap = Math.min(2.5, (view.hw * 2) / Math.max(1, total));
    const x = (slot - (total - 1) / 2) * gap;
    const z = -view.hh - 1.25;
    if (!l.seen) {
      g.position.set(x, 0, z);
      l.seen = true;
    }
    const k = 1 - Math.exp(-dt * 5);
    const far = Math.abs(g.position.x - x) + Math.abs(g.position.z - z);
    g.position.x += (x - g.position.x) * k;
    g.position.z += (z - g.position.z) * k;

    l.t += dt;
    const u = calm.matches ? 1 : Math.min(1, l.t / 0.6);
    g.position.y = u < 0.55 ? 3.5 * (1 - (u / 0.55) ** 2) : 0.12 * Math.sin(((u - 0.55) / 0.45) * Math.PI);
    if (u < 1 || far > 0.004) gl.shadowMap.needsUpdate = true;
    else g.position.y = 0;

    l.level += ((levels.get(id) ?? 0) - l.level) * (1 - Math.exp(-dt * 14));
    if (!calm.matches) {
      cup.current.rotation.z = Math.sin(l.t * 17) * l.level * 0.05;
      cup.current.scale.y = 1 + l.level * 0.06;
      vapor.uniforms.time.value += dt * (0.8 + l.level * 1.6);
    }
    vapor.uniforms.power.value += ((online ? 0.42 + l.level * 1.4 : 0) - vapor.uniforms.power.value) * k;
    steam.current.quaternion.copy(camera.quaternion);
    target.copy(glaze(color));
    if (!online) target.lerp(new THREE.Color('#8c8780'), 0.65);
    paint.color.lerp(target, l.t < 0.1 ? 1 : k * 1.6);
  });

  return (
    <group ref={group} rotation-y={-0.35}>
      <mesh geometry={saucer} material={white} castShadow receiveShadow />
      <group ref={cup} position-y={0.05}>
        <mesh geometry={outside} material={paint} castShadow receiveShadow />
        <mesh geometry={handle} material={paint} castShadow />
        <mesh geometry={inside} material={white} receiveShadow />
        <mesh geometry={coffee} material={brew} receiveShadow />
      </group>
      <mesh ref={steam} geometry={steamPlane} material={vapor} position-y={0.75} rotation-order="YXZ" />
    </group>
  );
}
