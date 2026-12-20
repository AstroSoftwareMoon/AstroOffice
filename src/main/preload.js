// Preload (sandbox) compartido por las apps: expone una API mínima y segura.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel, cb) => {
  const fn = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('astro', {
  platform: process.platform,
  lang: ipcRenderer.sendSync('astro:lang'),
  setLang: (l) => ipcRenderer.invoke('astro:set-lang', l),
  relaunch: () => ipcRenderer.send('app:relaunch'),
  info: () => ipcRenderer.invoke('app:info'),
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    toggleMaximize: () => ipcRenderer.send('win:toggle-maximize'),
    close: () => ipcRenderer.send('win:close'),
    fullscreen: (on) => ipcRenderer.send('win:fullscreen', !!on),
    onState: (cb) => on('win:state', cb),
    // La app pregunta ella misma al cerrar con cambios (Guardar / No guardar / Cancelar)
    setCloseGuard: (on) => ipcRenderer.send('win:close-guard', !!on),
    onCloseRequest: (cb) => on('win:close-request', cb),
    forceClose: () => ipcRenderer.send('win:force-close'),
  },
  file: {
    open: (opts) => ipcRenderer.invoke('file:open', opts),
    save: (opts) => ipcRenderer.invoke('file:save', opts),
    saveMany: (files) => ipcRenderer.invoke('file:save-many', files),
    read: (path) => ipcRenderer.invoke('file:read', path),
    fromDropped: (file) => ipcRenderer.invoke('file:read-dropped', webUtils.getPathForFile(file)),
    pickMedia: (opts) => ipcRenderer.invoke('file:pick-media', opts),
    pathOf: (file) => webUtils.getPathForFile(file),
  },
  recent: {
    list: () => ipcRenderer.invoke('recent:list'),
    add: (path) => ipcRenderer.invoke('recent:add', path),
    clear: () => ipcRenderer.invoke('recent:clear'),
  },
  store: {
    get: (key) => ipcRenderer.invoke('store:get', key),
    set: (key, value) => ipcRenderer.invoke('store:set', key, value),
  },
  exportPDF: (opts) => ipcRenderer.invoke('export:pdf', opts),
  htmlToDocx: (html, opts) => ipcRenderer.invoke('convert:docx', html, opts),
  openExternal: (url) => ipcRenderer.send('shell:open-external', url),
  setDirty: (dirty) => ipcRenderer.send('doc:dirty', !!dirty),
  onOpenFile: (cb) => on('file:open-request', cb),
  // Solo AstroMail registra estos canales; en las demás apps no responden.
  mail: {
    presets: () => ipcRenderer.invoke('mail:presets'),
    accounts: () => ipcRenderer.invoke('mail:accounts'),
    addAccount: (a) => ipcRenderer.invoke('mail:add-account', a),
    updateAccount: (id, patch) => ipcRenderer.invoke('mail:update-account', id, patch),
    removeAccount: (id) => ipcRenderer.invoke('mail:remove-account', id),
    folders: (id) => ipcRenderer.invoke('mail:folders', id),
    list: (q) => ipcRenderer.invoke('mail:list', q),
    get: (q) => ipcRenderer.invoke('mail:get', q),
    flag: (q) => ipcRenderer.invoke('mail:flag', q),
    move: (q) => ipcRenderer.invoke('mail:move', q),
    deleteForever: (q) => ipcRenderer.invoke('mail:delete-forever', q),
    send: (m) => ipcRenderer.invoke('mail:send', m),
    saveAttachment: (key, i) => ipcRenderer.invoke('mail:save-attachment', key, i),
    pickAttachments: () => ipcRenderer.invoke('mail:pick-attachments'),
    parseEml: (bytes) => ipcRenderer.invoke('mail:parse-eml', bytes),
  },
  // Solo AstroAI registra estos canales.
  ai: {
    state: () => ipcRenderer.invoke('ai:state'),
    detect: () => ipcRenderer.invoke('ai:detect'),
    installModel: (spec) => ipcRenderer.invoke('ai:install-model', spec),
    installEngine: (mode) => ipcRenderer.invoke('ai:install-engine', mode),
    cancel: (id, discard) => ipcRenderer.invoke('ai:cancel', id, discard),
    removeModel: (id) => ipcRenderer.invoke('ai:remove-model', id),
    addFile: () => ipcRenderer.invoke('ai:add-file'),
    searchHF: (q) => ipcRenderer.invoke('ai:search-hf', q),
    hfFiles: (repo) => ipcRenderer.invoke('ai:hf-files', repo),
    ollamaPull: (name) => ipcRenderer.invoke('ai:ollama-pull', name),
    setKey: (p, v) => ipcRenderer.invoke('ai:set-key', p, v),
    removeKey: (p) => ipcRenderer.invoke('ai:remove-key', p),
    providerModels: (p) => ipcRenderer.invoke('ai:provider-models', p),
    settings: (s) => ipcRenderer.invoke('ai:settings', s),
    load: (id) => ipcRenderer.invoke('ai:load', id),
    unload: () => ipcRenderer.invoke('ai:unload'),
    chat: (id, req) => ipcRenderer.invoke('ai:chat', id, req),
    stop: (id) => ipcRenderer.invoke('ai:stop', id),
    openFolder: () => ipcRenderer.invoke('ai:open-folder'),
    onProgress: (cb) => on('ai:progress', cb),
    onChunk: (cb) => on('ai:chunk', cb),
    onServer: (cb) => on('ai:server', cb),
  },
  pendingFile: () => ipcRenderer.invoke('file:pending'),
});
