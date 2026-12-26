import type * as THREE from 'three';
import type { BoardModel } from './BoardModel.ts';

export interface Table {
  key: string;
  group: THREE.Group;
  /** `born`: quando a grade entrou sozinha, com a mesa já posta; -1 se veio com a mesa. */
  boards: { model: BoardModel; x: number; z: number; born: number }[];
}
/** O que está na mesa agora. Fica num arquivo sem dependências: ao editar a cena, quem lê e quem escreve seguem no mesmo objeto. */
export const table: { current: Table | null } = { current: null };
