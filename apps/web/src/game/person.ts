const KEY = 'ladrilho.pessoa';

/**
 * Código aleatório deste navegador, para o servidor saber quais palavras já apareceram para quem o usa. Não diz quem é
 * a pessoa. Limpar os dados do navegador ou trocar de aparelho começa outro.
 */
export function person(): string {
  const kept = localStorage.getItem(KEY);
  if (kept) return kept;
  // `randomUUID` só existe em HTTPS, e na rede de casa o jogo abre por HTTP.
  const made = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(KEY, made);
  return made;
}
