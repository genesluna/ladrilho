import * as THREE from 'three';
import { dice } from './dice.ts';
import { PAPER } from './tile.ts';

/** Tinta preta desbotada, a segunda cor da impressão e a caneta de quem já andou jogando. */
const INK = 'rgb(62 56 50 / 0.62)';
const FAINT = 'rgb(62 56 50 / 0.38)';
const SPOT = 'rgb(38 112 112 / 0.78)';
const PEN = 'rgb(36 62 150 / 0.8)';

/** Página, em centésimos de casa. */
const W = 1170;
const H = 1700;

type Draw = CanvasRenderingContext2D;

function sheet(w: number, h: number): [HTMLCanvasElement, Draw] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  return [canvas, canvas.getContext('2d')!];
}

function text(
  c: Draw,
  s: string,
  x: number,
  y: number,
  size: number,
  color = INK,
  font = '"Barlow Condensed", sans-serif',
  align: CanvasTextAlign = 'left',
) {
  c.font = `600 ${size}px ${font}`;
  c.fillStyle = color;
  c.textAlign = align;
  c.fillText(s, x, y);
}

/** Faixa de título de cada passatempo. */
function title(c: Draw, s: string, x: number, y: number, w: number) {
  c.fillStyle = SPOT;
  c.fillRect(x, y, w, 58);
  text(c, s, x + 18, y + 43, 44, PAPER);
}

function box(c: Draw, x: number, y: number, w: number, h: number, line = 3, color = INK) {
  c.strokeStyle = color;
  c.lineWidth = line;
  c.strokeRect(x, y, w, h);
}

const HAND = '"Patrick Hand", cursive';

function wordSearch(c: Draw, x: number, y: number) {
  title(c, 'CAÇA-PALAVRAS', x, y, 500);
  const n = 12;
  const cell = 500 / n;
  const rnd = dice(41);
  // Poucas vogais: assim nenhuma palavra aparece por acaso.
  const grid = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => 'BCDFGLMNPRSTVXZQJH'[Math.floor(rnd() * 18)]),
  );
  const put = (word: string, col: number, row: number, dx: number, dy: number) =>
    [...word].forEach((ch, k) => (grid[row + dy * k][col + dx * k] = ch));
  put('LADRILHO', 2, 2, 1, 0);
  put('PALAVRA', 0, 4, 1, 1);
  put('LETRA', 10, 5, 0, 1);
  box(c, x, y + 72, 500, 500);
  grid.forEach((line, r) =>
    line.forEach((ch, k) =>
      text(c, ch, x + (k + 0.5) * cell, y + 72 + (r + 0.76) * cell, 34, INK, undefined, 'center'),
    ),
  );
  c.strokeStyle = PEN;
  c.lineWidth = 5;
  c.beginPath();
  c.roundRect(x + 2 * cell - 1, y + 75 + 2 * cell, 8 * cell + 3, cell - 5, 19);
  c.stroke();
}

function sudoku(c: Draw, x: number, y: number) {
  title(c, 'SUDOKU', x, y, 500);
  const cell = 500 / 9;
  const rnd = dice(17);
  const names = [4, 9, 2, 7, 1, 8, 3, 6, 5];
  for (let k = 0; k <= 9; k++) {
    c.fillStyle = INK;
    const t = k % 3 ? 2 : 6;
    c.fillRect(x + k * cell - t / 2, y + 74, t, 500);
    c.fillRect(x, y + 74 + k * cell - t / 2, 500, t);
  }
  for (let r = 0; r < 9; r++)
    for (let k = 0; k < 9; k++) {
      const d = names[(r * 3 + Math.floor(r / 3) + k) % 9];
      const luck = rnd();
      const [cx, cy] = [x + (k + 0.5) * cell, y + 74 + (r + 0.77) * cell];
      if (luck < 0.4) text(c, `${d}`, cx, cy, 44, INK, undefined, 'center');
      else if (luck < 0.62) text(c, `${d}`, cx, cy, 46, PEN, HAND, 'center');
    }
}

/** Diretas em miniatura: riscos no lugar das dicas, para não parecerem parte do jogo. */
function crossword(c: Draw, x: number, y: number) {
  title(c, 'DIRETAS', x, y, 500);
  const [cols, rows] = [9, 9];
  const cell = 500 / cols;
  const rnd = dice(77);
  const ink = ['.SOL', '', '..MAR', '', 'CASA', '', '', 'LUA'];
  for (let r = 0; r < rows; r++)
    for (let k = 0; k < cols; k++) {
      const [px, py] = [x + k * cell, y + 74 + r * cell];
      const ch = ink[r - 1]?.[k - 1];
      const penned = !!ch && ch !== '.';
      const clue = (!r && !(k % 2)) || (!k && !(r % 2)) || (rnd() < 0.13 && !penned);
      if (clue) {
        c.fillStyle = 'rgb(38 112 112 / 0.2)';
        c.fillRect(px, py, cell, cell);
        c.fillStyle = FAINT;
        for (let l = 0; l < 4; l++) c.fillRect(px + 8, py + 11 + l * 10, cell - 18 - rnd() * 14, 4);
      } else if (penned) {
        text(c, ch, px + cell / 2, py + cell * 0.79, 48, PEN, HAND, 'center');
      }
      box(c, px, py, cell, cell, 2.5);
    }
  box(c, x, y + 74, 500, 500, 5);
}

type Spot = [x: number, y: number];

/** Um dos quadros dos sete erros: só o que muda de um para o outro. */
interface Picture {
  chimney: boolean;
  door: number;
  /** Primeiro raio do sol, de oito: começar do segundo apaga um. */
  ray: number;
  crown: Spot[];
  clouds: Spot[];
  birds: Spot[];
  balls: Spot[];
}

/** Dois quadros quase iguais, com sete diferenças de verdade: chaminé, porta, raio de sol, copa, nuvem, pássaro e bola. */
const PICTURES: Picture[] = [
  {
    chimney: true,
    door: 196,
    ray: 0,
    crown: [
      [372, 142],
      [408, 142],
      [390, 120],
    ],
    clouds: [
      [70, 60],
      [330, 40],
    ],
    birds: [
      [60, 130],
      [96, 112],
    ],
    balls: [[60, 222]],
  },
  {
    chimney: false,
    door: 238,
    ray: 1,
    crown: [
      [372, 142],
      [408, 142],
    ],
    clouds: [[70, 60]],
    birds: [[60, 130]],
    balls: [
      [60, 222],
      [440, 224],
    ],
  },
];

function line(c: Draw, ...p: number[]) {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.stroke();
}

function round(c: Draw, x: number, y: number, r: number, from = 0, to = 6.2832) {
  c.beginPath();
  c.arc(x, y, r, from, to);
  c.stroke();
}

function landscape(c: Draw, { chimney, door, ray, crown, clouds, birds, balls }: Picture) {
  line(c, 0, 200, 500, 200);
  line(c, 150, 200, 150, 120, 290, 120, 290, 200);
  line(c, 130, 124, 220, 58, 310, 124);
  line(c, door, 200, door, 152, door + 34, 152, door + 34, 200);
  if (chimney) line(c, 262, 88, 262, 54, 284, 54, 284, 104);
  round(c, 410, 62, 28);
  for (let k = ray; k < 8; k++) {
    const [dx, dy] = [Math.cos(k * 0.785), Math.sin(k * 0.785)];
    line(c, 410 + dx * 36, 62 + dy * 36, 410 + dx * 48, 62 + dy * 48);
  }
  line(c, 390, 200, 390, 150);
  for (const [x, y] of crown) round(c, x, y, 25);
  for (const [x, y] of clouds) {
    round(c, x, y, 17, Math.PI, 0);
    round(c, x + 30, y, 13, Math.PI, 0);
    line(c, x - 17, y, x + 43, y);
  }
  for (const [x, y] of birds) {
    round(c, x - 9, y, 9, Math.PI, 0);
    round(c, x + 9, y, 9, Math.PI, 0);
  }
  for (const [x, y] of balls) round(c, x, y, 9);
}

function spotIt(c: Draw, x: number, y: number) {
  title(c, 'JOGO DOS SETE ERROS', x, y, 500);
  PICTURES.forEach((picture, k) => {
    c.save();
    c.translate(x, y + 74 + k * 262);
    box(c, 0, 0, 500, 248);
    c.strokeStyle = INK;
    c.lineWidth = 4;
    landscape(c, picture);
    c.restore();
  });
}

/** Texto corrido que só se adivinha: linhas de tamanhos variados. */
function column(
  c: Draw,
  head: string,
  x: number,
  y: number,
  w: number,
  lines: number,
  seed: number,
) {
  text(c, head, x, y + 36, 42, SPOT);
  const rnd = dice(seed);
  for (let k = 0; k < lines; k++) {
    text(c, `${k + 1}`, x, y + 84 + k * 38, 28);
    let at = x + 40;
    const end = x + w - rnd() * 120;
    c.fillStyle = FAINT;
    while (at < end) {
      const len = Math.min(end - at, 22 + rnd() * 62);
      c.fillRect(at, y + 68 + k * 38, len, 13);
      at += len + 11;
    }
  }
}

/** Folha com passatempos que faz par com a da grade: a lombada fica à direita. */
export function puzzlePage(gl: THREE.WebGLRenderer): THREE.Texture {
  const scale = 1.1;
  const [canvas, c] = sheet(W * scale, H * scale);
  c.scale(scale, scale);
  c.fillStyle = PAPER;
  c.fillRect(0, 0, W, H);
  // Junto da lombada fica o que mais se vê: em tela estreita a beirada de fora não aparece.
  const [outer, inner] = [50, 610];
  c.fillStyle = INK;
  c.fillRect(50, 112, W - 100, 4);
  text(c, 'LADRILHO', W - 60, 96, 40, INK, undefined, 'right');
  text(c, '42', 50, 98, 56, SPOT);
  wordSearch(c, inner, 150);
  sudoku(c, inner, 790);
  column(c, 'Você sabia?', inner, 1400, 500, 5, 9);
  crossword(c, outer, 150);
  spotIt(c, outer, 790);
  column(c, 'Respostas', outer, 1400, 500, 5, 51);
  fold(c, W, H, true);
  return printed(gl, canvas);
}

/** Folha da grade, em casas: cabeçalho, número e rodapé. O miolo fica em branco, porque a grade é impressa pelo tabuleiro. */
export function gridPage(
  gl: THREE.WebGLRenderer,
  w: number,
  h: number,
  number: number,
  bound: boolean,
): THREE.Texture {
  // Até 2048 de lado, que todo celular aceita.
  const scale = Math.min(1.1, 2048 / (h * 100));
  const [canvas, c] = sheet(w * 100 * scale, h * 100 * scale);
  c.scale(scale, scale);
  const [W, H] = [w * 100, h * 100];
  c.fillStyle = PAPER;
  c.fillRect(0, 0, W, H);
  c.fillStyle = SPOT;
  c.fillRect(65, 45, 300, 92);
  text(c, 'DIRETAS', 85, 118, 80, PAPER);
  text(c, `${number}`, W - 65, 122, 92, SPOT, undefined, 'right');
  c.fillStyle = INK;
  c.fillRect(65, 137, W - 130, 6);
  text(c, 'LADRILHO, PALAVRAS CRUZADAS A MUITAS MÃOS', W / 2, H - 34, 34, INK, undefined, 'center');
  if (bound) fold(c, W, H, false);
  return printed(gl, canvas);
}

/** A folha encurva e escurece perto da lombada. */
function fold(c: Draw, w: number, h: number, right: boolean) {
  const g = c.createLinearGradient(right ? w : 0, 0, right ? w - 130 : 130, 0);
  g.addColorStop(0, 'rgb(50 34 14 / 0.55)');
  g.addColorStop(0.3, 'rgb(50 34 14 / 0.16)');
  g.addColorStop(1, 'rgb(50 34 14 / 0)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

function printed(gl: THREE.WebGLRenderer, canvas: HTMLCanvasElement): THREE.Texture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  return t;
}

export interface Cover {
  back: string;
  ray: string;
  title: string;
  issue: string;
}

/** Capa da revista da casa: o nome é o do próprio jogo. */
export function coverTexture({ back, ray, title: ink, issue }: Cover): THREE.Texture {
  const [canvas, c] = sheet(560, 800);
  c.fillStyle = back;
  c.fillRect(0, 0, 560, 800);
  c.fillStyle = ray;
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * 6.2832;
    c.beginPath();
    c.moveTo(280, 470);
    c.lineTo(280 + Math.cos(a) * 900, 470 + Math.sin(a) * 900);
    c.lineTo(280 + Math.cos(a + 0.175) * 900, 470 + Math.sin(a + 0.175) * 900);
    c.fill();
  }
  c.fillStyle = '#f4efe2';
  c.fillRect(0, 0, 560, 176);
  text(c, 'LADRILHO', 280, 138, 148, ink, undefined, 'center');
  text(c, 'PALAVRAS CRUZADAS A MUITAS MÃOS', 280, 168, 27, '#33302c', undefined, 'center');
  // Peças do jogo empilhadas em cruz.
  const tile = (x: number, y: number, ch: string, color: string, light = '#f6f2e6') => {
    c.fillStyle = 'rgb(0 0 0 / 0.28)';
    c.fillRect(x + 7, y + 9, 88, 88);
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, 88, 88, 12);
    c.fill();
    text(c, ch, x + 44, y + 70, 74, light, '"Young Serif", serif', 'center');
  };
  [...'PISTA'].forEach((ch, k) =>
    tile(48 + k * 94, 420, ch, ['#cf4f26', '#147a80', '#b57a08', '#3a5bc7', '#8b3a6e'][k]),
  );
  [...'LETRA'].forEach((ch, k) => k !== 2 && tile(330, 232 + k * 94, ch, '#f6f2e6', '#1d3f9b'));
  c.fillStyle = '#f4efe2';
  c.beginPath();
  for (let k = 0; k < 32; k++) {
    const r = k % 2 ? 74 : 92;
    c.lineTo(150 + Math.cos((k / 32) * 6.2832) * r, 660 + Math.sin((k / 32) * 6.2832) * r);
  }
  c.fill();
  text(c, '+ DE 100', 150, 656, 42, ink, undefined, 'center');
  text(c, 'JOGOS', 150, 696, 42, ink, undefined, 'center');
  text(c, issue, 526, 770, 36, '#f4efe2', undefined, 'right');
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
