import { create } from 'zustand';
import { kept, read } from './kept.ts';
import { sound } from './sound.ts';

/**
 * Microfone, fone e volumes: o que a pessoa escolheu, o que está plugado e o teste.
 * As conexões de voz ficam em voice.ts, que lê daqui.
 */
const KEY = 'ladrilho.audio';
interface Prefs {
  /** Vazio é o padrão do sistema. */
  mic: string;
  out: string;
  /** Redução de ruído e de eco. */
  clean: boolean;
  /** Volume das vozes, de 0 a 1. */
  voices: number;
}
interface Device {
  id: string;
  name: string;
}
interface AudioStore extends Prefs {
  mics: Device[];
  outs: Device[];
  test: 'off' | 'starting' | 'on' | 'recording' | 'playing';
  problem: string | null;
}

const saved = read<Partial<Prefs>>(kept, KEY);
export const useAudio = create<AudioStore>(() => ({
  mic: '',
  out: '',
  clean: true,
  voices: 1,
  ...saved,
  mics: [],
  outs: [],
  test: 'off',
  problem: null,
}));
sound.route(useAudio.getState().out);

/** Firefox antigo e Safari não deixam a página escolher a saída. */
export const canRoute = 'setSinkId' in HTMLMediaElement.prototype;

export function setAudio(next: Partial<Prefs>) {
  useAudio.setState(next);
  const { mic, out, clean, voices } = useAudio.getState();
  kept.set(KEY, JSON.stringify({ mic, out, clean, voices }));
  if (next.out !== undefined) sound.route(out);
  if (test && (next.mic !== undefined || next.clean !== undefined)) void startTest();
}

/** Toca pelo aparelho escolhido. Se ele foi desplugado, fica no padrão. */
export function route(audio: HTMLAudioElement) {
  const { out, voices } = useAudio.getState();
  audio.volume = voices;
  if (canRoute) void audio.setSinkId(out).catch(() => {});
}

export function capture(): Promise<MediaStream> {
  const { mic, clean } = useAudio.getState();
  if (!navigator.mediaDevices?.getUserMedia)
    return Promise.reject(new DOMException('', 'SecurityError'));
  return navigator.mediaDevices.getUserMedia({
    // `ideal`: com o aparelho desplugado, cai no padrão em vez de falhar.
    audio: {
      ...(mic && { deviceId: { ideal: mic } }),
      echoCancellation: clean,
      noiseSuppression: clean,
      autoGainControl: true,
    },
  });
}

export function micProblem(err: unknown): string {
  switch ((err as DOMException).name) {
    case 'NotFoundError':
      return 'Nenhum microfone encontrado.';
    case 'NotReadableError':
      return 'Outro programa está usando o microfone.';
    case 'SecurityError':
      return 'O navegador só libera o microfone em conexão segura (https).';
    default:
      return 'Sem acesso ao microfone. Libere nas permissões do navegador.';
  }
}

/** Os nomes dos aparelhos só aparecem depois que a pessoa libera o microfone. */
export async function listDevices() {
  const all = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) ?? [];
  const of = (kind: MediaDeviceKind) =>
    all
      .filter(
        (d) =>
          d.kind === kind && d.label && d.deviceId !== 'default' && d.deviceId !== 'communications',
      )
      .map((d) => ({ id: d.deviceId, name: d.label }));
  useAudio.setState({ mics: of('audioinput'), outs: of('audiooutput') });
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => void listDevices());

let test: { stream: MediaStream; ctx: AudioContext; node: AnalyserNode } | null = null;
let turn = 0;

export async function startTest() {
  const mine = ++turn;
  close();
  useAudio.setState({ test: 'starting', problem: null });
  try {
    const stream = await capture();
    if (mine !== turn) return stream.getTracks().forEach((t) => t.stop());
    const ctx = new AudioContext();
    const node = ctx.createAnalyser();
    node.fftSize = 1024;
    ctx.createMediaStreamSource(stream).connect(node);
    test = { stream, ctx, node };
    useAudio.setState({ test: 'on' });
    void listDevices();
  } catch (err) {
    if (mine === turn) useAudio.setState({ test: 'off', problem: micProblem(err) });
  }
}

export function stopTest() {
  turn++;
  close();
  useAudio.setState({ test: 'off', problem: null });
}

function close() {
  test?.stream.getTracks().forEach((t) => t.stop());
  void test?.ctx.close();
  test = null;
}

const buf = new Float32Array(1024);
/** Volume que o microfone em teste capta agora, de 0 a 1. */
export function testLevel(): number {
  if (!test) return 0;
  test.node.getFloatTimeDomainData(buf);
  let sum = 0;
  for (const v of buf) sum += v * v;
  return Math.min(1, Math.sqrt(sum / buf.length) * 6);
}

/** Grava três segundos e toca de volta: prova o microfone e o fone de uma vez. */
export async function hearMyself() {
  if (!test || useAudio.getState().test !== 'on') return;
  const mine = turn;
  const rec = new MediaRecorder(test.stream);
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => parts.push(e.data);
  const done = new Promise((r) => (rec.onstop = r));
  rec.start();
  useAudio.setState({ test: 'recording' });
  setTimeout(() => rec.state === 'recording' && rec.stop(), 3000);
  await done;
  if (mine !== turn) return;
  const url = URL.createObjectURL(new Blob(parts, { type: rec.mimeType }));
  const audio = new Audio(url);
  route(audio);
  useAudio.setState({ test: 'playing' });
  await new Promise((r) => {
    audio.onended = audio.onerror = r;
    audio.play().catch(r);
  });
  URL.revokeObjectURL(url);
  if (mine === turn) useAudio.setState({ test: 'on' });
}
