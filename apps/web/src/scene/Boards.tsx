import { clueCell } from '@ladrilho/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { onFx } from '../game/fx.ts';
import { openWord, select } from '../game/play.ts';
import { activeWord, cellsOf, get, player, useStore, type Game } from '../game/store.ts';
import { emit } from '../game/fx.ts';
import { BoardModel, type BoardSpec, type ClueSpec } from './BoardModel.ts';
import { bakeWood, glyphAtlas } from './textures.ts';
import { BOARD_H, glaze, MARGIN, ringGeometry, tileMaterial, wellMaterial } from './tile.ts';
import { calm, clampView, comfortZoom, view } from './view.ts';

/** Cruzadinha da tela inicial. */
const HOME: BoardSpec = (() => {
  const w = 8;
  const cells: BoardSpec['cells'] = {};
  const put = (word: string, r: number, c: number, down: boolean, color: number | null) =>
    [...word].forEach((ch, k) => {
      const i = (r + (down ? k : 0)) * w + c + (down ? 0 : k);
      cells[i] = { ch, color: cells[i]?.color ?? color };
    });
  put('LADRILHO', 3, 0, false, null);
  put('MESA', 0, 1, true, 0);
  put('AMIGO', 1, 4, true, 1);
  put('VOZ', 2, 7, true, 4);
  return { key: 'home', w, h: 6, cells };
})();

function codeBoard(code: string): BoardSpec {
  return { key: `code-${code}`, w: 4, h: 1, cells: Object.fromEntries([...code].map((ch, i) => [i, { ch, color: null }])) };
}
function gameBoard(g: Game): BoardSpec {
  const clues = new Map<number, ClueSpec>();
  for (const w of g.puzzle.words) {
    const cell = clueCell(w, g.puzzle.w);
    const spec = clues.get(cell) ?? { cell };
    spec[w.dir === 'A' ? 'across' : 'down'] = { id: w.id, text: w.clue };
    clues.set(cell, spec);
  }
  return { key: `game-${g.id}`, w: g.puzzle.w, h: g.puzzle.h, cells: g.cells, clues: [...clues.values()] };
}

export const board: { current: BoardModel | null } = { current: null };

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
  const [slots, setSlots] = useState<{ model: BoardModel; born: number; gone: number }[]>([]);
  const clock = useRef(0);

  useEffect(() => {
    const { game } = get();
    const spec = game ? gameBoard(game) : code ? codeBoard(code) : HOME;
    const model = new BoardModel(spec, gl, mats, clock.current ? 0.55 : 0.25);
    const first = clock.current === 0;
    model.group.position.x = calm.matches || first ? 0 : 30;
    board.current = model;
    Object.assign(view, { hw: spec.w / 2 + MARGIN, hh: spec.h / 2 + MARGIN, cx: 0, cz: 0, zoom: 1, manual: false });
    setSlots((s) => [...s.map((x) => ({ ...x, gone: x.gone || clock.current || 1e-6 })), { model, born: first ? -1 : clock.current, gone: 0 }]);
  }, [key, mats, gl]);

  // Estado -> peças.
  useEffect(() => {
    const paint = () => {
      const s = get();
      const model = board.current;
      if (!model) return;
      if (s.game && model.spec.key === `game-${s.game.id}`) {
        for (const i in s.game.cells) {
          model.setLetter(+i, s.game.cells[i].ch);
          const c = s.game.cells[i];
          model.setFinish(+i, c.color, c.locked && c.color === null ? null : c.pen, !c.locked && c.words.some((w) => s.game!.wrong.includes(w)));
        }
        const now = s.reveal?.items[s.reveal.at];
        const word = now ? s.game.puzzle.words[now.word] : s.reveal || s.phase !== 'playing' ? null : activeWord(s);
        model.setSolved(new Set(s.game.puzzle.words.filter((w) => w.answer).map((w) => w.id)));
        model.setHighlight({
          id: word?.id ?? null,
          word: new Set(word ? cellsOf(word) : []),
          cursor: word && !now ? s.sel!.cell : null,
          color: glaze(now ? now.color : (player(s.me)?.color ?? 0)),
        });
      }
    };
    paint();
    const offStore = useStore.subscribe((s, o) => {
      if (s.game !== o.game || s.sel !== o.sel || s.phase !== o.phase || s.players !== o.players || s.reveal !== o.reveal) paint();
    });
    const offFx = onFx((fx) => board.current?.play(fx));
    return () => (offStore(), offFx());
  }, [slots]);

  // A câmera acompanha o cursor quando o tabuleiro não cabe inteiro.
  useEffect(
    () =>
      useStore.subscribe((s, o) => {
        if (!s.game || (s.sel === o.sel && s.reveal === o.reveal)) return;
        const now = s.reveal?.items[s.reveal.at];
        const cells = now ? cellsOf(s.game.puzzle.words[now.word]) : [];
        const cell = now ? cells[Math.floor(cells.length / 2)] : s.sel?.cell;
        if (cell === undefined) return;
        const { w, h } = s.game.puzzle;
        view.cx = (cell % w) - (w - 1) / 2;
        view.cz = Math.floor(cell / w) - (h - 1) / 2;
        clampView();
      }),
    [],
  );

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    clock.current += dt;
    let moving = false;
    let dead = false;
    for (const { model, born, gone } of slots) {
      const inn = born < 0 ? 1 : Math.min(1, (clock.current - born) / 0.95);
      const out = gone ? Math.min(1, (clock.current - gone) / 0.7) : 0;
      if (calm.matches) model.group.visible = !gone;
      else model.group.position.x = 30 * (1 - inn) ** 3 - 32 * out * out * out;
      if (inn < 1 || out > 0) moving = true;
      if (out >= 1) dead = true;
      model.update(dt);
      moving ||= model.moving;
    }
    if (moving) gl.shadowMap.needsUpdate = true;
    if (dead) {
      slots.filter((x) => x.gone && clock.current - x.gone >= 0.7).forEach((x) => x.model.dispose());
      setSlots((s) => s.filter((x) => !(x.gone && clock.current - x.gone >= 0.7)));
    }
    if (gameId && !view.manual) {
      const z = comfortZoom();
      if (Math.abs(z - view.zoom) > 0.02) {
        view.zoom = z;
        const { sel, game } = get();
        if (sel && game) {
          view.cx = (sel.cell % game.puzzle.w) - (game.puzzle.w - 1) / 2;
          view.cz = Math.floor(sel.cell / game.puzzle.w) - (game.puzzle.h - 1) / 2;
        }
        clampView();
      }
    }
  });

  return (
    <>
      {slots.map(({ model }) => (
        <primitive key={model.spec.key} object={model.group} />
      ))}
      <Rings />
    </>
  );
}

export function tap(x: number, z: number) {
  const model = board.current;
  if (!model) return;
  const { game, phase } = get();
  const clue = game && phase === 'playing' ? model.clueUnder(x, z) : null;
  if (clue !== null) return openWord(game!.puzzle.words[clue]);
  const i = model.at(x, z);
  if (i === null) return;
  if (game && phase === 'playing') select(i);
  else emit({ t: 'nudge', cell: i });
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
    const model = board.current;
    const cell = mine ? s.sel?.cell : s.players.find((p) => p.id === id)?.cursor?.cell;
    const p = cell === undefined ? undefined : model?.cells.get(cell);
    if (!mesh || !model) return;
    const show = !!p && Math.abs(model.group.position.x) < 0.5;
    if (show) {
      const y = BOARD_H + (mine ? 0.012 : 0.004);
      if (!mesh.visible) mesh.position.set(p.x, y, p.z);
      const k = calm.matches ? 1 : 1 - Math.exp(-dt * 22);
      mesh.position.x += (p.x - mesh.position.x) * k;
      mesh.position.z += (p.z - mesh.position.z) * k;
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
