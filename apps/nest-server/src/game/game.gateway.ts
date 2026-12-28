import { Inject } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  type OnGatewayConnection,
  type OnGatewayDisconnect,
} from '@nestjs/websockets';
import type { ClientMsg } from '@ladrilho/shared';
import type { WebSocket } from 'ws';
import { RoomsService } from './rooms.service.ts';

/**
 * Fichas por segundo e reserva: digitação rápida passa, inundação não. A reserva cobre quem entra na voz
 * com a mesa cheia: são onze conexões negociadas de uma vez, cada uma com uma dúzia ou mais de mensagens.
 */
const RATE = { perSecond: 40, burst: 300 };
const HEARTBEAT = 25_000;

@WebSocketGateway({ path: '/ws', maxPayload: 64 * 1024 })
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly buckets = new WeakMap<WebSocket, { tokens: number; at: number }>();

  constructor(@Inject(RoomsService) private readonly rooms: RoomsService) {}

  handleConnection(socket: WebSocket) {
    let alive = true;
    socket.on('pong', () => (alive = true));
    socket.on('error', () => socket.terminate());
    const beat = setInterval(() => {
      if (!alive) return socket.terminate();
      alive = false;
      socket.ping();
    }, HEARTBEAT);
    socket.on('close', () => clearInterval(beat));
  }

  handleDisconnect(socket: WebSocket) {
    this.rooms.drop(socket);
  }

  @SubscribeMessage('join')
  join(
    @ConnectedSocket() socket: WebSocket,
    @MessageBody() msg: Extract<ClientMsg, { t: 'join' }>,
  ) {
    if (this.allow(socket)) this.rooms.join(socket, msg);
  }

  @SubscribeMessage('play')
  play(@ConnectedSocket() socket: WebSocket, @MessageBody() msg: ClientMsg) {
    if (this.allow(socket)) this.rooms.handle(socket, msg);
  }

  private allow(socket: WebSocket): boolean {
    const now = Date.now();
    const b = this.buckets.get(socket) ?? { tokens: RATE.burst, at: now };
    b.tokens = Math.min(RATE.burst, b.tokens + ((now - b.at) / 1000) * RATE.perSecond) - 1;
    b.at = now;
    this.buckets.set(socket, b);
    if (b.tokens < 0) socket.close(4008, 'mensagens demais');
    return b.tokens >= 0;
  }
}

/** Converte `{ t, ... }` do protocolo no evento que o NestJS espera; lixo é ignorado. */
export function parseMessage(raw: unknown): { event: string; data: ClientMsg } | undefined {
  try {
    const msg = JSON.parse(String(raw)) as ClientMsg;
    if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return undefined;
    return { event: msg.t === 'join' ? 'join' : 'play', data: msg };
  } catch {
    return undefined;
  }
}
