import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStore } from '../game/store.ts';
import { LOOKS, useLook } from './scenery.ts';
import { draw } from './textures.ts';
import { calm, touch, view } from './view.ts';

/** Sol filtrado por folhas que balançam: pela janela, dentro de casa, ou direto do céu. */
export function Light() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  const look = useLook();
  // Na tela inicial a sombra é só um clima; na mesa ela se mexe o bastante para se notar.
  const lively = useStore((s) => !!s.code);

  const { target, mat, spot } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(320, 320, { depthBuffer: false });
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        leaves: { value: null },
        time: { value: 0 },
        indoors: { value: true },
        lively: { value: false },
        shade: { value: new THREE.Color() },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D leaves; uniform float time; uniform bool indoors, lively; uniform vec3 shade;
        float soft(vec2 uv, float r) {
          float s = 0.;
          for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) s += texture2D(leaves, uv + vec2(x, y) * r).r;
          return s / 25.;
        }
        // Ao ar livre a sombra é nítida: menos amostras, numa imagem maior.
        float crisp(vec2 uv, float r) {
          float s = 0.;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(leaves, uv + vec2(x, y) * r).r;
          return s / 9.;
        }
        void main() {
          vec2 sway = vec2(sin(time * .37) + .5 * sin(time * .91 + 1.), cos(time * .29) + .4 * sin(time * .73)) * (indoors && lively ? .011 : .006);
          vec2 uv = vUv + sway * (vUv.y + .3);
          float light;
          if (indoors) {
            float far = soft(uv * 1.25 + vec2(.1, .3), lively ? .006 : .011);
            float near = soft(uv * .8 + sway * 1.8 + vec2(.55, .1), lively ? .010 : .018);
            light = mix(1., far, .75) * mix(1., near, .6);
            // Caixilho da janela.
            vec2 g = abs(fract(vUv * vec2(3.2, 2.4) + vec2(.12, .3)) - .5);
            float frame = smoothstep(.5, .455, max(g.x, g.y));
            light *= mix(.45, 1., frame);
            light = smoothstep(.05, .95, light);
          } else light = crisp(uv + sway * 1.5, .0022);
          vec3 c = mix(shade, vec3(1., .95, .86), light);
          float d = length(vUv - .5) * 2.;
          gl_FragColor = vec4(c * smoothstep(1.05, .55, d), 1.);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    const spot = new THREE.SpotLight(LOOKS.madeira.sun, 5.2, 0, 0.62, 0.6, 0);
    spot.position.set(-11, 25, -13);
    spot.target.position.set(1, 0, 0.5);
    spot.map = target.texture;
    spot.castShadow = true;
    spot.shadow.mapSize.setScalar(touch.matches ? 1024 : 2048);
    spot.shadow.camera.near = 12;
    spot.shadow.camera.far = 48;
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.03;
    spot.shadow.radius = 3;
    return { target, mat, spot };
  }, []);

  useEffect(() => {
    scene.add(spot, spot.target);
    scene.environmentIntensity = 0.5;
    return () => void scene.remove(spot, spot.target);
  }, [scene, spot]);

  useLayoutEffect(() => {
    const leaves = look.leaves();
    const size = shadeSize(look.indoors, lively);
    target.setSize(size, size);
    mat.uniforms.leaves.value = leaves;
    mat.uniforms.indoors.value = look.indoors;
    mat.uniforms.lively.value = lively;
    mat.uniforms.shade.value.copy(look.shade);
    spot.color.set(look.sun);
    const env = room(gl, look);
    scene.environment = env.texture;
    draw(gl, mat, target);
    return () => {
      scene.environment = null;
      env.dispose();
      leaves.dispose();
    };
  }, [gl, scene, spot, mat, target, look, lively]);

  useFrame((_, dt) => {
    // A janela acompanha a grade em foco: a mesa pode ter várias páginas lado a lado.
    const dx = view.ox + 1 - spot.target.position.x;
    const dz = view.oz + 0.5 - spot.target.position.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) {
      const k = calm.matches ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 5);
      for (const o of [spot, spot.target]) {
        o.position.x += dx * k;
        o.position.z += dz * k;
      }
      gl.shadowMap.needsUpdate = true;
    }
    if (calm.matches) return;
    mat.uniforms.time.value += Math.min(dt, 0.1);
    draw(gl, mat, target);
  });

  return <hemisphereLight args={[look.sky, look.bounce, 0.75]} />;
}

/** Ambiente refletido pelo esmalte. */
/** Lado da textura das sombras: quanto mais nítidas as folhas, mais pontos. */
function shadeSize(indoors: boolean, lively: boolean): number {
  if (!indoors) return 640;
  return lively ? 448 : 320;
}

function room(
  gl: THREE.WebGLRenderer,
  { walls, lamps }: Pick<(typeof LOOKS)['madeira'], 'walls' | 'lamps'>,
): THREE.WebGLRenderTarget {
  const room = new THREE.Scene();
  const box = new THREE.BoxGeometry();
  const add = (
    color: string,
    power: number,
    pos: [number, number, number],
    size: [number, number, number],
    side: THREE.Side = THREE.FrontSide,
  ) => {
    const m = new THREE.Mesh(
      box,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side }),
    );
    m.position.set(...pos);
    m.scale.set(...size);
    room.add(m);
  };
  add(walls, 1, [0, 4, 0], [22, 14, 22], THREE.BackSide);
  for (const lamp of lamps) add(...lamp);
  const gen = new THREE.PMREMGenerator(gl);
  const tex = gen.fromScene(room, 0.03);
  gen.dispose();
  box.dispose();
  return tex;
}
