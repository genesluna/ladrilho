import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { Animals } from './Animals.tsx';
import { Boards } from './Boards.tsx';
import { Light } from './Light.tsx';
import { Rig } from './Rig.tsx';
import { useLook, useScenery } from './scenery.ts';
import { calm, touch } from './view.ts';

export default function Scene({ glaze, avatar }: { glaze: number; avatar: number }) {
  return (
    <Canvas
      className="table"
      shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
      dpr={[1, touch.matches ? 2 : 1.75]}
      camera={{ fov: 26, position: [0, 24, 14] }}
      gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.02 }}
      aria-label="Tabuleiro de palavras cruzadas. Use a lista de dicas para navegar por texto."
      role="img"
    >
      <Light />
      <Backdrop />
      <Table />
      <Boards />
      <Animals glaze={glaze} avatar={avatar} />
      <Rig glaze={glaze} />
      <Quality />
    </Canvas>
  );
}

function Table() {
  const gl = useThree((s) => s.gl);
  const look = useLook();
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useLayoutEffect(() => {
    const ground = look.ground(gl);
    ground.texture.repeat.setScalar(look.repeat);
    Object.assign(mat.current!, { map: ground.texture, bumpMap: ground.texture, bumpScale: look.bump, roughness: look.roughness, needsUpdate: true });
    return () => ground.dispose();
  }, [gl, look]);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[144, 144]} />
      <meshStandardMaterial ref={mat} />
    </mesh>
  );
}

/** O que está fora da cena também muda: as sombras dos painéis e a barra do navegador. Na troca, a mesa reaparece aos poucos. */
function Backdrop() {
  const canvas = useThree((s) => s.gl.domElement);
  const scenery = useScenery();
  const before = useRef(scenery);
  useEffect(() => {
    document.documentElement.dataset.scenery = scenery;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
    if (before.current === scenery) return;
    before.current = scenery;
    if (!calm.matches) canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
  }, [canvas, scenery]);
  return null;
}

/** Aparelho sofrendo: baixa a resolução aos poucos, antes de perder fluidez. */
function Quality() {
  const setDpr = useThree((s) => s.setDpr);
  const stat = useRef({ sum: 0, n: 0, dpr: 0 });
  useFrame((s, dt) => {
    const q = stat.current;
    if (!q.dpr) q.dpr = s.viewport.dpr;
    if (dt > 0.25) return; // aba em segundo plano
    q.sum += dt;
    if (++q.n < 90) return;
    if (q.sum / q.n > 1 / 42 && q.dpr > 0.8) setDpr((q.dpr = Math.max(0.75, q.dpr - 0.25)));
    q.sum = q.n = 0;
  });
  return null;
}
