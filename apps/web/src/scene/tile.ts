import { GLAZES } from '@ladrilho/shared';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ATLAS } from './textures.ts';

export const TILE = 0.84;
export const TILE_H = 0.32;
export const BOARD_H = 0.3;
export const FLOOR = 0.05;
/** Papel da página, na mesma cor em tudo o que é impresso. */
export const PAPER = '#e8dfc6';
/** Altura do que está na mesa: a tábua escavada ou, na revista, uma folha quase sem espessura. */
export const deck = { h: BOARD_H, paper: { value: 0 }, cover: { value: 0 }, time: { value: 0 } };
const COVERS = ['wood', 'paper', 'book', 'tin', 'steel', 'marquee'] as const;
export type Cover = (typeof COVERS)[number];
export function setCover(cover: Cover) {
  const on = cover === 'paper';
  deck.cover.value = COVERS.indexOf(cover);
  deck.paper.value = on ? 1 : 0;
  deck.h = on ? 0.062 : BOARD_H;
}
export const MARGIN = 0.45;
/** Lado e altura da peça de dica: larga para o texto e mais baixa que as letras. */
export const CLUE = 0.97;
export const CLUE_H = 0.1;

export const INK = new THREE.Color('#17368f');
/** Ouro velho, da palavra que a mesa abriu. O mesmo de `--gold`, na folha de estilos. */
export const GOLD = new THREE.Color('#8a6a24');
export const glaze = (i: number) => new THREE.Color(GLAZES[i]?.hex ?? '#17368f');

/** Onde entram as declarações: o primeiro trecho de todo shader do three. */
const COMMON = '#include <common>';

const GLYPH = /* glsl */ `
  uniform sampler2D uGlyphs;
  float glyph(float id, vec2 uv) {
    id = floor(id + .5);
    if (id < 0. || uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return 0.;
    vec2 cell = vec2(mod(id, ${ATLAS}.), floor(id / ${ATLAS}.));
    vec2 d = vec2(1. / ${ATLAS}.);
    return textureGrad(uGlyphs, (cell + uv) * d, dFdx(vLocal) * d * uGrad, dFdy(vLocal) * d * uGrad).r;
  }`;

/** Emenda de kintsugi: três veios saem de um ponto fora do centro, cada peça com os seus. */
const VEINS = /* glsl */ `
  float veins(vec2 p, float seed) {
    vec2 o = (vec2(fract(seed * 7.3), fract(seed * 13.7)) - .5) * .34;
    float px = max(fwidth(p.x) + fwidth(p.y), 1e-4) * .5, on = 0.;
    for (int k = 0; k < 3; k++) {
      float a = seed * 6.283 + float(k) * 2.094 + (fract(seed * (17. + float(k) * 11.)) - .5) * 1.1;
      vec2 dir = vec2(cos(a), sin(a)), d = p - o;
      float t = dot(d, dir);
      float bend = .022 * sin(t * 15. + seed * 40.) + .010 * sin(t * 37. + float(k) * 3.);
      float w = .015 + .006 * sin(t * 23. + seed * 9.);
      on = max(on, (1. - smoothstep(w, w + px, abs(dot(d, vec2(-dir.y, dir.x)) + bend * smoothstep(0., .1, t)))) * step(0., t));
    }
    return on;
  }`;

/** Azulejo esmaltado: letra pintada e o esmalte que escorre do centro. */
export function tileMaterial(glyphs: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uGlyphs = { value: glyphs };
    s.uniforms.uInk = { value: INK };
    s.uniforms.uGrad = { value: 1.55 };
    s.vertexShader = s.vertexShader
      .replace(
        COMMON,
        `${COMMON}
        attribute vec4 aFace; attribute vec4 aGlaze; attribute vec4 aGlow; attribute vec4 aPen;
        varying vec4 vFace, vGlaze, vGlow, vPen; varying vec2 vLocal; varying float vTop; varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFace = aFace; vGlaze = aGlaze; vGlow = aGlow; vPen = aPen; vLocal = position.xz; vTop = normal.y;
        vSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        COMMON,
        `${COMMON}
        uniform vec3 uInk; uniform float uGrad;
        varying vec4 vFace, vGlaze, vGlow, vPen; varying vec2 vLocal; varying float vTop; varying float vSeed; ${GLYPH} ${VEINS}
        float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `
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
        // Aberta pela mesa: emendada com ouro, sem apagar a cor de quem já tinha confirmado a casa.
        float mended = step(1.5, vFace.z);
        float gilt = mended * max(veins(vLocal, vSeed) * top, smoothstep(.90, .95, rim));
        body = mix(body, vec3(.70, .44, .11), gilt);
        float ink = glyph(vFace.x, vLocal * uGrad + .5);
        vec3 paint = mix(mix(uInk * (.92 + .3 * vSeed), vec3(.20, .115, .02), mended), vec3(.93, .93, .89), wet);
        // O grafite falha nos poros do barro.
        float rough = raw * (1. - wet);
        paint = mix(paint, vPen.rgb * .55, rough);
        ink *= 1. - rough * .22 * grain(vLocal * 120. + 7.);
        body = mix(body, paint, ink * top);
        diffuseColor.rgb = body;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor, .92, rough), .34, gilt);
        // Tinta fosca: o reflexo da janela fica no esmalte e não apaga a letra.
        roughnessFactor = mix(roughnessFactor, .95, ink * top);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .5, gilt * (1. - ink * top));`,
      )
      // O sol brilha inteiro na quina; no topo, um pouco só, para não lavar a cor.
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1., .28, top);`,
      );
  };
  return m;
}

/**
 * Fundo das casas: escuro, clareia na palavra ativa. As duas cores são do cenário e mudam com ele.
 * Na revista não há peça: a letra é escrita aqui, a lápis no palpite e a caneta depois da conferência.
 */
export function wellMaterial(rest: THREE.Color, lit: THREE.Color, glyphs: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uRest = { value: rest };
    s.uniforms.uLit = { value: lit };
    s.uniforms.uGlyphs = { value: glyphs };
    s.uniforms.uInk = { value: INK };
    s.uniforms.uGrad = { value: 1.3 };
    s.uniforms.uPaper = deck.paper;
    s.vertexShader = s.vertexShader
      .replace(
        COMMON,
        `${COMMON}
        attribute vec4 aFace; attribute vec4 aGlow; attribute vec4 aLetter; attribute vec4 aGlaze; attribute vec4 aPen;
        varying vec4 vFace, vGlow, vLetter, vGlaze, vPen; varying vec2 vLocal; varying float vSeed;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFace = aFace; vGlow = aGlow; vLetter = aLetter; vGlaze = aGlaze; vPen = aPen; vLocal = position.xz;
        vSeed = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        COMMON,
        `${COMMON}
        uniform vec3 uRest, uLit, uInk; uniform float uGrad, uPaper;
        varying vec4 vFace, vGlow, vLetter, vGlaze, vPen; varying vec2 vLocal; varying float vSeed; ${GLYPH}
        float grain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `
        diffuseColor.rgb = mix(mix(uRest, uLit, vFace.z), vGlow.rgb, vGlow.a);
        if (uPaper > .5) {
          // Confirmada: a casa toma, de leve, a cor de quem escreveu.
          float done = vGlaze.a;
          diffuseColor.rgb = mix(diffuseColor.rgb, vGlaze.rgb, done * .36);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .22, .14), vLetter.z * vPen.a * (1. - done) * .3);
          // Aberta pela mesa: dourada, por cima de qualquer cor.
          float mended = step(1.5, vLetter.z);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .56, .20), mended * .4);
          float edge = max(abs(vLocal.x), abs(vLocal.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.60, .38, .08), mended * smoothstep(.36, .37, edge) * (1. - smoothstep(.40, .41, edge)));
          // Mão de gente: cada letra sai um pouco torta. vLetter.w é o salto da conferência.
          float a = (vSeed - .5) * .16;
          vec2 uv = mat2(cos(a), sin(a), -sin(a), cos(a)) * vLocal * uGrad / (1. + vLetter.w) + .5;
          float line = glyph(vLetter.x, uv);
          float bold = max(max(glyph(vLetter.x, uv + vec2(.022, 0.)), glyph(vLetter.x, uv - vec2(.022, 0.))),
            max(glyph(vLetter.x, uv + vec2(0., .022)), glyph(vLetter.x, uv - vec2(0., .022))));
          // Lápis falha no papel; caneta é cheia. Letra dada pelo jogo vem na tinta azul da casa.
          float pencil = vPen.a * (1. - done);
          line = mix(max(line, bold), mix(line, bold, .35) * (1. - .26 * grain(vLocal * 90. + 7.)), pencil);
          vec3 pen = mix(mix(uInk, vPen.rgb * .36, vPen.a), vGlaze.rgb * .5, done);
          pen = mix(pen, vec3(.20, .115, .02), mended * (1. - done));
          // A letra se escreve da esquerda para a direita e se apaga ao contrário.
          float drawn = 1. - smoothstep(vLetter.y * 1.2 - .12, vLetter.y * 1.2, uv.x);
          diffuseColor.rgb = mix(diffuseColor.rgb, pen, line * drawn);
        }`,
      );
  };
  return m;
}

/** Tábua de madeira, capa de livro ou folha impressa: no papel, só as linhas da grade. */
export function boardMaterial() {
  const m = new THREE.MeshStandardMaterial({ bumpScale: 0.6, roughness: 0.52 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPaper = deck.paper;
    s.uniforms.uSheet = { value: new THREE.Color(PAPER) };
    s.uniforms.uCover = deck.cover;
    s.uniforms.uTime = deck.time;
    s.vertexShader = s.vertexShader
      .replace(
        COMMON,
        `${COMMON}\nattribute vec2 aGrid; varying vec2 vGrid, vAt; varying float vUp, vHigh;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvGrid = aGrid; vAt = position.xz + aGrid * .5; vUp = normal.y; vHigh = position.y;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        COMMON,
        `${COMMON}\nuniform float uPaper, uTime; uniform int uCover; uniform vec3 uSheet; varying vec2 vGrid, vAt; varying float vUp, vHigh;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float gilt = 0., wet = 0.;
        vec3 lamp = vec3(0.);
        if (uCover == ${COVERS.indexOf('marquee')} && vUp > .6) {
          vec2 past = max(-vAt, vAt - vGrid);
          float rim = max(past.x, past.y);
          float px = max(fwidth(vAt.x) + fwidth(vAt.y), 1e-4) * .5;
          gilt = max(1. - smoothstep(.022, .022 + px, abs(rim - .395)), 1. - smoothstep(.012, .012 + px, abs(rim - .065)));
          if (rim > 0.) {
            // Lâmpadas de meia em meia casa, e uma em cada quina.
            bool side = past.x > past.y;
            float along = side ? vAt.y : vAt.x, end = side ? vGrid.y : vGrid.x;
            float n = clamp(floor(along * 2.), 0., end * 2. - 1.);
            vec2 d = vec2(along - (n + .5) * .5, rim - .23);
            if (min(past.x, past.y) > .0) {
              vec2 corner = past - .23;
              if (length(corner) < length(d)) d = corner, n = -1.;
            }
            float r = length(d);
            // Uma onda lenta corre pela moldura. Não depende de nada que se escreve na grade.
            float glow = .62 + .38 * sin(uTime * 1.1 - (n + (side ? 3. : 0.)) * 1.0472);
            float bulb = 1. - smoothstep(.078, .078 + px, r);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .25, .07), (1. - smoothstep(.10, .10 + px, r)) * .9);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .46, .12), bulb);
            lamp = vec3(1., .46, .09) * glow * (bulb * (.55 + .75 * smoothstep(.07, .0, r)) + .20 * exp(-r * r * 60.) * step(.0, rim));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.66, .36, .07), gilt);
        }
        if (uCover == ${COVERS.indexOf('tin')} && vUp > .6) {
          vec2 past = max(-vAt, vAt - vGrid);
          float rim = max(past.x, past.y);
          // Esmalte gasto na beirada, onde a mão pega.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .35, .37), smoothstep(.36, .43, rim) * .6);
          if (rim > .0) for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
            vec2 id = floor(vAt * 1.15) + vec2(x, y);
            vec3 h = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))) * 43758.5453);
            if (h.x > .46) continue;
            vec2 d = vAt - (id + .15 + .7 * h.yz) / 1.15;
            float ang = atan(d.y, d.x);
            float r = (.05 + .17 * h.y * h.y) * (1. + .08 * sin(ang * 3. + h.z * 20.) + .05 * sin(ang * 5. + h.y * 20.));
            float k = fract(h.x * 41.);
            vec3 ink = k < .2 ? vec3(.02, .07, .34) : k < .4 ? vec3(.48, .05, .015) : k < .6 ? vec3(.62, .30, .01) : k < .8 ? vec3(.006, .18, .16) : vec3(.42, .025, .10);
            float len = length(d);
            float on = smoothstep(r, r - max(fwidth(len), .012), len) * smoothstep(.0, .03, rim);
            diffuseColor.rgb = mix(diffuseColor.rgb, ink * mix(1.05, .75, smoothstep(r * .6, r, len)), on);
            wet = max(wet, on);
          }
        }
        if (uCover == ${COVERS.indexOf('steel')} && vUp > .6) {
          vec2 past = max(-vAt, vAt - vGrid);
          float rim = max(past.x, past.y);
          float px = max(fwidth(vAt.x) + fwidth(vAt.y), 1e-4) * .5;
          // Régua gravada em volta da grade: um traço por décimo, maior a cada meia casa e a cada casa.
          if (min(past.x, past.y) < .001) {
            float along = past.x > past.y ? vAt.y : vAt.x;
            float n = floor(along * 10. + .5);
            float tall = mod(n, 10.) < .5 ? .17 : mod(n, 5.) < .5 ? .125 : .075;
            float cut = 1. - smoothstep(.007, .007 + px, abs(along - n / 10.));
            // De longe, os traços miúdos se juntariam numa faixa cinza.
            if (tall < .1) cut *= smoothstep(.03, .012, px);
            cut *= step(.03, rim) * (1. - smoothstep(.03 + tall, .03 + tall + px, rim));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .50, .56), cut * .8);
          }
          // Fio azul anodizado, junto à beirada.
          float blue = 1. - smoothstep(.012, .012 + px, abs(rim - .335));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01, .16, .36), blue * .9);
          // Parafusos nas quinas.
          vec2 bolt = past - .17;
          float r = length(bolt);
          if (r < .13) {
            float head = 1. - smoothstep(.095, .095 + px, r);
            float hexa = max(abs(bolt.x) * .866 + abs(bolt.y) * .5, abs(bolt.y));
            vec3 steel = vec3(.20, .23, .26) * (1. + 2.4 * dot(bolt, vec2(-1., 1.)));
            steel = mix(steel, vec3(.03), 1. - smoothstep(.045, .045 + px, hexa));
            diffuseColor.rgb = mix(diffuseColor.rgb * mix(.45, 1., smoothstep(.095, .13, r)), steel, head);
          }
        }
        if (uCover == ${COVERS.indexOf('book')}) {
          // Quanto cada ponto passa da grade, para os filetes acompanharem a moldura.
          vec2 past = max(-vAt, vAt - vGrid);
          float rim = max(past.x, past.y);
          if (vUp > .6) {
            float px = max(fwidth(rim), 1e-4);
            gilt = 1. - smoothstep(.016, .016 + px, abs(rim - .31));
            gilt = max(gilt, (1. - smoothstep(.007, .007 + px, abs(rim - .245))) * .8);
            // Florão de losangos nas quinas e um pontilhado miúdo entre os filetes e a grade.
            vec2 corner = abs(past - .15);
            gilt = max(gilt, 1. - smoothstep(.07, .07 + px, corner.x + corner.y));
            float along = past.x > past.y ? vAt.y : vAt.x;
            vec2 dots = vec2(fract(along * 2. + .5) - .5, (rim - .15) * 2.);
            gilt = max(gilt, (1. - smoothstep(.035, .035 + px * 2., length(dots))) * step(.0, rim) * step(min(past.x, past.y), .02) * .9);
            // Dourado velho, gasto em alguns pontos.
            gilt *= .72 + .28 * smoothstep(.2, .8, fract(sin(dot(floor(vAt * 9.), vec2(12.99, 78.23))) * 43758.5));
          } else if (rim > .38 && vHigh > .055 && vHigh < .245) {
            float leaf = .82 + .18 * sin(vHigh * 260.) * smoothstep(.02, .004, fwidth(vHigh));
            diffuseColor.rgb = vec3(1., .84, .58) * leaf;
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .54, .20), gilt);
        }
        if (uPaper > .5) {
          // Distância até a linha mais próxima; a de fora é mais grossa, e nenhuma some de longe.
          vec2 px = fwidth(vAt);
          vec2 near = abs(vAt - clamp(floor(vAt + .5), vec2(0.), vGrid));
          vec2 edge = step(vAt, vec2(.5)) + step(vGrid - .5, vAt);
          vec2 half_ = max(mix(vec2(.014), vec2(.032), min(edge, 1.)), px * .6);
          vec2 on = 1. - smoothstep(half_ - px * .5, half_ + px * .5, near);
          // Fora da grade não há moldura: aparece a folha de baixo.
          if (any(lessThan(vAt, vec2(-.04))) || any(greaterThan(vAt, vGrid + .04))) discard;
          diffuseColor.rgb = mix(uSheet, vec3(.045, .04, .036), max(on.x, on.y) * .85);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\n roughnessFactor = mix(mix(roughnessFactor, .34, gilt), .6, wet);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n totalEmissiveRadiance += lamp;`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, .55, gilt);`,
      )
      // Papel não tem borda escavada: tudo recebe a luz como se fosse plano.
      .replace(
        '#include <normal_fragment_begin>',
        `#include <normal_fragment_begin>
        if (uPaper > .5) normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);`,
      );
  };
  return m;
}

/** Peça de dica: porcelana fosca, sem reflexo sobre o texto azul; a metade ativa se tinge com a cor do jogador. */
export function clueMaterial(tex: THREE.Texture, cols: number, rows: number) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.4 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uText = { value: tex };
    s.uniforms.uSize = { value: new THREE.Vector2(cols, rows) };
    s.uniforms.uPaper = deck.paper;
    s.uniforms.uInk = { value: INK };
    s.vertexShader = s.vertexShader
      .replace(
        COMMON,
        `${COMMON}
        attribute vec4 aClue; attribute vec4 aAcross; attribute vec4 aDown; attribute vec2 aDone;
        varying vec4 vClue, vAcross, vDown; varying vec2 vDone; varying vec2 vLocal; varying float vTop;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vClue = aClue; vAcross = aAcross; vDown = aDown; vDone = aDone; vLocal = position.xz; vTop = normal.y;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        COMMON,
        `${COMMON}
        uniform sampler2D uText; uniform vec2 uSize; uniform vec3 uInk; uniform float uPaper;
        varying vec4 vClue, vAcross, vDown; varying vec2 vDone; varying vec2 vLocal; varying float vTop;`,
      )
      .replace(
        '#include <color_fragment>',
        `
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
        // Na revista a casa da dica é um tom de impressão, igual em todas.
        body = mix(body, vec3(.56, .67, .64), uPaper);
        body = mix(body, hot.rgb, hot.a);
        vec3 ink = mix(uInk * .45, vec3(.97), smoothstep(.35, .7, hot.a));
        diffuseColor.rgb = mix(body, ink, text * mix(1., .55, done * (1. - hot.a)));`,
      );
  };
  return m;
}

export const tileGeometry = new RoundedBoxGeometry(TILE, TILE_H, TILE, 4, 0.075);
export const clueGeometry = new RoundedBoxGeometry(CLUE, CLUE_H, CLUE, 3, 0.035);
export const wellGeometry = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);

function roundRect<T extends THREE.Path>(
  p: T,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): T {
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
    depth: BOARD_H - bevel,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 5,
  });
  g.rotateX(-Math.PI / 2);
  // Tamanho da grade, para o material saber onde passam as linhas.
  const n = g.attributes.position.count;
  g.setAttribute(
    'aGrid',
    new THREE.BufferAttribute(
      new Float32Array(n * 2).map((_, i) => (i % 2 ? h : w)),
      2,
    ),
  );
  return g;
}

/** Aro que marca a casa de um jogador. */
export const ringGeometry = (() => {
  const outer = roundRect(new THREE.Shape(), -0.52, -0.52, 1.04, 1.04, 0.16);
  outer.holes.push(roundRect(new THREE.Path(), -0.435, -0.435, 0.87, 0.87, 0.1));
  const g = new THREE.ExtrudeGeometry(outer, {
    depth: 0.035,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.015,
    bevelSegments: 2,
    curveSegments: 5,
  });
  return g.rotateX(-Math.PI / 2);
})();
