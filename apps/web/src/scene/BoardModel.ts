import { GLAZES } from '@ladrilho/shared';
import * as THREE from 'three';
import type { Fx } from '../game/fx.ts';
import { emit, PARTY, WAVE } from '../game/fx.ts';
import { clueAtlas, HAND } from './textures.ts';
import { BOARD_H, boardGeometry, CLUE_H, clueGeometry, clueMaterial, deck, FLOOR, glaze, TILE_H, tileGeometry, wellGeometry } from './tile.ts';
import { calm } from './view.ts';

export interface BoardCell {
  ch: string;
  color: number | null;
  /** Lápis de quem escreveu; ausente em peça já esmaltada. */
  pen?: number | null;
  locked?: boolean;
}
export interface ClueSpec {
  cell: number;
  right?: { id: number; text: string; bent: boolean };
  down?: { id: number; text: string; bent: boolean };
}
export interface BoardSpec {
  key: string;
  clues?: ClueSpec[];
  w: number;
  h: number;
  /** Número da primeira casa; as casas chegam com a numeração da rodada inteira. */
  at: number;
  cells: Record<number, BoardCell>;
}
export interface Highlight {
  /** Palavra em foco: a dica dela acende. */
  id: number | null;
  word: ReadonlySet<number>;
  cursor: number | null;
  color: THREE.Color;
}

interface Piece {
  i: number;
  k: number;
  x: number;
  z: number;
  yaw: number;
  ch: string;
  color: number | null;
  pen: number | null;
  wrong: boolean;
  mended: boolean;
  shown: boolean;
  /** Relógios das animações: negativo espera, positivo anda, OFF está parado. */
  drop: number;
  dropFrom: number;
  leave: number;
  hop: number;
  shake: number;
  nudge: number;
  /** Nota que soa quando a peça pousa; -1 pousa calada. */
  ring: number;
  /** Cor que a peça ganha quando pular. */
  next?: number | null;
  flood: number;
  glow: number;
  glowT: number;
  lift: number;
  pulse: number;
  pulseColor: THREE.Color;
}

const OFF = Infinity;
const DROP = 0.34;
const LEAVE = 0.16;
const HOP = 0.62;
const SHAKE = 0.55;
const REST = FLOOR + TILE_H / 2;

/** Queda com peso: acelera, bate e dá dois quiques curtos. */
function fall(u: number): number {
  if (u < 0.45) return 1 - (u / 0.45) ** 2;
  if (u < 0.78) return 0.1 * Math.sin(((u - 0.45) / 0.33) * Math.PI);
  return 0.025 * Math.sin(((u - 0.78) / 0.22) * Math.PI);
}

/** A letra apagada continua no lugar até a animação de saída acabar. */
function glyphOf(p: Piece, hand: number, last: number) {
  if (p.ch) return hand + p.ch.charCodeAt(0) - 65;
  return p.shown ? last : -1;
}

/** O que o shader desenha por cima da peça: os veios de ouro ou a marca de erro. */
function flawOf(p: Piece) {
  if (p.mended) return 2;
  return p.wrong ? 1 : 0;
}

export class BoardModel {
  readonly group = new THREE.Group();
  readonly cells = new Map<number, Piece>();
  private readonly pieces: Piece[] = [];
  private readonly tiles: THREE.InstancedMesh;
  private readonly wells: THREE.InstancedMesh;
  private readonly board: THREE.Mesh;
  private readonly face: THREE.InstancedBufferAttribute;
  private readonly glazeAttr: THREE.InstancedBufferAttribute;
  private readonly penAttr: THREE.InstancedBufferAttribute;
  private readonly glowAttr: THREE.InstancedBufferAttribute;
  private readonly wellFace: THREE.InstancedBufferAttribute;
  private readonly wellGlow: THREE.InstancedBufferAttribute;
  private highlight: Highlight = { id: null, word: new Set(), cursor: null, color: new THREE.Color() };
  private readonly m = new THREE.Object3D();
  /** Alguma peça se mexeu neste quadro: a sombra precisa ser refeita. */
  moving = true;

  /** Coluna e linha de uma casa, com o centro da grade na origem. */
  private spot(i: number): [x: number, z: number, step: number] {
    const { w, h, at } = this.spec;
    const c = (i - at) % w;
    const r = Math.floor((i - at) / w);
    return [c - (w - 1) / 2, r - (h - 1) / 2, c + r];
  }

  private clues: {
    list: ClueSpec[];
    mesh: THREE.InstancedMesh;
    mat: THREE.MeshStandardMaterial;
    tex: THREE.Texture;
    across: THREE.InstancedBufferAttribute;
    down: THREE.InstancedBufferAttribute;
    done: THREE.InstancedBufferAttribute;
    heat: { a: number; d: number }[];
  } | null = null;
  /** Dica de cada casa, para o toque e a dica ampliada. */
  readonly clueAt = new Map<number, ClueSpec>();
  private solved: ReadonlySet<number> = new Set();

  constructor(
    readonly spec: BoardSpec,
    gl: THREE.WebGLRenderer,
    mats: { tile: THREE.Material; well: THREE.Material; board: THREE.Material },
    dealFrom = 0.5,
  ) {
    const ids = Object.keys(spec.cells).map(Number);
    const n = ids.length;
    this.board = new THREE.Mesh(boardGeometry(spec.w, spec.h, ids.map((i) => i - spec.at)), mats.board);
    this.board.castShadow = this.board.receiveShadow = true;

    const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    const tg = tileGeometry.clone();
    tg.setAttribute('aFace', (this.face = attr()));
    tg.setAttribute('aGlaze', (this.glazeAttr = attr()));
    tg.setAttribute('aPen', (this.penAttr = attr()));
    tg.setAttribute('aGlow', (this.glowAttr = attr()));
    this.tiles = new THREE.InstancedMesh(tg, mats.tile, n);
    this.tiles.castShadow = this.tiles.receiveShadow = true;
    this.tiles.frustumCulled = false;
    const wg = wellGeometry.clone();
    wg.setAttribute('aFace', (this.wellFace = attr()));
    wg.setAttribute('aGlow', (this.wellGlow = attr()));
    wg.setAttribute('aLetter', this.face);
    wg.setAttribute('aGlaze', this.glazeAttr);
    wg.setAttribute('aPen', this.penAttr);
    this.wells = new THREE.InstancedMesh(wg, mats.well, n);
    this.wells.receiveShadow = true;
    this.wells.frustumCulled = false;

    ids.forEach((i, k) => {
      const c = spec.cells[i];
      const [x, z, step] = this.spot(i);
      const p: Piece = {
        i, k, x, z,
        yaw: (((i * 7919) % 13) / 13 - 0.5) * 0.035,
        ch: c.ch, color: c.color, pen: c.locked === false ? (c.pen ?? null) : null, wrong: false, mended: false, shown: !!c.ch,
        drop: OFF, dropFrom: 1.3, leave: OFF, hop: OFF, shake: OFF, nudge: OFF, ring: -1,
        flood: c.color === null ? 0 : 1, glow: 0, glowT: 0, lift: 0, pulse: OFF, pulseColor: new THREE.Color(),
      };
      if (p.shown && !calm.matches) {
        // Peças que já existem chegam caindo, em diagonal.
        p.drop = -(dealFrom + step * 0.045);
        p.dropFrom = 4;
        p.ring = step;
      }
      this.pieces.push(p);
      this.cells.set(i, p);
      this.m.position.set(p.x, FLOOR, p.z);
      this.m.rotation.set(0, 0, 0);
      this.m.scale.setScalar(1);
      this.m.updateMatrix();
      this.wells.setMatrixAt(k, this.m.matrix);
    });
    this.group.add(this.board, this.wells, this.tiles);
    if (spec.clues?.length) this.layClues(gl, spec.clues);
    this.update(0);
  }

  private layClues(gl: THREE.WebGLRenderer, list: ClueSpec[]) {
    const n = list.length;
    const { tex, cols, rows } = clueAtlas(gl, list.map((c) => ({ right: c.right, down: c.down })));
    const geo = clueGeometry.clone();
    const attr = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size);
    const info = attr(4);
    const across = attr(4);
    const down = attr(4);
    const done = attr(2);
    geo.setAttribute('aClue', info);
    geo.setAttribute('aAcross', across);
    geo.setAttribute('aDown', down);
    geo.setAttribute('aDone', done);
    const mat = clueMaterial(tex, cols, rows);
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    list.forEach((c, k) => {
      this.clueAt.set(c.cell, c);
      info.setXYZW(k, k, c.right && c.down ? 2 : c.down ? 1 : 0, ((c.cell * 7919) % 17) / 17, 0);
      const [x, z] = this.spot(c.cell);
      this.m.position.set(x, BOARD_H + CLUE_H / 2 - 0.045, z);
      this.m.rotation.set(0, 0, 0);
      this.m.scale.setScalar(1);
      this.m.updateMatrix();
      mesh.setMatrixAt(k, this.m.matrix);
    });
    this.group.add(mesh);
    this.clues = { list, mesh, mat, tex, across, down, done, heat: list.map(() => ({ a: 0, d: 0 })) };
  }

  /** Dica sob o ponto: na peça dupla, a metade de cima é a que sai pela direita. */
  clueUnder(x: number, z: number): number | null {
    const { w, h } = this.spec;
    const c = Math.round(x + (w - 1) / 2);
    const r = Math.round(z + (h - 1) / 2);
    const spec = c >= 0 && c < w ? this.clueAt.get(this.spec.at + r * w + c) : undefined;
    if (!spec) return null;
    const lower = z + (h - 1) / 2 - r > 0;
    return (spec.right && spec.down ? (lower ? spec.down : spec.right) : (spec.right ?? spec.down))!.id;
  }

  setSolved(ids: ReadonlySet<number>) {
    this.solved = ids;
  }

  private warmClues(ease: number) {
    const c = this.clues;
    if (!c) return;
    const { color, id } = this.highlight;
    c.list.forEach((spec, k) => {
      const heat = c.heat[k];
      heat.a += ((spec.right?.id === id ? 1 : 0) - heat.a) * ease;
      heat.d += ((spec.down?.id === id ? 1 : 0) - heat.d) * ease;
      c.across.setXYZW(k, color.r, color.g, color.b, heat.a);
      c.down.setXYZW(k, color.r, color.g, color.b, heat.d);
      c.done.setXY(k, spec.right && this.solved.has(spec.right.id) ? 1 : 0, spec.down && this.solved.has(spec.down.id) ? 1 : 0);
    });
    c.across.needsUpdate = c.down.needsUpdate = c.done.needsUpdate = true;
  }

  at(x: number, z: number): number | null {
    const { w, h } = this.spec;
    const c = Math.round(x + (w - 1) / 2);
    const r = Math.round(z + (h - 1) / 2);
    const i = this.spec.at + r * w + c;
    return c >= 0 && c < w && r >= 0 && r < h && this.cells.has(i) ? i : null;
  }

  setLetter(i: number, ch: string) {
    const p = this.cells.get(i);
    if (!p || p.ch === ch) return;
    if (ch) {
      p.leave = OFF;
      p.drop = 0;
      p.dropFrom = p.shown ? 0.55 : 1.25;
      p.shown = true;
      p.ch = ch;
      p.ring = -1;
    } else {
      p.ch = '';
      p.leave = 0;
    }
  }

  /** Esmalte (confirmada), lápis (palpite) ou nenhum dos dois (revelada). `mended`: os veios de ouro da palavra aberta. */
  setFinish(i: number, color: number | null, pen: number | null, wrong: boolean, mended = false) {
    const p = this.cells.get(i);
    if (!p) return;
    p.color = color;
    if (p.ch || pen !== null) p.pen = pen;
    p.wrong = wrong;
    p.mended = mended;
  }

  setHighlight(h: Highlight) {
    this.highlight = h;
    for (const p of this.pieces) p.glowT = p.i === h.cursor ? 1 : h.word.has(p.i) ? 0.62 : 0;
  }

  play(fx: Fx) {
    const each = (cells: number[], f: (p: Piece, k: number) => void) =>
      cells.forEach((i, k) => {
        const p = this.cells.get(i);
        if (p) f(p, k);
      });
    switch (fx.t) {
      case 'solve':
        return each(fx.cells, (p, k) => (p.hop = calm.matches ? 0 : -(0.12 + k * WAVE)));
      case 'wrong':
        return each(fx.cells, (p) => (p.shake = 0));
      case 'help':
        return each(fx.cells, (p, k) => {
          p.pulse = -k * 0.05;
          p.pulseColor.copy(glaze(fx.color));
        });
      case 'nudge':
      case 'touch':
        return each([fx.cell], (p) => (p.nudge = 0));
      case 'page':
      case 'finish':
        // Onda que nasce no centro do mosaico.
        for (const p of this.pieces) if (!calm.matches) p.hop = -((fx.t === 'page' ? 0.1 : 1.1) + Math.hypot(p.x, p.z) * 0.1);
    }
  }

  /** Todas as peças pulam em onda, a partir de uma casa ou do canto de cima. */
  wave(from: number | null, paint?: (p: { i: number; x: number; z: number }) => number | null, quiet = false) {
    const o = (from !== null && this.cells.get(from)) || { x: -(this.spec.w - 1) / 2, z: -(this.spec.h - 1) / 2 };
    for (const p of this.pieces) {
      if (paint) p.next = paint(p);
      const far = Math.hypot(p.x - o.x, p.z - o.z);
      p.hop = calm.matches ? 0 : -(0.1 + far * 0.075);
      p.ring = quiet || calm.matches ? -1 : Math.round(far);
    }
  }

  private acts: { wait: number; run: () => void }[] = [];
  /** Há uma festa em andamento. */
  get busy() {
    return this.acts.length > 0;
  }

  /** O nome do jogo salta letra por letra e recupera as cores. */
  spell(cells: number[]) {
    cells.forEach((i, k) => {
      const p = this.cells.get(i)!;
      p.next = this.spec.cells[i].color;
      p.ring = -1;
      p.hop = calm.matches ? 0 : -(0.3 + k * 0.11);
    });
    this.acts = [{ wait: 1.8, run: () => {} }];
  }

  /** Todas as cores da mesa correm o tabuleiro em ondas; no fim ele volta a ser a capa. */
  party(from: number) {
    const mid = this.spec.at + Math.floor(this.spec.h / 2) * this.spec.w + Math.floor(this.spec.w / 2);
    const hue = (n: number) => ((Math.round(n) % GLAZES.length) + GLAZES.length) % GLAZES.length;
    this.acts = [
      { wait: 0.35, run: () => this.wave(from, (p) => hue(p.x + p.z), true) },
      { wait: 2.2, run: () => this.wave(null, (p) => hue(p.x - p.z + 3), true) },
      { wait: 4.1, run: () => this.wave(mid, (p) => hue(Math.hypot(p.x, p.z) * 1.4), true) },
      { wait: 5.9, run: () => this.wave(from, (p) => hue(p.x * 2 + p.z * 3), true) },
      { wait: PARTY - 0.4, run: () => this.wave(null, (p) => this.spec.cells[p.i].color) },
    ];
  }

  update(dt: number) {
    for (const a of this.acts) if ((a.wait -= dt) <= 0) a.run();
    this.acts = this.acts.filter((a) => a.wait > 0);
    let moving = false;
    const landed = new Map<number, number>();
    const land = (p: Piece) => {
      if (p.ring >= 0) landed.set(p.ring, (landed.get(p.ring) ?? 0) + 1);
      p.ring = -1;
    };
    // Na revista a folha é rasa e as dicas descem até ela.
    this.board.scale.y = deck.h / BOARD_H;
    this.board.castShadow = this.tiles.visible = !deck.paper.value;
    if (this.clues) this.clues.mesh.position.y = deck.paper.value ? deck.h - BOARD_H - 0.042 : 0;
    const { m } = this;
    const ease = 1 - Math.exp(-dt * 16);
    for (const p of this.pieces) {
      let y = REST;
      let x = p.x;
      let rx = 0;
      let rz = 0;
      let s = p.shown ? 1 : 0;
      /** No papel: quanto da letra já foi escrito e quanto ela salta. */
      let drawn = s;
      let pop = 0;
      const tick = (t: number, len: number) => (t >= len ? OFF : t + dt);

      if (p.drop !== OFF) {
        moving = true;
        drawn = Math.max(0, p.drop / DROP);
        if (p.drop < 0) s = 0;
        else {
          const u = Math.min(1, p.drop / DROP);
          const tilt = 1 - Math.min(1, u * 1.6);
          y += fall(u) * p.dropFrom;
          rz = tilt * 0.22 * (p.i % 2 ? 1 : -1);
          rx = tilt * 0.16;
          if (u >= 0.45) land(p);
        }
        p.drop = tick(p.drop, DROP);
      }
      if (p.leave !== OFF) {
        moving = true;
        const u = Math.min(1, p.leave / LEAVE);
        y += u * 0.7;
        s = 1 - u * u;
        drawn = 1 - u;
        p.leave = tick(p.leave, LEAVE);
        if (p.leave === OFF) p.shown = false;
      }
      const waiting = p.hop < 0;
      if (p.hop !== OFF) {
        moving = true;
        if (!waiting && !calm.matches) {
          const u = Math.min(1, p.hop / HOP);
          y += Math.sin(Math.PI * u) * 1.05;
          pop = Math.sin(Math.PI * u) * 0.3;
          rx = -(u * u * (3 - 2 * u)) * Math.PI * 2;
        }
        p.hop = tick(p.hop, HOP);
        if (p.hop === OFF) land(p);
      }
      if (!waiting && p.next !== undefined) {
        p.color = p.next;
        p.flood = 0;
        p.next = undefined;
      }
      // O esmalte só corre quando a peça já está no ar.
      if (p.color === null) p.flood = 0;
      else if (!waiting) p.flood = Math.min(1, p.flood + dt / 0.45);
      if (p.shake !== OFF) {
        moving = true;
        const u = p.shake / SHAKE;
        if (!calm.matches) {
          x += Math.sin(u * 26) * 0.06 * (1 - u);
          y += Math.sin(u * Math.PI) * 0.22;
          rz += Math.sin(u * Math.PI * 3) * 0.16 * (1 - u);
          pop = Math.sin(u * Math.PI * 4) * 0.16 * (1 - u);
        }
        p.shake = tick(p.shake, SHAKE);
      }
      if (p.nudge !== OFF) {
        moving = true;
        y += Math.sin((p.nudge / 0.2) * Math.PI) * 0.09;
        p.nudge = tick(p.nudge, 0.2);
      }

      const before = p.glow;
      p.glow += (p.glowT - p.glow) * ease;
      if (Math.abs(p.glow - p.glowT) < 0.002) p.glow = p.glowT;
      if (before !== p.glow) moving = true;
      y += p.glow * 0.075;

      let pulse = 0;
      if (p.pulse !== OFF) {
        p.pulse = tick(p.pulse, 2.4);
        if (p.pulse > 0 && p.pulse !== OFF) pulse = Math.sin((p.pulse / 2.4) * Math.PI * 3) ** 2 * 0.85;
      }

      m.position.set(x, y, p.z);
      m.rotation.set(rx, p.yaw, rz);
      m.scale.setScalar(Math.max(s, 1e-4));
      m.updateMatrix();
      this.tiles.setMatrixAt(p.k, m.matrix);

      // A letra manuscrita vira letra pintada quando o esmalte passa por ela.
      const hand = deck.paper.value || (p.pen !== null && p.flood < 0.5) ? HAND : 0;
      this.face.setXYZW(p.k, glyphOf(p, hand, this.face.getX(p.k)), Math.min(1, drawn), flawOf(p), pop);
      const pen = p.pen === null ? null : glaze(p.pen);
      this.penAttr.setXYZW(p.k, pen?.r ?? 0, pen?.g ?? 0, pen?.b ?? 0, pen ? 1 : 0);
      const g = p.color === null ? null : glaze(p.color);
      this.glazeAttr.setXYZW(p.k, g?.r ?? 0, g?.g ?? 0, g?.b ?? 0, p.flood);
      const hot = pulse > 0 ? p.pulseColor : this.highlight.color;
      this.glowAttr.setXYZW(p.k, hot.r, hot.g, hot.b, Math.max(pulse, p.glow));
      this.wellFace.setXYZW(p.k, 0, 0, Math.min(1, p.glow * 1.5), 0);
      const isCursor = p.i === this.highlight.cursor;
      this.wellGlow.setXYZW(p.k, hot.r, hot.g, hot.b, Math.max(pulse, isCursor ? p.glow * 0.42 : 0));
    }
    this.moving = moving;
    for (const [note, count] of landed) emit({ t: 'land', count, note });
    this.warmClues(ease);
    this.tiles.instanceMatrix.needsUpdate = true;
    for (const a of [this.face, this.penAttr, this.glazeAttr, this.glowAttr, this.wellFace, this.wellGlow]) a.needsUpdate = true;
  }

  height(i: number): number {
    return deck.h + (this.cells.get(i)?.glow ?? 0) * 0.02;
  }

  dispose() {
    if (this.clues) {
      this.clues.mesh.geometry.dispose();
      this.clues.mesh.dispose();
      this.clues.mat.dispose();
      this.clues.tex.dispose();
    }
    this.board.geometry.dispose();
    this.tiles.geometry.dispose();
    this.wells.geometry.dispose();
    this.tiles.dispose();
    this.wells.dispose();
  }
}
