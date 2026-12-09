// Compila (bundle) el proceso principal, el preload y la interfaz de cada app con esbuild.
// Uso: node scripts/build.mjs [writer sheets slides notes installer] [--watch] [--dev]
import * as esbuild from 'esbuild';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDict } from './i18n-build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALL = ['writer', 'sheets', 'slides', 'notes', 'mail', 'contacts', 'agenda', 'tasks', 'vault', 'ai', 'pdf', 'board', 'finance', 'clip', 'photo', 'draw', 'audio', 'installer'];
const args = process.argv.slice(2);
const dev = args.includes('--dev');
const targets = args.filter((a) => !a.startsWith('--'));
const ids = targets.length ? targets : ALL;

const srcDir = (id) => path.join(root, id === 'installer' ? 'src/installer' : `src/apps/${id}`);

async function buildOne(id) {
  const out = path.join(root, 'dist', id);
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });
  const common = { bundle: true, minify: !dev, sourcemap: dev ? 'inline' : false, logLevel: 'warning', legalComments: 'none' };
  await Promise.all([
    esbuild.build({ ...common, entryPoints: [path.join(srcDir(id), 'main.js')], outfile: path.join(out, 'main.js'), platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'original-fs'] }),
    esbuild.build({ ...common, entryPoints: [id === 'installer' ? path.join(srcDir(id), 'preload.js') : path.join(root, 'src/main/preload.js')], outfile: path.join(out, 'preload.js'), platform: 'node', format: 'cjs', target: 'node22', external: ['electron', 'original-fs'] }),
    esbuild.build({
      ...common, entryPoints: [path.join(srcDir(id), 'renderer.js')], outfile: path.join(out, 'renderer.js'), platform: 'browser', format: 'esm', target: 'chrome120',
      loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.png': 'file', '.svg': 'text' }, assetNames: 'assets/[name]-[hash]',
      define: { 'process.env.NODE_ENV': '"production"', global: 'globalThis' },
    }),
  ]);
  await fs.copyFile(path.join(srcDir(id), 'index.html'), path.join(out, 'index.html'));
  await fs.copyFile(path.join(root, 'build/icons', `${id}.png`), path.join(out, 'icon.png'));
  if (id === 'pdf') {
    // pdf.js: worker, mapas de caracteres, fuentes estándar y decodificadores wasm
    const pj = path.join(root, 'node_modules/pdfjs-dist');
    await fs.copyFile(path.join(pj, 'build/pdf.worker.min.mjs'), path.join(out, 'pdf.worker.min.mjs'));
    for (const d of ['cmaps', 'standard_fonts', 'wasm']) await fs.cp(path.join(pj, d), path.join(out, 'pdfjs', d), { recursive: true });
  }
  if (id === 'installer') {
    // iconos de cada app para los accesos directos de Linux
    await fs.mkdir(path.join(out, 'icons'), { recursive: true });
    for (const a of ALL.filter((x) => x !== 'installer')) await fs.copyFile(path.join(root, 'build/icons', `${a}.png`), path.join(out, 'icons', `${a}.png`));
  }
  console.log(`✔ ${id}`);
}

{ const d = buildDict(root); if (d.problems.length) console.warn('⚠ diccionario:\n' + d.problems.join('\n')); }
for (const id of ids) await buildOne(id);
