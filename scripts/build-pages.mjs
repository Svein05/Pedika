import { readFile, writeFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';

const source = await readFile(new URL('../pages/worker.ts', import.meta.url), 'utf8');
const result = await transformWithEsbuild(source, 'pages/worker.ts', {
  loader: 'ts', target: 'es2022', format: 'esm', minify: true,
});
await writeFile(new URL('../dist/_worker.js', import.meta.url), result.code);
await writeFile(new URL('../dist/_routes.json', import.meta.url), JSON.stringify({
  version: 1, include: ['/api/*'], exclude: [],
}));
