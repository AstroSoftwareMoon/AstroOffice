// Instalador modular de AstroOffice: elige qué apps instalar y las descarga
// desde GitHub Releases (o desde paquetes locales para instalar sin conexión).
const { app, BrowserWindow, ipcMain, dialog, shell, net, nativeTheme, Menu, screen } = require('electron');
const path = require('node:path');
// original-fs evita que Electron trate los app.asar de los paquetes como carpetas
const fs = require('original-fs');
const asarFs = require('node:fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { extractZip, flattenSingleRoot } = require('./extract.js');
const { t } = require('../shared/i18n.js');
const { resolveLang, registerLangIPC } = require('../main/lang.js');

const REPO = 'AstroSoftwareMoon/AstroOffice';
const SUITE = 'AstroOffice';
const APP_META = {
  writer: { name: 'AstroWriter', ext: 'awd' },
  sheets: { name: 'AstroSheets', ext: 'asx' },
  slides: { name: 'AstroSlides', ext: 'asl' },
  notes: { name: 'AstroNotes', ext: null },
  mail: { name: 'AstroMail', ext: null },
  agenda: { name: 'AstroAgenda', ext: null },
  pdf: { name: 'AstroPDF', ext: null },
  board: { name: 'AstroBoard', ext: 'aboard' },
  clip: { name: 'AstroClip', ext: 'acp' },
  photo: { name: 'AstroPhoto', ext: 'aph' },
  finance: { name: 'AstroFinance', ext: 'afin' },
  tasks: { name: 'AstroTasks', ext: 'atask' },
  contacts: { name: 'AstroContacts', ext: null },
  vault: { name: 'AstroVault', ext: 'avault' },
  ai: { name: 'AstroAI', ext: null },
  draw: { name: 'AstroDraw', ext: 'adraw' },
  audio: { name: 'AstroAudio', ext: null },
};
const plat = process.platform === 'win32' ? 'win' : process.platform === 'darwin' ? 'mac' : 'linux';
const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
const uninstallMode = process.argv.includes('--uninstall');
// En desarrollo, la versión es la de package.json (empaquetado la pone electron-builder).
const APP_VERSION = () => (app.isPackaged ? app.getVersion() : require('../../package.json').version);
const SETUP_ASSET = (v) => ({ win: `AstroOffice-Setup-${v}-win-x64.exe`, mac: `AstroOffice-Setup-${v}-mac-${arch}.dmg`, linux: `AstroOffice-Setup-${v}-linux-x86_64.AppImage` }[plat]);

app.setName('AstroOffice Setup');
if (process.platform === 'win32') app.setAppUserModelId('com.astrosoftwaremoon.astrooffice.setup');
if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
const statePath = () => path.join(app.getPath('userData'), 'installer-state.json');
const readJSON = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };
const writeJSON = (p, v) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v, null, 2)); };

function defaultDir() {
  if (plat === 'win') return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', SUITE);
  if (plat === 'mac') return path.join(os.homedir(), 'Applications', SUITE);
  return path.join(os.homedir(), '.local', 'share', SUITE);
}
function installDir() { return readJSON(statePath(), {})?.dir || defaultDir(); }
const manifestPath = (dir) => path.join(dir, 'astrooffice.json');
function manifest(dir = installDir()) { return readJSON(manifestPath(dir), { components: {} }); }

function exePath(dir, id) {
  const name = APP_META[id].name;
  if (plat === 'win') return path.join(dir, name, `${name}.exe`);
  if (plat === 'mac') return path.join(dir, `${name}.app`);
  return path.join(dir, name, name.toLowerCase());
}
// Ruta real de este ejecutable (el .exe portátil, el AppImage o el .app de macOS).
function selfPath() {
  if (process.env.PORTABLE_EXECUTABLE_FILE) return process.env.PORTABLE_EXECUTABLE_FILE;
  if (process.env.APPIMAGE) return process.env.APPIMAGE;
  const exe = app.getPath('exe');
  if (plat === 'mac') { const i = exe.indexOf('.app/'); return i > 0 ? exe.slice(0, i + 4) : exe; }
  return exe;
}
const launcherTarget = (dir) => path.join(dir, { win: 'AstroOffice.exe', mac: 'AstroOffice.app', linux: 'AstroOffice.AppImage' }[plat]);
const inside = (root, p) => { const r = path.relative(path.resolve(root), path.resolve(p)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
const isPackaged = () => app.isPackaged && fs.existsSync(selfPath());
function launcherMode() {
  if (process.argv.includes('--launcher')) return true;
  if (process.argv.includes('--uninstall')) return false;
  const dir = installDir();
  return fs.existsSync(manifestPath(dir)) && isPackaged() && inside(dir, selfPath());
}
function compDir(dir, id) { return plat === 'mac' ? path.join(dir, `${APP_META[id].name}.app`) : path.join(dir, APP_META[id].name); }
const assetName = (id, version) => `${APP_META[id].name}-${version}-${plat}-${arch}.zip`;

function packagesDirs() {
  const base = process.env.PORTABLE_EXECUTABLE_DIR || (process.env.APPIMAGE ? path.dirname(process.env.APPIMAGE) : path.dirname(app.getPath('exe')));
  return [path.join(base, 'packages'), base, path.join(process.cwd(), 'packages')];
}
function localPackages() {
  const found = {};
  for (const d of packagesDirs()) {
    let names = [];
    try { names = fs.readdirSync(d); } catch { continue; }
    for (const id of Object.keys(APP_META)) {
      const re = new RegExp(`^${APP_META[id].name}-([\\d.]+(?:-[\\w.]+)?)-${plat}-${arch}\\.zip$`);
      for (const n of names) { const m = re.exec(n); if (m && !found[id]) found[id] = { path: path.join(d, n), version: m[1], size: fs.statSync(path.join(d, n)).size }; }
    }
  }
  return found;
}

/* ---------------------------------------------------------- GitHub */
const UA = { 'User-Agent': 'AstroOffice-Installer' };
const timeout = (ms) => AbortSignal.timeout(ms);
async function fetchJSON(url) {
  const r = await net.fetch(url, { headers: { Accept: 'application/vnd.github+json', ...UA }, signal: timeout(15000) });
  if (r.status === 403 || r.status === 429) throw new Error(t('GitHub limitó temporalmente las consultas desde tu red'));
  if (!r.ok) throw new Error(t('GitHub respondió {0}', r.status));
  return r.json();
}
const dl = (tag, name) => `https://github.com/${REPO}/releases/download/${tag}/${encodeURIComponent(name)}`;
function parseSums(text) {
  const out = {};
  for (const line of text.split('\n')) { const m = /^([a-f0-9]{64})\s+\*?(.+)$/.exec(line.trim()); if (m) out[m[2].trim()] = m[1]; }
  return out;
}
// Vía 1: API de GitHub (lista todas las versiones, con tamaños).
async function releasesAPI() {
  if (process.env.ASTRO_INSTALLER_NO_API) throw new Error(t('API desactivada (prueba)'));
  const list = await fetchJSON(`https://api.github.com/repos/${REPO}/releases?per_page=15`);
  return list.filter((r) => !r.draft).map((r) => ({
    tag: r.tag_name, version: r.tag_name.replace(/^v/, ''), name: r.name || r.tag_name, prerelease: r.prerelease, published: r.published_at, page: r.html_url, notes: (r.body || '').slice(0, 4000),
    assets: r.assets.map((a) => ({ name: a.name, size: a.size, url: a.browser_download_url })), source: 'api',
  }));
}
// Vía 2 (respaldo sin API): sigue la redirección pública de «latest» y lee el manifiesto
// o SHA256SUMS.txt de la versión. No está sujeta al límite de consultas de la API.
async function releasesWeb() {
  const latest = (name) => `https://github.com/${REPO}/releases/latest/download/${encodeURIComponent(name)}`;
  let files;
  const man = await net.fetch(latest('astrooffice-manifest.json'), { headers: UA, signal: timeout(20000) }).catch(() => null);
  if (man?.ok) files = (await man.json()).files;
  else {
    const sr = await net.fetch(latest('SHA256SUMS.txt'), { headers: UA, signal: timeout(20000) });
    if (sr.status === 404) return [];
    if (!sr.ok) throw new Error(t('GitHub respondió {0}', sr.status));
    files = Object.entries(parseSums(await sr.text())).map(([name, sha256]) => ({ name, sha256, size: 0 }));
    // Tamaños de los paquetes de este equipo (para calcular espacio y progreso)
    await Promise.all(files.filter((f) => f.name.endsWith(`-${plat}-${arch}.zip`)).map(async (f) => {
      try {
        const g = await net.fetch(latest(f.name), { headers: { ...UA, Range: 'bytes=0-0' }, signal: timeout(15000) });
        f.size = +((g.headers.get('content-range') || '').split('/')[1]) || 0;
        g.body?.cancel?.();
      } catch { /* sin tamaño */ }
    }));
  }
  const version = files.map((f) => /^AstroOffice-Setup-(.+?)-(win|mac|linux)-/.exec(f.name)?.[1] || /^Astro\w+-(\d[^-]*)-(win|mac|linux)-/.exec(f.name)?.[1]).find(Boolean);
  if (!version) throw new Error(t('No se pudo identificar la última versión'));
  const tag = 'v' + version;
  return [{ tag, version, name: `AstroOffice ${tag}`, prerelease: false, page: `https://github.com/${REPO}/releases/tag/${tag}`, notes: '',
    assets: files.map((f) => ({ name: f.name, size: f.size, url: dl(tag, f.name) })), sums: Object.fromEntries(files.filter((f) => f.sha256).map((f) => [f.name, f.sha256])), source: 'web' }];
}
async function releases() {
  try { return await releasesAPI(); } catch (apiErr) {
    try { return await releasesWeb(); } catch (webErr) {
      throw new Error(t('{0}. Respaldo: {1}', apiErr.message, webErr.message).replace(/fetch failed|net::ERR_[A-Z_]+/g, (x) => (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED/.test(x) ? t('sin conexión a internet') : x)));
    }
  }
}
async function checksums(rel) {
  if (rel.sums && Object.keys(rel.sums).length) return rel.sums;
  const a = rel.assets.find((x) => x.name === 'SHA256SUMS.txt');
  if (!a) return {};
  const r = await net.fetch(a.url, { headers: UA, signal: timeout(20000) });
  return r.ok ? parseSums(await r.text()) : {};
}

/* ---------------------------------------------------------- Descarga */
async function download(url, dest, onProgress, signal) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await net.fetch(url, { signal });
      if (!r.ok) throw new Error(t('Descarga fallida ({0})', r.status));
      const total = +r.headers.get('content-length') || 0;
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(dest);
      const reader = r.body.getReader();
      let got = 0; const t0 = Date.now();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        hash.update(value);
        if (!out.write(Buffer.from(value))) await new Promise((res) => out.once('drain', res));
        got += value.length;
        onProgress(got, total, got / Math.max(0.001, (Date.now() - t0) / 1000));
      }
      await new Promise((res, rej) => out.end((e) => (e ? rej(e) : res())));
      return hash.digest('hex');
    } catch (e) {
      lastErr = e;
      if (signal?.aborted) throw new Error(t('Instalación cancelada'));
      await new Promise((res) => setTimeout(res, 1200 * attempt));
    }
  }
  throw lastErr;
}
function sha256File(p) {
  return new Promise((res, rej) => { const h = crypto.createHash('sha256'); fs.createReadStream(p).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej); });
}

/* ---------------------------------------------------------- Integración con el sistema */
const run = (cmd, args) => new Promise((res) => execFile(cmd, args, { windowsHide: true }, (err, stdout) => res(err ? null : stdout)));
function startMenuDir() { return path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', SUITE); }
function linuxDesktopFile(id) { return path.join(os.homedir(), '.local', 'share', 'applications', `astrooffice-${id}.desktop`); }

async function integrate(dir, id, opts) {
  const name = APP_META[id].name;
  const exe = exePath(dir, id);
  const created = [];
  if (plat === 'win') {
    const lnk = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); shell.writeShortcutLink(p, 'create', { target: exe, icon: exe, iconIndex: 0, description: name, appUserModelId: `com.astrosoftwaremoon.${id}` }); created.push(p); };
    if (opts.desktop) lnk(path.join(app.getPath('desktop'), `${name}.lnk`));
    if (opts.startMenu) lnk(path.join(startMenuDir(), `${name}.lnk`));
    const ext = APP_META[id].ext;
    if (opts.associate && ext) {
      const prog = `AstroOffice.${ext}`;
      await run('reg', ['add', `HKCU\\Software\\Classes\\.${ext}`, '/ve', '/d', prog, '/f']);
      await run('reg', ['add', `HKCU\\Software\\Classes\\${prog}`, '/ve', '/d', `Documento de ${name}`, '/f']);
      await run('reg', ['add', `HKCU\\Software\\Classes\\${prog}\\DefaultIcon`, '/ve', '/d', `"${exe}",0`, '/f']);
      await run('reg', ['add', `HKCU\\Software\\Classes\\${prog}\\shell\\open\\command`, '/ve', '/d', `"${exe}" "%1"`, '/f']);
    }
  } else if (plat === 'linux') {
    const iconDir = path.join(dir, 'icons');
    fs.mkdirSync(iconDir, { recursive: true });
    const icon = path.join(iconDir, `${id}.png`);
    fs.writeFileSync(icon, asarFs.readFileSync(path.join(__dirname, 'icons', `${id}.png`)));
    let noSandbox = '';
    try { if (fs.readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim() === '1') noSandbox = ' --no-sandbox'; } catch { /* sin restricción */ }
    const entry = `[Desktop Entry]\nType=Application\nName=${name}\nComment=${opts.comment || ''}\nExec="${exe}"${noSandbox} %U\nIcon=${icon}\nTerminal=false\nCategories=Office;\nStartupWMClass=${name}\n`;
    const df = linuxDesktopFile(id);
    fs.mkdirSync(path.dirname(df), { recursive: true });
    if (opts.startMenu) { fs.writeFileSync(df, entry, { mode: 0o755 }); created.push(df); }
    if (opts.desktop) {
      const desk = path.join(app.getPath('desktop'), `${name}.desktop`);
      try { fs.writeFileSync(desk, entry, { mode: 0o755 }); created.push(desk); run('gio', ['set', desk, 'metadata::trusted', 'true']); } catch { /* sin escritorio */ }
    }
    run('update-desktop-database', [path.dirname(df)]);
  } else if (plat === 'mac') {
    run('xattr', ['-dr', 'com.apple.quarantine', exe]);
    if (opts.desktop) {
      const link = path.join(app.getPath('desktop'), name + '.app');
      try { fs.rmSync(link, { force: true }); fs.symlinkSync(exe, link); created.push(link); } catch { /* ignorar */ }
    }
  }
  return created;
}

// El instalador se copia a la carpeta de instalación y pasa a ser el launcher «AstroOffice».
async function installLauncher(dir, opts = {}) {
  const target = launcherTarget(dir);
  const src = selfPath();
  if (isPackaged() && path.resolve(src) !== path.resolve(target)) {
    try {
      if (plat === 'mac') { fs.rmSync(target, { recursive: true, force: true }); fs.cpSync(src, target, { recursive: true, verbatimSymlinks: true }); run('xattr', ['-dr', 'com.apple.quarantine', target]); }
      else { const tmpT = target + '.new'; fs.copyFileSync(src, tmpT); if (plat === 'linux') fs.chmodSync(tmpT, 0o755); try { fs.renameSync(tmpT, target); } catch { fs.copyFileSync(tmpT, target); fs.rmSync(tmpT, { force: true }); } }
    } catch (e) { if (!fs.existsSync(target)) return null; }
  }
  if (!fs.existsSync(target)) return null;
  const created = [];
  if (plat === 'win') {
    const lnk = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); shell.writeShortcutLink(p, 'create', { target, args: '--launcher', icon: target, iconIndex: 0, description: 'AstroOffice: tus apps y actualizaciones', appUserModelId: 'com.astrosoftwaremoon.astrooffice.setup' }); created.push(p); };
    if (opts.desktop !== false) lnk(path.join(app.getPath('desktop'), 'AstroOffice.lnk'));
    if (opts.startMenu !== false) lnk(path.join(startMenuDir(), 'AstroOffice.lnk'));
  } else if (plat === 'linux') {
    const iconDir = path.join(dir, 'icons'); fs.mkdirSync(iconDir, { recursive: true });
    const icon = path.join(iconDir, 'astrooffice.png');
    fs.writeFileSync(icon, asarFs.readFileSync(path.join(__dirname, 'icon.png')));
    let noSandbox = '';
    try { if (fs.readFileSync('/proc/sys/kernel/apparmor_restrict_unprivileged_userns', 'utf8').trim() === '1') noSandbox = ' --no-sandbox'; } catch { /* sin restricción */ }
    const entry = `[Desktop Entry]\nType=Application\nName=AstroOffice\nComment=${t('Tus apps de AstroOffice y sus actualizaciones')}\nExec="${target}" --launcher${noSandbox}\nIcon=${icon}\nTerminal=false\nCategories=Office;\n`;
    const df = linuxDesktopFile('launcher'); fs.mkdirSync(path.dirname(df), { recursive: true });
    if (opts.startMenu !== false) { fs.writeFileSync(df, entry, { mode: 0o755 }); created.push(df); }
    if (opts.desktop !== false) { const desk = path.join(app.getPath('desktop'), 'AstroOffice.desktop'); try { fs.writeFileSync(desk, entry, { mode: 0o755 }); created.push(desk); run('gio', ['set', desk, 'metadata::trusted', 'true']); } catch { /* sin escritorio */ } }
  } else if (plat === 'mac' && opts.desktop !== false) {
    const link = path.join(app.getPath('desktop'), 'AstroOffice.app');
    try { fs.rmSync(link, { force: true }); fs.symlinkSync(target, link); created.push(link); } catch { /* ignorar */ }
  }
  return { path: target, version: APP_VERSION(), shortcuts: created };
}

async function registerUninstall(dir, m) {
  if (plat !== 'win') return;
  const setup = m.launcher?.path || launcherTarget(dir);
  if (!fs.existsSync(setup)) return;
  const key = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${SUITE}`;
  const size = Object.values(m.components).reduce((a, c) => a + (c.size || 0), 0);
  const vals = [['DisplayName', 'REG_SZ', SUITE], ['DisplayVersion', 'REG_SZ', m.version || '1.0.0'], ['Publisher', 'REG_SZ', 'AstroSoftwareMoon'],
    ['DisplayIcon', 'REG_SZ', `"${setup}",0`], ['InstallLocation', 'REG_SZ', dir], ['UninstallString', 'REG_SZ', `"${setup}" --uninstall`],
    ['ModifyPath', 'REG_SZ', `"${setup}"`], ['URLInfoAbout', 'REG_SZ', `https://github.com/${REPO}`], ['NoRepair', 'REG_DWORD', '1'], ['EstimatedSize', 'REG_DWORD', String(Math.round(size / 1024))]];
  for (const [n, t, v] of vals) await run('reg', ['add', key, '/v', n, '/t', t, '/d', v, '/f']);
}

/* ---------------------------------------------------------- Instalar / desinstalar */
// El progreso llega con cada trozo descargado y cada archivo extraído (cientos por segundo): a la ventana
// se manda como mucho cada 80 ms por app y fase. Los cambios de fase se mandan siempre.
function progressSender(extra = {}) {
  const last = new Map();
  return (ev) => {
    ev = { ...extra, ...ev };
    if (ev.phase === 'download' || ev.phase === 'extract') {
      const k = ev.id + ':' + ev.phase; const now = Date.now();
      if (now - (last.get(k) ?? -Infinity) < 80) return;
      last.set(k, now);
    }
    win?.webContents.send('inst:progress', ev);
  };
}
let abort = null;
async function install({ components, dir, options, version }) {
  const send = progressSender();
  const ctl = new AbortController(); // propio de esta instalación (si hubiera otra, no se pisan)
  abort = ctl;
  dir = path.resolve(dir);
  fs.mkdirSync(dir, { recursive: true });
  writeJSON(statePath(), { dir });
  const m = manifest(dir);
  m.version = version || m.version;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'astrooffice-'));
  // Restos de una actualización anterior que no se pudieron borrar (estaban bloqueados)
  try { for (const n of fs.readdirSync(dir)) if (/\.old-\d+$/.test(n)) fs.rm(path.join(dir, n), { recursive: true, force: true, maxRetries: 3 }, () => {}); } catch { /* nada que limpiar */ }
  const results = [];
  try {
    for (const c of components) {
      const id = c.id;
      try {
        let zip = c.localPath;
        if (!zip) {
          zip = path.join(tmp, path.basename(new URL(c.url).pathname));
          send({ id, phase: 'download', received: 0, total: c.size || 0 });
          const digest = await download(c.url, zip, (got, total, speed) => send({ id, phase: 'download', received: got, total: total || c.size, speed }), ctl.signal);
          if (c.sha256) {
            send({ id, phase: 'verify' });
            if (digest !== c.sha256) throw new Error(t('La suma de verificación SHA-256 no coincide: el archivo está dañado.'));
          }
        } else if (c.sha256) {
          send({ id, phase: 'verify' });
          if ((await sha256File(zip)) !== c.sha256) throw new Error(t('El paquete local no supera la verificación SHA-256.'));
        }
        if (ctl.signal.aborted) throw new Error(t('Instalación cancelada'));
        send({ id, phase: 'extract', done: 0 });
        const target = compDir(dir, id);
        const staging = path.join(tmp, id + '-x');
        fs.rmSync(staging, { recursive: true, force: true });
        await extractZip(zip, staging, (done, _t, n, total) => send({ id, phase: 'extract', files: n, totalFiles: total, done }));
        flattenSingleRoot(staging);
        let from = staging;
        if (plat === 'mac') {
          const appBundle = fs.readdirSync(staging).find((n) => n.endsWith('.app'));
          if (!appBundle) throw new Error(t('El paquete no contiene una aplicación de macOS'));
          from = path.join(staging, appBundle);
        }
        await replaceDir(from, target);
        send({ id, phase: 'shortcut' });
        const created = await integrate(dir, id, options);
        // Los accesos que ya había (p. ej. el del escritorio de la primera instalación) se siguen recordando
        // aunque esta vez no se hayan creado: si no, al desinstalar se quedaban en el escritorio.
        const shortcuts = [...new Set([...created, ...(m.components[id]?.shortcuts || []).filter((p) => fs.existsSync(p))])];
        m.components[id] = { version: c.version || version, path: target, exe: exePath(dir, id), installedAt: new Date().toISOString(), size: c.size || 0, shortcuts };
        writeJSON(manifestPath(dir), m);
        send({ id, phase: 'done' });
        results.push({ id, ok: true });
      } catch (e) {
        const msg = e.code === 'EBUSY' || e.code === 'EPERM' ? 'La aplicación está abierta. Ciérrala y vuelve a intentarlo.' : e.message;
        send({ id, phase: 'error', error: msg });
        results.push({ id, ok: false, error: msg });
        if (ctl.signal.aborted) break;
      }
    }
    if (results.some((r) => r.ok) || m.launcher) {
      const l = await installLauncher(dir, options);
      if (l) { for (const sc of m.launcher?.shortcuts || []) if (!l.shortcuts.includes(sc)) fs.rmSync(sc, { force: true }); m.launcher = l; writeJSON(manifestPath(dir), m); }
    }
    await registerUninstall(dir, m);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (abort === ctl) abort = null;
  }
  return results;
}
// Pone la carpeta nueva de una app en lugar de la vieja sin dejarla a medias: primero aparta la vieja
// (si la app está abierta, Windows no deja moverla y no se ha borrado nada), luego coloca la nueva y por
// último borra la vieja. Si algo falla, se deja la vieja como estaba. Reintenta unos segundos porque el
// antivirus suele bloquear un momento los archivos recién extraídos.
async function replaceDir(from, target) {
  const retry = async (fn) => { for (let i = 0; ; i++) { try { return fn(); } catch (e) { if (i >= 8 || !['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'].includes(e.code)) throw e; await new Promise((r) => setTimeout(r, 400)); } } };
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const old = fs.existsSync(target) ? `${target}.old-${Date.now()}` : null;
  if (old) await retry(() => fs.renameSync(target, old));
  try {
    try { await retry(() => fs.renameSync(from, target)); } catch (e) { if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e; fs.cpSync(from, target, { recursive: true, verbatimSymlinks: true }); }
  } catch (e) {
    fs.rmSync(target, { recursive: true, force: true });
    if (old) fs.renameSync(old, target);
    throw e;
  }
  if (old) fs.rm(old, { recursive: true, force: true, maxRetries: 5 }, () => {});
}

// Accesos directos de una app que creó AstroOffice aunque no estén apuntados (versiones anteriores, o una
// actualización que no los volvió a crear): solo los que apuntan a la app instalada.
function ownShortcuts(id, c) {
  const name = APP_META[id].name; const exe = c.exe || exePath(installDir(), id); const out = [];
  const dirs = [app.getPath('desktop')];
  if (plat === 'win') dirs.push(startMenuDir());
  for (const d of dirs) {
    const p = path.join(d, name + { win: '.lnk', mac: '.app', linux: '.desktop' }[plat]);
    try {
      if (plat === 'linux' && fs.readFileSync(p, 'utf8').includes(exe)) out.push(p);
      else if (plat === 'win' && path.resolve(shell.readShortcutLink(p).target).toLowerCase() === path.resolve(exe).toLowerCase()) out.push(p);
      else if (plat === 'mac' && fs.lstatSync(p).isSymbolicLink() && path.resolve(fs.readlinkSync(p)) === path.resolve(exe)) out.push(p);
    } catch { /* no existe o no es nuestro */ }
  }
  return out;
}
async function uninstall({ ids }) {
  const dir = installDir();
  const m = manifest(dir);
  for (const id of ids) {
    const c = m.components[id];
    if (!c) continue;
    for (const s of new Set([...(c.shortcuts || []), ...ownShortcuts(id, c)])) fs.rmSync(s, { force: true });
    if (plat === 'linux') fs.rmSync(linuxDesktopFile(id), { force: true });
    if (plat === 'win' && APP_META[id].ext) {
      await run('reg', ['delete', `HKCU\\Software\\Classes\\.${APP_META[id].ext}`, '/f']);
      await run('reg', ['delete', `HKCU\\Software\\Classes\\AstroOffice.${APP_META[id].ext}`, '/f']);
    }
    try { fs.rmSync(c.path, { recursive: true, force: true }); } catch (e) { return { ok: false, error: e.code === 'EBUSY' ? `Cierra ${APP_META[id].name} e inténtalo de nuevo.` : e.message }; }
    delete m.components[id];
  }
  if (Object.keys(m.components).length) { writeJSON(manifestPath(dir), m); return { ok: true }; }
  // Desinstalación completa (también el launcher y sus accesos directos)
  for (const sc of m.launcher?.shortcuts || []) fs.rmSync(sc, { force: true });
  if (plat === 'linux') fs.rmSync(linuxDesktopFile('launcher'), { force: true });
  try { // icono «AstroOffice» del escritorio que apunte al launcher
    const p = path.join(app.getPath('desktop'), { win: 'AstroOffice.lnk', mac: 'AstroOffice.app', linux: 'AstroOffice.desktop' }[plat]);
    const target = launcherTarget(dir);
    if (plat === 'linux' ? fs.readFileSync(p, 'utf8').includes(target) : plat === 'win' ? path.resolve(shell.readShortcutLink(p).target).toLowerCase() === path.resolve(target).toLowerCase() : path.resolve(fs.readlinkSync(p)) === path.resolve(target)) fs.rmSync(p, { force: true });
  } catch { /* no existe o no es nuestro */ }
  fs.rmSync(manifestPath(dir), { force: true });
  fs.rmSync(path.join(dir, 'icons'), { recursive: true, force: true });
  if (plat !== 'win') fs.rmSync(launcherTarget(dir), { recursive: true, force: true });
  if (plat === 'win') {
    await run('reg', ['delete', `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${SUITE}`, '/f']);
    fs.rmSync(startMenuDir(), { recursive: true, force: true });
    const setup = launcherTarget(dir);
    if (fs.existsSync(setup) || fs.existsSync(path.join(dir, 'AstroOffice Setup.exe'))) {
      // el propio instalador no puede borrarse mientras se ejecuta: se elimina al cerrar
      spawn('cmd.exe', ['/c', 'ping 127.0.0.1 -n 4 > nul & rmdir /s /q', `"${dir}"`], { detached: true, stdio: 'ignore', windowsVerbatimArguments: true, windowsHide: true }).unref();
    }
  } else {
    try { if (!fs.readdirSync(dir).length) fs.rmdirSync(dir); } catch { /* ignorar */ }
  }
  fs.rmSync(statePath(), { force: true });
  return { ok: true, complete: true };
}

/* ---------------------------------------------------------- Ventana */
function createWindow() {
  // Se adapta a pantallas pequeñas o con escalado (125–150 %): nunca más grande que el área útil.
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(launcherMode() ? 1120 : 1040, area.width - 40), height: Math.min(launcherMode() ? 740 : 680, area.height - 40), minWidth: 760, minHeight: 520,
    resizable: true, maximizable: true, frame: false, show: false, title: launcherMode() ? 'AstroOffice' : 'Instalador de AstroOffice',
    backgroundColor: '#0b0b1e', icon: path.join(__dirname, 'icon.png'),
    titleBarStyle: process.platform === 'darwin' ? 'hidden' : undefined,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!abort) return;
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: [t('Cancelar instalación'), t('Continuar')], defaultId: 1, cancelId: 1, message: t('La instalación está en curso.'), detail: t('¿Quieres cancelarla y salir?') });
    if (r === 1) e.preventDefault(); else abort.abort();
  });
}
const fromWin = (e) => e.sender === win?.webContents;
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!fromWin(e)) throw new Error('origen no permitido'); return fn(...a); });

// Linux: iconos de escritorio y del menú que dejaron versiones anteriores al desinstalar (apuntan a una app
// de la carpeta de AstroOffice que ya no existe).
function cleanStaleLinuxEntries(dir) {
  if (plat !== 'linux') return;
  for (const d of [app.getPath('desktop'), path.dirname(linuxDesktopFile('x'))]) {
    let names = []; try { names = fs.readdirSync(d); } catch { continue; }
    for (const n of names) {
      if (!/^(Astro\w+|astrooffice-[\w-]+)\.desktop$/.test(n)) continue;
      try {
        const exe = /^Exec="([^"]+)"/m.exec(fs.readFileSync(path.join(d, n), 'utf8'))?.[1];
        if (exe && inside(dir, exe) && !fs.existsSync(exe)) fs.rmSync(path.join(d, n), { force: true });
      } catch { /* ilegible: no se toca */ }
    }
  }
}
let cleaned = false;
handle('inst:info', () => {
  const dir = installDir();
  if (!cleaned) { cleaned = true; try { cleanStaleLinuxEntries(dir); } catch { /* sin importancia */ } }
  const m = manifest(dir);
  for (const [id, c] of Object.entries(m.components)) if (!fs.existsSync(c.path)) delete m.components[id];
  let free = null;
  try { const st = fs.statfsSync(fs.existsSync(dir) ? dir : os.homedir()); free = st.bavail * st.bsize; } catch { /* sin datos */ }
  return { mode: uninstallMode ? 'uninstall' : launcherMode() ? 'launcher' : 'install', launcher: m.launcher || null, setupAsset: SETUP_ASSET('{v}'),
    version: APP_VERSION(), platform: plat, arch, os: `${os.type()} ${os.release()}`, dir, defaultDir: defaultDir(), installed: m.components, suiteVersion: m.version, uninstall: uninstallMode, local: localPackages(), free, dark: nativeTheme.shouldUseDarkColors };
});
handle('inst:releases', async () => {
  const list = await releases();
  return list;
});
handle('inst:checksums', async (rel) => checksums(rel));
handle('inst:choose-dir', async (cur) => {
  const r = await dialog.showOpenDialog(win, { title: t('Carpeta de instalación'), defaultPath: cur, properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return path.basename(p).toLowerCase() === SUITE.toLowerCase() ? p : path.join(p, SUITE);
});
handle('inst:install', (payload) => install(payload));
handle('inst:cancel', () => { abort?.abort(); });
handle('inst:uninstall', (payload) => uninstall(payload));
// Localiza el ejecutable de una app (por si el manifiesto apunta a una ruta que ya no existe).
function findExe(id, c) {
  if (c.exe && fs.existsSync(c.exe)) return c.exe;
  const guess = exePath(installDir(), id);
  if (fs.existsSync(guess)) return guess;
  if (plat !== 'mac' && c.path && fs.existsSync(c.path)) {
    const want = plat === 'win' ? `${APP_META[id].name}.exe`.toLowerCase() : APP_META[id].name.toLowerCase();
    const hit = fs.readdirSync(c.path).find((n) => n.toLowerCase() === want);
    if (hit) return path.join(c.path, hit);
  }
  return null;
}
handle('inst:launch', (id) => new Promise((resolve) => {
  const c = manifest().components[id];
  if (!c) return resolve({ ok: false, error: 'La app no está instalada.' });
  const exe = findExe(id, c);
  if (!exe) return resolve({ ok: false, missing: true, error: `No se encuentra ${APP_META[id].name} en su carpeta. Repárala para volver a instalarla.` });
  let child;
  try {
    child = plat === 'mac' ? spawn('open', [exe], { detached: true, stdio: 'ignore' })
      : spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe), windowsHide: false });
  } catch (e) { return resolve({ ok: false, error: e.message }); }
  child.once('error', (e) => resolve({ ok: false, error: e.code === 'EACCES' ? 'El sistema no permite ejecutar la app (permisos).' : e.message }));
  child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
}));
handle('inst:reveal-app', (id) => {
  const c = manifest().components[id];
  if (!c) return false;
  if (plat === 'mac') shell.showItemInFolder(c.path); else shell.openPath(c.path);
  return true;
});
handle('inst:open-dir', () => shell.openPath(installDir()));
// Actualiza el propio launcher: descarga el instalador nuevo y lo pone en su lugar.
handle('inst:self-update', async ({ url, sha256, version }) => {
  const send = progressSender({ id: 'launcher' });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'astrooffice-up-'));
  const file = path.join(tmp, SETUP_ASSET(version));
  const digest = await download(url, file, (got, total, speed) => send({ phase: 'download', received: got, total, speed }));
  if (sha256 && digest !== sha256) throw new Error(t('La actualización descargada está dañada (SHA-256).'));
  send({ phase: 'done' });
  const dir = installDir(); const target = launcherTarget(dir);
  if (plat === 'mac') { await shell.openPath(file); return { manual: true }; }
  if (plat === 'linux') {
    fs.chmodSync(file, 0o755); fs.copyFileSync(file, target + '.new'); fs.chmodSync(target + '.new', 0o755); fs.renameSync(target + '.new', target);
    spawn('sh', ['-c', `sleep 1; exec "${target}" --launcher`], { detached: true, stdio: 'ignore' }).unref();
  } else {
    // Windows: el .exe en uso no se puede sustituir hasta que se cierre del todo (el .exe portátil tarda unos
    // segundos en limpiar sus archivos temporales). Un proceso auxiliar lo reintenta durante un minuto y después
    // vuelve a abrir el launcher. Las rutas van en variables de entorno para no tener problemas con las comillas.
    const ps = "$ok=$false; for($i=0;$i -lt 120 -and -not $ok;$i++){ try { Copy-Item -LiteralPath $env:AO_NEW -Destination $env:AO_EXE -Force -ErrorAction Stop; $ok=$true } catch { Start-Sleep -Milliseconds 500 } }; Start-Process -FilePath $env:AO_EXE -ArgumentList '--launcher'";
    spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', ps],
      { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, AO_NEW: file, AO_EXE: target } }).unref();
  }
  setTimeout(() => app.quit(), 300);
  return { restarting: true };
});
handle('inst:open-launcher', () => {
  const t = manifest().launcher?.path || launcherTarget(installDir());
  if (!fs.existsSync(t)) return false;
  if (plat === 'mac') spawn('open', [t, '--args', '--launcher'], { detached: true, stdio: 'ignore' }).unref();
  else spawn(t, ['--launcher'], { detached: true, stdio: 'ignore', cwd: path.dirname(t) }).unref();
  setTimeout(() => app.quit(), 300);
  return true;
});
ipcMain.on('win:minimize', (e) => fromWin(e) && win.minimize());
ipcMain.on('win:close', (e) => fromWin(e) && win.close());
ipcMain.on('shell:open-external', (e, url) => { if (fromWin(e) && /^https:\/\/github\.com\//.test(String(url))) shell.openExternal(url); });

registerLangIPC((e) => e.sender === win?.webContents);
// Cambio de idioma: basta con recargar la ventana (el proceso principal ya usa el idioma nuevo).
// No se reinicia el proceso: el instalador portátil de Windows y el AppImage no se pueden relanzar así.
ipcMain.on('app:relaunch', (e) => { if (e.sender !== win?.webContents) return; win.webContents.reload(); });
app.whenReady().then(() => { resolveLang(); Menu.setApplicationMenu(null); createWindow(); });
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
