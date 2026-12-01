// Extracción segura de .zip (sin dependencias vulnerables): bloquea rutas que
// salgan del destino ("zip slip") y enlaces simbólicos que apunten fuera.
const yauzl = require('yauzl');
// original-fs: acceso a disco sin la capa .asar de Electron (los paquetes contienen app.asar)
const fs = require('original-fs');
const path = require('node:path');

function inside(root, p) {
  const rel = path.relative(root, p);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function extractZip(zipPath, dest, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    yauzl.open(zipPath, { lazyEntries: true, autoClose: true }, (err, zip) => {
      if (err) return reject(err);
      const root = path.resolve(dest);
      fs.mkdirSync(root, { recursive: true });
      let total = 0; let done = 0;
      const entries = zip.entryCount;
      let count = 0;
      zip.on('error', reject);
      zip.on('end', () => resolve({ files: count }));
      zip.on('entry', (entry) => {
        count++;
        const name = entry.fileName.replace(/\\/g, '/');
        const target = path.resolve(root, name);
        if (!inside(root, target)) return reject(new Error('Entrada no permitida en el paquete: ' + name));
        const mode = (entry.externalFileAttributes >>> 16) & 0o177777;
        const isDir = name.endsWith('/') || (mode & 0o170000) === 0o040000;
        const isLink = (mode & 0o170000) === 0o120000;
        if (isDir) { fs.mkdirSync(target, { recursive: true }); return zip.readEntry(); }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        zip.openReadStream(entry, (e2, stream) => {
          if (e2) return reject(e2);
          if (isLink) {
            let linkTarget = '';
            stream.on('data', (d) => { linkTarget += d.toString('utf8'); });
            stream.on('end', () => {
              const resolved = path.resolve(path.dirname(target), linkTarget);
              if (!inside(root, resolved)) return reject(new Error('Enlace simbólico no permitido: ' + name));
              try { fs.rmSync(target, { force: true }); fs.symlinkSync(linkTarget, target); } catch (e3) { return reject(e3); }
              zip.readEntry();
            });
            return;
          }
          const out = fs.createWriteStream(target, { mode: mode & 0o777 ? mode & 0o777 : 0o644 });
          stream.on('data', (d) => { done += d.length; onProgress(done, total, count, entries); });
          stream.on('error', reject);
          out.on('error', reject);
          out.on('finish', () => {
            if (process.platform !== 'win32' && mode & 0o111) { try { fs.chmodSync(target, mode & 0o777); } catch { /* ignorar */ } }
            zip.readEntry();
          });
          stream.pipe(out);
        });
      });
      // tamaño total descomprimido aproximado: se calcula al vuelo
      total = 0;
      zip.readEntry();
    });
  });
}

// Si el zip trae una única carpeta raíz (que no sea un .app de macOS), sube su contenido un nivel.
function flattenSingleRoot(dir) {
  const items = fs.readdirSync(dir).filter((n) => !n.startsWith('__MACOSX'));
  if (items.length === 1 && !items[0].endsWith('.app')) {
    const inner = path.join(dir, items[0]);
    if (fs.statSync(inner).isDirectory()) {
      for (const n of fs.readdirSync(inner)) fs.renameSync(path.join(inner, n), path.join(dir, n));
      fs.rmdirSync(inner);
    }
  }
}

module.exports = { extractZip, flattenSingleRoot };
