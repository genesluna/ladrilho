import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Animals } from './Animals.tsx';
import { Boards } from './Boards.tsx';
import { Light } from './Light.tsx';
import { Rig } from './Rig.tsx';
import { useLook, useScenery } from './scenery.ts';
import { Sharpness } from './sharpness.ts';
import { calm, touch } from './view.ts';

export default function Scene({ glaze, avatar }: { glaze: number; avatar: number }) {
  // Como propriedade, e não por `setDpr`: o Canvas a reaplica sempre que a tela muda de tamanho.
  const [limit, setLimit] = useState<number | null>(null);
  const sharpest = limit ?? (touch.matches ? 2 : 1.75);
  return (
    <Canvas
      className="table"
      shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
      dpr={[Math.min(1, sharpest), sharpest]}
      camera={{ fov: 26, position: [0, 24, 14] }}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.02,
      }}
      aria-label="Tabuleiro de palavras cruzadas. Use a lista de dicas para navegar por texto."
      role="img"
    >
      <Light />
      <Backdrop />
      <Table />
      <Boards />
      <Animals glaze={glaze} avatar={avatar} />
      <Rig glaze={glaze} />
      <Quality onLimit={setLimit} />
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
    Object.assign(mat.current!, {
      map: ground.texture,
      bumpMap: ground.texture,
      bumpScale: look.bump,
      roughness: look.roughness,
      needsUpdate: true,
    });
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
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
    if (before.current === scenery) return;
    before.current = scenery;
    if (!calm.matches)
      canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
  }, [canvas, scenery]);
  return null;
}

/** Vigia o ritmo dos quadros e avisa quando o teto da resolução muda. */
function Quality({ onLimit }: { onLimit: (limit: number | null) => void }) {
  const sharpness = useRef(new Sharpness());
  useFrame((s, dt) => {
    // Escondida, a aba desenha devagar por economia, e não por cansaço.
    if (document.hidden) return;
    const { limit } = sharpness.current;
    sharpness.current.tick(dt, s.viewport.dpr);
    if (sharpness.current.limit !== limit) onLimit(sharpness.current.limit);
  });
  return null;
}
