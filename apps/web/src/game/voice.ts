import type { VoiceState } from '@ladrilho/shared';
import { create } from 'zustand';
import { capture, listDevices, micProblem, route, useAudio } from './audio.ts';
import { bindVoice, send } from './net.ts';
import { get as room, player, useStore } from './store.ts';

/**
 * Voz direta entre os navegadores (WebRTC em malha: cada um fala direto com todos os outros). O servidor só
 * repassa a negociação. Em cada par, quem tem o menor id faz a oferta.
 */
type Signal =
  | { kind: 'offer'; sdp: string }
  | { kind: 'answer'; sdp: string }
  | { kind: 'ice'; candidate: RTCIceCandidateInit | null };

interface Peer {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  queue: RTCIceCandidateInit[];
  meter?: AnalyserNode;
}

interface VoiceStore {
  state: VoiceState;
  joining: boolean;
  /** Entrou sem microfone: ouve, mas não fala. */
  listenOnly: boolean;
  notice: string | null;
  speaking: Record<string, boolean>;
  /** Conexões que ainda não fecharam ou caíram. */
  troubled: Record<string, boolean>;
}

export const useVoice = create<VoiceStore>(() => ({
  state: 'off',
  joining: false,
  listenOnly: false,
  notice: null,
  speaking: {},
  troubled: {},
}));

/** Volume instantâneo de cada pessoa (0 a 1), lido pela cena a cada quadro. */
export const levels = new Map<string, number>();

const peers = new Map<string, Peer>();
let mic: MediaStream | null = null;
let ctx: AudioContext | null = null;
let micMeter: AnalyserNode | undefined;
let ticker = 0;

export async function joinVoice() {
  if (useVoice.getState().state !== 'off' || useVoice.getState().joining) return;
  useVoice.setState({ joining: true, notice: null });
  let notice: string | null = null;
  try {
    mic = await capture();
    void listDevices();
  } catch (err) {
    notice = `${micProblem(err)} Você entrou só para ouvir.`;
  }
  if (!room().me) return leaveVoice();
  ctx ??= new AudioContext();
  void ctx.resume();
  if (mic) micMeter = meter(mic);
  const state: VoiceState = mic ? 'on' : 'muted';
  useVoice.setState({ state, joining: false, listenOnly: !mic, notice });
  send({ t: 'voice', state });
  ticker = window.setInterval(measure, 60);
  sync();
}

export function leaveVoice() {
  clearInterval(ticker);
  mic?.getTracks().forEach((t) => t.stop());
  mic = null;
  micMeter = undefined;
  for (const id of [...peers.keys()]) hangup(id);
  levels.clear();
  if (useVoice.getState().state !== 'off') send({ t: 'voice', state: 'off' });
  useVoice.setState({
    state: 'off',
    joining: false,
    listenOnly: false,
    speaking: {},
    troubled: {},
  });
}

export function toggleMute() {
  const { state, listenOnly } = useVoice.getState();
  if (state === 'off' || listenOnly || !mic) return;
  const next: VoiceState = state === 'on' ? 'muted' : 'on';
  mic.getAudioTracks().forEach((t) => (t.enabled = next === 'on'));
  useVoice.setState({ state: next });
  send({ t: 'voice', state: next });
}

/** Troca de microfone no meio da conversa, sem derrubar ninguém. */
async function swapMic() {
  const { state, listenOnly } = useVoice.getState();
  if (state === 'off') return;
  if (listenOnly || !mic) {
    // Quem só ouvia não abriu canal de fala: precisa entrar de novo.
    leaveVoice();
    return joinVoice();
  }
  const old = mic;
  try {
    const next = await capture();
    if (mic !== old) return next.getTracks().forEach((t) => t.stop());
    mic = next;
    const track = next.getAudioTracks()[0];
    track.enabled = useVoice.getState().state === 'on';
    micMeter = meter(next);
    for (const { pc } of peers.values())
      void pc
        .getSenders()
        .find((s) => s.track?.kind === 'audio')
        ?.replaceTrack(track);
    old.getTracks().forEach((t) => t.stop());
  } catch (err) {
    useVoice.setState({ notice: `${micProblem(err)} Continua valendo o microfone anterior.` });
  }
}
useAudio.subscribe((a, old) => {
  if (a.mic !== old.mic || a.clean !== old.clean) void swapMic();
  if (a.out !== old.out || a.voices !== old.voices) peers.forEach((p) => route(p.audio));
});

export const dismissNotice = () => useVoice.setState({ notice: null });

/** Mantém uma conexão com cada pessoa que está na voz, e só com elas. */
function sync() {
  if (useVoice.getState().state === 'off') return;
  const { me, players } = room();
  const want = new Set(
    players.filter((p) => p.id !== me && p.online && p.voice !== 'off').map((p) => p.id),
  );
  for (const id of [...peers.keys()]) if (!want.has(id)) hangup(id);
  for (const id of want) if (!peers.has(id) && me < id) void offer(id);
}
useStore.subscribe((s, old) => {
  if (s.players !== old.players) sync();
});

function connect(id: string): Peer {
  const pc = new RTCPeerConnection({ iceServers: room().ice });
  const audio = new Audio();
  audio.autoplay = true;
  route(audio);
  const peer: Peer = { pc, audio, queue: [] };
  peers.set(id, peer);
  pc.onicecandidate = (e) => signal(id, { kind: 'ice', candidate: e.candidate?.toJSON() ?? null });
  pc.ontrack = (e) => {
    const stream = e.streams[0] ?? new MediaStream([e.track]);
    audio.srcObject = stream;
    void audio.play().catch(() => {});
    peer.meter = meter(stream);
  };
  pc.onconnectionstatechange = () => {
    const bad = pc.connectionState === 'failed' || pc.connectionState === 'disconnected';
    useVoice.setState((s) => ({ troubled: { ...s.troubled, [id]: bad } }));
    if (pc.connectionState === 'failed' && room().me < id && peers.get(id) === peer)
      void offer(id, true);
  };
  return peer;
}

function hangup(id: string) {
  const peer = peers.get(id);
  if (!peer) return;
  peers.delete(id);
  levels.delete(id);
  peer.pc.onconnectionstatechange = null;
  peer.pc.close();
  peer.audio.srcObject = null;
}

const signal = (to: string, data: Signal) => send({ t: 'signal', to, data });

async function offer(id: string, restart = false) {
  const peer = peers.get(id) ?? connect(id);
  if (!restart) {
    if (mic) peer.pc.addTrack(mic.getAudioTracks()[0], mic);
    else peer.pc.addTransceiver('audio', { direction: 'recvonly' });
  }
  const desc = await peer.pc.createOffer({ iceRestart: restart });
  await peer.pc.setLocalDescription(desc);
  signal(id, { kind: 'offer', sdp: desc.sdp! });
}

async function answer(from: string, sdp: string) {
  // Uma oferta nova de quem recomeçou substitui a conexão antiga.
  const old = peers.get(from);
  const fresh =
    !old ||
    old.pc.signalingState === 'closed' ||
    !sdp.includes(fingerprint(old.pc.remoteDescription?.sdp));
  if (old && fresh) hangup(from);
  const peer = fresh ? connect(from) : old;
  await peer.pc.setRemoteDescription({ type: 'offer', sdp });
  if (fresh && mic) peer.pc.addTrack(mic.getAudioTracks()[0], mic);
  await flush(peer);
  const desc = await peer.pc.createAnswer();
  await peer.pc.setLocalDescription(desc);
  signal(from, { kind: 'answer', sdp: desc.sdp! });
}

async function receive(from: string, data: unknown) {
  const msg = data as Signal;
  if (useVoice.getState().state === 'off' || !player(from)) return;
  if (msg.kind === 'offer') return answer(from, msg.sdp);
  const peer = peers.get(from);
  if (!peer) return;
  if (msg.kind === 'answer') {
    if (peer.pc.signalingState !== 'have-local-offer') return;
    await peer.pc.setRemoteDescription({ type: 'answer', sdp: msg.sdp });
    await flush(peer);
  } else if (msg.candidate) {
    if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(msg.candidate).catch(() => {});
    else peer.queue.push(msg.candidate);
  }
}

const fingerprint = (sdp = '') => /a=fingerprint:\S+ (\S+)/.exec(sdp)?.[1] ?? '\0';

async function flush(peer: Peer) {
  for (const c of peer.queue.splice(0)) await peer.pc.addIceCandidate(c).catch(() => {});
}

function meter(stream: MediaStream): AnalyserNode {
  const node = ctx!.createAnalyser();
  node.fftSize = 512;
  node.smoothingTimeConstant = 0.5;
  ctx!.createMediaStreamSource(stream).connect(node);
  return node;
}

const buf = new Float32Array(512);
const lastLoud = new Map<string, number>();
function measure() {
  const { me } = room();
  const { state, speaking } = useVoice.getState();
  const now = performance.now();
  const next: Record<string, boolean> = {};
  const read = (id: string, node: AnalyserNode | undefined, on: boolean) => {
    let level = 0;
    if (node && on) {
      node.getFloatTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += v * v;
      level = Math.min(1, Math.sqrt(sum / buf.length) * 7);
    }
    levels.set(id, level);
    if (level > 0.09) lastLoud.set(id, now);
    // Segura um instante para o aro não piscar entre as sílabas.
    if (now - (lastLoud.get(id) ?? -1e4) < 320) next[id] = true;
  };
  read(me, micMeter, state === 'on');
  for (const [id, p] of peers) read(id, p.meter, player(id)?.voice === 'on');
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(speaking).length || keys.some((k) => !speaking[k]))
    useVoice.setState({ speaking: next });
}

bindVoice(
  (from, data) => void receive(from, data).catch((err) => console.warn('voz:', err)),
  () => {
    // Reconectou com o servidor: as conexões de voz recomeçam do zero.
    const { state } = useVoice.getState();
    for (const id of [...peers.keys()]) hangup(id);
    if (state !== 'off')
      queueMicrotask(() => (room().me ? (send({ t: 'voice', state }), sync()) : leaveVoice()));
  },
);
