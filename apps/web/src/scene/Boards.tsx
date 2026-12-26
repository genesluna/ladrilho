import { clueBends, clueCell, gridOf, wordCells, type GridView } from '@ladrilho/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { onFx } from '../game/fx.ts';
import { openWord, select } from '../game/play.ts';
import { activeGrid, activeWord, cellsOf, get, player, useStore, type Game } from '../game/store.ts';
import { emit } from '../game/fx.ts';
import { BoardModel, type BoardSpec, type ClueSpec } from './BoardModel.ts';
import { bakeWood, glyphAtlas } from './textures.ts';
import { BOARD_H, glaze, MARGIN, ringGeometry, tileMaterial, wellMaterial } from './tile.ts';
import { calm, clampView, comfortZoom, keepInView, view } from './view.ts';

/** Uma direta de verdade na tela inicial: retângulo cheio, como nas revistas. Cores por palavra. */
const HOME: BoardSpec = (() => {
  const rows = ['#C#C#S#C#', 'CASA#ATOL', '#SALA#ARE', 'SOL#LER#T', '##SAI#DAR', 'AMAR#MESA'];
  const w = 9;
  const cells: BoardSpec['cells'] = {};
  rows.forEach((row, r) => [...row].forEach((ch, c) => ch !== '#' && (cells[r * w + c] = { ch, color: null })));
  const paint = (r: number, c: number, len: number, down: boolean, color: number) => {
    for (let k = 0; k < len; k++) cells[(r + (down ? k : 0)) * w + c + (down ? 0 : k)].color = color;
  };
  paint(2, 1, 4, false, 4);
  paint(3, 0, 3, false, 2);
  paint(1, 6, 5, true, 1);
  paint(5, 5, 4, false, 0);
  let id = 0;
  const clue = (r: number, c: number, right: string | null, down: string | null, bent = false): ClueSpec => ({
    cell: r * w + c,
    ...(right && { right: { id: id++, text: right, bent: bent && c > 0 } }),
    ...(down && { down: { id: id++, text: down, bent: bent && c === 0 } }),
  });
  return {
    key: 'home', w, h: rows.length, at: 0, cells,
    clues: [
      clue(0, 0, 'Sherlock resolve, amante tem', 'Uma para cada letra', true),
      clue(0, 2, 'Pinta o muro e marca o campo', 'Dança cubana que tempera', true),
      clue(0, 4, 'Parceiro de Rodrix e Guarabyra', null, true),
      clue(0, 6, 'Questão de comprimento de onda', 'Hora boa para jogar', true),
      clue(0, 8, null, 'Uma por casa'),
      clue(1, 4, 'Anel de coral no oceano', 'Boxeador que flutuava como borboleta'),
      clue(2, 0, 'Onde a mesa espera', 'Entra pela janela', true),
      clue(2, 5, 'Cem metros quadrados', null),
      clue(3, 3, 'O que se faz com a dica', 'O da graça é de quem aparece'),
      clue(3, 7, null, 'Carta mais alta, ou craque'),
      clue(4, 0, null, 'Verbo intransitivo de Mário de Andrade', true),
      clue(4, 1, 'Deixa o palco', null),
      clue(4, 5, 'Verbo do generoso', null),
      clue(5, 4, 'Reúne amigos em volta', null),
    ],
  };
})();

function codeBoard(code: string): BoardSpec {
  return { key: `code-${code}`, w: 4, h: 1, at: 0, cells: Object.fromEntries([...code].map((ch, i) => [i, { ch, color: null }])) };
}

function gameBoards(g: Game): BoardSpec[] {
  const { grids, words } = g.puzzle;
  return grids.map(({ w, h, at }, on) => {
    const clues = new Map<number, ClueSpec>();
    const cells: BoardSpec['cells'] = {};
    for (const word of words) {
      if (word.on !== on) continue;
      const cell = clueCell(word, grids);
      const spec = clues.get(cell) ?? { cell };
      const bent = clueBends(word);
      spec[(word.dir === 'A') !== bent ? 'right' : 'down'] = { id: word.id, text: word.clue, bent };
      clues.set(cell, spec);
      for (const i of wordCells(word, grids)) cells[i] = g.cells[i];
    }
    return { key: `game-${g.id}-${on}`, w, h, at, cells, clues: [...clues.values()] };
  });
}

/** Vão entre páginas vizinhas e entre as duas grades de uma página dividida, onde ficam os bichos. */
const GUTTER = 1.5;
const SPLIT = 2;

/** Arruma as páginas lado a lado na mesa, alinhadas por cima; devolve o centro de cada grade. */
function arrange(grids: Pick<GridView, 'w' | 'h' | 'page'>[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  let left = 0;
  for (let page = 0; ; page++) {
    const mine = grids.map((g, on) => ({ g, on })).filter(({ g }) => g.page === page);
    if (!mine.length) break;
    const width = Math.max(...mine.map(({ g }) => g.w)) + MARGIN * 2;
    let top = 0;
    for (const { g, on } of mine) {
      const height = g.h + MARGIN * 2;
      out[on] = { x: left + width / 2, z: top + height / 2 };
      top += height + SPLIT;
    }
    left += width + GUTTER;
  }
  const first = out[0];
  return out.map((p) => ({ x: p.x - first.x, z: p.z - first.z }));
}

interface Table {
  key: string;
  group: THREE.Group;
  /** `born`: quando a grade entrou sozinha, com a mesa já posta; -1 se veio com a mesa. */
  boards: { model: BoardModel; x: number; z: number; born: number }[];
}
export const table: { current: Table | null } = { current: null };

/** Centro, na mesa, de uma casa da rodada. */
export function cellSpot(cell: number): { x: number; z: number } | null {
  for (const { model, x, z } of table.current?.boards ?? []) {
    const p = model.cells.get(cell);
    if (p) return { x: x + p.x, z: z + p.z };
  }
  return null;
}

/** Aponta a câmera para uma grade e, dentro dela, para uma casa e a palavra em volta. */
function focus(on: number, cell?: number, word: number[] = []) {
  const b = table.current?.boards[on];
  if (!b) return;
  const { w, h } = b.model.spec;
  const arrived = view.ox !== b.x || view.oz !== b.z;
  Object.assign(view, { ox: b.x, oz: b.z, hw: w / 2 + MARGIN, hh: h / 2 + MARGIN });
  const p = cell === undefined ? undefined : b.model.cells.get(cell);
  if (p && arrived) Object.assign(view, { cx: p.x, cz: p.z });
  // A casa por último: se a palavra não couber inteira, é ela que tem de aparecer.
  for (const i of [word.at(-1), word[0], cell]) {
    const q = i === undefined ? undefined : b.model.cells.get(i);
    if (q) keepInView(q.x, q.z);
  }
  clampView();
}

/** Onde os bichos se reúnem: a beirada de cima da grade `on`. */
export function perch(on: number): { x: number; z: number; width: number } {
  const b = table.current?.boards[on] ?? table.current?.boards[0];
  if (!b) return { x: 0, z: -4, width: 8 };
  return { x: b.x, z: b.z - b.model.spec.h / 2 - MARGIN - 0.85, width: b.model.spec.w + MARGIN * 2 };
}

export function Boards() {
  const gl = useThree((s) => s.gl);
  const mats = useMemo(() => {
    const glyphs = glyphAtlas(gl);
    const wood = bakeWood(gl, { size: 2048, planks: 1, dark: '#2f1a0f', mid: '#643b20', light: '#8d5a33', seam: 0 });
    wood.repeat.setScalar(1 / 17);
    return {
      tile: tileMaterial(glyphs),
      well: wellMaterial(),
      board: new THREE.MeshStandardMaterial({ map: wood, bumpMap: wood, bumpScale: 0.6, roughness: 0.52 }),
    };
  }, [gl]);

  const code = useStore((s) => s.code);
  const gameId = useStore((s) => s.game?.id ?? 0);
  const key = gameId ? `game-${gameId}` : code ? `code-${code}` : 'home';
  const [slots, setSlots] = useState<{ table: Table; born: number; gone: number }[]>([]);
  const clock = useRef(0);

  useEffect(() => {
    const { game } = get();
    const first = clock.current === 0;
    const specs = game ? gameBoards(game) : [code ? codeBoard(code) : HOME];
    const places = game ? arrange(game.puzzle.grids) : [{ x: 0, z: 0 }];
    const group = new THREE.Group();
    const boards = specs.map((spec, on) => {
      const model = new BoardModel(spec, gl, mats, first ? 0.25 : 0.55);
      model.group.position.set(places[on].x, 0, places[on].z);
      group.add(model.group);
      return { model, ...places[on], born: -1 };
    });
    group.position.x = calm.matches || first ? 0 : 30;
    table.current = { key, group, boards };
    Object.assign(view, { cx: 0, cz: 0, zoom: 1, manual: false });
    focus(game ? activeGrid(get()) : 0);
    setSlots((s) => [...s.map((x) => ({ ...x, gone: x.gone || clock.current || 1e-6 })), { table: table.current!, born: first ? -1 : clock.current, gone: 0 }]);
  }, [key, mats, gl]);

  // Página nova na mesma partida: entra ao lado das que já estão na mesa.
  const count = useStore((s) => s.game?.puzzle.grids.length ?? 0);
  useEffect(() => {
    const { game, sel } = get();
    const t = table.current;
    if (!game || !t || t.key !== `game-${game.id}` || t.boards.length >= count) return;
    const places = arrange(game.puzzle.grids);
    gameBoards(game).slice(t.boards.length).forEach((spec) => {
      const place = places[t.boards.length];
      const model = new BoardModel(spec, gl, mats, 0.55);
      model.group.position.set(place.x + (calm.matches ? 0 : 30), 0, place.z);
      t.group.add(model.group);
      t.boards.push({ model, ...place, born: clock.current });
    });
    Object.assign(view, { zoom: 1, manual: false });
    focus(activeGrid(get()), sel?.cell);
    setSlots((s) => [...s]);
  }, [count, key, mats, gl]);

  // Estado -> peças.
  useEffect(() => {
    const paint = () => {
      const s = get();
      const { game } = s;
      const boards = table.current?.boards;
      if (!boards || !game || table.current!.key !== `game-${game.id}`) return;
      const now = s.reveal?.items[s.reveal.at];
      const word = now ? game.puzzle.words[now.word] : s.reveal || s.phase !== 'playing' ? null : activeWord(s);
      const solved = new Set(game.puzzle.words.filter((w) => w.answer).map((w) => w.id));
      const highlight = {
        id: word?.id ?? null,
        word: new Set(word ? cellsOf(word) : []),
        cursor: word && !now ? s.sel!.cell : null,
        color: glaze(now ? now.color : (player(s.me)?.color ?? 0)),
      };
      for (const { model } of boards) {
        for (const i of model.cells.keys()) {
          const c = game.cells[i];
          model.setLetter(i, c.ch);
          model.setFinish(i, c.color, c.locked && c.color === null ? null : c.pen, !c.locked && c.words.some((w) => game.wrong.includes(w)));
        }
        model.setSolved(solved);
        model.setHighlight(highlight);
      }
    };
    paint();
    const offStore = useStore.subscribe((s, o) => {
      if (s.game !== o.game || s.sel !== o.sel || s.phase !== o.phase || s.players !== o.players || s.reveal !== o.reveal) paint();
    });
    const offFx = onFx((fx) => table.current?.boards.forEach(({ model }) => model.play(fx)));
    return () => (offStore(), offFx());
  }, [slots]);

  // A câmera acompanha o cursor entre as páginas e quando a grade não cabe inteira.
  useEffect(
    () =>
      useStore.subscribe((s, o) => {
        if (!s.game || (s.sel === o.sel && s.reveal === o.reveal)) return;
        const now = s.reveal?.items[s.reveal.at];
        // Na varredura a câmera só vai atrás dos erros, senão sacudiria a tela.
        if (now?.ok && s.reveal!.quick) return;
        const cells = now ? cellsOf(s.game.puzzle.words[now.word]) : [];
        const cell = now ? cells[Math.floor(cells.length / 2)] : s.sel?.cell;
        const word = now ? null : activeWord(s);
        if (cell !== undefined) focus(gridOf(cell, s.game.puzzle.grids), cell, word ? cellsOf(word) : cells);
      }),
    [],
  );

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    clock.current += dt;
    let moving = false;
    let dead = false;
    for (const { table: t, born, gone } of slots) {
      const inn = born < 0 ? 1 : Math.min(1, (clock.current - born) / 0.95);
      const out = gone ? Math.min(1, (clock.current - gone) / 0.7) : 0;
      if (calm.matches) t.group.visible = !gone;
      else t.group.position.x = 30 * (1 - inn) ** 3 - 60 * out * out * out;
      if (inn < 1 || out > 0) moving = true;
      if (out >= 1) dead = true;
      for (const { model, x, born: came } of t.boards) {
        if (came >= 0 && !calm.matches) {
          const u = Math.min(1, (clock.current - came) / 0.95);
          model.group.position.x = x + 30 * (1 - u) ** 3;
          if (u < 1) moving = true;
        }
        model.update(dt);
        moving ||= model.moving;
      }
    }
    if (moving) gl.shadowMap.needsUpdate = true;
    if (dead) {
      slots.filter((x) => x.gone && clock.current - x.gone >= 0.7).forEach((x) => x.table.boards.forEach((b) => b.model.dispose()));
      setSlots((s) => s.filter((x) => !(x.gone && clock.current - x.gone >= 0.7)));
    }
    if (gameId && !view.manual) {
      const z = comfortZoom();
      // Uma dica mais comprida muda um pouco o espaço livre; isso não é motivo para mexer no zoom.
      if (Math.abs(z / view.zoom - 1) > 0.12) {
        view.zoom = z;
        focus(activeGrid(get()), get().sel?.cell);
      }
    }
  });

  return (
    <>
      {slots.map(({ table: t }) => (
        <primitive key={t.key} object={t.group} />
      ))}
      <Rings />
    </>
  );
}

/** O que há sob um ponto da mesa: uma dica, uma casa ou nada. */
export function pick(x: number, z: number): { clue: number | null; cell: number | null } | null {
  const t = table.current;
  for (const b of t?.boards ?? []) {
    const [lx, lz] = [x - t!.group.position.x - b.x, z - b.z];
    const clue = b.model.clueUnder(lx, lz);
    const cell = clue === null ? b.model.at(lx, lz) : null;
    if (clue !== null || cell !== null) return { clue, cell };
  }
  return null;
}

export function tap(x: number, z: number) {
  const { game, phase } = get();
  const hit = pick(x, z);
  if (!hit) return;
  if (!game || phase !== 'playing') {
    if (hit.cell !== null) emit({ t: 'nudge', cell: hit.cell });
  } else if (hit.clue !== null) openWord(game.puzzle.words[hit.clue]);
  else select(hit.cell!);
}

/** Aros dos jogadores, com o nome de quem está ali. */
function Rings() {
  const ids = useStore((s) => (s.phase === 'playing' && s.game && !s.reveal ? s.players.filter((p) => p.online).map((p) => p.id).join() : ''));
  return ids ? ids.split(',').map((id) => <Ring key={id} id={id} />) : null;
}

function Ring({ id }: { id: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const label = useRef<HTMLDivElement>(null);
  const [color, name, mine] = [
    useStore((s) => s.players.find((p) => p.id === id)?.color ?? 0),
    useStore((s) => s.players.find((p) => p.id === id)?.name ?? ''),
    useStore((s) => s.me === id),
  ];
  const mat = useMemo(() => {
    const c = glaze(color);
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.25, emissive: c, emissiveIntensity: 0.35 });
  }, [color]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    if (mine) return;
    const el = document.createElement('div');
    el.className = 'nametag';
    el.style.setProperty('--glaze', `var(--glaze-${color})`);
    el.textContent = name;
    document.getElementById('labels')?.append(el);
    label.current = el;
    return () => el.remove();
  }, [mine, name, color]);

  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size, clock }, dt) => {
    const mesh = ref.current;
    const s = get();
    const cell = mine ? s.sel?.cell : s.players.find((p) => p.id === id)?.cursor?.cell;
    const spot = cell === undefined ? null : cellSpot(cell);
    if (!mesh) return;
    const show = !!spot && Math.abs(table.current!.group.position.x) < 0.5;
    if (show) {
      const y = BOARD_H + (mine ? 0.012 : 0.004);
      // Perto, desliza; de uma grade para outra, reaparece lá.
      if (!mesh.visible || Math.hypot(spot.x - mesh.position.x, spot.z - mesh.position.z) > 9) mesh.position.set(spot.x, y, spot.z);
      const k = calm.matches ? 1 : 1 - Math.exp(-dt * 22);
      mesh.position.x += (spot.x - mesh.position.x) * k;
      mesh.position.z += (spot.z - mesh.position.z) * k;
      mesh.position.y = y;
      mesh.scale.setScalar(mine ? 1 + Math.sin(clock.elapsedTime * 3.2) * 0.008 : 0.97);
    }
    mesh.visible = show;
    if (label.current) {
      label.current.style.opacity = show ? '1' : '0';
      if (show) {
        v.set(mesh.position.x, BOARD_H + 0.1, mesh.position.z - 0.56).project(camera);
        label.current.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -100%)`;
      }
    }
  });
  return <mesh ref={ref} geometry={ringGeometry} material={mat} visible={false} />;
}
