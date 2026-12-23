import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { dizionario, eLingua } from './src/condiviso/lingua.ts';
import { DELLA_PAGINA } from './src/condiviso/lingue/indice.ts';

const qui = (p: string): string => fileURLToPath(new URL(p, import.meta.url));
const { version } = JSON.parse(readFileSync(qui('./version.json'), 'utf8')) as { version: string };

/** Le tabelle delle lingue stanno insieme, una riga per frase; il browser scarica solo la colonna che gli serve. */
const lingue: Plugin = {
  name: 'scoutly-lingue',
  resolveId: (id) => (id.startsWith('virtual:lingua-') ? `\0${id}` : null),
  load: (id) => {
    const l = /^\0virtual:lingua-(\w\w)$/.exec(id)?.[1];
    return eLingua(l) ? `export default ${JSON.stringify(dizionario(DELLA_PAGINA, l))};` : null;
  },
};

export default defineConfig({
  root: qui('./src/web'),
  publicDir: qui('./src/web/public'),
  plugins: [lingue, react()],
  define: { __VERSIONE__: JSON.stringify(version) },
  build: {
    outDir: qui('./sito'), emptyOutDir: true, target: 'es2022', sourcemap: false,
    rollupOptions: {
      input: { app: qui('./src/web/index.html'), sw: qui('./src/web/sw.ts') },
      // Il service worker deve stare nella radice e con un nome fisso.
      output: { entryFileNames: (c) => (c.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
  server: { port: 5173, proxy: { '/api': 'http://localhost:3100', '/accesso': 'http://localhost:3100', '/version.json': 'http://localhost:3100', '/links.json': 'http://localhost:3100' } },
});
