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

if (import.meta.env.DEV) Object.assign(window, { ladrilho: { useStore, view, send } });
createRoot(document.getElementById('root')!).render(<App />);
