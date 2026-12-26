import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generate, sketch, type Entry, type Layout } from '../src/index.ts';

const dir = new URL('../../../apps/server/words/', import.meta.url);
const all: Entry[] = readdirSync(dir).flatMap((f) =>
  readFileSync(new URL(f, dir), 'utf8').split(/\r?\n/).filter((l) => l.includes('|') && !l.startsWith('#')).map((l) => {
    const [answer, clue] = l.split('|');
    return { answer, clue, theme: f.replace('.txt', ''), grid: answer.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase() };
  }),
);

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Confere a grade só pelo desenho e pela lista, sem confiar no motor. */
function audit(g: Layout) {
  const letters = new Map<string, string>();
  const owners = new Map<string, number[]>();
  const clues = new Map<string, string[]>();
  g.words.forEach(({ entry, dir, row, col }, id) => {
    const [dr, dc] = dir === 'D' ? [1, 0] : [0, 1];
    [...entry.grid].forEach((c, k) => {
      const [r, q] = [row + dr * k, col + dc * k];
      expect(r < g.h && q < g.w, `${entry.grid} sai da grade`).toBe(true);
      expect(letters.get(`${r},${q}`) ?? c, `${entry.grid} conflita`).toBe(c);
      letters.set(`${r},${q}`, c);
      owners.set(`${r},${q}`, [...(owners.get(`${r},${q}`) ?? []), id]);
    });
    expect(Math.min(row - dr, col - dc), `${entry.grid} sem casa de dica`).toBeGreaterThanOrEqual(0);
    const at = `${row - dr},${col - dc}`;
    clues.set(at, [...(clues.get(at) ?? []), dir]);
  });
  for (const [at, dirs] of clues) {
    expect(letters.has(at), `dica sobre letra em ${at}`).toBe(false);
    expect(new Set(dirs).size, `duas dicas no mesmo sentido em ${at}`).toBe(dirs.length);
  }
  expect(new Set(g.words.map((p) => p.entry.grid)).size, 'palavra repetida').toBe(g.words.length);

  const known = new Set(g.words.map((p) => `${p.dir} ${p.row},${p.col} ${p.entry.grid}`));
  const rows = sketch(g);
  const cols = rows[0].map((_, c) => rows.map((r) => r[c]));
  for (const [dir, lines] of [['A', rows], ['D', cols]] as const)
    lines.forEach((line, a) => {
      for (const m of line.join('').matchAll(/[A-Z]{2,}/g))
        expect(known, 'sequência sem dica').toContain(`${dir} ${dir === 'A' ? `${a},${m.index}` : `${m.index},${a}`} ${m[0]}`);
    });

  const seen = new Set([0]);
  const todo = [0];
  while (todo.length) {
    const id = todo.pop()!;
    for (const list of owners.values()) if (list.includes(id)) for (const o of list) if (!seen.has(o)) seen.add(o), todo.push(o);
  }
  expect(seen.size, 'grade em pedaços').toBe(g.words.length);
}

const themes = ['mistura', ...new Set(all.map((e) => e.theme).filter((t) => t !== 'curtas'))];
const pick = (theme: string) => {
  const main = all.filter((e) => (theme === 'mistura' ? e.theme !== 'curtas' : e.theme === theme));
  return { main, filler: all.filter((e) => !main.includes(e) && e.grid.length <= 6) };
};

describe('motor de diretas', () => {
  for (const theme of themes)
    for (const [w, h] of [[10, 8], [13, 10], [16, 12]])
      it(`${theme} ${w}x${h}: válida, conectada e densa`, () => {
        for (let seed = 1; seed <= 3; seed++) {
          const g = generate(pick(theme), { w, h, attempts: 6, refine: 60 }, seeded(seed));
          expect(g.w).toBeLessThanOrEqual(w);
          expect(g.h).toBeLessThanOrEqual(h);
          audit(g);
          expect(g.density, `semente ${seed}`).toBeGreaterThan(0.7);
        }
      });

  it('é determinístico para a mesma semente', () => {
    const run = () => sketch(generate(pick('qa'), { w: 12, h: 9, attempts: 4, refine: 30 }, seeded(42)));
    expect(run()).toEqual(run());
  });

  it('o refinamento nunca piora a grade', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const raw = generate(pick('mistura'), { w: 13, h: 10, attempts: 4, refine: 0 }, seeded(seed));
      const fine = generate(pick('mistura'), { w: 13, h: 10, attempts: 4, refine: 120 }, seeded(seed));
      expect(fine.density).toBeGreaterThanOrEqual(raw.density - 0.02);
    }
  });

  it('usa bastante palavra do tema', () => {
    const g = generate(pick('dev'), { w: 16, h: 12 }, seeded(5));
    expect(g.words.filter((p) => p.entry.theme === 'dev').length).toBeGreaterThanOrEqual(8);
  });

  it('avisa quando não há palavras que caibam', () => {
    expect(() => generate({ main: [], filler: [] }, { w: 10, h: 8 })).toThrow();
  });
});
