import { gridOf, wordCells, type GridView } from '@ladrilho/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { onFx } from '../game/fx.ts';
import { openWord, select } from '../game/play.ts';
import {
  activeGrid,
  activeWord,
  cellsOf,
  get,
  player,
  set,
  useStore,
  type Cell,
  type Game,
} from '../game/store.ts';
import { emit } from '../game/fx.ts';
import { BoardModel, type BoardSpec } from './BoardModel.ts';
import { Decor } from './Decor.tsx';
import { useLook } from './scenery.ts';
import { clueSpecs, HOME, NAME, Secrets } from './spec.ts';
import { table, type Table } from './table.ts';
import { bakeFormica, bakeLeather, bakeSteel, bakeWood, glyphAtlas } from './textures.ts';
import {
  boardMaterial,
  deck,
  glaze,
  GOLD,
  MARGIN,
  ringGeometry,
  setCover,
  tileMaterial,
  wellMaterial,
  type Cover,
} from './tile.ts';
import { calm, clampView, comfortZoom, keepInView, view } from './view.ts';

function codeBoard(code: string): BoardSpec {
  return {
    key: `code-${code}`,
    w: 4,
    h: 1,
    at: 0,
    cells: Object.fromEntries([...code].map((ch, i) => [i, { ch, color: null }])),
  };
}

function gameBoards(g: Game): BoardSpec[] {
  const { grids, words } = g.puzzle;
  return grids.map(({ w, h, at }, on) => {
    const mine = words.filter((word) => word.on === on);
    const cells: BoardSpec['cells'] = {};
    for (const word of mine) for (const i of wordCells(word, grids)) cells[i] = g.cells[i];
    return { key: `game-${g.id}-${on}`, w, h, at, cells, clues: clueSpecs(mine, grids) };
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

/** Traz de volta para a tela a casa em que se escreve. */
export function refocus() {
  const s = get();
  const word = activeWord(s);
  if (s.sel && word) focus(activeGrid(s), s.sel.cell, cellsOf(word));
}

/** Onde os bichos se reúnem: a beirada de cima da grade `on`. Sem mesa posta não há lugar certo. */
export function perch(on: number): { x: number; z: number; width: number } | null {
  const b = table.current?.boards[on] ?? table.current?.boards[0];
  if (!b) return null;
  return {
    x: b.x,
    z: b.z - b.model.spec.h / 2 - MARGIN - 0.85,
    width: b.model.spec.w + MARGIN * 2,
  };
}

/** Do que o tabuleiro é feito. */
const FINISH = {
  wood: { bake: bakeWood, bumpy: true, roughness: 0.52, metalness: 0 },
  paper: { bake: bakeWood, bumpy: false, roughness: 0.95, metalness: 0 },
  book: { bake: bakeLeather, bumpy: true, roughness: 0.72, metalness: 0 },
  tin: { bake: bakeFormica, bumpy: false, roughness: 0.44, metalness: 0 },
  steel: { bake: bakeSteel, bumpy: false, roughness: 0.5, metalness: 0.35 },
  marquee: { bake: bakeWood, bumpy: false, roughness: 0.68, metalness: 0 },
} satisfies Record<Cover, object>;

/** A cor do realce: a da palavra em revelação ou a de quem está jogando. */
function lightOf({ reveal, me }: Pick<ReturnType<typeof get>, 'reveal' | 'me'>) {
  const now = reveal?.items[reveal.at];
  if (now) return now.opened ? GOLD : glaze(now.color);
  return glaze(player(me)?.color ?? 0);
}

/** A letra da lâmpada não é de ninguém: fica branca mesmo depois da conferência. */
function finishOf(c: Cell, mended: boolean, wrong: number[]) {
  return {
    color: c.hint && !mended ? null : c.color,
    pen: c.locked && (c.hint || c.color === null) ? null : c.pen,
    wrong: !c.locked && c.words.some((w) => wrong.includes(w)),
  };
}

/** O que está posto na mesa: a partida, a sala de espera ou a capa. */
function keyOf(gameId: number, code: string) {
  if (gameId) return `game-${gameId}`;
  return code ? `code-${code}` : 'home';
}

/** A palavra acesa: a que está sendo revelada ou, com a partida correndo, a do cursor. */
function litWord(s: ReturnType<typeof get>, game: Game) {
  const now = s.reveal?.items[s.reveal.at];
  if (now) return game.puzzle.words[now.word];
  return s.reveal || s.phase !== 'playing' ? null : activeWord(s);
}

/** Uma mesa em cena. `born` negativo já estava lá; `gone` zero ainda não saiu. */
interface Slot {
  table: Table;
  born: number;
  gone: number;
}
const LEAVE = 0.7;
const left = ({ gone }: Slot, now: number) => gone > 0 && now - gone >= LEAVE;

/** De quanto fora da cena vem quem entrou em `born`; zero quando já chegou. */
const incoming = (born: number, now: number) => 30 * (1 - Math.min(1, (now - born) / 0.95)) ** 3;

/** Leva a mesa para dentro ou para fora da cena. Devolve se ela ainda está a caminho. */
function travel({ table: t, born, gone }: Slot, now: number): boolean {
  const ahead = born < 0 ? 0 : incoming(born, now);
  const out = gone ? Math.min(1, (now - gone) / LEAVE) : 0;
  if (calm.matches) t.group.visible = !gone;
  else t.group.position.x = ahead - 60 * out * out * out;
  return ahead > 0 || out > 0;
}

/** Anima as grades de uma mesa; a página nova vem de fora. Devolve se algo se mexeu. */
function animate(t: Table, now: number, dt: number): boolean {
  let moving = false;
  for (const { model, x, born } of t.boards) {
    if (born >= 0 && !calm.matches) {
      const ahead = incoming(born, now);
      model.group.position.x = x + ahead;
      if (ahead > 0) moving = true;
    }
    model.update(dt);
    moving ||= model.moving;
  }
  return moving;
}

/** Acompanha o espaço livre da tela. */
function fitZoom() {
  const z = comfortZoom();
  // Uma dica mais comprida muda um pouco o espaço livre; isso não é motivo para mexer no zoom.
  if (Math.abs(z / view.zoom - 1) <= 0.12) return;
  view.zoom = z;
  focus(activeGrid(get()), get().sel?.cell);
}

export function Boards() {
  const gl = useThree((s) => s.gl);
  const mats = useMemo(() => {
    const glyphs = glyphAtlas(gl);
    const well = [new THREE.Color(), new THREE.Color()] as const;
    return {
      tile: tileMaterial(glyphs),
      well: wellMaterial(...well, glyphs),
      board: boardMaterial(),
      colors: well,
    };
  }, [gl]);

  // Trocar de cenário repinta os mesmos materiais: as grades na mesa não são refeitas.
  const look = useLook();
  useLayoutEffect(() => {
    const cover = look.cover ?? 'wood';
    const { bake, bumpy, ...finish } = FINISH[cover];
    const wood = bake(gl, look.board);
    wood.texture.repeat.setScalar(1 / 17);
    setCover(cover);
    Object.assign(mats.board, {
      map: wood.texture,
      bumpMap: bumpy ? wood.texture : null,
      ...finish,
      needsUpdate: true,
    });
    mats.colors.forEach((c, i) => c.copy(look.well[i]));
    return () => wood.dispose();
  }, [gl, mats, look]);

  const code = useStore((s) => s.code);
  const gameId = useStore((s) => s.game?.id ?? 0);
  const key = keyOf(gameId, code);
  const [slots, setSlots] = useState<Slot[]>([]);
  const clock = useRef(0);

  useEffect(() => {
    const { game, code } = get();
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
    setSlots((s) => [
      ...s.map((x) => ({ ...x, gone: x.gone || clock.current || 1e-6 })),
      { table: table.current!, born: first ? -1 : clock.current, gone: 0 },
    ]);
  }, [key, mats, gl]);

  // Página nova na mesma partida: entra ao lado das que já estão na mesa.
  const count = useStore((s) => s.game?.puzzle.grids.length ?? 0);
  useEffect(() => {
    const { game, sel } = get();
    const t = table.current;
    if (!game || !t || t.key !== `game-${game.id}` || t.boards.length >= count) return;
    const places = arrange(game.puzzle.grids);
    gameBoards(game)
      .slice(t.boards.length)
      .forEach((spec) => {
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
      const word = litWord(s, game);
      const solved = new Set(game.puzzle.words.filter((w) => w.answer).map((w) => w.id));
      const mended = new Set(game.puzzle.words.filter((w) => w.opened).flatMap(cellsOf));
      const highlight = {
        id: word?.id ?? null,
        word: new Set(word ? cellsOf(word) : []),
        cursor: word && !now ? s.sel!.cell : null,
        color: lightOf(s),
      };
      for (const { model } of boards) {
        for (const i of model.cells.keys()) {
          const c = game.cells[i];
          model.setLetter(i, c.ch);
          const { color, pen, wrong } = finishOf(c, mended.has(i), game.wrong);
          model.setFinish(i, color, pen, wrong, mended.has(i));
        }
        model.setSolved(solved);
        model.setHighlight(highlight);
      }
    };
    paint();
    const offStore = useStore.subscribe((s, o) => {
      if (
        s.game !== o.game ||
        s.sel !== o.sel ||
        s.phase !== o.phase ||
        s.players !== o.players ||
        s.reveal !== o.reveal
      )
        paint();
    });
    const offFx = onFx((fx) => {
      if (fx.t === 'wake')
        return table.current?.key === 'home' && table.current.boards[0].model.wave(touched);
      table.current?.boards.forEach(({ model }) => model.play(fx));
    });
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
        if (cell !== undefined)
          focus(gridOf(cell, s.game.puzzle.grids), cell, word ? cellsOf(word) : cells);
      }),
    [],
  );

  useFrame((_, raw) => {
    if (!calm.matches) deck.time.value += Math.min(raw, 0.1);
    const dt = Math.min(raw, 0.05);
    clock.current += dt;
    let moving = false;
    for (const slot of slots) {
      if (travel(slot, clock.current)) moving = true;
      if (animate(slot.table, clock.current, dt)) moving = true;
    }
    if (moving) gl.shadowMap.needsUpdate = true;
    const dead = slots.filter((x) => left(x, clock.current));
    if (dead.length) {
      for (const { table: t } of dead) t.boards.forEach((b) => b.model.dispose());
      setSlots((s) => s.filter((x) => !left(x, clock.current)));
    }
    if (gameId && !view.manual) fitZoom();
  });

  return (
    <>
      {slots.map(({ table: t }) => (
        <primitive key={t.key} object={t.group}>
          {/* A tela inicial fica limpa: os objetos são da mesa de quem joga. */}
          {t.key !== 'home' && (
            <Decor
              boards={t.boards.map(({ model, x, z }) => ({
                x,
                z,
                w: model.spec.w,
                h: model.spec.h,
                group: model.group,
              }))}
              playing={t.key.startsWith('game')}
            />
          )}
        </primitive>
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

/** Última peça tocada fora da partida. */
let touched: number | null = null;
/** Contagem do tabuleiro inicial que está na mesa. */
let secrets: { of: BoardModel; count: Secrets } | null = null;

export function tap(x: number, z: number) {
  const { game, phase, keys, sel, reveal } = get();
  const hit = pick(x, z);
  if (!game || phase !== 'playing') return;
  // Tocar na mesa, fora da grade, guarda o teclado da tela.
  if (!hit) {
    if (keys) set({ keys: false });
    return;
  }
  if (hit.clue !== null) return openWord(game.puzzle.words[hit.clue]);
  if (keys === false && !reveal) {
    set({ keys: true });
    // O primeiro toque só chama o teclado; virar a direção fica para o próximo.
    if (sel?.cell === hit.cell) return;
  }
  select(hit.cell!);
}

/** Fora da partida as peças são um brinquedo: cada casa tem uma nota e, na tela inicial, ganha a sua cor. */
export function strum(x: number, z: number, color: number) {
  const hit = pick(x, z);
  const cell = hit?.cell ?? null;
  touched = cell;
  // Dica não muda de cor, mas também responde: casa muda parece defeito.
  if (hit && cell === null) emit({ t: 'nudge', cell: -1 });
  if (cell === null) return;
  const model = table.current!.boards.find((b) => b.model.cells.has(cell))!.model;
  const { w, at, key } = model.spec;
  const p = model.cells.get(cell)!;
  if (key === 'home') model.setFinish(cell, p.color === color ? null : color, null, false);
  emit({ t: 'touch', cell, note: ((cell - at) % w) + Math.floor((cell - at) / w) });
  if (key !== 'home') return;
  if (secrets?.of !== model) secrets = { of: model, count: new Secrets() };
  const found = secrets.count.tap(cell);
  // Quem clica na ordem de leitura passa pelo nome no meio do caminho: a contagem não para por isso.
  if (!found || (found === 'name' && model.busy))
    return secrets.count.last.forEach((i) => model.play({ t: 'nudge', cell: i }));
  if (found === 'all') {
    model.party(cell);
    secrets = null;
  } else model.spell(NAME);
  emit({ t: 'party', big: found === 'all' });
}

/** Aros dos jogadores, com o nome de quem está ali. */
function Rings() {
  const ids = useStore((s) =>
    s.phase === 'playing' && s.game && !s.reveal
      ? s.players
          .filter((p) => p.online)
          .map((p) => p.id)
          .join()
      : '',
  );
  return ids ? ids.split(',').map((id) => <Ring key={id} id={id} />) : null;
}

/** Leva o aro até a casa. Perto, desliza; de uma grade para outra, reaparece lá. */
function glide(mesh: THREE.Mesh, spot: { x: number; z: number }, y: number, dt: number) {
  const { position: at } = mesh;
  if (!mesh.visible || Math.hypot(spot.x - at.x, spot.z - at.z) > 9) at.set(spot.x, y, spot.z);
  const k = calm.matches ? 1 : 1 - Math.exp(-dt * 22);
  at.x += (spot.x - at.x) * k;
  at.z += (spot.z - at.z) * k;
  at.y = y;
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
    return new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.25,
      emissive: c,
      emissiveIntensity: 0.35,
    });
  }, [color]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    if (mine) return;
    const el = document.createElement('div');
    el.className = 'nametag';
    // Sem lugar na grade ainda: visível, ela piscaria no canto da tela.
    el.style.opacity = '0';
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
      glide(mesh, spot, deck.h + (mine ? 0.012 : 0.004), dt);
      mesh.scale.setScalar(mine ? 1 + Math.sin(clock.elapsedTime * 3.2) * 0.008 : 0.97);
    }
    mesh.visible = show;
    if (label.current) {
      label.current.style.opacity = show ? '1' : '0';
      if (show) {
        v.set(mesh.position.x, deck.h + 0.1, mesh.position.z - 0.56).project(camera);
        label.current.style.transform = `translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px) translate(-50%, -100%)`;
      }
    }
  });
  return <mesh ref={ref} geometry={ringGeometry} material={mat} visible={false} />;
}
