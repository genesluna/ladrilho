import react from '@vitejs/plugin-react';
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite';

const link = (attrs: HtmlTagDescriptor['attrs']): HtmlTagDescriptor => ({
  tag: 'link',
  attrs: { crossorigin: true, ...attrs },
  injectTo: 'head',
});

/**
 * Pede já no HTML o que o navegador só descobriria depois. A letra da interface chega antes da tela inicial, que
 * assim não troca de fonte à vista. A cena 3D, o maior arquivo do jogo, baixa sem esperar a vez de ser montada.
 */
const early: Plugin = {
  name: 'ladrilho:early',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler(_html, { bundle }) {
      const files = Object.values(bundle ?? {});
      const font = files.find((file) => /figtree-latin-wght-normal.*\.woff2$/.test(file.fileName));
      const scene = files.find(
        (file) => file.type === 'chunk' && file.facadeModuleId?.endsWith('/scene/Scene.tsx'),
      );
      if (!font) throw new Error('O build não gerou o arquivo da fonte da interface');
      if (!scene) throw new Error('O build não gerou um arquivo separado para a cena 3D');
      return [
        link({ rel: 'preload', as: 'font', type: 'font/woff2', href: `/${font.fileName}` }),
        link({ rel: 'modulepreload', href: `/${scene.fileName}`, fetchpriority: 'low' }),
      ];
    },
  },
};

export default defineConfig({
  plugins: [react(), early],
  server: {
    port: 5173,
    proxy: { '/ws': { target: 'ws://localhost:3001', ws: true }, '/api': 'http://localhost:3001' },
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
