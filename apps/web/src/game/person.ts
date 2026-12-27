import { kept } from './kept.ts';

const KEY = 'ladrilho.pessoa';

/**
 * Código aleatório deste navegador, para o servidor saber quais palavras já apareceram para quem o usa. Não diz quem é
 * a pessoa. Limpar os dados do navegador ou trocar de aparelho começa outro.
 */
export function person(): string {
  const mine = kept.get(KEY);
  if (mine && /^[0-9a-f]{32}$/.test(mine)) return mine;
  // `randomUUID` só existe em HTTPS, e na rede de casa o jogo abre por HTTP.
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
  kept.set(KEY, made);
  return made;
}
