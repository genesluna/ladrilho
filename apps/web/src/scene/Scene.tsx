import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Animals } from './Animals.tsx';
import { Boards } from './Boards.tsx';
import { Light } from './Light.tsx';
import { Rig } from './Rig.tsx';
import { bakeWood } from './textures.ts';
import { touch } from './view.ts';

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
  const wood = useMemo(() => {
    const t = bakeWood(gl, { size: 2048, planks: 5, dark: '#7a4a26', mid: '#a8713f', light: '#cf9a5f', seam: 1 });
    t.repeat.set(9, 9);
    return t;
  }, [gl]);
  return (
    <mesh rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[144, 144]} />
      <meshStandardMaterial map={wood} bumpMap={wood} bumpScale={0.8} roughness={0.62} />
    </mesh>
  );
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
