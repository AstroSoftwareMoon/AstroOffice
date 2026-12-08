// Une los diccionarios src/shared/i18n/*.tsv («español<TAB>inglés», «-» = no traducir)
// en src/shared/i18n-en.json, que es lo que carga la app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function buildDict(root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')) {
  const dir = path.join(root, 'src/shared/i18n');
  const out = {};
  const problems = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.tsv')).sort()) {
    fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
      if (!line.trim() || line.startsWith('#')) return;
      const tab = line.indexOf('\t');
      if (tab < 0) { problems.push(`${f}:${i + 1} sin tabulador`); return; }
      const es = line.slice(0, tab).trim().replace(/\\n/g, '\n'); const en = line.slice(tab + 1).trim().replace(/\\n/g, '\n');
      const ph = (s) => new Set(s.match(/\{\d+\}/g) || []);
      if (en !== '-' && [...ph(en)].some((x) => !ph(es).has(x))) problems.push(`${f}:${i + 1} huecos distintos: ${es}`);
      if (es in out) problems.push(`${f}:${i + 1} repetido: ${es}`);
      out[es] = en === '-' ? null : en;
    });
  }
  fs.writeFileSync(path.join(root, 'src/shared/i18n-en.json'), JSON.stringify(out));
  return { count: Object.keys(out).length, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const r = buildDict();
  console.log(`${r.count} textos`);
  if (r.problems.length) { console.error(r.problems.join('\n')); process.exitCode = 1; }
}
