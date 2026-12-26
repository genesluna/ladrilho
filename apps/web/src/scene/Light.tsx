import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { draw, leafMask } from './textures.ts';
import { calm, touch, view } from './view.ts';

/** Fim de tarde: sol pela janela, filtrado por folhas que balançam. */
export function Light() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  const { target, mat, spot } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(320, 320, { depthBuffer: false });
    const mat = new THREE.ShaderMaterial({
      uniforms: { leaves: { value: leafMask() }, time: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D leaves; uniform float time;
        float soft(vec2 uv, float r) {
          float s = 0.;
          for (int x = -2; x <= 2; x++) for (int y = -2; y <= 2; y++) s += texture2D(leaves, uv + vec2(x, y) * r).r;
          return s / 25.;
        }
        void main() {
          vec2 sway = vec2(sin(time * .37) + .5 * sin(time * .91 + 1.), cos(time * .29) + .4 * sin(time * .73)) * .006;
          vec2 uv = vUv + sway * (vUv.y + .3);
          float far = soft(uv * 1.25 + vec2(.1, .3), .011);
          float near = soft(uv * .8 + sway * 1.8 + vec2(.55, .1), .018);
          float light = mix(1., far, .75) * mix(1., near, .6);
          // Caixilho da janela.
          vec2 g = abs(fract(vUv * vec2(3.2, 2.4) + vec2(.12, .3)) - .5);
          float frame = smoothstep(.5, .455, max(g.x, g.y));
          light *= mix(.45, 1., frame);
          light = smoothstep(.05, .95, light);
          vec3 c = mix(vec3(.30, .34, .44), vec3(1., .95, .86), light);
          float d = length(vUv - .5) * 2.;
          gl_FragColor = vec4(c * smoothstep(1.05, .55, d), 1.);
        }`,
      depthTest: false,
      depthWrite: false,
    });
    const spot = new THREE.SpotLight('#ffe9c9', 5.2, 0, 0.62, 0.6, 0);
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
    const env = windowRoom(gl);
    scene.environment = env;
    scene.environmentIntensity = 0.5;
    draw(gl, mat, target);
    return () => {
      scene.remove(spot, spot.target);
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, spot, mat, target]);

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

  return <hemisphereLight args={['#dfe6f2', '#7a5233', 0.75]} />;
}

/** Ambiente refletido pelo esmalte: sala quente, janela clara e uma luminária ao fundo. */
function windowRoom(gl: THREE.WebGLRenderer): THREE.Texture {
  const room = new THREE.Scene();
  const box = new THREE.BoxGeometry();
  const add = (color: string, power: number, pos: [number, number, number], size: [number, number, number], side: THREE.Side = THREE.FrontSide) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side }));
    m.position.set(...pos);
    m.scale.set(...size);
    room.add(m);
  };
  add('#8f7a66', 1, [0, 4, 0], [22, 14, 22], THREE.BackSide);
  for (const x of [-7.4, -4.2]) for (const y of [4.2, 7.6]) add('#fff3df', 13, [x, y, -10.5], [2.7, 2.9, 0.2]);
  add('#ffd9a6', 7, [8.5, 7, 5], [1.8, 1.2, 1.8]);
  add('#e8eefc', 1.8, [0, 10.8, 3], [9, 0.1, 6]);
  const gen = new THREE.PMREMGenerator(gl);
  const tex = gen.fromScene(room, 0.03).texture;
  gen.dispose();
  box.dispose();
  return tex;
}
