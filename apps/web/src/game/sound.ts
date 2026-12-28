import { emit, onFx, WAVE, type Fx } from './fx.ts';
import { kept, read } from './kept.ts';
import { activeScenery, useStore } from './store.ts';

/**
 * Efeitos sintetizados na hora: cerâmica, madeira e uma marimba. Só o lápis da
 * revista é gravado. Cada toque sai um pouco diferente do anterior, como peças de verdade.
 */
const KEY = 'ladrilho.som';
const stored = read<{ volume: number; muted: boolean }>(kept, KEY);
let prefs = stored ?? { volume: 0.7, muted: false };
const watchers = new Set<() => void>();

type Routable = AudioContext & { setSinkId?: (id: string) => Promise<void> };
let device = '';
let ctx: AudioContext | null = null;
let master: GainNode;
let room: GainNode;
let hiss: AudioBuffer;

/** Instante, no relógio do áudio, em que ele voltou a correr; `null` enquanto dorme. */
let since: number | null = null;
/** A chegada das peças já foi ouvida, ou já foi repetida com som. */
let heard = false;
let queue: { play: () => void; at: number }[] = [];
/** O começo do que toca com a placa ainda acordando se perde. */
const WARM = 0.04;
/** Som mais atrasado que isto já não combina com o que se vê. */
const STALE = 500;

/** Monta tudo ao abrir a página: no primeiro toque só falta o navegador liberar. */
function build() {
  ctx = new AudioContext({ latencyHint: 'interactive' });
  ctx.onstatechange = () => {
    since = ctx!.state === 'running' ? ctx!.currentTime : null;
    flush();
  };
  if (device) void (ctx as Routable).setSinkId?.(device).catch(() => {});
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.ratio.value = 6;
  limiter.connect(ctx.destination);
  master = ctx.createGain();
  master.connect(limiter);
  master.gain.value = level();

  const rate = ctx.sampleRate;
  hiss = ctx.createBuffer(1, rate, rate);
  hiss.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));

  // Reverberação curta de sala com móveis: dá corpo sem embolar.
  const tail = ctx.createBuffer(2, rate * 0.9, rate);
  for (let c = 0; c < 2; c++)
    tail
      .getChannelData(c)
      .forEach((_, i, d) => (d[i] = (Math.random() * 2 - 1) * Math.exp((-6.5 * i) / d.length)));
  const verb = ctx.createConvolver();
  verb.buffer = tail;
  const warm = ctx.createBiquadFilter();
  warm.type = 'lowpass';
  warm.frequency.value = 3200;
  room = ctx.createGain();
  room.gain.value = 0.16;
  room.connect(verb).connect(warm).connect(master);

  // Um sopro inaudível: com silêncio absoluto o navegador e os fones sem fio desligam a
  // saída, e o próximo som chegaria cortado.
  const breath = ctx.createBufferSource();
  const faint = ctx.createGain();
  breath.buffer = hiss;
  breath.loop = true;
  faint.gain.value = 0.00002;
  breath.connect(faint).connect(ctx.destination);
  breath.start();
}

const awake = () => since !== null && ctx!.currentTime - since > WARM;

/** Toca agora ou, se a placa ainda está acordando, assim que ela puder. */
function cue(play: () => void) {
  if (awake()) return play();
  queue.push({ play, at: performance.now() });
  flush();
}

let waiting = 0;
function flush() {
  queue = queue.filter((q) => performance.now() - q.at < STALE);
  if (since === null) return;
  if (!awake()) {
    clearTimeout(waiting);
    waiting = window.setTimeout(flush, 8);
    return;
  }
  const ready = queue;
  queue = [];
  ready.forEach((q) => q.play());
  if (!heard) {
    heard = true;
    emit({ t: 'wake' });
  }
}

const resume = () => {
  if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => {});
};

const level = () => (prefs.muted ? 0 : prefs.volume ** 1.6);

export const sound = {
  get prefs() {
    return prefs;
  },
  set(next: Partial<typeof prefs>) {
    prefs = { ...prefs, ...next };
    kept.set(KEY, JSON.stringify(prefs));
    master.gain.setTargetAtTime(level(), ctx!.currentTime, 0.02);
    watchers.forEach((w) => w());
  },
  watch(this: void, w: () => void) {
    watchers.add(w);
    return () => void watchers.delete(w);
  },
  /** Manda os sons para o aparelho escolhido, onde o navegador deixa. */
  route(id: string) {
    device = id;
    void (ctx as Routable | null)?.setSinkId?.(id).catch(() => {});
  },
  sample() {
    cue(() => (onPaper() ? rub(0, 0.5, 'three') : tile(0, 1)));
  },
  press() {
    cue(() => knock(0, 0.12, 520));
  },
  /** Uma nota para cada cor da mesa. */
  color(i: number) {
    cue(() => {
      marimba(0, note(i + 3), 0.3, 0.7);
      tile(0, 0.2);
    });
  },
};

const vary = (v: number, by = 0.06) => v * (1 + (Math.random() * 2 - 1) * by);

function out(gain: number, wet = 1): GainNode {
  const g = ctx!.createGain();
  g.gain.value = gain;
  g.connect(master);
  if (wet) g.connect(room);
  return g;
}

function tone(
  at: number,
  freq: number,
  dur: number,
  gain: number,
  to: AudioNode,
  type: OscillatorType = 'sine',
  bend = 1,
) {
  const o = ctx!.createOscillator();
  const g = ctx!.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (bend !== 1) o.frequency.exponentialRampToValueAtTime(freq * bend, at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(to);
  o.start(at);
  o.stop(at + dur + 0.02);
}

function noise(
  at: number,
  freq: number,
  q: number,
  dur: number,
  gain: number,
  to: AudioNode,
  type: BiquadFilterType = 'bandpass',
) {
  const s = ctx!.createBufferSource();
  const f = ctx!.createBiquadFilter();
  const g = ctx!.createGain();
  s.buffer = hiss;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(to);
  s.start(at, Math.random() * 0.8, dur + 0.02);
}

/** Na revista não há peças: a letra é escrita no papel. */
const onPaper = () => activeScenery(useStore.getState()) === 'revista';

/**
 * Lápis e borracha de verdade, gravados: imitados, soavam como papel rasgando. Vêm do pacote
 * "Pencil Sounds" do OpenGameArt (CC0), num arquivo só, com o agudo atenuado. Cada trecho
 * começa e acaba em segundos, entre um traço e outro da gravação.
 */
const STROKES = {
  one: [
    [0.05, 0.13],
    [0.335, 0.42],
    [0.42, 0.505],
    [0.66, 0.765],
  ],
  two: [
    [0, 0.13],
    [0.05, 0.2],
    [0.2, 0.335],
    [0.335, 0.505],
    [0.66, 0.89],
  ],
  three: [
    [0, 0.2],
    [0.13, 0.335],
    [0.2, 0.42],
    [0.27, 0.505],
  ],
  /** Os traços mais fortes e graves fazem a caneta que repassa a letra confirmada. */
  pen: [
    [0.91, 1.04],
    [1.035, 1.17],
  ],
  erase: [
    [1.2, 1.33],
    [1.37, 1.56],
    [1.56, 1.73],
  ],
} satisfies Record<string, [from: number, to: number][]>;
type Stroke = keyof typeof STROKES;
const takes = new Map<Stroke, AudioBuffer[]>();
const last = new Map<Stroke, number>();

/** Recorta o trecho, sem estalo nas pontas e com todos na mesma altura. */
function cut(tape: AudioBuffer, from: number, to: number): AudioBuffer {
  const rate = tape.sampleRate;
  const wave = tape.getChannelData(0).slice(Math.round(from * rate), Math.round(to * rate));
  const loud = Math.sqrt(wave.reduce((a, y) => a + y * y, 0) / wave.length) || 1;
  const edge = 0.007 * rate;
  const take = ctx!.createBuffer(1, wave.length, rate);
  take.copyToChannel(
    wave.map((y, i) => ((y * 0.1) / loud) * Math.min(1, i / edge, (wave.length - 1 - i) / edge)),
    0,
  );
  return take;
}

/** Baixa a gravação só quando a mesa vai para a revista; até chegar, escreve-se em silêncio. */
let asked = false;
async function fetchTape() {
  if (asked || !onPaper()) return;
  asked = true;
  try {
    const res = await fetch('/sounds/pencil.flac');
    if (!res.ok) throw new Error(`${res.status}`);
    const tape = await ctx!.decodeAudioData(await res.arrayBuffer());
    for (const [kind, spans] of Object.entries(STROKES))
      takes.set(
        kind as Stroke,
        spans.map(([a, b]) => cut(tape, a, b)),
      );
  } catch {
    // Sem rede agora: tenta de novo daqui a pouco, sem insistir a cada mudança da mesa.
    setTimeout(() => ((asked = false), void fetchTape()), 15_000);
  }
}

function rub(delay: number, gain: number, kind: Stroke) {
  const list = takes.get(kind);
  if (!list) return;
  // Nunca o mesmo trecho duas vezes seguidas.
  const k =
    ((last.get(kind) ?? 0) + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  last.set(kind, k);
  const s = ctx!.createBufferSource();
  s.buffer = list[k];
  s.playbackRate.value = vary(0.97, 0.05);
  s.connect(out(gain, 0));
  s.start(ctx!.currentTime + delay);
}

/** Tantos traços quantos a letra pede. */
function written(cell: number): Stroke {
  const ch = useStore.getState().game?.cells[cell]?.ch || 'I';
  if ('CIJOSU'.includes(ch)) return 'one';
  return 'ABEFHKMNRWZ'.includes(ch) ? 'three' : 'two';
}

/** Azulejo assentando na madeira: estalo vítreo, corpo cerâmico e o baque do tabuleiro. */
function tile(delay: number, gain: number) {
  if (onPaper()) return rub(delay, gain * 0.35, 'one');
  const t = ctx!.currentTime + delay;
  const g = out(gain);
  const p = vary(1);
  noise(t, 4200 * p, 1.2, 0.022, 0.5, g);
  tone(t, 2150 * p, 0.05, 0.16, g);
  tone(t, 3380 * p, 0.035, 0.1, g);
  tone(t, 5230 * p, 0.022, 0.05, g);
  tone(t, 210 * p, 0.07, 0.5, g, 'sine', 0.6);
  // Quique minúsculo, como uma peça que se acomoda.
  noise(t + 0.055, 3900 * p, 1.5, 0.012, 0.14, g);
  tone(t + 0.055, 2300 * p, 0.025, 0.05, g);
}

/** Risco rápido de grafite na peça crua. */
function pencil(delay: number, gain: number) {
  const t = ctx!.currentTime + delay;
  const g = out(gain, 0);
  noise(t, vary(3000, 0.2), 1.1, 0.05, 0.5, g);
  noise(t + 0.055, vary(2300, 0.2), 1.3, 0.06, 0.4, g);
}

/** Nó de dedo na madeira. */
function knock(delay: number, gain: number, freq = 190) {
  const t = ctx!.currentTime + delay;
  const g = out(gain);
  tone(t, vary(freq, 0.03), 0.11, 0.9, g, 'sine', 0.55);
  tone(t, vary(freq * 2.7, 0.03), 0.05, 0.25, g, 'triangle', 0.8);
  noise(t, 900, 0.8, 0.025, 0.4, g);
}

/** Barra de marimba: fundamental, o quarto harmônico típico e a baqueta. */
function marimba(delay: number, freq: number, gain: number, dur = 0.7) {
  const t = ctx!.currentTime + delay;
  const g = out(gain, 1);
  tone(t, freq, dur, 0.6, g);
  tone(t, freq * 3.99, dur * 0.28, 0.16, g);
  tone(t, freq * 9.2, 0.05, 0.05, g);
  noise(t, 1500, 0.9, 0.012, 0.16, g);
}

const SCALE = [0, 2, 4, 7, 9];
const note = (step: number, root = 261.63) =>
  root * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

build();

function placed(cell: number, mine: boolean) {
  if (onPaper()) return rub(0, mine ? 0.2 : 0.07, written(cell));
  pencil(0, mine ? 0.34 : 0.12);
  tile(mine ? 0.12 : 0.13, mine ? 0.42 : 0.16);
}

function erased(mine: boolean) {
  if (onPaper()) return rub(0, mine ? 0.16 : 0.06, 'erase');
  const g = out(mine ? 0.3 : 0.12);
  noise(ctx!.currentTime, 2400, 0.7, 0.06, 0.5, g, 'highpass');
  tone(ctx!.currentTime, vary(880), 0.05, 0.25, g, 'sine', 1.6);
}

function landed(count: number, step: number) {
  heard = true;
  // Peças de verdade nunca batem no mesmo instante; mais de três viram chiado.
  for (let k = 0; k < Math.min(3, count); k++)
    tile(k * 0.013 + Math.random() * 0.012, 0.3 - k * 0.07);
  marimba(0, note(Math.min(step, 14)), 0.13, 0.6);
}

function solved({ cells, color, mine, quick }: Extract<Fx, { t: 'solve' }>) {
  const gain = mine ? 0.42 : 0.28;
  // Na varredura, uma nota por palavra: as ondas inteiras se atropelariam.
  if (quick) {
    marimba(0, note(cells[0] % 11), gain * 0.8);
    return tile(0.05, gain * 0.4);
  }
  // Uma nota por letra, junto com a onda; termina sempre em repouso.
  cells.forEach((_, k) => {
    marimba(0.12 + k * WAVE, note(k + (color % 3)), gain);
    // A peça soa quando volta a pousar; a caneta, enquanto cobre o lápis.
    if (onPaper()) rub(0.14 + k * WAVE, gain * 0.2, 'pen');
    else tile(0.12 + k * WAVE + 0.42, gain * 0.3);
  });
  const end = 0.16 + cells.length * WAVE;
  [5, 7, 10].forEach((n) => marimba(end, note(n), gain * 0.7, 1.3));
}

/** Xícara pousando no pires. */
function arrived() {
  const t = ctx!.currentTime + 0.32;
  const g = out(0.3);
  [1870, 2790, 4310].forEach((f, k) => tone(t, vary(f, 0.02), 0.5 - k * 0.12, 0.3 / (k + 1), g));
  noise(t, 5200, 1, 0.02, 0.3, g);
  tone(t + 0.07, 1930, 0.2, 0.1, g);
}

/** Arpejo curto e a folha virando: é festa, mas a rodada continua. */
function pageTurned() {
  [0, 4, 7, 9, 12].forEach((n, k) => marimba(0.1 + k * 0.085, note(n), 0.32, 1));
  const t = ctx!.currentTime + 1.5;
  noise(t, 1500, 0.8, 0.26, 0.5, out(0.34));
  noise(t + 0.2, 3100, 0.7, 0.2, 0.5, out(0.24), 'highpass');
  knock(2.55, 0.4, 130);
}

function flourish() {
  for (let k = 0; k < 8; k++) marimba(0.3 + k * 0.11, note(k + 3), 0.32, 0.9);
  [5, 7, 9, 12].forEach((n) => marimba(1.35, note(n), 0.24, 1.6));
}

/** Uma modinha de quarenta colcheias: melodia, baixo e palmas na madeira. */
function ditty() {
  const step = 0.2;
  const tune = '5.75 8.7. 5.78 a... a.98 7.8. 7535 7... 8.9a c.a.'.replace(/ /g, '');
  for (let k = 0; k < 40; k++) {
    const t = 0.35 + k * step;
    const n = parseInt(tune[k], 36);
    if (n) marimba(t, note(n), 0.32, 0.7);
    if (k % 4 === 0) marimba(t, note([0, 3, 1, 2, 0][Math.floor(k / 4) % 5], 130.81), 0.34, 0.8);
    if (k % 4 === 2) knock(t, 0.16, 420);
  }
  [5, 7, 9, 12].forEach((n) => marimba(0.35 + 40 * step, note(n), 0.26, 2.2));
}

function perform(fx: Fx) {
  switch (fx.t) {
    case 'place':
      return placed(fx.cell, fx.mine);
    case 'erase':
      return erased(fx.mine);
    case 'nudge':
      return tile(0, 0.16);
    case 'touch':
      marimba(0, note(fx.note), 0.34, 0.9);
      return tile(0, 0.42);
    case 'land':
      return landed(fx.count, fx.note);
    case 'solve':
      return solved(fx);
    case 'wrong':
      // Duas batidas secas e uma escorregada cômica: errar também faz parte da festa.
      knock(0, 0.5);
      knock(0.13, 0.42, 160);
      marimba(0.3, note(3), 0.26, 0.35);
      return marimba(0.46, note(3) * 0.94, 0.26, 0.6);
    case 'vote':
      marimba(0, note(5), 0.3, 0.6);
      return marimba(0.13, note(7), 0.3, 0.8);
    case 'suspense':
      // Dedos tamborilando na mesa, cada vez mais rápido.
      for (let k = 0, t = 0; k < 12; k++, t += 0.1 * 0.9 ** k)
        knock(t, 0.12 + k * 0.022, 150 + k * 5);
      return;
    case 'hint': {
      [9, 7, 11].forEach((n, k) => marimba(k * 0.07, note(n), 0.22, 1));
      return onPaper() ? rub(0.12, 0.2, 'pen') : tile(0.2, 0.4);
    }
    case 'help':
      marimba(0, note(7), 0.36, 0.9);
      return marimba(0.16, note(9), 0.36, 1.1);
    case 'arrive':
      return arrived();
    case 'depart':
      return tone(ctx!.currentTime, 520, 0.3, 0.3, out(0.3), 'sine', 0.7);
    case 'message':
      noise(ctx!.currentTime, 1800, 2, 0.02, 0.4, out(0.3));
      return tone(ctx!.currentTime, 740, 0.12, 0.35, out(0.3), 'sine', 1.25);
    case 'page':
      return pageTurned();
    case 'party':
      return fx.big ? ditty() : flourish();
    case 'finish': {
      const start = 1.1;
      [0, 2, 4, 5, 7, 9, 10, 12, 14, 15].forEach((n, k) =>
        marimba(start + k * 0.09, note(n), 0.34, 1.2),
      );
      [0, 5, 7, 9].forEach((n) => marimba(start + 1.15, note(n), 0.32, 2.6));
      return;
    }
  }
}

useStore.subscribe(() => void fetchTape());
onFx((fx) => fx.t !== 'wake' && fx.t !== 'step' && cue(() => perform(fx)));

// O dedo só conta como gesto ao levantar; o mouse, ao apertar. Vale o que vier primeiro.
for (const e of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'])
  window.addEventListener(e, resume, { capture: true, passive: true });
// Onde o navegador já confia no site, o som vale desde a chegada das peças.
resume();
// O navegador pode suspender o áudio ao trocar de aba.
document.addEventListener('visibilitychange', () => !document.hidden && resume());
