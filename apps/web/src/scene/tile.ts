import { GLAZES } from '@ladrilho/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ATLAS } from './textures.ts';

export const TILE = 0.84;
export const TILE_H = 0.32;
export const BOARD_H = 0.3;
export const FLOOR = 0.05;
export const MARGIN = 0.45;
/** Lado e altura da peça de dica: larga para o texto e mais baixa que as letras. */
export const CLUE = 0.97;
export const CLUE_H = 0.1;

export const INK = new THREE.Color('#17368f');
export const glaze = (i: number) => new THREE.Color(GLAZES[i]?.hex ?? '#17368f');

const GLYPH = /* glsl */ `
  uniform sampler2D uGlyphs;
  float glyph(float id, vec2 uv) {
    id = floor(id + .5);
    if (id < 0. || uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return 0.;
    vec2 cell = vec2(mod(id, ${ATLAS}.), floor(id / ${ATLAS}.));
    vec2 d = vec2(1. / ${ATLAS}.);
    return textureGrad(uGlyphs, (cell + uv) * d, dFdx(vLocal) * d * uGrad, dFdy(vLocal) * d * uGrad).r;
  }`;

/** Azulejo esmaltado: letra pintada e o esmalte que escorre do centro. */
export function tileMaterial(glyphs: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlyphs = { value: glyphs };
    s.uniforms.uInk = { value: INK };
    s.uniforms.uGrad = { value: 1.55 };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFace; attribute vec4 aGlaze; attribute vec4 aGlow; attribute vec4 aPen;
        varying vec4 vFace, vGlaze, vGlow, vPen; varying vec2 vLocal; varying float vTop; varying float vSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFace = aFace; vGlaze = aGlaze; vGlow = aGlow; vPen = aPen; vLocal = position.xz; vTop = normal.y;
        vSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uInk; uniform float uGrad;
        varying vec4 vFace, vGlaze, vGlow, vPen; varying vec2 vLocal; varying float vTop; varying float vSeed; ${GLYPH}
        float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `
        float top = smoothstep(.55, .95, vTop);
        // Branco de porcelana, com variação de forno entre uma peça e outra.
        vec3 body = mix(vec3(.80, .83, .81), vec3(.88, .87, .82), vSeed);
        float rim = max(abs(vLocal.x), abs(vLocal.y)) / ${(TILE / 2).toFixed(3)};
        // Na quina o esmalte afina e o barro aparece.
        body = mix(body, vec3(.62, .52, .42), smoothstep(.86, 1., rim) * .45);
        // A lápis: barro cru e fosco. Só a conferência leva a peça ao forno.
        float raw = vPen.a;
        vec3 clay = mix(vec3(.66, .55, .43), vec3(.72, .61, .48), vSeed) * (.95 + .07 * grain(vLocal * 90.));
        body = mix(body, clay, raw);
        body = mix(body, vec3(.60, .20, .12), vFace.z * raw * .5);
        float reach = length(vLocal) * 1.5 + .06 * sin(vLocal.x * 21. + vSeed * 9.) * sin(vLocal.y * 17.);
        float wet = smoothstep(-.06, .06, vGlaze.a * 1.2 - reach) * step(.001, vGlaze.a);
        vec3 pigment = vGlaze.rgb * (.94 + .12 * vSeed);
        pigment = mix(pigment, pigment * 1.35 + .03, smoothstep(.8, 1., rim) * .5);
        body = mix(body, pigment, wet);
        body = mix(body, vGlow.rgb, vGlow.a * (1. - wet) * .34);
        float ink = glyph(vFace.x, vLocal * uGrad + .5);
        vec3 paint = mix(uInk * (.92 + .3 * vSeed), vec3(.93, .93, .89), wet);
        // O grafite falha nos poros do barro.
        float rough = raw * (1. - wet);
        paint = mix(paint, vPen.rgb * .55, rough);
        ink *= 1. - rough * .22 * grain(vLocal * 120. + 7.);
        body = mix(body, paint, ink * top);
        diffuseColor.rgb = body;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .92, rough);
        // Tinta fosca: o reflexo da janela fica no esmalte e não apaga a letra.
        roughnessFactor = mix(roughnessFactor, .95, ink * top);`)
      // O sol brilha inteiro na quina; no topo, um pouco só, para não lavar a cor.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1., .28, top);`);
  };
  return m;
}

/** Fundo das casas: madeira escura, que clareia na palavra ativa. */
export function wellMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aFace; attribute vec4 aGlow; varying vec4 vFace, vGlow;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvFace = aFace; vGlow = aGlow;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vFace, vGlow;`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb = mix(mix(vec3(.060, .031, .018), vec3(.71, .47, .23), vFace.z), vGlow.rgb, vGlow.a);`);
  };
  return m;
}

/** Peça de dica: porcelana fosca, sem reflexo sobre o texto azul; a metade ativa se tinge com a cor do jogador. */
export function clueMaterial(tex: THREE.Texture, cols: number, rows: number) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uText = { value: tex };
    s.uniforms.uSize = { value: new THREE.Vector2(cols, rows) };
    s.uniforms.uInk = { value: INK };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aClue; attribute vec4 aAcross; attribute vec4 aDown; attribute vec2 aDone;
        varying vec4 vClue, vAcross, vDown; varying vec2 vDone; varying vec2 vLocal; varying float vTop;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vClue = aClue; vAcross = aAcross; vDown = aDown; vDone = aDone; vLocal = position.xz; vTop = normal.y;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uText; uniform vec2 uSize; uniform vec3 uInk;
        varying vec4 vClue, vAcross, vDown; varying vec2 vDone; varying vec2 vLocal; varying float vTop;`)
      .replace('#include <color_fragment>', `
        vec2 uv = vLocal / ${CLUE.toFixed(3)} + .5;
        float id = floor(vClue.x + .5);
        vec2 cell = vec2(mod(id, uSize.x), floor(id / uSize.x));
        vec2 at = (cell + clamp(uv, .002, .998)) / uSize;
        float text = textureGrad(uText, at, dFdx(uv) / uSize, dFdy(uv) / uSize).r * smoothstep(.6, .95, vTop);
        // vClue.y: 0 só horizontal, 1 só vertical, 2 as duas (a de cima é a horizontal).
        float low = vClue.y > 1.5 ? smoothstep(.485, .5, uv.y) : vClue.y;
        vec4 hot = mix(vAcross, vDown, low);
        float done = mix(vDone.x, vDone.y, low);
        vec3 body = mix(vec3(.74, .77, .75), vec3(.80, .79, .74), vClue.z);
        body = mix(body, hot.rgb, hot.a);
        vec3 ink = mix(uInk * .45, vec3(.97), smoothstep(.35, .7, hot.a));
        diffuseColor.rgb = mix(body, ink, text * mix(1., .55, done * (1. - hot.a)));`);
  };
  return m;
}

export const tileGeometry = new RoundedBoxGeometry(TILE, TILE_H, TILE, 4, 0.075);
export const clueGeometry = new RoundedBoxGeometry(CLUE, CLUE_H, CLUE, 3, 0.035);
export const wellGeometry = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);

function roundRect<T extends THREE.Path>(p: T, x: number, y: number, w: number, h: number, r: number): T {
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  p.lineTo(x + w, y + h - r);
  p.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  p.lineTo(x + r, y + h);
  p.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  p.lineTo(x, y + r);
  p.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return p;
}

/** Tábua única com uma casa escavada para cada letra. */
export function boardGeometry(w: number, h: number, cells: number[]): THREE.BufferGeometry {
  const W = w + MARGIN * 2;
  const H = h + MARGIN * 2;
  const shape = roundRect(new THREE.Shape(), -W / 2, -H / 2, W, H, 0.55);
  const s = 0.9;
  for (const i of cells) {
    const x = (i % w) - (w - 1) / 2;
    const y = (h - 1) / 2 - Math.floor(i / w);
    shape.holes.push(roundRect(new THREE.Path(), x - s / 2, y - s / 2, s, s, 0.1));
  }
  const bevel = 0.035;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: BOARD_H - bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 5,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Aro que marca a casa de um jogador. */
export const ringGeometry = (() => {
  const outer = roundRect(new THREE.Shape(), -0.52, -0.52, 1.04, 1.04, 0.16);
  outer.holes.push(roundRect(new THREE.Path(), -0.435, -0.435, 0.87, 0.87, 0.1));
  const g = new THREE.ExtrudeGeometry(outer, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.015, bevelSegments: 2, curveSegments: 5 });
  return g.rotateX(-Math.PI / 2);
})();
