import { randomBytes, randomInt } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { MAX_PLAYERS, type ClientMsg, type Invitation, type ServerMsg } from '@ladrilho/shared';
import type { WebSocket } from 'ws';
import { WordsService } from '../words/words.service.ts';
import { Room, type Used } from './room.ts';

/** Tempo para voltar depois de perder a conexão sem perder o lugar nem os pontos. */
const GRACE = { lobby: 25_000, playing: 5 * 60_000, finished: 60_000 };
const EMPTY_ROOM_TTL = 10 * 60_000;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVXZ';
const PERSON = /^[\w-]{16,64}$/;
/** Quantas pessoas por mesa têm gravado o histórico de quem entra no meio, ou o voto nas dicas: o código vem do cliente, e trocá-lo em laço encheria o banco. */
const LATE = 4 * MAX_PLAYERS;

interface Seat {
  room: Room;
  id: string;
  token: string;
  /** Código do navegador, para saber o que a pessoa já viu. Não vai para os outros nem para o log. */
  person: string;
  socket: WebSocket | null;
  /** Uma página abriu e não chegou a esta pessoa. */
  missed?: boolean;
  timer?: NodeJS.Timeout;
}

@Injectable()
export class RoomsService {
  private readonly rooms = new Map<string, Room>();
  private readonly seats = new Map<string, Seat>(); // por id do jogador
  private readonly bySocket = new Map<WebSocket, Seat>();
  private readonly late = new WeakMap<Room, Set<string>>();
  private readonly voters = new WeakMap<Room, Set<string>>();

  constructor(@Inject(WordsService) private readonly words: WordsService) {}

  join(socket: WebSocket, msg: Extract<ClientMsg, { t: 'join' }>) {
    // Com a conexão se fechando, a pessoa ganharia o lugar e a página contaria como vista sem que nada chegasse a ela.
    if (!reachable(socket) || this.bySocket.has(socket)) return;
    const back =
      typeof msg.token === 'string'
        ? [...this.seats.values()].find((s) => s.token === msg.token)
        : undefined;
    if (back && (!msg.code || back.room.code === msg.code)) return this.resume(back, socket);

    let room: Room | undefined;
    if (msg.code !== undefined) {
      room = this.rooms.get(String(msg.code).toUpperCase());
      if (!room)
        return deliver(socket, {
          t: 'error',
          code: 'not-found',
          text: 'Não encontramos essa mesa. Confira o código.',
        });
      if (room.full)
        return deliver(socket, { t: 'error', code: 'full', text: 'Essa mesa já está completa.' });
    } else room = this.open();

    const seat: Seat = {
      room,
      id: randomBytes(6).toString('hex'),
      token: randomBytes(18).toString('base64url'),
      socket,
      // Sem código, o lugar ganha um: ao menos nesta mesa as palavras não se repetem.
      person:
        typeof msg.person === 'string' && PERSON.test(msg.person)
          ? msg.person
          : randomBytes(16).toString('hex'),
    };
    this.seats.set(seat.id, seat);
    this.bySocket.set(socket, seat);
    room.add(seat.id, msg.name, msg.color, msg.avatar);
    this.welcome(seat);
    this.catchUp(seat);
  }

  /** Quem chega no meio também vê o que já está na mesa. */
  private catchUp({ room, person }: Seat) {
    if (!room.shown.length) return;
    if (!admit(this.late, room, person)) return;
    void this.words.touch(room.shown, [person]);
  }

  invitation(code: string): Invitation | null {
    return this.rooms.get(code.toUpperCase())?.invitation() ?? null;
  }

  handle(socket: WebSocket, msg: ClientMsg) {
    const seat = this.bySocket.get(socket);
    if (!seat) return;
    if (msg.t === 'leave') {
      this.bySocket.delete(socket);
      return this.vacate(seat);
    }
    seat.room.handle(seat.id, msg);
  }

  drop(socket: WebSocket) {
    const seat = this.bySocket.get(socket);
    if (!seat) return;
    this.bySocket.delete(socket);
    seat.socket = null;
    seat.room.setOnline(seat.id, false);
    seat.timer = setTimeout(() => this.vacate(seat), GRACE[seat.room.phase]);
    seat.timer.unref();
  }

  private resume(seat: Seat, socket: WebSocket) {
    clearTimeout(seat.timer);
    if (seat.socket) {
      this.bySocket.delete(seat.socket);
      seat.socket.close(4001, 'aberto em outra janela');
    }
    seat.socket = socket;
    this.bySocket.set(socket, seat);
    seat.room.setOnline(seat.id, true);
    this.welcome(seat);
    if (!seat.missed) return;
    seat.missed = false;
    void this.words.touch(seat.room.shown, [seat.person]);
  }

  private vacate(seat: Seat) {
    clearTimeout(seat.timer);
    this.seats.delete(seat.id);
    seat.room.remove(seat.id);
    const { room } = seat;
    if (room.players.size === 0)
      setTimeout(
        () => room.players.size === 0 && this.rooms.delete(room.code),
        EMPTY_ROOM_TTL,
      ).unref();
  }

  private open(): Room {
    let code: string;
    do
      code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    while (this.rooms.has(code));
    const room: Room = new Room(code, {
      send: (id, msg) => {
        const socket = this.seats.get(id)?.socket;
        if (socket) deliver(socket, msg);
      },
      deal: (themes, level) => this.words.deal(themes, level, this.people(room)),
      onDealt: (used) => this.dealt(room, used),
      onFinished: (match) => void this.words.record(match),
      onOpened: (word) => void this.words.opened(word),
      onRated: (id, word, themes, rating) => {
        const seat = this.seats.get(id);
        if (seat && admit(this.voters, room, seat.person))
          void this.words.rate(seat.person, word, themes, rating);
      },
    });
    this.rooms.set(code, room);
    return room;
  }

  /** A página só conta como vista para quem a recebeu. Quem está sem conexão, ou com ela no fim, a vê se voltar. */
  private dealt(room: Room, used: Used[]) {
    for (const seat of this.seats.values())
      if (seat.room === room && !reachable(seat.socket)) seat.missed = true;
    void this.words.touch(
      used,
      this.people(room, (s) => reachable(s.socket)),
    );
  }

  /** Os códigos de quem tem lugar na mesa. Duas abas do mesmo navegador são um código só. */
  private people(room: Room, which = (_: Seat) => true): string[] {
    return [
      ...new Set(
        [...this.seats.values()].filter((s) => s.room === room && which(s)).map((s) => s.person),
      ),
    ];
  }

  private welcome(seat: Seat) {
    deliver(seat.socket!, {
      t: 'welcome',
      you: seat.id,
      token: seat.token,
      room: seat.room.view(),
      ice: iceServers(),
    });
  }
}

/** STUN público por padrão. Um TURN próprio cobre redes que bloqueiam conexão direta. */
function iceServers(): RTCIceServer[] {
  const {
    STUN_URL = 'stun:stun.l.google.com:19302',
    TURN_URL,
    TURN_USERNAME,
    TURN_CREDENTIAL,
  } = process.env;
  const list: RTCIceServer[] = STUN_URL ? [{ urls: STUN_URL }] : [];
  if (TURN_URL)
    list.push({ urls: TURN_URL.split(','), username: TURN_USERNAME, credential: TURN_CREDENTIAL });
  return list;
}

/** Anota a pessoa na lista da mesa; `false` se ela é nova e a lista já encheu. */
function admit(lists: WeakMap<Room, Set<string>>, room: Room, person: string): boolean {
  const list = lists.get(room) ?? new Set();
  if (!list.has(person) && list.size >= LATE) return false;
  lists.set(room, list.add(person));
  return true;
}

const reachable = (socket: WebSocket | null) => !!socket && socket.readyState === socket.OPEN;

function deliver(socket: WebSocket, msg: ServerMsg) {
  if (reachable(socket)) socket.send(JSON.stringify(msg));
}
