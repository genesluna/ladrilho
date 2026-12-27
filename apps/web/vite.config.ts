import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** A cena 3D é o maior arquivo do jogo. Pedida já no HTML, ela baixa junto com o resto, sem esperar as fontes e a tela inicial. */
const earlyScene: Plugin = {
  name: 'ladrilho:early-scene',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const scene = Object.values(bundle ?? {}).find(
        (file) => file.type === 'chunk' && file.facadeModuleId?.endsWith('/scene/Scene.tsx'),
      );
      if (!scene) throw new Error('O build não gerou um arquivo separado para a cena 3D');
      return [
        {
          tag: 'link',
          attrs: {
            rel: 'modulepreload',
            crossorigin: true,
            href: `/${scene.fileName}`,
            fetchpriority: 'low',
          },
          injectTo: 'head',
        },
      ];
    },
  },
};

export default defineConfig({
  plugins: [react(), earlyScene],
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:3001', ws: true }, '/api': 'http://localhost:3001' },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
