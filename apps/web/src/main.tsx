import '@fontsource-variable/figtree';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/patrick-hand/latin-400.css';
import '@fontsource/young-serif/latin-400.css';
import '@fontsource/young-serif/latin-ext-400.css';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './game/sound.ts';
import { send } from './game/net.ts';
import { useStore } from './game/store.ts';
import { view } from './scene/view.ts';
import './styles.css';

// As letras dos azulejos são desenhadas com estas fontes: esperar evita letras trocadas.
await Promise.race([
  Promise.all([
    document.fonts.load('64px "Young Serif"'),
    document.fonts.load('64px "Patrick Hand"'),
    document.fonts.load('600 40px "Barlow Condensed"'),
    document.fonts.load('700 64px "Figtree Variable"'),
  ]),
  new Promise((r) => setTimeout(r, 3000)),
]);
if (import.meta.env.DEV) Object.assign(window, { ladrilho: { useStore, view, send } });
createRoot(document.getElementById('root')!).render(<App />);
