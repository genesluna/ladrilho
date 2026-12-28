import { MAX_PLAYERS, PROTOCOL, type Invitation } from '@ladrilho/shared';

/** Como está uma mesa; `null` se ela não existe mais. Sem a versão, o servidor diria que toda mesa está aberta. */
export const askTable = (code: string): Promise<Invitation | null> =>
  fetch(`/api/mesa/${code}?v=${PROTOCOL}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then((r: { table: Invitation | null }) => r.table);

function names(list: string[]): string {
  if (list.length > 3) return `${list.slice(0, 2).join(', ')} e mais ${list.length - 2}`;
  return list.join(', ').replace(/, ([^,]*)$/, ' e $1');
}

/** Quem já está na mesa do convite e se dá para entrar. */
export function invitationLine(table: Invitation | undefined): string {
  if (!table) return 'Você foi convidado para jogar';
  if (table.full) return `Os ${MAX_PLAYERS} lugares estão ocupados`;
  const here = table.players.map((p) => p.name);
  if (!here.length) return 'Ninguém na mesa agora';
  const verb = here.length > 1 ? 'estão' : 'está';
  const doing = table.phase === 'playing' ? 'jogando; dá para entrar no meio' : 'à sua espera';
  return `${names(here)} ${verb} ${doing}`;
}
