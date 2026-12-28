import { THEMES, type ThemeId } from '@ladrilho/shared';

/** Os temas pedidos numa linha de comando. O nome errado seguiria até o fim, medindo uma mesa que não existe. */
export function asThemes(ids: string[]): ThemeId[] {
  const strange = ids.filter((id) => !THEMES.some((t) => t.id === id));
  if (strange.length)
    throw new Error(
      `Tema desconhecido: "${strange.join('", "')}". Use: ${THEMES.map((t) => t.id).join(', ')}`,
    );
  if (ids.length > 1 && ids.includes('mistura'))
    throw new Error('A Mistura já é de todos os temas: peça só "mistura"');
  return ids as ThemeId[];
}
