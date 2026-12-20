// Fábrica del proceso principal compartida por AstroWriter, AstroSheets,
// AstroSlides y AstroNotes. Cada app llama a createAstroApp({...}).
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme, screen, protocol } = require('electron');
const { Readable } = require('node:stream');
const path = require('node:path');
const fs = require('node:fs');
const { t, getLang } = require('../shared/i18n.js');
const { resolveLang, registerLangIPC } = require('./lang.js');

const MAX_FILE = 300 * 1024 * 1024;
const MEDIA_TYPES = {
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', opus: 'audio/ogg',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
};

// Protocolo astromedia://media/<ruta codificada>: sirve audio/vídeo/imagen locales
// por partes (Range), para poder reproducir archivos grandes sin cargarlos en memoria.
function mediaResponse(req) {
  const u = new URL(req.url);
  const p = decodeURIComponent(u.pathname.slice(1));
  const ext = path.extname(p).slice(1).toLowerCase();
  if (!MEDIA_TYPES[ext] || !path.isAbsolute(p) || !fs.existsSync(p)) return new Response('No encontrado', { status: 404 });
  const size = fs.statSync(p).size;
  const headers = { 'Content-Type': MEDIA_TYPES[ext], 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (range) {
    let start = range[1] ? +range[1] : size - +range[2];
    let end = range[1] && range[2] ? +range[2] : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new Response(Readable.toWeb(fs.createReadStream(p, { start, end })), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(fs.createReadStream(p)), { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}

function createStore(file) {
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* primera ejecución */ }
  let timer = null;
  const flush = () => {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data)); } catch (e) { console.error('store', e); }
  };
  return {
    get: (k) => data[k],
    set: (k, v) => { data[k] = v; clearTimeout(timer); timer = setTimeout(flush, 300); },
    flush: () => { clearTimeout(timer); flush(); },
  };
}

function createAstroApp(cfg) {
  const { id, name, extensions, background = '#0d0e1c', extraHandlers } = cfg;
  app.setName(name);
  if (process.platform === 'win32') app.setAppUserModelId(`com.astrosoftwaremoon.${id}`);

  if (!app.requestSingleInstanceLock()) { app.quit(); return; }
  if (cfg.media) protocol.registerSchemesAsPrivileged([{ scheme: 'astromedia', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);

  const store = createStore(path.join(app.getPath('userData'), 'astro-store.json'));
  const granted = new Set();
  let win = null;
  let dirty = false;
  let pending = null;
  // Si la interfaz se encarga de preguntar al cerrar (Guardar / No guardar / Cancelar), lo hace ella.
  let closeGuard = false;
  let allowClose = false;
  let unresponsive = false;

  const fileFromArgv = (argv) => argv.slice(1).find((a) => {
    if (!a || a.startsWith('-')) return false;
    const ext = path.extname(a).slice(1).toLowerCase();
    return extensions.includes(ext) && fs.existsSync(a) && fs.statSync(a).isFile();
  });

  const requestOpen = (file) => {
    if (!file) return;
    granted.add(path.resolve(file));
    if (win && !win.webContents.isLoading()) win.webContents.send('file:open-request', path.resolve(file));
    else pending = path.resolve(file);
  };

  app.on('second-instance', (_e, argv) => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
    requestOpen(fileFromArgv(argv));
  });
  app.on('open-file', (e, file) => { e.preventDefault(); requestOpen(file); });

  const readFile = (p) => {
    const st = fs.statSync(p);
    if (st.size > MAX_FILE) throw new Error(t('El archivo es demasiado grande.'));
    return { path: p, name: path.basename(p), data: fs.readFileSync(p) };
  };
  const addRecent = (p) => {
    const list = (store.get('_recent') || []).filter((r) => r.path !== p);
    list.unshift({ path: p, name: path.basename(p), time: Date.now() });
    store.set('_recent', list.slice(0, 15));
    if (process.platform !== 'linux') app.addRecentDocument(p);
  };
  const toBuffer = (data) => (typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data));

  function createWindow() {
    const saved = store.get('_bounds');
    const area = screen.getPrimaryDisplay().workAreaSize;
    win = new BrowserWindow({
      width: saved?.width || Math.min(1440, area.width - 80),
      height: saved?.height || Math.min(920, area.height - 60),
      x: saved?.x, y: saved?.y,
      minWidth: 920, minHeight: 600,
      show: false,
      frame: process.platform === 'darwin',
      titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : undefined,
      backgroundColor: nativeTheme.shouldUseDarkColors ? background : '#eef0f8',
      title: name,
      icon: path.join(__dirname, 'icon.png'),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: cfg.spellcheck !== false,
      },
    });
    if (saved?.maximized) win.maximize();
    win.once('ready-to-show', () => win.show());
    win.loadFile(path.join(__dirname, 'index.html'));
    win.webContents.session.setSpellCheckerLanguages?.((getLang() === 'en' ? ['en-US', 'es-ES'] : ['es-ES', 'en-US']).filter((l) => win.webContents.session.availableSpellCheckerLanguages.includes(l)));

    const sendState = () => win && win.webContents.send('win:state', { maximized: win.isMaximized(), fullscreen: win.isFullScreen() });
    win.on('maximize', sendState); win.on('unmaximize', sendState);
    win.on('enter-full-screen', sendState); win.on('leave-full-screen', sendState);

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e) => e.preventDefault());

    // Menú contextual con sugerencias ortográficas y edición básica.
    win.webContents.on('context-menu', (_e, p) => {
      if (!p.isEditable && !p.selectionText) return;
      const items = [];
      for (const s of p.dictionarySuggestions || []) items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      if (p.misspelledWord) {
        items.push({ label: t('Añadir al diccionario'), click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord) });
        items.push({ type: 'separator' });
      }
      items.push({ role: 'cut', label: t('Cortar'), enabled: p.editFlags.canCut }, { role: 'copy', label: t('Copiar'), enabled: p.editFlags.canCopy },
        { role: 'paste', label: t('Pegar'), enabled: p.editFlags.canPaste }, { type: 'separator' }, { role: 'selectAll', label: t('Seleccionar todo') });
      if (cfg.customContextMenu && !p.misspelledWord) return; // la app muestra su propio menú
      Menu.buildFromTemplate(items).popup({ window: win });
    });

    win.on('unresponsive', () => { unresponsive = true; });
    win.on('responsive', () => { unresponsive = false; });
    win.on('close', (e) => {
      store.set('_bounds', { ...win.getNormalBounds(), maximized: win.isMaximized() });
      store.flush();
      if (!dirty || allowClose) return;
      if (closeGuard && !unresponsive && !win.webContents.isCrashed()) { e.preventDefault(); win.webContents.send('win:close-request'); return; }
      if (!confirmDiscard()) e.preventDefault();
      else markRecoveryDiscarded();
    });
    win.on('closed', () => { win = null; });
  }

  const confirmDiscard = () => dialog.showMessageBoxSync(win, {
    type: 'warning', buttons: [t('Salir sin guardar'), t('Cancelar')], defaultId: 1, cancelId: 1,
    title: name, message: t('Hay cambios sin guardar.'), detail: t('¿Quieres cerrar de todos modos? Los cambios se perderán.'),
  }) === 0;
  // «Salir sin guardar» es una decisión del usuario: la copia de recuperación se conserva por si acaso,
  // pero ya no se ofrece al abrir la app (sigue en Archivo → Recientes).
  const markRecoveryDiscarded = () => {
    const k = `${id}-recovery`; const rec = store.get(k);
    if (rec && typeof rec === 'object') { store.set(k, { ...rec, discarded: true }); store.flush(); }
  };
  const fromWin = (e) => e.sender === win?.webContents;
  // Los textos de los diálogos nativos llegan en español desde la interfaz: se traducen aquí.
  const trFilters = (f) => f?.map((x) => ({ ...x, name: t(x.name) }));
  registerLangIPC(fromWin);
  ipcMain.on('app:relaunch', (e) => {
    if (!fromWin(e)) return;
    if (dirty && !confirmDiscard()) return;
    if (dirty) markRecoveryDiscarded();
    dirty = false;
    // En un AppImage hay que relanzar el propio AppImage (el ejecutable interno deja de existir al salir).
    app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE, args: process.argv.slice(1) } : undefined);
    app.quit();
  });
  const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { if (!fromWin(e)) throw new Error('origen no permitido'); return fn(e, ...a); });

  handle('app:info', () => ({ id, name, version: app.getVersion(), platform: process.platform, electron: process.versions.electron, chrome: process.versions.chrome }));
  ipcMain.on('win:minimize', (e) => fromWin(e) && win.minimize());
  ipcMain.on('win:toggle-maximize', (e) => fromWin(e) && (win.isMaximized() ? win.unmaximize() : win.maximize()));
  ipcMain.on('win:close', (e) => fromWin(e) && win.close());
  ipcMain.on('win:close-guard', (e, on) => { if (fromWin(e)) closeGuard = !!on; });
  ipcMain.on('win:force-close', (e) => { if (fromWin(e)) { allowClose = true; win.close(); } });
  ipcMain.on('win:fullscreen', (e, on) => fromWin(e) && win.setFullScreen(!!on));
  ipcMain.on('doc:dirty', (e, d) => { if (fromWin(e)) { dirty = !!d; win.setDocumentEdited?.(dirty); } });
  ipcMain.on('shell:open-external', (e, url) => { if (fromWin(e) && /^(https:\/\/|mailto:|tel:)/i.test(String(url))) shell.openExternal(url); });

  handle('file:open', async (_e, opts = {}) => {
    const r = await dialog.showOpenDialog(win, { title: t(opts.title || 'Abrir'), properties: ['openFile'], filters: trFilters(opts.filters) });
    if (r.canceled || !r.filePaths[0]) return null;
    const p = r.filePaths[0];
    granted.add(p);
    addRecent(p);
    return readFile(p);
  });
  handle('file:save', async (_e, opts) => {
    let p = opts.path && granted.has(opts.path) ? opts.path : null;
    if (!p) {
      const r = await dialog.showSaveDialog(win, {
        title: t(opts.title || 'Guardar como'),
        defaultPath: path.join(opts.path ? path.dirname(opts.path) : app.getPath('documents'), opts.defaultName || t('documento')),
        filters: trFilters(opts.filters),
      });
      if (r.canceled || !r.filePath) return null;
      p = r.filePath;
    }
    fs.writeFileSync(p, toBuffer(opts.data));
    granted.add(p);
    if (opts.recent !== false) addRecent(p);
    return { path: p, name: path.basename(p) };
  });
  handle('file:read', (_e, p) => {
    const rp = path.resolve(String(p));
    const known = granted.has(rp) || (store.get('_recent') || []).some((r) => r.path === rp);
    if (!known) throw new Error(t('Ruta no autorizada'));
    granted.add(rp);
    addRecent(rp);
    return readFile(rp);
  });
  handle('file:read-dropped', (_e, p) => {
    if (!p) return null;
    const rp = path.resolve(String(p));
    const ext = path.extname(rp).slice(1).toLowerCase();
    if (!(cfg.dropExtensions || extensions).includes(ext)) throw new Error(t('Tipo de archivo no compatible'));
    granted.add(rp);
    addRecent(rp);
    return readFile(rp);
  });
  handle('file:pick-media', async (_e, opts = {}) => {
    const r = await dialog.showOpenDialog(win, { title: t(opts.title || 'Importar'), properties: ['openFile', 'multiSelections'], filters: trFilters(opts.filters) });
    if (r.canceled) return [];
    return r.filePaths.filter((p) => MEDIA_TYPES[path.extname(p).slice(1).toLowerCase()]).map((p) => ({ path: p, name: path.basename(p), size: fs.statSync(p).size }));
  });
  handle('file:save-many', async (_e, files = []) => {
    // Guarda varios archivos en una carpeta elegida (p. ej. al dividir un PDF)
    const r = await dialog.showOpenDialog(win, { title: t('Elige la carpeta de destino'), properties: ['openDirectory', 'createDirectory'] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dir = r.filePaths[0];
    const out = [];
    for (const f of files.slice(0, 500)) {
      const clean = path.basename(String(f.name || 'archivo')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'archivo';
      const ext = path.extname(clean); const base = clean.slice(0, clean.length - ext.length);
      let p = path.join(dir, clean); let n = 2;
      while (fs.existsSync(p)) p = path.join(dir, `${base} (${n++})${ext}`);
      fs.writeFileSync(p, toBuffer(f.data));
      out.push(p);
    }
    return { dir, files: out };
  });
  handle('file:pending', () => { const p = pending; pending = null; return p; });
  handle('recent:list', () => (store.get('_recent') || []).filter((r) => fs.existsSync(r.path)));
  handle('recent:add', (_e, p) => { if (granted.has(p)) addRecent(p); });
  handle('recent:clear', () => { store.set('_recent', []); if (process.platform !== 'linux') app.clearRecentDocuments(); });
  handle('store:get', (_e, k) => (String(k).startsWith('_') ? null : store.get(k)));
  handle('store:set', (_e, k, v) => { if (!String(k).startsWith('_')) store.set(k, v); });
  handle('export:pdf', async (_e, opts = {}) => {
    const r = await dialog.showSaveDialog(win, {
      title: t('Exportar a PDF'),
      defaultPath: path.join(app.getPath('documents'), (opts.defaultName || t('documento')) + '.pdf'),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (r.canceled || !r.filePath) return null;
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      landscape: !!opts.landscape,
      pageSize: opts.pageSize || 'A4',
      margins: { marginType: 'none' },
      preferCSSPageSize: true,
    });
    fs.writeFileSync(r.filePath, pdf);
    return r.filePath;
  });
  if (extraHandlers) extraHandlers({ handle, getWin: () => win });

  app.whenReady().then(() => {
    resolveLang();
    if (cfg.media) protocol.handle('astromedia', mediaResponse);
    if (process.platform === 'darwin') {
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { role: 'appMenu' }, { role: 'editMenu', label: t('Edición') }, { role: 'viewMenu', label: t('Vista') }, { role: 'windowMenu', label: t('Ventana') },
      ]));
    } else {
      Menu.setApplicationMenu(null);
    }
    pending = fileFromArgv(process.argv) || null;
    if (pending) granted.add(path.resolve(pending));
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  });
  app.on('window-all-closed', () => { store.flush(); if (process.platform !== 'darwin') app.quit(); });
}

module.exports = { createAstroApp };
