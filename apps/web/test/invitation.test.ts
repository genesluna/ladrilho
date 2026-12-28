import { PROTOCOL, type Invitation } from '@ladrilho/shared';
import { expect, it, vi } from 'vitest';
import { askTable, invitationLine } from '../src/ui/invitation.ts';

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

it('consulta a mesa dizendo a versão da aba, e não confunde falha com mesa fechada', async () => {
  const answer = vi.fn<(url: string) => Promise<Response>>();
  vi.stubGlobal('fetch', answer);
  answer.mockResolvedValueOnce(Response.json({ table: null }));
  expect(await askTable('BSGS')).toBeNull();
  expect(answer).toHaveBeenCalledWith(`/api/mesa/BSGS?v=${PROTOCOL}`);
  answer.mockResolvedValueOnce(new Response('', { status: 502 }));
  await expect(askTable('BSGS')).rejects.toBe(502);
});
