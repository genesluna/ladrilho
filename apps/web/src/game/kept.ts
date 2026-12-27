/**
 * O que o navegador guarda, sem nunca derrubar o jogo. Com os dados do site bloqueados ou sem espaço, ler e gravar lançam
 * exceção: aí o valor vale enquanto a página estiver aberta.
 */
function shelf(open: () => Storage) {
  const spare = new Map<string, string>();
  return {
    get(key: string): string | null {
      try {
        return spare.get(key) ?? open().getItem(key);
      } catch {
        return null;
      }
    },
    set(key: string, value: string) {
      try {
        open().setItem(key, value);
        spare.delete(key);
      } catch {
        spare.set(key, value);
      }
    },
    remove(key: string) {
      spare.delete(key);
      try {
        open().removeItem(key);
      } catch {
        // Nada foi guardado.
      }
    },
  };
}

/** Fica no aparelho e vale para todas as abas. */
export const kept = shelf(() => localStorage);
/** Fica só nesta aba, e sobrevive a recarregar a página. */
export const tab = shelf(() => sessionStorage);

export function read<T>(from: typeof kept, key: string): T | null {
  try {
    return JSON.parse(from.get(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
