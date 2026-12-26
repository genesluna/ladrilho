import * as THREE from 'three';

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

interface Wood {
  size: number;
  planks: number;
  dark: string;
  mid: string;
  light: string;
  seam: number;
}

/** Desenha a madeira na placa de vídeo uma única vez, em textura contínua. */
export function bakeWood(gl: THREE.WebGLRenderer, w: Wood): THREE.Texture {
  const target = new THREE.WebGLRenderTarget(w.size, w.size, {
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
    uniforms: {
      planks: { value: w.planks },
      seam: { value: w.seam },
      dark: { value: new THREE.Color(w.dark) },
      mid: { value: new THREE.Color(w.mid) },
      light: { value: new THREE.Color(w.light) },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float planks, seam; uniform vec3 dark, mid, light;
      ${NOISE}
      void main() {
        float id = floor(vUv.y * planks), fy = fract(vUv.y * planks);
        float h1 = hash(vec2(id, 3.7)), h2 = hash(vec2(id, 9.1));
        vec2 uv = vec2(fract(vUv.x + h1), vUv.y);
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
        gl_FragColor = vec4(c, 1.);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  draw(gl, mat, target);
  mat.dispose();
  return target.texture;
}

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

export function draw(gl: THREE.WebGLRenderer, mat: THREE.Material, target: THREE.WebGLRenderTarget) {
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
    const y = (Math.floor(i / ATLAS) + 0.5) * cell + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    // Sem o recorte, a serifa de uma letra larga aparece na peça da vizinha.
    c.save();
    c.beginPath();
    c.rect((i % ATLAS) * cell + 3, Math.floor(i / ATLAS) * cell + 3, cell - 6, cell - 6);
    c.clip();
    c.fillText(text, x, y);
    c.restore();
  };
  for (let i = 0; i < 26; i++) put(i, String.fromCharCode(65 + i), `${cell * 0.92}px "Young Serif", serif`);
  for (let i = 0; i < 26; i++) put(HAND + i, String.fromCharCode(65 + i), `${cell * 1.02}px "Patrick Hand", cursive`);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  return tex;
}

/** Cada casa de dica tem duas saídas: a da direita e a de baixo. `bent`: a seta dobra a esquina. */
export interface ClueText {
  right?: { text: string; bent: boolean };
  down?: { text: string; bent: boolean };
}

const COLS = 8;
/** Escreve as dicas nas peças: um azulejo por casa, com uma ou duas dicas e suas setas. */
export function clueAtlas(gl: THREE.WebGLRenderer, clues: ClueText[]): { tex: THREE.Texture; cols: number; rows: number } {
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
    if (right && down) {
      write(c, right.text, 12, 10, 218, 110);
      write(c, down.text, 14, 134, 228, 94);
      c.globalAlpha = 0.4;
      c.fillRect(20, 126, 216, 3);
      c.globalAlpha = 1;
    } else if (right) write(c, right.text, 12, 12, 218, 232);
    else if (down) write(c, down.text, 14, 10, 228, 218);
    // Setas coladas na borda para onde a resposta segue.
    if (right) arrow(c, 248, down ? 66 : 128, right.bent, false);
    if (down) arrow(c, 128, 248, down.bent, true);
    c.restore();
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  return { tex, cols: COLS, rows };
}

function arrow(c: CanvasRenderingContext2D, x: number, y: number, bent: boolean, down: boolean) {
  c.save();
  c.translate(x, y);
  // Desenha sempre a saída da direita; a de baixo é o espelho na diagonal.
  if (down) c.transform(0, 1, 1, 0, 0, 0);
  c.beginPath();
  if (bent) {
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
function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number) {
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
    lines[fit - 1] = `${lines[fit - 1].replace(/[\s,;.:]*\S{0,2}$/, '')}…`;
  }
  const top = y + h / 2 - ((lines.length - 1) * size * 0.96) / 2;
  lines.forEach((l, k) => c.fillText(l, x + w / 2, top + k * size * 0.96));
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
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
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
