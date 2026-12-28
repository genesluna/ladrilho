import type { SceneryId } from '@ladrilho/shared';
import * as THREE from 'three';
import { PAPER, type Cover } from './tile.ts';
import { activeScenery, useStore } from '../game/store.ts';
import {
  bakeBar,
  bakeBench,
  bakeDesk,
  bakeFormica,
  bakeKraft,
  bakeSand,
  bakeStage,
  bakeWood,
  lampMask,
  leafMask,
  palmMask,
  PATCH,
  type Wood,
} from './textures.ts';

/** Caixa de luz do ambiente que o esmalte reflete: cor, força, posição e tamanho. */
type Lamp = [
  color: string,
  power: number,
  pos: [number, number, number],
  size: [number, number, number],
];

/**
 * O que muda de um cenário para outro: só o que está em volta das peças. Porcelana, tinta, dicas e
 * cores dos jogadores são as mesmas em todos, e nada aqui pode reagir ao que se escreve na grade.
 */
interface Look {
  /** Tampo da mesa: a textura e quantas vezes ela se repete. */
  ground: (gl: THREE.WebGLRenderer) => THREE.WebGLRenderTarget;
  repeat: number;
  bump: number;
  roughness: number;
  board: Wood;
  /** O que o tabuleiro é, quando não é uma tábua de madeira. */
  cover?: Exclude<Cover, 'wood'>;
  /** Fundo das casas, em repouso e na palavra ativa. */
  well: [rest: THREE.Color, lit: THREE.Color];
  sun: string;
  /** Cor da luz onde a folhagem faz sombra. */
  shade: THREE.Color;
  leaves: () => THREE.Texture;
  /** Dentro de casa a luz passa pelo caixilho da janela. */
  indoors: boolean;
  sky: string;
  bounce: string;
  /** Paredes do ambiente refletido. */
  walls: string;
  lamps: Lamp[];
}

export const LOOKS: Record<SceneryId, Look> = {
  madeira: {
    ground: (gl) =>
      bakeWood(gl, {
        size: 2048,
        planks: 5,
        dark: '#7a4a26',
        mid: '#a8713f',
        light: '#cf9a5f',
        seam: 1,
      }),
    repeat: 9,
    bump: 0.8,
    roughness: 0.62,
    board: { size: 2048, planks: 1, dark: '#2f1a0f', mid: '#643b20', light: '#8d5a33', seam: 0 },
    well: [new THREE.Color(0.06, 0.031, 0.018), new THREE.Color(0.71, 0.47, 0.23)],
    sun: '#ffe9c9',
    shade: new THREE.Color(0.3, 0.34, 0.44),
    leaves: leafMask,
    indoors: true,
    sky: '#dfe6f2',
    bounce: '#7a5233',
    walls: '#8f7a66',
    lamps: [
      ...[-7.4, -4.2].flatMap((x) =>
        [4.2, 7.6].map((y): Lamp => ['#fff3df', 13, [x, y, -10.5], [2.7, 2.9, 0.2]]),
      ),
      ['#ffd9a6', 7, [8.5, 7, 5], [1.8, 1.2, 1.8]],
      ['#e8eefc', 1.8, [0, 10.8, 3], [9, 0.1, 6]],
    ],
  },
  praia: {
    ground: (gl) => bakeSand(gl, { size: 2048, dark: '#8f6636', mid: '#c79c62', light: '#e2c08a' }),
    repeat: 144 / PATCH,
    bump: 0.5,
    roughness: 0.95,
    // Madeira de barco, pintada de azul e gasta pelo sal.
    board: { size: 2048, planks: 1, dark: '#0b202e', mid: '#173c50', light: '#2f6076', seam: 0 },
    well: [new THREE.Color(0.012, 0.04, 0.055), new THREE.Color(0.78, 0.6, 0.34)],
    sun: '#fff3dc',
    shade: new THREE.Color(0.2, 0.28, 0.4),
    leaves: palmMask,
    indoors: false,
    sky: '#d6ebfa',
    bounce: '#8f6f45',
    walls: '#5f8197',
    lamps: [
      ['#fff6e2', 9, [-7, 7.5, -10], [3.6, 3.6, 0.2]],
      ['#e8f3fc', 1.4, [0, 10.8, 3], [9, 0.1, 6]],
    ],
  },
  boteco: {
    ground: (gl) =>
      bakeBar(gl, {
        size: 2048,
        planks: 4,
        dark: '#160c08',
        mid: '#35200f',
        light: '#5d3d24',
        seam: 1,
      }),
    repeat: 144 / PATCH,
    bump: 0.7,
    roughness: 0.5,
    // Vinho de porta de bar: longe do azul da Praia e do marrom da Madeira.
    board: { size: 2048, planks: 1, dark: '#22040f', mid: '#4b0c22', light: '#74203a', seam: 0 },
    well: [new THREE.Color(0.036, 0.012, 0.016), new THREE.Color(0.78, 0.58, 0.31)],
    sun: '#fff8ee',
    shade: new THREE.Color(0.24, 0.17, 0.15),
    leaves: lampMask,
    indoors: false,
    sky: '#e8e2de',
    bounce: '#6a5648',
    walls: '#6b4c3a',
    lamps: [
      // Luminária de pano e, ao fundo, as lâmpadas do balcão.
      ['#ffe6c4', 5, [-2, 10.4, -3], [4.4, 0.2, 4.4]],
      ...[-7, -3.5, 0, 3.5, 7].map((x): Lamp => ['#ffc27a', 14, [x, 5.5, -10.5], [0.9, 0.9, 0.2]]),
      ['#ffc98a', 4, [8.5, 7, 5], [1.8, 1.2, 1.8]],
    ],
  },
  revista: {
    // Mesa quieta, em cinza-esverdeado: quem fala é a revista aberta em cima dela.
    ground: (gl) =>
      bakeFormica(gl, { size: 2048, dark: '#48534f', mid: '#6d7a75', light: '#a3aea8' }),
    repeat: 144 / PATCH,
    bump: 0,
    roughness: 0.55,
    board: { size: 64, planks: 1, dark: PAPER, mid: PAPER, light: PAPER, seam: 0 },
    cover: 'paper',
    // Papel em branco e, na palavra ativa, marca-texto.
    well: [new THREE.Color(PAPER), new THREE.Color('#f2d95c')],
    sun: '#fff1da',
    shade: new THREE.Color(0.4, 0.42, 0.48),
    leaves: leafMask,
    indoors: true,
    sky: '#e6e9ee',
    bounce: '#7d8078',
    walls: '#93887a',
    lamps: [
      ...[-7.4, -4.2].flatMap((x) =>
        [4.2, 7.6].map((y): Lamp => ['#fff6e8', 12, [x, y, -10.5], [2.7, 2.9, 0.2]]),
      ),
      ['#e8eefc', 1.8, [0, 10.8, 3], [9, 0.1, 6]],
    ],
  },
  biblioteca: {
    ground: (gl) =>
      bakeDesk(gl, {
        size: 2048,
        planks: 1,
        dark: '#1c0c07',
        mid: '#421d10',
        light: '#6b3a22',
        seam: 0,
      }),
    repeat: 144 / PATCH,
    bump: 0.15,
    roughness: 0.4,
    // Verde de encadernação, que nenhum outro tabuleiro usa.
    board: { size: 2048, planks: 1, dark: '#04160d', mid: '#0f3a26', light: '#2b6a4a', seam: 0 },
    cover: 'book',
    well: [new THREE.Color(0.01, 0.028, 0.019), new THREE.Color(0.78, 0.6, 0.34)],
    sun: '#fff4e2',
    shade: new THREE.Color(0.27, 0.17, 0.11),
    leaves: lampMask,
    indoors: false,
    sky: '#ece2d4',
    bounce: '#5f4a3a',
    walls: '#5e4430',
    lamps: [
      // Abajur à esquerda e, ao fundo, as arandelas entre as estantes.
      ['#ffe2b0', 5, [-7.5, 6.5, -5], [2.6, 1.4, 2.6]],
      ...[-6, 0, 6].map((x): Lamp => ['#ffcf90', 11, [x, 6, -10.5], [1, 1.5, 0.2]]),
      ['#f3ead8', 2, [0, 10.8, 3], [7, 0.1, 5]],
    ],
  },
  atelie: {
    ground: (gl) =>
      bakeKraft(gl, { size: 2048, dark: '#5c4630', mid: '#86694a', light: '#a78a67' }),
    repeat: 144 / PATCH,
    bump: 0.25,
    roughness: 0.94,
    // Grafite: neutro, para as cores em volta aparecerem.
    board: { size: 1024, planks: 1, dark: '#14161a', mid: '#25282f', light: '#3b404a', seam: 0 },
    cover: 'tin',
    well: [new THREE.Color(0.021, 0.023, 0.028), new THREE.Color(0.78, 0.6, 0.34)],
    sun: '#fff5e6',
    shade: new THREE.Color(0.38, 0.4, 0.46),
    leaves: leafMask,
    indoors: true,
    sky: '#e6ebf2',
    bounce: '#7d6c58',
    walls: '#a39a8e',
    lamps: [
      // Janelão de ateliê, de fora a fora.
      ...[-7.6, -3.8, 0, 3.8].map((x): Lamp => ['#f6f8ff', 9, [x, 6, -10.5], [3.2, 5.4, 0.2]]),
      ['#eef2fc', 1.8, [0, 10.8, 3], [9, 0.1, 6]],
    ],
  },
  laboratorio: {
    ground: (gl) =>
      bakeBench(gl, { size: 2048, dark: '#123a3c', mid: '#1f5554', light: '#33736e' }),
    repeat: 144 / PATCH,
    bump: 0,
    roughness: 0.75,
    // Aço escurecido: claro, disputaria com as plaquinhas de dica.
    board: { size: 1024, planks: 1, dark: '#2f363c', mid: '#434c53', light: '#59636b', seam: 0 },
    cover: 'steel',
    well: [new THREE.Color(0.014, 0.02, 0.026), new THREE.Color(0.78, 0.6, 0.34)],
    sun: '#eef3fb',
    shade: new THREE.Color(0.42, 0.48, 0.54),
    leaves: lampMask,
    indoors: false,
    sky: '#e2ebf5',
    bounce: '#525e68',
    walls: '#333d45',
    lamps: [
      // Uma lâmpada tubular, só na lateral: sobre a mesa, o reflexo dela cobriria a tinta das dicas.
      ['#eef5ff', 6, [10, 7, 0], [0.2, 0.6, 13]],
    ],
  },
  palco: {
    ground: (gl) =>
      bakeStage(gl, {
        size: 2048,
        planks: 12,
        dark: '#1a1215',
        mid: '#33242a',
        light: '#553c40',
        seam: 1,
      }),
    repeat: 144 / PATCH,
    bump: 0.5,
    roughness: 0.7,
    // Roxo de laca, que nenhum outro tabuleiro usa.
    board: { size: 1024, planks: 1, dark: '#2a1040', mid: '#3d1a5a', light: '#54297a', seam: 0 },
    cover: 'marquee',
    well: [new THREE.Color(0.022, 0.012, 0.036), new THREE.Color(0.78, 0.6, 0.34)],
    sun: '#fff6ea',
    shade: new THREE.Color(0.36, 0.3, 0.42),
    leaves: lampMask,
    indoors: false,
    sky: '#ece6f2',
    bounce: '#4d3a48',
    walls: '#3a2c3a',
    lamps: [
      // Refletores da coxia, só na lateral: de cima, o reflexo cobriria a tinta das dicas.
      ['#ffe2b8', 6, [10, 7, -2], [0.2, 1.6, 1.6]],
      ['#ffe2b8', 6, [10, 7, 3], [0.2, 1.6, 1.6]],
    ],
  },
};

export const useScenery = () => useStore(activeScenery);
export const useLook = () => LOOKS[useScenery()];
