import type { Invitation } from '@ladrilho/shared';
import { expect, it } from 'vitest';
import { invitationLine } from '../src/ui/invitation.ts';

const table = (names: string[], more: Partial<Invitation> = {}): Invitation => ({
  host: 'Ana',
  phase: 'lobby',
  full: false,
  players: names.map((name, k) => ({ name, color: k, avatar: k })),
  ...more,
});

it.each<[string, Invitation | undefined]>([
  ['Você foi convidado para jogar', undefined],
  ['Ninguém na mesa agora', table([])],
  ['Ana está à sua espera', table(['Ana'])],
  ['Ana e Bia estão à sua espera', table(['Ana', 'Bia'])],
  ['Ana, Bia e Caio estão à sua espera', table(['Ana', 'Bia', 'Caio'])],
  ['Ana, Bia e mais 2 estão à sua espera', table(['Ana', 'Bia', 'Caio', 'Davi'])],
  ['Ana está jogando; dá para entrar no meio', table(['Ana'], { phase: 'playing' })],
  ['Os 12 lugares estão ocupados', table(['Ana', 'Bia'], { phase: 'playing', full: true })],
])('o convite diz: %s', (line, invited) => {
  expect(invitationLine(invited)).toBe(line);
});
