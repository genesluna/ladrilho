import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStore } from '../src/game/store.ts';
import { ANA, BIA } from './round.ts';

const net = vi.hoisted(() => ({
  signal: (() => {}) as (from: string, data: unknown) => void,
  sent: [] as { t: string; data?: { kind: string } }[],
}));
vi.mock('../src/game/net.ts', () => ({
  bindVoice: (signal: typeof net.signal) => (net.signal = signal),
  send: (msg: (typeof net.sent)[number]) => net.sent.push(msg),
}));
vi.mock('../src/game/audio.ts', () => ({
  capture: () => Promise.reject(new Error('sem microfone')),
  listDevices: vi.fn(),
  micProblem: () => '',
  route: vi.fn(),
  useAudio: { subscribe: vi.fn() },
}));

const wires: Wire[] = [];
/** Conexão de mentira que anota a negociação e recusa candidato antes da descrição, como a do navegador. */
class Wire {
  log: string[] = [];
  signalingState = 'stable';
  remoteDescription: { sdp: string } | null = null;
  constructor() {
    wires.push(this);
  }
  addTransceiver() {}
  createOffer = async () => ({ type: 'offer', sdp: 'minha oferta' });
  createAnswer = async () => ({ type: 'answer', sdp: 'minha resposta' });
  async setLocalDescription({ type }: { type: string }) {
    this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable';
  }
  async setRemoteDescription({ type, sdp }: { type: string; sdp: string }) {
    this.log.push(type);
    this.remoteDescription = { sdp };
    this.signalingState = type === 'offer' ? 'have-remote-offer' : 'stable';
  }
  async addIceCandidate({ candidate }: { candidate: string }) {
    if (!this.remoteDescription) throw new Error('cedo demais');
    this.log.push(candidate);
  }
  close() {
    this.signalingState = 'closed';
  }
}
vi.stubGlobal('RTCPeerConnection', Wire);
vi.stubGlobal('Audio', class {});
vi.stubGlobal(
  'AudioContext',
  class {
    resume = async () => {};
  },
);
const { joinVoice, leaveVoice } = await import('../src/game/voice.ts');

const settle = () => new Promise((done) => setTimeout(done));
async function hear(data: object, from = 'bia') {
  net.signal(from, data);
  await settle();
}
const ice = (candidate: string) => ({ kind: 'ice', candidate: { candidate } });
const offer = (fingerprint: string) => ({
  kind: 'offer',
  sdp: `a=fingerprint:sha-256 ${fingerprint}`,
});
const answers = () => net.sent.filter((m) => m.data?.kind === 'answer').length;

/** Quem tem o menor id oferece: com `me` = ana, a oferta para a bia sai daqui. */
async function enter(me: string) {
  useStore.setState({ me, players: [ANA, BIA].map((p) => ({ ...p, voice: 'on' as const })) });
  await joinVoice();
  await settle();
}

beforeEach(() => {
  leaveVoice();
  wires.length = 0;
  net.sent.length = 0;
});

describe('quem ofereceu', () => {
  it('guarda os candidatos que chegam antes da resposta e os usa depois dela', async () => {
    await enter('ana');
    await hear(ice('c1'));
    expect(wires[0].log).toEqual([]);
    await hear({ kind: 'answer', sdp: 'x' });
    await hear(ice('c2'));
    expect(wires[0].log).toEqual(['answer', 'c1', 'c2']);
  });

  it('ignora a segunda resposta e o aviso de que os candidatos acabaram', async () => {
    await enter('ana');
    await hear({ kind: 'answer', sdp: 'x' });
    await hear({ kind: 'answer', sdp: 'y' });
    await hear({ kind: 'ice', candidate: null });
    expect(wires[0].log).toEqual(['answer']);
  });
});

describe('quem recebe a oferta', () => {
  it('responde, e a oferta de quem já está ligado renegocia a mesma conexão', async () => {
    await enter('bia');
    await hear(offer('AA'), 'ana');
    await hear(offer('AA'), 'ana');
    expect(wires.map((w) => w.log)).toEqual([['offer', 'offer']]);
    expect(answers()).toBe(2);
  });

  it('a oferta de quem recomeçou troca a conexão antiga por outra', async () => {
    await enter('bia');
    await hear(offer('AA'), 'ana');
    await hear(offer('BB'), 'ana');
    expect(wires.map((w) => [w.log, w.signalingState])).toEqual([
      [['offer'], 'closed'],
      [['offer'], 'stable'],
    ]);
  });

  it('fora da voz, ou vinda de quem não está na mesa, a oferta cai no vazio', async () => {
    await hear(offer('AA'), 'ana');
    await enter('bia');
    await hear(offer('AA'), 'caio');
    expect(wires).toEqual([]);
    expect(answers()).toBe(0);
  });
});
