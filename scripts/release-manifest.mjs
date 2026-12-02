// Genera astrooffice-manifest.json (nombre, tamaño y SHA-256 de cada archivo de la versión).
// El instalador lo usa cuando no puede consultar la API de GitHub (p. ej. por el límite de consultas).
// Uso: node scripts/release-manifest.mjs <carpeta> <versión>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [dir, version] = process.argv.slice(2);
const files = fs.readdirSync(dir).filter((n) => !['SHA256SUMS.txt', 'astrooffice-manifest.json'].includes(n)).sort().map((name) => {
  const buf = fs.readFileSync(path.join(dir, name));
  return { name, size: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex') };
});
fs.writeFileSync(path.join(dir, 'astrooffice-manifest.json'), JSON.stringify({ format: 'astrooffice-release', version, files }, null, 1));
console.log(`manifiesto: ${files.length} archivos`);
