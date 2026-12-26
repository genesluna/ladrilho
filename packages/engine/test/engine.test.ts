import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clueSpot, generate, generateSoftly, sketch, type Entry, type Layout } from '../src/index.ts';

const dir = new URL('../../../apps/server/words/', import.meta.url);
const all: Entry[] = readdirSync(dir).filter((f) => f.endsWith('.txt')).flatMap((f) =>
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
  const exits = new Map<string, string[]>();
  g.words.forEach((p, id) => {
    const { entry, dir, row, col } = p;
    const [dr, dc] = dir === 'D' ? [1, 0] : [0, 1];
    [...entry.grid].forEach((c, k) => {
      const [r, q] = [row + dr * k, col + dc * k];
      expect(r < g.h && q < g.w, `${entry.grid} sai da grade`).toBe(true);
      expect(letters.get(`${r},${q}`) ?? c, `${entry.grid} conflita`).toBe(c);
      letters.set(`${r},${q}`, c);
      owners.set(`${r},${q}`, [...(owners.get(`${r},${q}`) ?? []), id]);
    });
    const clue = clueSpot(p);
    expect(Math.min(clue.row, clue.col), `${entry.grid} sem casa de dica`).toBeGreaterThanOrEqual(0);
    const at = `${clue.row},${clue.col}`;
    exits.set(at, [...(exits.get(at) ?? []), clue.row === row ? 'direita' : 'baixo']);
  });
  for (const [at, list] of exits) {
    expect(letters.has(at), `dica sobre letra em ${at}`).toBe(false);
    expect(new Set(list).size, `duas dicas na mesma saída em ${at}`).toBe(list.length);
  }
  expect(letters.size + exits.size, 'há casa que não é letra nem dica').toBe(g.w * g.h);
  expect(new Set(g.words.map((p) => p.entry.grid)).size, 'palavra repetida').toBe(g.words.length);

  const known = new Set(g.words.map((p) => `${p.dir} ${p.row},${p.col} ${p.entry.grid}`));
  const rows = sketch(g);
  const cols = rows[0].map((_, c) => rows.map((r) => r[c]));
  // Na borda a dica dobra a esquina: duas letras seguidas deixariam uma sem dica, e duas dicas fogem do desenho de revista.
  for (const [name, line] of [['linha', rows[0]], ['coluna', cols[0]]] as const)
    expect(line.map((x) => (x === '#' ? '#' : 'L')).join(''), `primeira ${name} sem alternar dica e letra`).toMatch(/^#(L#)*L?$/);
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
  return { main, filler: all.filter((e) => !main.includes(e)) };
};
const own = (g: Layout, theme: string) => g.words.filter((p) => p.entry.theme === theme).length / g.words.length;

describe('motor de diretas', () => {
  for (const theme of themes)
    for (const [w, h] of [[11, 15], [11, 7]])
      it(`${theme} ${w}x${h}: retângulo cheio, válido e conectado`, () => {
        for (let seed = 1; seed <= 2; seed++) {
          const g = generate(pick(theme), { w, h }, seeded(seed));
          expect([g.w, g.h]).toEqual([w, h]);
          audit(g);
          if (theme !== 'mistura') expect(own(g, theme), 'poucas palavras do tema').toBeGreaterThan(0.25);
        }
      });

  it('com poucas palavras, prefere não fechar a devolver a borda sem alternar', () => {
    // Seis respostas com a mesma inicial já fizeram a primeira linha sair com duas dicas seguidas.
    const main = ['PIP', 'PIA', 'PIPPI', 'PA', 'PP', 'PAPA'].map((grid) => ({ grid, answer: grid, clue: 'Teste', theme: 'teste' }));
    let g: Layout | undefined;
    try {
      g = generate({ main, filler: [] }, { w: 5, h: 3 }, seeded(1));
    } catch { /* não fechar também serve: o que não pode é sair grade errada */ }
    if (g) audit(g);
  });

  it('aceita outros formatos', () => {
    for (const [w, h] of [[7, 7], [8, 6], [13, 9], [9, 13]]) audit(generate(pick('mistura'), { w, h }, seeded(3)));
  }, 30_000); // confere a validade, não a pressa: cada mudança no banco troca o sorteio, e alguns demoram

  it('é determinístico para a mesma semente, e a versão que cede a vez dá o mesmo resultado', async () => {
    const deal = pick('qa');
    const one = sketch(generate(deal, { w: 11, h: 7 }, seeded(42)));
    expect(sketch(generate(deal, { w: 11, h: 7 }, seeded(42)))).toEqual(one);
    expect(sketch(await generateSoftly(deal, { w: 11, h: 7 }, seeded(42)))).toEqual(one);
  });

  it('usa as palavras de duas letras só onde a grade não fecha sem elas', () => {
    // Já foram até 17 numa grade em pé: voltavam em toda partida, cada vez com outra dica.
    const tiny = [1, 2, 3, 4].map((seed) => generate(pick('mistura'), { w: 11, h: 15 }, seeded(seed)).words.filter((p) => p.entry.grid.length === 2).length);
    expect(tiny.reduce((a, b) => a + b) / tiny.length).toBeLessThanOrEqual(6);
  });

  it('palavra em baixa cede o lugar às outras', () => {
    const deal = pick('mistura');
    const first = generate(deal, { w: 11, h: 15 }, seeded(5));
    const out = new Set(first.words.map((p) => p.entry.grid));
    const low = (list: Entry[]) => list.map((e) => (out.has(e.grid) ? { ...e, fit: -40 } : e));
    const again = generate({ main: low(deal.main), filler: low(deal.filler) }, { w: 11, h: 15 }, seeded(5));
    expect(again.words.filter((p) => out.has(p.entry.grid)).length).toBeLessThanOrEqual(3);
  });

  it('avisa quando não há palavras que caibam', () => {
    expect(() => generate({ main: [], filler: [] }, { w: 11, h: 7 })).toThrow();
  });
});
