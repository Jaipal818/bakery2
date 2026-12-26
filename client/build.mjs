// Builds client/dist with esbuild and Tailwind CSS.
import * as esbuild from 'esbuild';
import { compile } from 'tailwindcss';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
process.chdir(import.meta.dirname);

fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('src/public', 'dist', { recursive: true });

const out = await esbuild.build({ entryPoints: ['src/main.jsx'], bundle: true, minify: true, format: 'esm', jsx: 'automatic',
  outdir: 'dist/assets', entryNames: '[name]-[hash]', metafile: true, define: { 'process.env.NODE_ENV': '"production"' } });
const js = Object.keys(out.metafile.outputs).find((f) => f.endsWith('.js')).replace('dist', '');

const sources = fs.readdirSync('src', { recursive: true }).filter((f) => f.endsWith('.jsx')).map((f) => fs.readFileSync(path.join('src', f), 'utf8')).join('\n');
const tw = await compile(fs.readFileSync('src/styles.css', 'utf8'), {
  base: process.cwd(),
  loadStylesheet: async (id) => {
    const file = require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
    return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') };
  },
});
const css = tw.build([...new Set(sources.split(/[\s"'`{}]+/))]);
const min = await esbuild.transform(css, { loader: 'css', minify: true });
fs.writeFileSync('dist/assets/styles.css', min.code);
fs.writeFileSync('dist/index.html', fs.readFileSync('src/index.html', 'utf8').replace('__JS__', js).replace('__CSS__', `/assets/styles.css?v=${Date.now()}`));
console.log('built client/dist');
