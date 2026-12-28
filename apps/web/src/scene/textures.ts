import type { ClueTurn } from '@ladrilho/shared';
import * as THREE from 'three';
import { dice } from './dice.ts';

const NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float pnoise(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    vec2 a = mod(i, per), b = mod(i + 1., per);
    return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
  }
  float pfbm(vec2 p, vec2 per) {
    float s = 0., k = .5;
    for (int i = 0; i < 5; i++) { s += k * pnoise(p, per); p *= 2.; per *= 2.; k *= .5; }
    return s;
  }`;

export interface Wood {
  size: number;
  planks: number;
  dark: string;
  mid: string;
  light: string;
  seam: number;
}

/** Desenha uma textura contínua na placa de vídeo, uma única vez. Quem pede descarta quando não precisar mais. */
function bake(
  gl: THREE.WebGLRenderer,
  size: number,
  uniforms: Record<string, THREE.IUniform>,
  fragmentShader: string,
): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(size, size, {
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: Math.min(8, gl.capabilities.getMaxAnisotropy()),
    colorSpace: THREE.SRGBColorSpace,
    depthBuffer: false,
  });
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
  });
  draw(gl, mat, target);
  mat.dispose();
  return target;
}

const tones = (t: { dark: string; mid: string; light: string }) => ({
  dark: { value: new THREE.Color(t.dark) },
  mid: { value: new THREE.Color(t.mid) },
  light: { value: new THREE.Color(t.light) },
});

const WOOD = /* glsl */ `
      varying vec2 vUv; uniform float planks, seam; uniform vec3 dark, mid, light;
      ${NOISE}
      vec3 wood(vec2 at) {
        float id = floor(at.y * planks), fy = fract(at.y * planks);
        float h1 = hash(vec2(id, 3.7)), h2 = hash(vec2(id, 9.1));
        vec2 uv = vec2(fract(at.x + h1), at.y);
        // Veios longos que ondulam em volta de nós.
        float warp = pfbm(vec2(uv.x * 3., uv.y * planks * 2.), vec2(3., planks * 2.));
        float bow = pnoise(vec2(uv.x * 2., uv.y * planks), vec2(2., planks));
        float rings = .5 + .5 * sin(6.2832 * (fy * 2.2 + warp * 3.4 + bow * 2.2 + h2 * 5.));
        rings = pow(rings, 1.6);
        float fiber = pfbm(vec2(uv.x * 14., uv.y * 420.), vec2(14., 420.));
        float pores = smoothstep(.66, .92, pnoise(vec2(uv.x * 46., uv.y * 620.), vec2(46., 620.)));
        vec3 c = mix(dark, mid, .35 + .65 * smoothstep(.1, .8, fiber + rings * .35));
        c = mix(c, light, rings * .42 * smoothstep(.25, .75, warp + .15));
        c *= mix(1., .74, pores);
        c *= .86 + .28 * h2;
        float edge = min(fy, 1. - fy) / (planks > 1. ? .012 : 1e-4);
        c *= mix(1., .28, seam * (1. - smoothstep(0., 1., edge)));
        return c;
      }`;

export function bakeWood(gl: THREE.WebGLRenderer, w: Wood): THREE.WebGLRenderTarget {
  return bake(
    gl,
    w.size,
    { planks: { value: w.planks }, seam: { value: w.seam }, ...tones(w) },
    /* glsl */ `
      ${WOOD}
      void main() { gl_FragColor = vec4(wood(vUv), 1.); }`,
  );
}

export interface Sand {
  size: number;
  dark: string;
  mid: string;
  light: string;
}

/** Lado, em casas, do pedaço de mesa desenhado antes de repetir. */
export const PATCH = 24;

/** Para pôr enfeites na mesa, medidos em casas a partir do centro da primeira grade. */
const DECOR = /* glsl */ `
      // Ponto da mesa visto a partir de um enfeite, já virado; a textura repete e o enfeite não pode ser cortado.
      vec2 from(vec2 at, float turn) {
        vec2 d = (fract(vUv - vec2(at.x, -at.y) / ${PATCH}. + .5) - .5) * ${PATCH}.;
        return mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * d;
      }
      const vec2 CAST = vec2(.07, -.07);`;

/** Areia seca: ondas do vento, grãos soltos, conchas e estrelas-do-mar. */
export function bakeSand(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      float dune(vec2 p) {
        float warp = pfbm(p * 4., vec2(4.));
        float wave = .5 + .5 * sin(6.2832 * (p.y * 21. + p.x * 4. + warp * 6.));
        // As ondas somem em alguns trechos, como areia pisada.
        float calm = smoothstep(.3, .6, pfbm(p * 3. + 1.7, vec2(3.)));
        return pow(wave, 1.4) * calm + pfbm(p * 14. + 4.3, vec2(14.)) * 1.3;
      }
      ${DECOR}
      void star(inout vec3 c, vec2 at, float r, float turn, vec3 tint) {
        for (int k = 0; k < 2; k++) {
          vec2 d = from(at + (k == 0 ? vec2(CAST.x, -CAST.y) : vec2(0.)), turn);
          float arm = abs(cos(atan(d.y, d.x) * 2.5));
          float edge = r * (.36 + .64 * pow(arm, 2.6));
          float len = length(d);
          if (k == 0) { c *= 1. - .5 * smoothstep(edge + .06, edge - .06, len); continue; }
          float dots = smoothstep(.35, .7, pnoise(d * 26. + 50., vec2(400.)));
          vec3 body = tint * (.72 + .34 * smoothstep(1., .2, len / edge) + .16 * pow(arm, 24.) + .14 * dots);
          c = mix(c, body, smoothstep(edge, edge - .03, len));
        }
      }
      void fan(inout vec3 c, vec2 at, float r, float turn, vec3 tint) {
        for (int k = 0; k < 2; k++) {
          vec2 d = from(at + (k == 0 ? vec2(CAST.x, -CAST.y) * .8 : vec2(0.)), turn) + vec2(0., r * .5);
          float ang = atan(d.x, d.y);
          float ribs = cos(ang * 17.);
          float edge = r * (cos(ang * .72) + .025 * ribs) * smoothstep(1.32, 1.1, abs(ang));
          float len = length(d);
          float soft = k == 0 ? .06 : .02;
          float inside = smoothstep(edge + soft * .5, edge - soft * .5, len);
          if (k == 0) { c *= 1. - .5 * inside; continue; }
          vec3 body = tint * (.80 + .16 * ribs * smoothstep(.1, .5, len / r) + .10 * sin(len / r * 22.) - .2 * smoothstep(.35, 0., len / r));
          c = mix(c, body, inside);
        }
      }
      void main() {
        // O sol vem de cima e da esquerda da mesa.
        float e = 1. / 900.;
        float slope = dune(vUv) - dune(vUv + vec2(-e, e));
        float tone = pfbm(vUv * 5. + 2.1, vec2(5.));
        vec3 c = mix(mid, light, smoothstep(.3, .7, tone) * .7);
        c = mix(c, dark, clamp(slope * 3.4, 0., .6));
        c = mix(c, light * 1.12, clamp(-slope * 3.4, 0., .7));
        c *= .90 + .18 * hash(floor(vUv * 2048.) + .5);
        c = mix(c, dark * .6, smoothstep(.80, .92, pnoise(vUv * 760., vec2(760.))) * .4);
        // Os de perto do centro aparecem na espera e ficam sob o tabuleiro durante a partida.
        star(c, vec2(2.9, -2.35), .62, .4, vec3(.74, .22, .09));
        star(c, vec2(9.6, -3.4), .95, 1.1, vec3(.72, .20, .08));
        fan(c, vec2(-2.7, -2.1), .5, .5, vec3(.84, .56, .42));
        fan(c, vec2(-9.3, 3.6), .75, -.6, vec3(.86, .60, .46));
        fan(c, vec2(-8.2, 4.9), .5, .9, vec3(.88, .76, .62));
        fan(c, vec2(10.2, 5.8), .6, 2.2, vec3(.84, .54, .44));
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

/** Mesa de bar: madeira escura e gasta, marcas de copo, tampinhas e amendoim. */
export function bakeBar(gl: THREE.WebGLRenderer, w: Wood): THREE.WebGLRenderTarget {
  return bake(
    gl,
    w.size,
    { planks: { value: w.planks }, seam: { value: w.seam }, ...tones(w) },
    /* glsl */ `
      ${WOOD}
      ${DECOR}
      void wet(inout vec3 c, vec2 at, float r, float turn) {
        vec2 d = from(at, turn);
        float len = length(d);
        float ang = atan(d.y, d.x);
        // O copo não assenta por igual: a marca falha de um lado.
        float held = smoothstep(-.9, .3, cos(ang)) * (.7 + .3 * pnoise(vec2(ang * 3. + 20., 2.), vec2(400.)));
        float line = smoothstep(.10, .03, abs(len - r)) * held;
        float film = smoothstep(r, r - .5, len) * .05;
        // Na madeira escura a marca fica esbranquiçada.
        c = mix(c, light * 1.5, line * .34 + film);
      }
      void cap(inout vec3 c, vec2 at, float r, float turn, vec3 tint) {
        for (int k = 0; k < 2; k++) {
          vec2 d = from(at + (k == 0 ? vec2(CAST.x, -CAST.y) * 1.5 : vec2(0.)), turn);
          float len = length(d) / r;
          float teeth = cos(atan(d.y, d.x) * 21.);
          float edge = 1. + .045 * teeth;
          if (k == 0) { c *= 1. - .55 * smoothstep(edge + .16, edge - .10, len); continue; }
          vec2 sun = from(at, 0.) / r;
          float lit = dot(sun, normalize(vec2(-1., 1.)));
          // Tampo liso, quina arredondada e a saia de metal pregueada.
          vec3 metal = vec3(.30, .29, .28) * (.7 + .5 * teeth) * (1. + .5 * lit);
          vec3 top = tint * (.88 + .22 * lit) + smoothstep(.10, .0, abs(len - .76)) * max(lit, 0.) * .45;
          top = mix(top, vec3(.80, .74, .62), smoothstep(.03, .0, abs(len - .52) - .03) * .8);
          vec3 body = mix(top, metal, smoothstep(.80, .86, len));
          c = mix(c, body, smoothstep(edge, edge - .05, len));
        }
      }
      void nut(inout vec3 c, vec2 at, float r, float turn) {
        for (int k = 0; k < 2; k++) {
          vec2 d = from(at + (k == 0 ? vec2(CAST.x, -CAST.y) : vec2(0.)), turn) / r;
          // Dois gomos com cintura no meio.
          float body = length(vec2(max(abs(d.x) - .55, 0.), d.y)) - .52 + .10 * smoothstep(.4, 0., abs(d.x));
          if (k == 0) { c *= 1. - .45 * smoothstep(.16, -.10, body); continue; }
          float net = pnoise(d * vec2(7., 9.) + 60., vec2(300.));
          vec3 shell = vec3(.40, .20, .07) * (.72 + .40 * net) * (1.12 - .55 * smoothstep(-.45, 0., body));
          c = mix(c, shell, smoothstep(.03, -.03, body));
        }
      }
      void main() {
        vec3 c = wood(vUv * 2.);
        // Verniz comido pelo uso.
        float worn = smoothstep(.48, .72, pfbm(vUv * 6. + 2.3, vec2(6.)));
        c = mix(c, light * (.8 + .4 * pnoise(vUv * vec2(90., 700.), vec2(90., 700.))), worn * .3);
        // Os de perto do centro aparecem na espera e ficam sob o tabuleiro durante a partida.
        cap(c, vec2(.9, -3.1), .3, .3, vec3(.36, .02, .015));
        wet(c, vec2(-8.6, .2), 1.05, 2.4);
        wet(c, vec2(9.6, 5.9), 1.05, .5);
        wet(c, vec2(10.4, 6.5), 1.05, 3.6);
        cap(c, vec2(7.6, 1.5), .5, .9, vec3(.55, .33, .02));
        cap(c, vec2(-7.4, -1.1), .5, .2, vec3(.36, .02, .015));
        nut(c, vec2(-7.5, 6.6), .3, .5);
        nut(c, vec2(-8.4, 7.1), .3, 2.1);
        nut(c, vec2(7.7, -5.7), .3, 1.2);
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

/** Escrivaninha: mogno em tábuas largas e polidas, sem fresta. */
export function bakeDesk(gl: THREE.WebGLRenderer, w: Wood): THREE.WebGLRenderTarget {
  return bake(
    gl,
    w.size,
    { planks: { value: w.planks }, seam: { value: w.seam }, ...tones(w) },
    /* glsl */ `
      ${WOOD}
      void main() { gl_FragColor = vec4(wood(vUv * 2.), 1.); }`,
  );
}

/** Papel pardo de forrar mesa: fibras, vincos, fita crepe, respingos de tinta e riscos de compasso. */
export function bakeKraft(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      ${DECOR}
      void drop(inout vec3 c, vec2 d, float r, float seed, vec3 tint) {
        float ang = atan(d.y, d.x);
        float edge = r * (1. + .07 * sin(ang * 3. + seed) + .05 * sin(ang * 5. + seed * 2.3) + .03 * sin(ang * 9. + seed * 4.1));
        float len = length(d);
        // A tinta seca fica mais escura na beirada.
        vec3 body = tint * mix(1.06, .74, smoothstep(edge * .72, edge * .97, len)) * (.94 + .12 * pnoise(d * 9. + 40., vec2(400.)));
        c = mix(c, body, smoothstep(edge + .015, edge - .015, len) * .93);
      }
      void splat(inout vec3 c, vec2 at, float r, float seed, vec3 tint) {
        vec2 d = from(at, seed);
        for (int k = 0; k < 13; k++) {
          float a = hash(vec2(float(k), seed)) * 6.2832;
          float far = r * (1.15 + 1.7 * hash(vec2(seed, float(k) + 3.)));
          drop(c, d - vec2(cos(a), sin(a)) * far, r * (.05 + .13 * pow(hash(vec2(float(k) + 7., seed)), 2.)), seed + float(k), tint);
        }
        drop(c, d, r * .62, seed, tint);
      }
      void tape(inout vec3 c, vec2 at, vec2 half_, float turn) {
        for (int k = 0; k < 2; k++) {
          vec2 d = from(at + (k == 0 ? vec2(CAST.x, -CAST.y) * .5 : vec2(0.)), turn);
          // As pontas são rasgadas à mão.
          float torn = .10 * (pnoise(vec2(d.y * 9. + 30., 2.), vec2(400.)) - .5) + .05 * (pnoise(vec2(d.y * 31. + 30., 5.), vec2(900.)) - .5);
          float in_ = smoothstep(.02, -.02, max(abs(d.x) + torn - half_.x, abs(d.y) - half_.y));
          if (k == 0) { c *= 1. - .22 * in_; continue; }
          float crepe = .93 + .10 * pnoise(vec2(d.x * 26. + 60., d.y * 3. + 60.), vec2(900.));
          c = mix(c, vec3(.80, .72, .52) * crepe, in_ * .9);
        }
      }
      void line(inout vec3 c, float off) {
        float grain = .55 + .45 * pnoise(vUv * 900., vec2(900.));
        c = mix(c, vec3(.16, .15, .16), smoothstep(.028, .008, abs(off)) * grain * .55);
      }
      void main() {
        // Fibras curtas em toda direção: num sentido só, viraria madeira.
        float cloud = pfbm(vUv * 7. + 1.3, vec2(7.));
        float pulp = pfbm(vUv * 160. + 3.1, vec2(160.));
        vec3 c = mix(mid, light, smoothstep(.2, .8, cloud) * .25 + smoothstep(.4, .7, pulp) * .35);
        float hair = smoothstep(.80, .95, pnoise(vec2(vUv.x * 520., vUv.y * 190.), vec2(520., 190.))) + smoothstep(.80, .95, pnoise(vec2(vUv.x * 190. + 9., vUv.y * 520.), vec2(190., 520.)));
        c = mix(c, dark, min(hair, 1.) * .22);
        c = mix(c, light * 1.15, smoothstep(.86, .97, pnoise(vUv * 420. + 5., vec2(420.))) * .5);
        // Dobras de quem veio em pacote: um lado pega luz, o outro faz sombra.
        vec2 fold = from(vec2(-7.4, 3.6), .0);
        fold.x += .05 * (pnoise(vUv * 30., vec2(30.)) - .5);
        fold.y += .05 * (pnoise(vUv * 30. + 7., vec2(30.)) - .5);
        for (int k = 0; k < 2; k++) {
          float f = k == 0 ? -fold.x : fold.y;
          c *= 1. - .24 * smoothstep(.16, 0., f) * step(0., f) + .16 * smoothstep(-.12, 0., f) * step(f, 0.);
        }
        // Estudo a compasso, ao lado da grade.
        vec2 q = from(vec2(9.3, 1.2), .12);
        line(c, length(q) - 1.5);
        line(c, length(q - vec2(.75, 0.)) - .75);
        line(c, length(q + vec2(.75, 0.)) - .75);
        if (abs(q.x) < 2.1) line(c, q.y);
        if (abs(q.y) < 1.9) line(c, q.x);
        splat(c, vec2(-8.6, -.5), .85, 1.7, vec3(.012, .045, .24));
        splat(c, vec2(9.9, 7.1), .8, 4.2, vec3(.42, .035, .012));
        splat(c, vec2(-10.1, 7.4), .6, 7.9, vec3(.58, .27, .008));
        splat(c, vec2(8.1, -6.9), .55, 2.6, vec3(.004, .14, .12));
        splat(c, vec2(-7., 5.9), .3, 5.5, vec3(.36, .018, .075));
        tape(c, vec2(-8.6, -7.4), vec2(1.25, .3), .6);
        tape(c, vec2(7.9, 6.2), vec2(1., .3), -.5);
        // Os de perto do centro aparecem na espera e ficam sob o tabuleiro durante a partida.
        splat(c, vec2(3.1, -2.7), .32, 3.3, vec3(.36, .018, .075));
        splat(c, vec2(-2.5, -1.15), .22, 8.1, vec3(.012, .045, .24));
        tape(c, vec2(.9, -2.9), vec2(.6, .16), -.35);
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

/** Couro: gomos miúdos e irregulares, gastos nos altos. */
export function bakeLeather(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      void main() {
        const float n = 430.;
        vec2 p = vUv * n, i = floor(p), f = fract(p);
        float a = 9., b = 9.;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
          vec2 o = vec2(x, y), id = mod(i + o, n);
          float d = length(o + .15 + .7 * vec2(hash(id), hash(id + 17.3)) - f);
          if (d < a) { b = a; a = d; } else b = min(b, d);
        }
        float bump = smoothstep(.0, .32, b - a);
        float worn = smoothstep(.45, .75, pfbm(vUv * 7., vec2(7.)));
        vec3 c = mix(mix(dark, mid, .45), mid, bump * (.75 + .25 * pfbm(vUv * 20., vec2(20.))));
        gl_FragColor = vec4(mix(c, light, worn * bump * .4), 1.);
      }`,
  );
}

/** Aço escovado: riscos finos e longos, todos no mesmo sentido. */
export function bakeSteel(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      void main() {
        float hair = pnoise(vec2(vUv.x * 9., vUv.y * 900.), vec2(9., 900.)) * .6 + pnoise(vec2(vUv.x * 30., vUv.y * 420.), vec2(30., 420.)) * .4;
        vec3 c = mix(dark, light, smoothstep(.15, .85, hair));
        gl_FragColor = vec4(mix(c, mid, .45), 1.);
      }`,
  );
}

/** Tablado pintado de preto, gasto onde se pisa. */
export function bakeStage(gl: THREE.WebGLRenderer, w: Wood): THREE.WebGLRenderTarget {
  return bake(
    gl,
    w.size,
    { planks: { value: w.planks }, seam: { value: w.seam }, ...tones(w) },
    /* glsl */ `
      ${WOOD}
      void main() {
        vec3 c = wood(vUv);
        // A tinta preta resiste em manchas compridas, no sentido das tábuas.
        float paint = pfbm(vec2(vUv.x * 5., vUv.y * 30.), vec2(5., 30.));
        c = mix(c, dark * .8, smoothstep(.40, .62, paint) * .6);
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

/** Bancada inteiriça, gasta pelo uso, com tiras de pH e pingos de reagente. */
export function bakeBench(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      ${DECOR}
      float box(vec2 p, vec2 r) { vec2 d = abs(p) - r; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
      void drop(inout vec3 c, vec2 at, float r, vec3 tint) {
        vec2 p = from(at, at.x);
        float a = atan(p.y, p.x), d = length(p) - r * (1. + .08 * sin(a * 3. + at.y) + .05 * sin(a * 5.));
        c *= 1. - .25 * smoothstep(.10, -.02, length(p - CAST) - r);
        c = mix(c, tint * (.75 + .45 * smoothstep(-r, 0., d)), smoothstep(.012, -.012, d) * .9);
        // Brilho do lado da janela.
        vec2 q = from(at, 0.) - vec2(-.34, .34) * r;
        c = mix(c, vec3(1.), smoothstep(r * .24, r * .10, length(q * vec2(1., 1.4))) * .8);
      }
      void main() {
        // Tampo de resina: nuvens largas, grão miúdo e o polimento gasto em faixas.
        float cloud = pfbm(vUv * 4. + .6 * pfbm(vUv * 7., vec2(7.)), vec2(4.));
        vec3 c = mix(dark, light, clamp(.5 + 1.5 * (cloud - .5), 0., 1.));
        c = mix(c, mid, .35);
        c *= .94 + .12 * pnoise(vUv * 620., vec2(620.));
        c = mix(c, light, smoothstep(.56, .82, pfbm(vec2(vUv.x * 5. + vUv.y * 4., vUv.y * 26.), vec2(5., 26.))) * .30);
        // Riscos finos, em duas direções.
        for (int k = 0; k < 2; k++) {
          vec2 u = k == 0 ? vec2(vUv.x * 3. + vUv.y * 9., vUv.y * 260. - vUv.x * 40.) : vec2(vUv.y * 4. - vUv.x * 5., vUv.x * 230. + vUv.y * 60.);
          c = mix(c, light * 1.35, smoothstep(.86, .93, pnoise(u, k == 0 ? vec2(3., 20.) : vec2(1., 10.))) * smoothstep(.5, .7, pfbm(vUv * 6. + float(k) * 3., vec2(6.))) * .5);
        }
        // Marcas de fundo de frasco.
        for (int k = 0; k < 3; k++) {
          vec2 p = from(k == 0 ? vec2(-7.6, 6.9) : k == 1 ? vec2(10.6, -6.6) : vec2(-1.8, -1.), 0.);
          c = mix(c, dark, smoothstep(.05, .02, abs(length(p) - .85)) * .75 * pnoise(vUv * 60., vec2(60.)));
        }
        // Tiras de pH, do ácido ao básico.
        for (int k = 0; k < 4; k++) {
          float f = float(k);
          vec2 t = from(vec2(6.9 + f * .52, 7.1 + .12 * sin(f * 2.4)), .05 * sin(f * 3.1));
          c *= 1. - .25 * smoothstep(.08, -.02, box(t - CAST, vec2(.17, 1.05)));
          if (box(t, vec2(.17, 1.05)) < 0.) {
            c = vec3(.72, .70, .60);
            vec3 tint = k == 0 ? vec3(.62, .05, .03) : k == 1 ? vec3(.74, .36, .02) : k == 2 ? vec3(.12, .36, .06) : vec3(.05, .08, .38);
            if (t.y > .35) c = tint;
          }
        }
        drop(c, vec2(-7.1, -6.9), .30, vec3(.14, .46, .03));
        drop(c, vec2(-6.75, -6.2), .13, vec3(.14, .46, .03));
        drop(c, vec2(7.5, -6.7), .26, vec3(.55, .03, .18));
        drop(c, vec2(8.2, -7.1), .15, vec3(.55, .03, .18));
        drop(c, vec2(-10.9, 6.6), .28, vec3(.02, .16, .55));
        // Estes aparecem na espera e ficam sob o tabuleiro durante a partida.
        drop(c, vec2(-4.6, -1.6), .15, vec3(.14, .46, .03));
        drop(c, vec2(3.9, .2), .22, vec3(.02, .16, .55));
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

/** Fórmica lisa, só com o salpicado miúdo. */
export function bakeFormica(gl: THREE.WebGLRenderer, s: Sand): THREE.WebGLRenderTarget {
  return bake(
    gl,
    s.size,
    tones(s),
    /* glsl */ `
      varying vec2 vUv; uniform vec3 dark, mid, light;
      ${NOISE}
      void main() {
        vec3 c = mid * (.96 + .08 * pfbm(vUv * 6., vec2(6.)));
        c = mix(c, dark, smoothstep(.70, .95, pnoise(vUv * 520., vec2(520.))) * .22);
        c = mix(c, light, smoothstep(.70, .95, pnoise(vUv * 470. + 9., vec2(470.))) * .22);
        gl_FragColor = vec4(c, 1.);
      }`,
  );
}

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export function draw(
  gl: THREE.WebGLRenderer,
  mat: THREE.Material,
  target: THREE.WebGLRenderTarget,
) {
  const before = gl.getRenderTarget();
  quad.material = mat;
  gl.setRenderTarget(target);
  gl.render(quad, flat);
  gl.setRenderTarget(before);
}

export const ATLAS = 8;
/** Onde começam as letras manuscritas. */
export const HAND = 26;

/** Letras pintadas em 0–25 e manuscritas em seguida. */
export function glyphAtlas(gl: THREE.WebGLRenderer): THREE.Texture {
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = cell * ATLAS;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  const put = (i: number, text: string, font: string) => {
    c.font = font;
    const m = c.measureText(text);
    const x = ((i % ATLAS) + 0.5) * cell;
    const y =
      (Math.floor(i / ATLAS) + 0.5) * cell +
      (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    // Sem o recorte, a serifa de uma letra larga aparece na peça da vizinha.
    c.save();
    c.beginPath();
    c.rect((i % ATLAS) * cell + 3, Math.floor(i / ATLAS) * cell + 3, cell - 6, cell - 6);
    c.clip();
    c.fillText(text, x, y);
    c.restore();
  };
  for (let i = 0; i < 26; i++)
    put(i, String.fromCharCode(65 + i), `${cell * 0.92}px "Young Serif", serif`);
  for (let i = 0; i < 26; i++)
    put(HAND + i, String.fromCharCode(65 + i), `${cell * 1.02}px "Patrick Hand", cursive`);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  return tex;
}

/** Cada casa de dica tem duas saídas: a da direita e a de baixo. `turn`: o caminho da seta. */
export interface ClueText {
  right?: Exit;
  down?: Exit;
}
interface Exit {
  text: string;
  turn: ClueTurn;
}

const COLS = 8;
/** Escreve as dicas nas peças: um azulejo por casa, com uma ou duas dicas e suas setas. */
export function clueAtlas(
  gl: THREE.WebGLRenderer,
  clues: ClueText[],
): { tex: THREE.Texture; cols: number; rows: number } {
  // O desenho é todo medido em 256; o quadro é maior para a letra seguir nítida no zoom máximo.
  const cell = 384;
  const rows = Math.max(1, Math.ceil(clues.length / COLS));
  const canvas = document.createElement('canvas');
  canvas.width = cell * COLS;
  canvas.height = cell * rows;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = c.strokeStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  clues.forEach(({ right, down }, i) => {
    c.save();
    c.translate((i % COLS) * cell, Math.floor(i / COLS) * cell);
    c.scale(cell / 256, cell / 256);
    if (right) paintRight(c, right, down ? 120 : 244);
    if (down) paintDown(c, down, right ? 134 : 10);
    if (right && down) {
      c.globalAlpha = 0.4;
      c.fillRect(20, 126, 216, 3);
      c.globalAlpha = 1;
    }
    c.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  return { tex, cols: COLS, rows };
}

// Setas coladas na borda para onde a resposta segue. A que volta para o canto sai pelo lado oposto, e o texto abre lugar.

/** A saída da direita, no alto da casa, até a altura `bottom`. */
function paintRight(c: CanvasRenderingContext2D, { text, turn }: Exit, bottom: number) {
  if (turn === 'back') {
    write(c, text, 14, 38, 228, bottom - 36);
    arrow(c, 128, 8, turn, false);
    return;
  }
  write(c, text, 12, 10, 218, bottom - 10);
  arrow(c, 248, bottom / 2 + 6, turn, false);
}

/** A saída de baixo, a partir da altura `top`. */
function paintDown(c: CanvasRenderingContext2D, { text, turn }: Exit, top: number) {
  if (turn === 'back') {
    write(c, text, 40, top, 202, 246 - top);
    arrow(c, 8, 128 + top / 2 - 5, turn, true);
    return;
  }
  write(c, text, 14, top, 228, 228 - top);
  arrow(c, 128, 248, turn, true);
}

function arrow(c: CanvasRenderingContext2D, x: number, y: number, turn: ClueTurn, down: boolean) {
  c.save();
  c.translate(x, y);
  // Desenha sempre a saída da direita; a de baixo é o espelho na diagonal.
  if (down) c.transform(0, 1, 1, 0, 0, 0);
  c.beginPath();
  if (turn === 'back') {
    // Sobe até a borda e vira para o lado em que a palavra corre.
    c.lineWidth = 6;
    c.moveTo(-14, 26);
    c.lineTo(-14, 10);
    c.lineTo(4, 10);
    c.stroke();
    c.beginPath();
    c.moveTo(18, 10);
    c.lineTo(2, -2);
    c.lineTo(2, 22);
  } else if (turn === 'bent') {
    c.lineWidth = 6;
    c.moveTo(-22, -16);
    c.lineTo(-8, -16);
    c.lineTo(-8, 2);
    c.stroke();
    c.beginPath();
    c.moveTo(-8, 18);
    c.lineTo(-20, 0);
    c.lineTo(4, 0);
  } else {
    c.moveTo(0, 0);
    c.lineTo(-17, -13);
    c.lineTo(-17, 13);
  }
  c.fill();
  c.restore();
}

/** Maior corpo de letra em que o texto cabe na caixa; em último caso, reticências. */
function write(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  let size = 52;
  let lines: string[] = [];
  for (; size >= 23; size -= 1.5) {
    c.font = `600 ${size}px "Barlow Condensed", sans-serif`;
    lines = wrap(c, text, w);
    if (lines.length * size * 0.96 <= h && lines.every((l) => c.measureText(l).width <= w)) break;
  }
  const fit = Math.max(1, Math.floor(h / (size * 0.96)));
  if (lines.length > fit) {
    lines = lines.slice(0, fit);
    lines[fit - 1] = `${shorten(lines[fit - 1])}…`;
  }
  const top = y + h / 2 - ((lines.length - 1) * size * 0.96) / 2;
  lines.forEach((l, k) => c.fillText(l, x + w / 2, top + k * size * 0.96));
}

/** Abre lugar para as reticências: tira até duas letras do fim e a pontuação que ficar solta antes delas. */
function shorten(line: string): string {
  let end = line.length;
  while (end > Math.max(0, line.length - 2) && /\S/.test(line[end - 1])) end--;
  while (end > 0 && /[\s,;.:]/.test(line[end - 1])) end--;
  return line.slice(0, end);
}

function wrap(c: CanvasRenderingContext2D, text: string, w: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width > w) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

/** Galhos em contraluz, borrados: a máscara da luz que entra pela janela. */
export function leafMask(): THREE.Texture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, s, s);
  c.fillStyle = '#000';
  const rnd = dice(7);
  for (let b = 0; b < 9; b++) {
    let x = rnd() * s;
    let y = rnd() * s;
    let a = rnd() * 6.28;
    for (let k = 0; k < 11; k++) {
      x += Math.cos(a) * 11;
      y += Math.sin(a) * 11;
      a += (rnd() - 0.5) * 0.5;
      for (const side of [-1, 1]) {
        const len = 13 + rnd() * 10;
        // Repete nas bordas para a textura emendar.
        for (const ox of [-s, 0, s])
          for (const oy of [-s, 0, s]) {
            c.save();
            c.translate(x + ox, y + oy);
            c.rotate(a + side * 0.9);
            c.beginPath();
            c.ellipse(len * 0.55, 0, len * 0.55, len * 0.2, 0, 0, 6.29);
            c.fill();
            c.restore();
          }
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

type Point = [x: number, y: number];

/** Um par de folíolos, um de cada lado da nervura. */
function leaflets(
  c: CanvasRenderingContext2D,
  [x, y]: Point,
  a: number,
  u: number,
  rnd: () => number,
) {
  const len = 27 * Math.sin(Math.PI * Math.min(1, 0.18 + u * 0.8)) + 4;
  c.lineWidth = 4;
  for (const side of [-1, 1]) {
    const b = a + side * (0.95 - u * 0.4) + (rnd() - 0.5) * 0.12;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len);
    c.stroke();
  }
}

/** Uma folha de coqueiro: a nervura se curva e afina até a ponta. */
function frond(c: CanvasRenderingContext2D, from: Point, angle: number, rnd: () => number) {
  let a = angle;
  let [x, y] = from;
  const bend = (rnd() < 0.5 ? -1 : 1) * (0.012 + rnd() * 0.02);
  const count = 22 + Math.floor(rnd() * 7);
  for (let k = 0; k < count; k++) {
    const u = k / count;
    const next: Point = [x + Math.cos(a) * 4.4, y + Math.sin(a) * 4.4];
    c.lineWidth = 3 - 2 * u;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(next[0], next[1]);
    c.stroke();
    [x, y] = next;
    a += bend;
    // Folíolos separados: juntos, a sombra viraria uma mancha.
    if (k >= 3 && k % 2 === 0) leaflets(c, next, a, u, rnd);
  }
}

/** Copas de coqueiro vistas de cima, uma à esquerda e outra embaixo, à direita: a sombra pega só a beira da grade. */
export function palmMask(): THREE.Texture {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, s, s);
  c.strokeStyle = '#000';
  c.lineCap = 'round';
  const rnd = dice(11);
  const crowns: Point[] = [
    [0.743 * s, 0.764 * s],
    [0.485 * s, 0.17 * s],
  ];
  for (const crown of crowns)
    for (let f = 0; f < 11; f++) frond(c, crown, (f / 11) * 6.2832 + rnd() * 0.3, rnd);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/** Lâmpada pendurada sobre a mesa: a grade no claro e o resto do bar na penumbra. */
export function lampMask(): THREE.Texture {
  const s = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = s;
  const c = canvas.getContext('2d')!;
  const glow = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  for (const [at, v] of [
    [0, 255],
    [0.42, 250],
    [0.6, 190],
    [0.8, 95],
    [1, 40],
  ])
    glow.addColorStop(at, `rgb(${v},${v},${v})`);
  c.fillStyle = glow;
  c.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
