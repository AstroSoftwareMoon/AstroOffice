// AstroAI — proceso principal.
// · Modelos locales: descarga el motor llama.cpp (llama-server) desde sus versiones
//   oficiales en GitHub y modelos GGUF desde Hugging Face. Todo se ejecuta en
//   127.0.0.1: las conversaciones con modelos locales no salen del equipo.
// · También detecta Ollama y LM Studio si ya están instalados.
// · APIs en la nube: Anthropic (SDK oficial) y proveedores compatibles con OpenAI.
//   Las claves se cifran con safeStorage y nunca llegan a la interfaz.
const { app, dialog, safeStorage, net } = require('electron');
const path = require('node:path');
const fs = require('original-fs');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const netMod = require('node:net');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const sdk = require('@anthropic-ai/sdk');
const { extractZip } = require('../../installer/extract.js');
const { t } = require('../../shared/i18n.js');
const { createAstroApp } = require('../../main/common.js');
const { CATALOG } = require('./catalog.js');

const Anthropic = sdk.default || sdk.Anthropic || sdk;

// Direcciones configurables (las pruebas usan servidores locales falsos).
const GH_API = process.env.AO_AI_GH || 'https://api.github.com/repos/ggml-org/llama.cpp/releases/latest';
const HF = (process.env.AO_AI_HF || 'https://huggingface.co').replace(/\/$/, '');
const OLLAMA = (process.env.AO_AI_OLLAMA || 'http://127.0.0.1:11434').replace(/\/$/, '');
const LMSTUDIO = (process.env.AO_AI_LMSTUDIO || 'http://127.0.0.1:1234').replace(/\/$/, '');

const PROVIDERS = {
  anthropic: { name: 'Anthropic (Claude)', base: process.env.AO_AI_ANTHROPIC || null, keyUrl: 'https://console.anthropic.com/settings/keys', def: 'claude-opus-5-5' },
  openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', keyUrl: 'https://platform.openai.com/api-keys', usage: true, filter: /^(gpt|o\d|chatgpt)/i },
  gemini: { name: 'Google Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', keyUrl: 'https://aistudio.google.com/apikey', filter: /gemini/i },
  mistral: { name: 'Mistral', base: 'https://api.mistral.ai/v1', keyUrl: 'https://console.mistral.ai/api-keys' },
  groq: { name: 'Groq', base: 'https://api.groq.com/openai/v1', keyUrl: 'https://console.groq.com/keys' },
  openrouter: { name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', keyUrl: 'https://openrouter.ai/keys' },
  deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com/v1', keyUrl: 'https://platform.deepseek.com/api_keys' },
  xai: { name: 'xAI (Grok)', base: 'https://api.x.ai/v1', keyUrl: 'https://console.x.ai' },
  custom: { name: 'Servidor compatible con OpenAI', base: null, custom: true },
};
// Modelos de Claude que aceptan el respaldo automático del servidor (si el modelo
// pedido está saturado, Anthropic responde con otro equivalente en lugar de fallar).
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-opus-5', 'claude-sonnet-5', 'claude-haiku-4-5'];

const dataDir = () => path.join(app.getPath('userData'), 'ai');
const modelsDir = () => path.join(dataDir(), 'models');
const engineDir = () => path.join(dataDir(), 'engine');
const cfgFile = () => path.join(dataDir(), 'config.json');
const keysFile = () => path.join(dataDir(), 'keys.json');

let cfg = { engine: null, models: [], ctx: 8192, gpu: 'auto' };
let keys = {};
let getWin = () => null;
const send = (ch, ...a) => { const w = getWin(); if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); };

function readJSON(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } }
function writeJSON(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(v, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, f);
}
const saveCfg = () => writeJSON(cfgFile(), cfg);
function load() {
  cfg = { ...cfg, ...readJSON(cfgFile(), {}) };
  keys = readJSON(keysFile(), {});
  // Olvida modelos cuyo archivo ya no existe (borrado a mano, disco externo desconectado…)
  cfg.models = (cfg.models || []).filter((m) => m.external || fs.existsSync(m.path));
}

// ───────────────────────── claves de API ─────────────────────────
function seal(v) {
  if (safeStorage.isEncryptionAvailable()) return { enc: 'safe', v: safeStorage.encryptString(v).toString('base64') };
  return { enc: 'plain', v: Buffer.from(v).toString('base64') };
}
function unseal(o) {
  if (!o) return null;
  try { return o.enc === 'safe' ? safeStorage.decryptString(Buffer.from(o.v, 'base64')) : Buffer.from(o.v, 'base64').toString(); } catch { return null; }
}
const keyOf = (p) => unseal(keys[p]?.key);
const baseOf = (p) => (p === 'custom' ? keys.custom?.base : PROVIDERS[p]?.base) || null;
function providersPublic() {
  return Object.entries(PROVIDERS).map(([id, p]) => ({
    id, name: p.name, keyUrl: p.keyUrl || null, custom: !!p.custom, configured: !!keys[id]?.key || (id === 'custom' && !!keys.custom?.base),
    base: id === 'custom' ? keys.custom?.base || '' : undefined, hint: keys[id]?.hint || '', encrypted: keys[id]?.key ? keys[id].key.enc === 'safe' : null,
  }));
}

// ───────────────────────── red ─────────────────────────
async function getJSON(url, opts = {}) {
  const r = await net.fetch(url, { ...opts, headers: { 'User-Agent': 'AstroOffice', Accept: 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) {
    let msg = ''; try { msg = (await r.text()).slice(0, 300); } catch { /* sin cuerpo */ }
    const e = new Error(`HTTP ${r.status}${msg ? ': ' + msg : ''}`); e.status = r.status; throw e;
  }
  return r.json();
}
async function reachable(url, ms = 1200) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await net.fetch(url, { signal: ac.signal }); return r.ok ? r : null; } catch { return null; } finally { clearTimeout(t); }
}

// Descarga reanudable con progreso. Escribe en <dest>.part y lo renombra al terminar.
const downloads = new Map();
const partials = new Map(); // id → archivo .part en curso
async function download(id, url, dest, label) {
  const ac = new AbortController();
  downloads.set(id, ac);
  const part = dest + '.part';
  partials.set(id, part);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let have = 0; try { have = fs.statSync(part).size; } catch { /* nuevo */ }
  try {
    let r = await net.fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'AstroOffice', ...(have ? { Range: `bytes=${have}-` } : {}) } });
    if (have && r.status !== 206) { // el servidor no admite reanudar: empezamos de cero
      have = 0;
      if (r.status === 416) { try { r.body?.cancel(); } catch { /* */ } r = await net.fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'AstroOffice' } }); }
    }
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    const len = Number(r.headers.get('content-length')) || 0;
    const total = len ? len + have : 0;
    let done = have; let last = 0;
    const tick = new Transform({
      transform(chunk, _enc, cb) {
        done += chunk.length;
        const now = Date.now();
        if (now - last > 200) { last = now; send('ai:progress', { id, label, done, total }); }
        cb(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(r.body), tick, fs.createWriteStream(part, { flags: have ? 'a' : 'w' }));
    if (total && fs.statSync(part).size !== total) throw new Error('La descarga quedó incompleta. Vuelve a intentarlo para continuarla.');
    fs.renameSync(part, dest);
    partials.delete(id);
    send('ai:progress', { id, label, done: total || done, total: total || done, finished: true });
  } catch (e) {
    if (ac.signal.aborted) { send('ai:progress', { id, label, cancelled: true }); const err = new Error('CANCELLED'); err.cancelled = true; throw err; }
    throw e;
  } finally { downloads.delete(id); }
}
async function cancelDownload(id, discard) {
  const part = partials.get(id);
  downloads.get(id)?.abort();
  if (discard && part) {
    await new Promise((r) => setTimeout(r, 150)); // deja que se cierre el archivo
    try { fs.rmSync(part, { force: true }); } catch { /* */ }
    partials.delete(id);
  }
  return true;
}

// ───────────────────────── tu equipo ─────────────────────────
const run = (cmd, args, ms = 3000) => new Promise((res) => {
  try { execFile(cmd, args, { timeout: ms, windowsHide: true }, (err, out) => res(err ? '' : String(out))); } catch { res(''); }
});
let sysCache = null;
async function systemInfo() {
  if (sysCache) return sysCache;
  const ram = os.totalmem();
  const cpu = os.cpus()[0]?.model?.replace(/\s+/g, ' ').trim() || 'CPU';
  const cores = os.cpus().length;
  const gpus = [];
  // NVIDIA: memoria de vídeo exacta
  const smi = await run('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
  for (const line of smi.split('\n').filter(Boolean)) {
    const [name, mem] = line.split(',').map((s) => s.trim());
    gpus.push({ name, vram: Number(mem) * 1024 * 1024 || 0, vendor: 'nvidia' });
  }
  if (!gpus.length) {
    try {
      const info = await app.getGPUInfo('complete');
      for (const d of info.gpuDevice || []) {
        const vendor = { 0x10de: 'nvidia', 0x1002: 'amd', 0x8086: 'intel', 0x106b: 'apple' }[d.vendorId] || 'otro';
        const name = d.deviceString || d.driverVendor || vendor.toUpperCase();
        if (!gpus.some((g) => g.name === name)) gpus.push({ name, vram: 0, vendor });
      }
    } catch { /* sin información */ }
  }
  const apple = process.platform === 'darwin' && process.arch === 'arm64';
  const bigVram = gpus.reduce((m, g) => Math.max(m, g.vram), 0);
  // Memoria que un modelo puede usar con soltura:
  // Mac con chip Apple → memoria unificada (≈70 %); NVIDIA → su VRAM (o RAM si es mayor y lenta);
  // resto → la mitad de la RAM (deja sitio al sistema y a las demás apps).
  let budget; let accel;
  if (apple) { budget = ram * 0.7; accel = 'apple'; } else if (bigVram >= 3.5 * 2 ** 30) { budget = bigVram * 0.9; accel = 'gpu'; } else { budget = ram * 0.5; accel = 'cpu'; }
  sysCache = { platform: process.platform, arch: process.arch, ram, cpu, cores, gpus, apple, budget, accel, free: os.freemem() };
  return sysCache;
}
// Encaje de cada modelo con el equipo: great (recomendado) · ok · slow · no
function fit(size, sys) {
  const need = size * 1.2 + 0.5 * 2 ** 30; // pesos + contexto + margen
  if (need <= sys.budget) return 'ok';
  if (need <= sys.ram * 0.8) return 'slow';
  return 'no';
}
function catalogWithFit(sys) {
  const list = CATALOG.map((m) => ({ ...m, fit: fit(m.size, sys), installed: cfg.models.some((x) => x.catalog === m.id) }));
  // Recomendados: los mejores que caben con holgura (uno general, uno de código, uno de razonamiento)
  const okOnes = list.filter((m) => m.fit === 'ok').sort((a, b) => b.score - a.score || b.size - a.size);
  const picks = new Set();
  // el mejor en general, el mejor para programar y uno ligero y rápido (si son distintos)
  if (okOnes[0]) picks.add(okOnes[0].id);
  for (const tag of ['code', 'small', 'reason']) { if (picks.size >= 3) break; const p = okOnes.find((m) => m.tags.includes(tag) && !picks.has(m.id)); if (p) picks.add(p.id); }
  if (!picks.size) { const tiny = [...list].sort((a, b) => a.size - b.size)[0]; if (tiny) picks.add(tiny.id); }
  for (const m of list) if (picks.has(m.id)) m.fit = 'great';
  return list;
}

// ───────────────────────── motor llama.cpp ─────────────────────────
function pickAsset(assets, sys, mode) {
  const names = assets.map((a) => a.name);
  // Automático: versión con gráfica (Vulkan) solo si hay una NVIDIA o AMD (en Windows, también Intel).
  const want = mode === 'cpu' ? false : mode === 'gpu' ? true
    : sys.gpus.some((g) => g.vendor === 'nvidia' || g.vendor === 'amd' || (process.platform === 'win32' && g.vendor === 'intel'));
  const re = [];
  const p = process.platform; const a = process.arch;
  if (p === 'darwin') re.push(a === 'arm64' ? /bin-macos-arm64\.(zip|tar\.gz)$/ : /bin-macos-x64\.(zip|tar\.gz)$/);
  else if (p === 'win32') {
    if (a === 'arm64') re.push(/bin-win-cpu-arm64\.zip$/);
    else { if (want) re.push(/bin-win-vulkan-x64\.zip$/); re.push(/bin-win-cpu-x64\.zip$/, /bin-win-avx2-x64\.zip$/); }
  } else {
    if (a === 'arm64') re.push(/bin-ubuntu-arm64\.(zip|tar\.gz)$/);
    else { if (want) re.push(/bin-ubuntu-vulkan-x64\.(zip|tar\.gz)$/); re.push(/bin-ubuntu-x64\.(zip|tar\.gz)$/); }
  }
  for (const r of re) { const i = names.findIndex((n) => r.test(n)); if (i >= 0) return assets[i]; }
  return null;
}
function findFile(dir, name, depth = 0) {
  if (depth > 4) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isFile() && e.name === name) return p;
    if (e.isDirectory()) { const f = findFile(p, name, depth + 1); if (f) return f; }
  }
  return null;
}
function chmodAll(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) chmodAll(p); else if (e.isFile()) try { fs.chmodSync(p, 0o755); } catch { /* */ }
  }
}
let engineBusy = null;
async function installEngine(mode = cfg.gpu) {
  if (engineBusy) return engineBusy;
  engineBusy = (async () => {
    const sys = await systemInfo();
    const rel = await getJSON(GH_API);
    const asset = pickAsset(rel.assets || [], sys, mode);
    if (!asset) throw new Error('No hay una versión del motor para este sistema. Puedes usar Ollama o LM Studio, o una API.');
    const tmp = path.join(dataDir(), 'tmp');
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    const file = path.join(tmp, asset.name);
    await download('engine', asset.browser_download_url, file, t('Motor de IA'));
    const out = path.join(dataDir(), 'engine-new');
    fs.rmSync(out, { recursive: true, force: true });
    if (asset.name.endsWith('.zip')) await extractZip(file, out);
    else {
      fs.mkdirSync(out, { recursive: true });
      await new Promise((res, rej) => execFile('tar', ['-xzf', file, '-C', out], (e) => (e ? rej(e) : res())));
    }
    const exe = process.platform === 'win32' ? 'llama-server.exe' : 'llama-server';
    if (!findFile(out, exe)) throw new Error('El paquete del motor no contiene llama-server.');
    await stopServer();
    fs.rmSync(engineDir(), { recursive: true, force: true });
    fs.renameSync(out, engineDir());
    fs.rmSync(tmp, { recursive: true, force: true });
    if (process.platform !== 'win32') chmodAll(engineDir());
    if (process.platform === 'darwin') await run('xattr', ['-dr', 'com.apple.quarantine', engineDir()], 15000);
    const gpu = /vulkan|cuda|macos/.test(asset.name);
    cfg.engine = { exe: path.relative(engineDir(), findFile(engineDir(), exe)), version: rel.tag_name || rel.name || '', asset: asset.name, gpu };
    saveCfg();
    return engineInfo();
  })();
  try { return await engineBusy; } finally { engineBusy = null; }
}
const enginePath = () => (cfg.engine ? path.join(engineDir(), cfg.engine.exe) : null);
const engineInfo = () => (cfg.engine && fs.existsSync(enginePath()) ? { version: cfg.engine.version, asset: cfg.engine.asset, gpu: cfg.engine.gpu } : null);

// ───────────────────────── servidor local ─────────────────────────
let server = null; // { proc, port, model, ready }
const freePort = () => new Promise((res, rej) => {
  const s = netMod.createServer(); s.unref(); s.on('error', rej);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
});
function stopServer() {
  const s = server; server = null;
  if (!s) return Promise.resolve();
  return new Promise((res) => {
    const t = setTimeout(() => { try { s.proc.kill('SIGKILL'); } catch { /* */ } res(); }, 3000);
    s.proc.once('exit', () => { clearTimeout(t); res(); });
    try { s.proc.kill(); } catch { clearTimeout(t); res(); }
  });
}
async function launch(model, ngl) {
  const port = await freePort();
  const args = ['-m', model.path, '--host', '127.0.0.1', '--port', String(port), '-c', String(cfg.ctx || 8192), '-ngl', String(ngl), '--jinja'];
  const proc = spawn(enginePath(), args, { cwd: path.dirname(enginePath()), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const keep = (d) => { log = (log + d).slice(-4000); };
  proc.stdout.on('data', keep); proc.stderr.on('data', keep);
  const s = { proc, port, model: model.id, exited: false };
  proc.on('exit', () => { s.exited = true; if (server === s) { server = null; send('ai:server', { running: false }); } });
  proc.on('error', (e) => { keep(String(e.message)); s.exited = true; });
  server = s;
  const start = Date.now();
  while (Date.now() - start < 180000) {
    if (s.exited) { const e = new Error('El motor se cerró al cargar el modelo.'); e.log = log; throw e; }
    const r = await reachable(`http://127.0.0.1:${port}/health`, 1000);
    if (r) return s;
    send('ai:server', { loading: true, model: model.id });
    await new Promise((r2) => setTimeout(r2, 400));
  }
  await stopServer();
  throw new Error('El modelo tardó demasiado en cargar.');
}
let starting = null;
async function ensureServer(modelId) {
  if (server && server.model === modelId && !server.exited) return server;
  if (starting?.id === modelId) return starting.p;
  const model = cfg.models.find((m) => m.id === modelId);
  if (!model) throw new Error('Ese modelo ya no está instalado.');
  if (!engineInfo()) await installEngine();
  const p = (async () => {
    await stopServer();
    send('ai:server', { loading: true, model: modelId });
    const gpu = cfg.engine?.gpu && cfg.gpu !== 'cpu';
    try { return await launch(model, gpu ? 999 : 0); } catch (e) {
      if (!cfg.engine?.gpu || isModelError(e)) throw explainEngine(e);
      await stopServer();
      // Sin aceleración gráfica con el mismo motor…
      try { return await launch(model, 0); } catch (e2) {
        if (isModelError(e2)) throw explainEngine(e2);
        // …y si ni así arranca (faltan controladores de Vulkan), se cambia a la versión solo CPU.
        await stopServer();
        try { await installEngine('cpu'); return await launch(model, 0); } catch (e3) { throw explainEngine(e3); }
      }
    }
  })();
  starting = { id: modelId, p };
  try { const s = await p; send('ai:server', { running: true, model: modelId }); return s; } finally { starting = null; }
}
const isModelError = (e) => /out of memory|failed to allocate|cudaMalloc|ErrorOutOfDeviceMemory|unknown model architecture|invalid magic|failed to load model/i.test(e.log || '');
function explainEngine(e) {
  const log = e.log || '';
  if (/out of memory|failed to allocate|cudaMalloc|ErrorOutOfDeviceMemory/i.test(log)) return new Error('No hay memoria suficiente para este modelo. Prueba uno más pequeño o cierra otras apps.');
  if (/unknown model architecture|invalid magic|failed to load model/i.test(log)) return new Error('El motor no puede leer este modelo. Actualiza el motor en Ajustes o prueba otro archivo.');
  if (/ENOENT|EACCES|cannot execute/i.test(log + e.message)) return new Error('No se pudo ejecutar el motor. Reinstálalo desde Ajustes.');
  return new Error(t(e.message) + (log ? '\n' + log.split('\n').filter(Boolean).slice(-3).join('\n') : ''));
}

// ───────────────────────── modelos ─────────────────────────
const safeName = (s) => String(s).replace(/[^\w.\-]+/g, '_').slice(0, 120);
async function hfFiles(repo) {
  if (!/^[\w.\-]+\/[\w.\-]+$/.test(String(repo))) throw new Error('Repositorio de Hugging Face no válido (formato usuario/modelo).');
  const tree = await getJSON(`${HF}/api/models/${repo}/tree/main?recursive=1`);
  return tree.filter((f) => f.type === 'file' && /\.gguf$/i.test(f.path)).map((f) => ({ path: f.path, size: f.lfs?.size || f.size || 0 }));
}
// Elige el archivo: el indicado, o la cuantización Q4_K_M (buen equilibrio calidad/tamaño).
function chooseFile(files, wanted) {
  if (wanted) { const f = files.find((x) => x.path === wanted || x.path.endsWith('/' + wanted)); if (f) return f; }
  const single = files.filter((f) => !/-0000[2-9]-of-|mmproj/i.test(f.path));
  for (const q of [/Q4_K_M/i, /Q4_K_S/i, /IQ4_XS/i, /Q4_0/i, /Q5_K_M/i, /mxfp4/i, /Q8_0/i]) {
    const f = single.find((x) => q.test(x.path) && !/-of-/.test(x.path)); if (f) return f;
  }
  return single.find((f) => !/-of-/.test(f.path)) || null;
}
async function installModel(spec) {
  const c = spec.catalog ? CATALOG.find((m) => m.id === spec.catalog) : null;
  const repo = c ? c.repo : String(spec.repo || '').trim();
  if (!/^[\w.\-]+\/[\w.\-]+$/.test(repo)) throw new Error('Repositorio de Hugging Face no válido (formato usuario/modelo).');
  const files = await hfFiles(repo);
  if (!files.length) throw new Error('Ese repositorio no tiene archivos GGUF.');
  const f = chooseFile(files, spec.file || c?.file);
  if (!f) throw new Error('No se encontró un archivo GGUF adecuado.');
  if (/-of-\d+/.test(f.path)) throw new Error('Ese archivo está dividido en partes y aún no se admite. Elige otro.');
  const id = c ? c.id : 'hf-' + crypto.createHash('sha1').update(repo + '/' + f.path).digest('hex').slice(0, 10);
  if (cfg.models.some((m) => m.id === id)) return modelsPublic();
  const dest = path.join(modelsDir(), `${id}__${safeName(path.basename(f.path))}`);
  const url = `${HF}/${repo}/resolve/main/${f.path.split('/').map(encodeURIComponent).join('/')}?download=true`;
  const label = c ? c.name : path.basename(f.path).replace(/\.gguf$/i, '');
  const jobs = [download(spec.pid || id, url, dest, label)];
  if (!engineInfo()) jobs.push(installEngine().catch((e) => { throw new Error(t('Motor: {0}', t(e.message))); }));
  await Promise.all(jobs);
  cfg.models.push({ id, name: label, path: dest, size: fs.statSync(dest).size, repo, file: f.path, catalog: c?.id || null, added: Date.now() });
  saveCfg();
  return modelsPublic();
}
async function addLocalFile() {
  const r = await dialog.showOpenDialog(getWin(), { title: t('Elige un modelo GGUF'), properties: ['openFile'], filters: [{ name: 'GGUF', extensions: ['gguf'] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  const fd = fs.openSync(p, 'r'); const head = Buffer.alloc(4); fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
  if (head.toString('latin1') !== 'GGUF') throw new Error('Ese archivo no es un modelo GGUF.');
  const id = 'file-' + crypto.createHash('sha1').update(p).digest('hex').slice(0, 10);
  if (!cfg.models.some((m) => m.id === id)) {
    cfg.models.push({ id, name: path.basename(p).replace(/\.gguf$/i, ''), path: p, size: fs.statSync(p).size, external: true, added: Date.now() });
    saveCfg();
  }
  return modelsPublic();
}
async function removeModel(id) {
  const m = cfg.models.find((x) => x.id === id);
  if (!m) return modelsPublic();
  if (server?.model === id) await stopServer();
  if (!m.external) try { fs.rmSync(m.path, { force: true }); } catch { /* */ }
  cfg.models = cfg.models.filter((x) => x.id !== id);
  saveCfg();
  return modelsPublic();
}
const modelsPublic = () => cfg.models.map(({ id, name, size, repo, file, catalog, external }) => ({ id, name, size, repo, file, catalog, external: !!external }));
async function searchHF(q) {
  const list = await getJSON(`${HF}/api/models?search=${encodeURIComponent(q)}&filter=gguf&sort=downloads&direction=-1&limit=24`);
  return list.map((m) => ({ repo: m.id || m.modelId, downloads: m.downloads || 0, likes: m.likes || 0 }));
}

// ───────────────────────── Ollama / LM Studio ─────────────────────────
async function detectLocalServers() {
  const out = { ollama: null, lmstudio: null };
  const o = await reachable(`${OLLAMA}/api/tags`);
  if (o) try { const j = await o.json(); out.ollama = (j.models || []).map((m) => ({ id: m.name, size: m.size || 0 })); } catch { out.ollama = []; }
  const l = await reachable(`${LMSTUDIO}/v1/models`);
  if (l) try { const j = await l.json(); out.lmstudio = (j.data || []).filter((m) => !/embed/i.test(m.id)).map((m) => ({ id: m.id })); } catch { out.lmstudio = []; }
  return out;
}
async function ollamaPull(name) {
  if (!/^[\w.\-/:]+$/.test(name)) throw new Error('Nombre de modelo no válido.');
  const id = 'ollama:' + name;
  const ac = new AbortController(); downloads.set(id, ac);
  try {
    const r = await net.fetch(`${OLLAMA}/api/pull`, { method: 'POST', body: JSON.stringify({ name, stream: true }), headers: { 'Content-Type': 'application/json' }, signal: ac.signal });
    if (!r.ok) throw new Error(`Ollama: HTTP ${r.status}`); // no se traduce
    let buf = ''; let last = 0;
    for await (const chunk of r.body) {
      buf += Buffer.from(chunk).toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line) continue;
        const j = JSON.parse(line);
        if (j.error) throw new Error('Ollama: ' + j.error);
        if (Date.now() - last > 200 || j.status === 'success') { last = Date.now(); send('ai:progress', { id, label: name, done: j.completed || 0, total: j.total || 0, status: j.status, finished: j.status === 'success' }); }
      }
    }
    return true;
  } catch (e) {
    if (ac.signal.aborted) { send('ai:progress', { id, label: name, cancelled: true }); return false; }
    throw e;
  } finally { downloads.delete(id); }
}

// ───────────────────────── modelos de las APIs ─────────────────────────
function anthropicClient() {
  const key = keyOf('anthropic');
  if (!key) throw new Error('Añade tu clave de Anthropic en Ajustes.');
  return new Anthropic({ apiKey: key, ...(PROVIDERS.anthropic.base ? { baseURL: PROVIDERS.anthropic.base } : {}), maxRetries: 2 });
}
async function providerModels(p) {
  if (p === 'anthropic') {
    const client = anthropicClient();
    const ids = [];
    for await (const m of client.models.list({ limit: 100 })) ids.push({ id: m.id, name: m.display_name || m.id });
    return ids.length ? ids : CLAUDE_MODELS.map((id) => ({ id, name: id }));
  }
  const base = baseOf(p); if (!base) throw new Error('Falta la dirección del servidor.');
  const key = keyOf(p);
  const j = await getJSON(base.replace(/\/$/, '') + '/models', { headers: key ? { Authorization: 'Bearer ' + key } : {} });
  let list = (j.data || j.models || []).map((m) => ({ id: String(m.id || m.name).replace(/^models\//, ''), name: m.name && p !== 'gemini' ? String(m.name) : String(m.id || m.name).replace(/^models\//, '') }));
  list = list.filter((m) => !/embed|whisper|tts|dall-e|moderation|audio|realtime|transcribe|image|search|guard/i.test(m.id));
  if (PROVIDERS[p].filter) list = list.filter((m) => PROVIDERS[p].filter.test(m.id));
  return list.sort((a, b) => a.id.localeCompare(b.id));
}
async function setKey(p, { key, base }) {
  if (!PROVIDERS[p]) throw new Error('Proveedor desconocido.');
  const prev = keys[p];
  if (p === 'custom') {
    const b = String(base || '').trim().replace(/\/$/, '');
    if (!/^https?:\/\/[^\s]+$/i.test(b)) throw new Error('Escribe la dirección del servidor (por ejemplo http://localhost:8000/v1).');
    keys.custom = { ...(keys.custom || {}), base: b };
  }
  const k = String(key || '').trim();
  if (k) keys[p] = { ...(keys[p] || {}), key: seal(k), hint: k.length > 8 ? '…' + k.slice(-4) : '' };
  let models;
  try { models = await providerModels(p); } catch (e) { keys[p] = prev; if (!prev) delete keys[p]; throw friendlyApi(e, p); }
  writeJSON(keysFile(), keys);
  return { providers: providersPublic(), models };
}
function removeKey(p) { delete keys[p]; writeJSON(keysFile(), keys); return providersPublic(); }

function friendlyApi(e, p) {
  const name = t(PROVIDERS[p]?.name || p);
  const st = e?.status;
  if (e instanceof sdk.AuthenticationError || st === 401 || st === 403) return new Error(t('{0} ha rechazado la clave. Revísala en Ajustes.', name));
  if (e instanceof sdk.RateLimitError || st === 429) return new Error(t('{0} indica que has llegado al límite de uso. Espera un poco o revisa tu plan.', name));
  if (e instanceof sdk.NotFoundError || st === 404) return new Error(t('{0} no encuentra ese modelo.', name));
  if (st === 402) return new Error(t('{0}: no queda saldo en la cuenta.', name));
  if (e instanceof sdk.APIConnectionError || /ENOTFOUND|ECONNREFUSED|ERR_NAME|ERR_INTERNET|ERR_CONNECTION|fetch failed/i.test(String(e?.message))) return new Error(t('No se pudo conectar con {0}. Revisa tu conexión.', name));
  if (st === 529 || st === 503) return new Error(t('{0} está saturado ahora mismo. Inténtalo en unos segundos.', name));
  const m = e?.error?.error?.message || e?.message || String(e);
  return new Error(`${name}: ${m}`);
}

// ───────────────────────── chat ─────────────────────────
const chats = new Map(); // reqId → AbortController
async function openAIStream(reqId, base, key, body, ac, provider) {
  const r = await net.fetch(base.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST', signal: ac.signal,
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...(key ? { Authorization: 'Bearer ' + key } : {}), ...(provider === 'openrouter' ? { 'HTTP-Referer': 'https://github.com/AstroSoftwareMoon/AstroOffice', 'X-Title': 'AstroOffice' } : {}) },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    let msg = ''; try { const t = await r.text(); try { const j = JSON.parse(t); msg = j.error?.message || j.message || j.detail || t; } catch { msg = t; } } catch { /* */ }
    throw Object.assign(new Error(String(msg).slice(0, 400) || `HTTP ${r.status}`), { status: r.status });
  }
  let buf = ''; let usage = null; let finish = null;
  for await (const chunk of r.body) {
    buf += Buffer.from(chunk).toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      let j; try { j = JSON.parse(data); } catch { continue; }
      if (j.error) throw new Error(j.error.message || String(j.error));
      const ch = j.choices?.[0];
      const d = ch?.delta || {};
      const think = d.reasoning_content || d.reasoning;
      if (think) send('ai:chunk', reqId, { think });
      if (d.content) send('ai:chunk', reqId, { text: d.content });
      if (ch?.finish_reason) finish = ch.finish_reason;
      if (j.usage) usage = { input: j.usage.prompt_tokens, output: j.usage.completion_tokens };
      if (j.timings?.predicted_per_second) usage = { ...(usage || {}), speed: j.timings.predicted_per_second };
    }
  }
  return { usage, stop: finish === 'length' ? 'length' : null };
}
async function anthropicStream(reqId, model, system, messages, ac, opts) {
  const client = anthropicClient();
  const params = { model, max_tokens: 32000, messages, ...(system ? { system } : {}), ...(opts.temperature != null ? { temperature: opts.temperature } : {}) };
  const stream = FALLBACK_MODELS.has(model)
    ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, { signal: ac.signal })
    : client.messages.stream(params, { signal: ac.signal });
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') send('ai:chunk', reqId, { text: ev.delta.text });
    else if (ev.type === 'content_block_delta' && ev.delta.type === 'thinking_delta') send('ai:chunk', reqId, { think: ev.delta.thinking });
  }
  const msg = await stream.finalMessage();
  const out = { usage: { input: msg.usage?.input_tokens, output: msg.usage?.output_tokens }, model: msg.model };
  if (msg.stop_reason === 'refusal') out.refusal = msg.stop_details?.explanation || t('Claude ha preferido no responder a esta petición.');
  if (msg.stop_reason === 'max_tokens') out.stop = 'length';
  return out;
}
async function chat(reqId, req) {
  const ac = new AbortController(); chats.set(reqId, ac);
  const { provider, model, system } = req;
  const temperature = typeof req.temperature === 'number' ? Math.max(0, Math.min(2, req.temperature)) : null;
  // Solo texto: la interfaz ya ha convertido los adjuntos en bloques de texto.
  const messages = (req.messages || []).filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content).map((m) => ({ role: m.role, content: String(m.content) }));
  try {
    let res;
    if (provider === 'anthropic') res = await anthropicStream(reqId, model, system, messages, ac, { temperature });
    else {
      let base; let key = null;
      if (provider === 'local') { const s = await ensureServer(model); base = `http://127.0.0.1:${s.port}/v1`; } else if (provider === 'ollama') base = OLLAMA + '/v1';
      else if (provider === 'lmstudio') base = LMSTUDIO + '/v1';
      else { base = baseOf(provider); key = keyOf(provider); if (!base) throw new Error('Configura este proveedor en Ajustes.'); if (!key && provider !== 'custom') throw new Error('Añade tu clave en Ajustes.'); }
      const body = { model: provider === 'local' ? 'local' : model, stream: true, messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages] };
      if (temperature != null) body.temperature = temperature;
      if (provider === 'local' || provider === 'openai') body.stream_options = { include_usage: true };
      if (ac.signal.aborted) throw Object.assign(new Error('CANCELLED'), { name: 'AbortError' });
      res = await openAIStream(reqId, base, key, body, ac, provider);
    }
    send('ai:chunk', reqId, { done: true, ...res });
  } catch (e) {
    if (ac.signal.aborted || e?.name === 'AbortError' || e instanceof sdk.APIUserAbortError) send('ai:chunk', reqId, { done: true, stopped: true });
    else {
      const local = ['local', 'ollama', 'lmstudio'].includes(provider);
      const err = local ? (/ECONNREFUSED|ERR_CONNECTION_REFUSED|fetch failed/i.test(String(e?.message)) ? new Error(provider === 'local' ? t('El motor local se ha detenido. Vuelve a enviar el mensaje.') : t('{0} no responde. ¿Está abierto?', provider === 'ollama' ? 'Ollama' : 'LM Studio')) : e) : friendlyApi(e, provider);
      send('ai:chunk', reqId, { done: true, error: t(err.message) });
    }
  } finally { chats.delete(reqId); }
  return true;
}

const wrap = (fn) => async (_e, ...args) => { try { return { ok: true, data: await fn(...args) }; } catch (e) { return { ok: false, error: e?.cancelled ? 'CANCELLED' : t(String(e?.message || e)) }; } };

createAstroApp({
  id: 'ai',
  name: 'AstroAI',
  extensions: [],
  background: '#0d0e1c',
  customContextMenu: true,
  extraHandlers: ({ handle, getWin: gw }) => {
    getWin = gw;
    load();
    handle('ai:state', wrap(async () => {
      const sys = await systemInfo();
      return { sys, engine: engineInfo(), models: modelsPublic(), catalog: catalogWithFit(sys), providers: providersPublic(), ctx: cfg.ctx, gpu: cfg.gpu, server: server && !server.exited ? { model: server.model } : null, downloading: [...downloads.keys()] };
    }));
    handle('ai:detect', wrap(detectLocalServers));
    handle('ai:install-model', wrap(installModel));
    handle('ai:install-engine', wrap((mode) => installEngine(mode)));
    handle('ai:cancel', wrap((id, discard) => cancelDownload(id, discard)));
    handle('ai:remove-model', wrap(removeModel));
    handle('ai:add-file', wrap(addLocalFile));
    handle('ai:search-hf', wrap(searchHF));
    handle('ai:hf-files', wrap(hfFiles));
    handle('ai:ollama-pull', wrap(ollamaPull));
    handle('ai:set-key', wrap(setKey));
    handle('ai:remove-key', wrap(removeKey));
    handle('ai:provider-models', wrap(async (p) => { try { return await providerModels(p); } catch (e) { throw friendlyApi(e, p); } }));
    handle('ai:settings', wrap(async (s) => {
      if (s.ctx != null) cfg.ctx = Math.max(1024, Math.min(131072, Math.round(Number(s.ctx)) || 8192));
      if (s.gpu != null && ['auto', 'gpu', 'cpu'].includes(s.gpu)) cfg.gpu = s.gpu;
      saveCfg(); await stopServer(); send('ai:server', { running: false });
      return { ctx: cfg.ctx, gpu: cfg.gpu };
    }));
    handle('ai:load', wrap(async (id) => { await ensureServer(id); return true; }));
    handle('ai:unload', wrap(async () => { await stopServer(); send('ai:server', { running: false }); return true; }));
    handle('ai:chat', (_e, reqId, req) => { chat(String(reqId), req || {}); return true; });
    handle('ai:stop', (_e, reqId) => { chats.get(String(reqId))?.abort(); return true; });
    handle('ai:open-folder', wrap(async () => { fs.mkdirSync(modelsDir(), { recursive: true }); const { shell } = require('electron'); await shell.openPath(modelsDir()); return true; }));
    app.on('will-quit', () => { try { server?.proc.kill(); } catch { /* */ } for (const a of downloads.values()) a.abort(); });
  },
});
