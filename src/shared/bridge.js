// Puente único con el sistema. En Electron usa la API segura expuesta por el
// preload (window.astro). En un navegador normal (demo web) usa equivalentes
// basados en descargas, <input type=file> y localStorage.

function webShim() {
  const ls = {
    get(k) { try { return JSON.parse(localStorage.getItem('astro:' + k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem('astro:' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
  };
  const toBytes = (data) => (typeof data === 'string' ? new TextEncoder().encode(data) : data instanceof ArrayBuffer ? new Uint8Array(data) : data);
  const download = (name, data, type = 'application/octet-stream') => {
    const url = URL.createObjectURL(new Blob([toBytes(data)], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const pick = (filters) => new Promise((resolve) => {
    const inp = Object.assign(document.createElement('input'), { type: 'file' });
    const exts = (filters || []).flatMap((f) => f.extensions).filter((e) => e !== '*');
    if (exts.length) inp.accept = exts.map((e) => '.' + e).join(',');
    inp.onchange = async () => {
      const f = inp.files[0];
      resolve(f ? { path: null, name: f.name, data: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    inp.click();
  });
  return {
    platform: 'web',
    isWeb: true,
    info: async () => ({ version: '1.0.0', platform: 'web', electron: null, chrome: navigator.userAgent.match(/Chrome\/([\d.]+)/)?.[1] }),
    win: { minimize() {}, toggleMaximize() { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }, close() { window.close(); }, onState() {}, fullscreen(on) { on ? document.documentElement.requestFullscreen?.() : document.exitFullscreen?.(); } },
    file: {
      open: ({ filters } = {}) => pick(filters),
      async save({ defaultName, data, mime }) { download(defaultName, data, mime); return { path: null, name: defaultName }; },
      async read() { return null; },
      async fromDropped(f) { return { path: null, name: f.name, data: new Uint8Array(await f.arrayBuffer()) }; },
    },
    recent: { list: async () => [], add: async () => {}, clear: async () => {} },
    store: { get: async (k) => ls.get(k), set: async (k, v) => ls.set(k, v) },
    async exportPDF() { window.print(); return null; },
    async htmlToDocx() { throw new Error('La exportación DOCX está disponible en la app de escritorio.'); },
    openExternal: (url) => window.open(url, '_blank', 'noopener'),
    setDirty() {},
    onOpenFile() {},
    pendingFile: async () => null,
  };
}

export const astro = window.astro || webShim();
export const isDesktop = !astro.isWeb;
