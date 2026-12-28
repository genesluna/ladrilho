import { readFile } from 'node:fs/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Qualquer peça do áudio: aceita toda ligação e todo ajuste. */
const node = (extra: object = {}): object =>
  new Proxy(extra, {
    get: (own, key) =>
      key in own ? Reflect.get(own, key) : Object.assign(() => node(), { value: 0 }),
    set: (own, key, value) => Reflect.set(own, key, value),
  });

const played: AudioBuffer[] = [];
const speakers: Speaker[] = [];
/** Placa de som de mentira. A gravação que ela "decodifica" tem a duração do arquivo de verdade. */
class Speaker {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 1000;
  onstatechange = () => {};
  destination = node();
  constructor() {
    speakers.push(this);
  }
  async resume() {
    this.state = 'running';
    this.onstatechange();
  }
  createBuffer(_: number, length: number, sampleRate: number) {
    const data = new Float32Array(length);
    return { length, sampleRate, getChannelData: () => data, copyToChannel() {} };
  }
  /** Lê do cabeçalho do FLAC quantas amostras há e quantas cabem num segundo. */
  async decodeAudioData(file: ArrayBuffer) {
    const view = new DataView(file);
    if (view.getUint32(0) !== 0x664c6143) throw new Error('não é FLAC');
    return this.createBuffer(1, view.getUint32(22), view.getUint32(18) >>> 12);
  }
  createBufferSource() {
    const source = {
      buffer: null as unknown as AudioBuffer,
      start: () => played.push(source.buffer),
    };
    return node(source);
  }
  createGain = () => node();
  createConvolver = () => node();
  createBiquadFilter = () => node();
  createOscillator = () => node();
  createDynamicsCompressor = () => node();
}

const fetched = vi.fn(
  async (url: string) => new Response(await readFile(new URL(`../public${url}`, import.meta.url))),
);

/** Uma página nova: o som guarda o que já baixou. */
async function open() {
  const { useStore } = await import('../src/game/store.ts');
  const { sound } = await import('../src/game/sound.ts');
  const speaker = speakers.at(-1)!;
  await speaker.resume();
  speaker.currentTime = 1;
  played.length = 0;
  return {
    sound,
    sit: (scenery: 'madeira' | 'revista') => useStore.setState({ code: 'MESA', scenery }),
  };
}

beforeEach(() => {
  vi.resetModules();
  fetched.mockClear();
  vi.stubGlobal('AudioContext', Speaker);
  vi.stubGlobal('fetch', fetched);
  vi.stubGlobal('window', { addEventListener() {}, setTimeout });
  vi.stubGlobal('document', { addEventListener() {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('a revista toca trechos inteiros da gravação do lápis, baixada só para ela', async () => {
  const { sound, sit } = await open();
  sit('madeira');
  expect(fetched).not.toHaveBeenCalled();

  sit('revista');
  await vi.waitFor(() => {
    sound.sample();
    expect(played).not.toHaveLength(0);
  });
  expect(fetched).toHaveBeenCalledOnce();
  // O trecho é sorteado: em cem toques, saem todos.
  for (let k = 0; k < 100; k++) sound.sample();
  for (const { length, sampleRate } of played) expect(length / sampleRate).toBeGreaterThan(0.19);
});

it('sem rede, tenta baixar a gravação de novo mais tarde', async () => {
  vi.useFakeTimers();
  fetched.mockRejectedValueOnce(new Error('sem rede'));
  const { sit } = await open();
  sit('revista');
  await vi.advanceTimersByTimeAsync(14_000);
  expect(fetched).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(2_000);
  expect(fetched).toHaveBeenCalledTimes(2);
});
