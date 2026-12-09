import { t as _t, tc as _tc, dec as _dec } from '../../shared/i18n.js';
import './audio.css';
import { Mp3Encoder } from '@breezystack/lamejs';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, contextMenu, commandPalette, aboutDialog,
  fileBase, extOf, modKey, recentSection, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

/* ============================================================ Estado
   El audio se guarda como canales Float32 (clip = { sr, ch: [Float32Array…] }). Así las
   ediciones son simples operaciones sobre arrays y el deshacer guarda instantáneas. */
let clip = null;
let meta = { name: _t('Sin título'), path: null, ext: 'wav' };
let selA = 0; let selB = 0;       // selección en segundos (selA === selB → solo cursor)
let pps = 100;                    // píxeles por segundo
let scrollT = 0;                  // segundo visible a la izquierda
let undoStack = []; let redoStack = [];
let clipboard = null;
let dirty = false;
const dur = () => (clip ? clip.ch[0].length / clip.sr : 0);
const hasSel = () => Math.abs(selB - selA) > 1e-4;
const range = () => (hasSel() ? [Math.min(selA, selB), Math.max(selA, selB)] : [0, dur()]);
const idx = (t) => Math.max(0, Math.min(clip.ch[0].length, Math.round(t * clip.sr)));
const fmtT = (t, ms = true) => { t = Math.max(0, t); const m = Math.floor(t / 60); const s = t - m * 60; return `${m}:${(ms ? s.toFixed(2) : Math.floor(s).toString()).padStart(ms ? 5 : 2, '0')}`; };
const db = (v) => (v <= 0 ? -Infinity : 20 * Math.log10(v));

/* ============================================================ Motor de audio */
const actx = new AudioContext({ latencyHint: 'interactive' });
const master = actx.createGain(); const analyser = actx.createAnalyser(); analyser.fftSize = 2048;
master.connect(analyser); analyser.connect(actx.destination);
function toAudioBuffer(c, from = 0, to = c.ch[0].length) {
  const len = Math.max(1, to - from); const b = actx.createBuffer(c.ch.length, len, c.sr);
  c.ch.forEach((d, i) => b.copyToChannel(d.subarray(from, to), i)); return b;
}
const fromAudioBuffer = (b) => ({ sr: b.sampleRate, ch: [...Array(b.numberOfChannels).keys()].map((i) => new Float32Array(b.getChannelData(i))) });
async function decode(bytes) {
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return fromAudioBuffer(await actx.decodeAudioData(ab));
}

/* ---------- Reproducción */
let src = null; let playStart = 0; let playFrom = 0; let playEnd = 0; let looping = false; let raf = 0;
const playing = () => !!src;
function play(from) {
  if (!clip) return;
  stop(true);
  if (actx.state === 'suspended') actx.resume();
  const [a, b] = hasSel() ? range() : [selA >= dur() - 0.01 ? 0 : selA, dur()];
  playFrom = from ?? a; playEnd = b;
  src = actx.createBufferSource(); src.buffer = toAudioBuffer(clip); src.connect(master);
  if (looping && hasSel()) { src.loop = true; src.loopStart = a; src.loopEnd = b; src.start(0, playFrom); }
  else src.start(0, playFrom, Math.max(0.01, playEnd - playFrom));
  playStart = actx.currentTime;
  const me = src; src.onended = () => { if (src === me) { src = null; renderTransport(); draw(); } };
  renderTransport(); tick();
}
function stop(keep = false) {
  if (src) { const s = src; src = null; try { s.stop(); } catch { /* ya parado */ } }
  cancelAnimationFrame(raf);
  if (!keep) { renderTransport(); draw(); }
}
function playhead() {
  if (!src) return null;
  let t = playFrom + (actx.currentTime - playStart);
  if (src.loop) { const [a, b] = range(); const L = b - a; if (t > b) t = a + ((t - a) % L); }
  return Math.min(t, dur());
}
function tick() {
  draw(); meter(); if (!rec) timeEl.textContent = fmtT(playhead() ?? selA);
  const p = playhead();
  // seguir el cabezal si se sale de la vista
  if (p != null) { const w = wave.clientWidth / pps; if (p > scrollT + w * 0.95 || p < scrollT) { scrollT = Math.max(0, p - w * 0.05); } }
  if (src || rec) raf = requestAnimationFrame(tick);
}
function togglePlay() { if (playing()) stop(); else play(); }

/* ---------- Grabación */
let rec = null;
async function startRecording() {
  if (rec) return stopRecording();
  stop();
  try {
    const deviceId = recDevice || undefined;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
    const mr = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 256000 });
    const chunks = [];
    const srcNode = actx.createMediaStreamSource(stream); const an = actx.createAnalyser(); an.fftSize = 2048; srcNode.connect(an);
    rec = { mr, stream, chunks, an, t0: performance.now(), live: [], at: selA, replace: hasSel() ? range() : null };
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      const r = rec; rec = null; stream.getTracks().forEach((t) => t.stop()); srcNode.disconnect();
      renderTransport();
      try {
        const bytes = new Uint8Array(await new Blob(chunks, { type: mime }).arrayBuffer());
        const got = await decode(bytes);
        if (!clip) { setClip(got, _t('Grabación') + ' ' + new Date().toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }).replace(/\//g, '-').replace(',', ''), true); selA = selB = 0; }
        else {
          pushUndo();
          const conv = matchFormat(got, clip);
          if (r.replace) { removeRange(r.replace[0], r.replace[1]); insertAt(r.replace[0], conv); selA = r.replace[0]; selB = selA + conv.ch[0].length / clip.sr; }
          else { insertAt(r.at, conv); selA = r.at; selB = r.at + conv.ch[0].length / clip.sr; }
          changed();
        }
        toast(`Grabación añadida (${fmtT(got.ch[0].length / got.sr, false)})`, 'ok', 'mic');
      } catch (e) { toast('No se pudo procesar la grabación: ' + e.message, 'error'); }
      if (!clip) showStart();
      renderAll();
    };
    mr.start(250);
    app.classList.remove('start-mode'); // se ve la onda en directo aunque aún no haya audio
    renderTransport(); tick();
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Permiso de micrófono denegado. Actívalo en los ajustes de privacidad del sistema.' : e.name === 'NotFoundError' ? 'No se encontró ningún micrófono.' : 'No se pudo grabar: ' + e.message, 'error', 'mic-off');
  }
}
function stopRecording() { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); }
let recDevice = null;
async function pickDevice(anchor) {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    if (!devs.length) return toast('No hay micrófonos disponibles', 'error');
    contextMenu({ preventDefault() {}, clientX: anchor.getBoundingClientRect().left, clientY: anchor.getBoundingClientRect().bottom + 4 },
      devs.map((d, i) => ({ label: (d.label || `Micrófono ${i + 1}`) + ((recDevice || 'default') === d.deviceId || (!recDevice && i === 0) ? '  ✓' : ''), icon: 'mic', onClick: () => { recDevice = d.deviceId; toast('Micrófono: ' + (d.label || `Micrófono ${i + 1}`), 'info', 'mic'); } })));
  } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================ Operaciones de edición */
function pushUndo() { undoStack.push(cloneClip(clip)); if (undoStack.length > 30) undoStack.shift(); redoStack = []; }
const cloneClip = (c) => ({ sr: c.sr, ch: c.ch.map((d) => new Float32Array(d)) });
function undo() { if (!undoStack.length) return; redoStack.push(cloneClip(clip)); clip = undoStack.pop(); clampSel(); changed(); }
function redo() { if (!redoStack.length) return; undoStack.push(cloneClip(clip)); clip = redoStack.pop(); clampSel(); changed(); }
function clampSel() { selA = Math.min(selA, dur()); selB = Math.min(selB, dur()); }
function changed() { stop(true); setDirty(true); peaksCache = null; if (clip && dur() * pps < wave.clientWidth - 10) fitAll(); else scrollT = clampScroll(scrollT); renderAll(); }
function slice(c, a, b) { const i = Math.round(a * c.sr); const j = Math.round(b * c.sr); return { sr: c.sr, ch: c.ch.map((d) => d.slice(i, j)) }; }
function removeRange(a, b) {
  const i = idx(a); const j = idx(b);
  clip.ch = clip.ch.map((d) => { const o = new Float32Array(d.length - (j - i)); o.set(d.subarray(0, i)); o.set(d.subarray(j), i); return o; });
}
function insertAt(t, part) {
  const i = idx(t); const n = part.ch[0].length;
  clip.ch = clip.ch.map((d, k) => { const o = new Float32Array(d.length + n); o.set(d.subarray(0, i)); o.set(part.ch[Math.min(k, part.ch.length - 1)], i); o.set(d.subarray(i), i + n); return o; });
}
// Convierte un fragmento a la frecuencia y canales del clip actual
function matchFormat(part, target) {
  let p = part;
  if (p.sr !== target.sr) {
    const ratio = p.sr / target.sr; const n = Math.round(p.ch[0].length / ratio);
    p = { sr: target.sr, ch: p.ch.map((d) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * ratio; const k = Math.floor(x); const f = x - k; o[i] = (d[k] || 0) * (1 - f) + (d[k + 1] ?? d[k] ?? 0) * f; } return o; }) };
  }
  if (p.ch.length !== target.ch.length) {
    if (target.ch.length === 1) { const m = new Float32Array(p.ch[0].length); p.ch.forEach((d) => d.forEach((v, i) => { m[i] += v / p.ch.length; })); p = { sr: p.sr, ch: [m] }; }
    else p = { sr: p.sr, ch: target.ch.map((_, k) => p.ch[Math.min(k, p.ch.length - 1)]) };
  }
  return p;
}
function requireClip() { if (!clip) { toast('Primero graba o abre un audio', 'info'); return false; } return true; }
function edit(name, fn, { needSel = false } = {}) {
  if (!requireClip()) return;
  if (needSel && !hasSel()) return toast('Selecciona primero un fragmento arrastrando sobre la onda', 'info', 'text-select');
  pushUndo();
  const [a, b] = range();
  const res = fn(idx(a), idx(b), a, b);
  if (res === false) { undoStack.pop(); return; }
  changed();
  if (name) toast(name, 'ok', 'check');
}
// Aplica una función muestra a muestra al rango (i..j) de todos los canales
const each = (i, j, f) => clip.ch.forEach((d, c) => { for (let k = i; k < j; k++) d[k] = f(d[k], k, c); });
const OPS = {
  cut() { if (!hasSel()) return; copySel(); edit(null, (i, j, a, b) => { removeRange(a, b); selB = selA = a; }, { needSel: true }); },
  copy: () => copySel(),
  paste() {
    if (!clipboard) return toast('No hay nada copiado', 'info');
    if (!clip) { setClip(cloneClip(clipboard), _t('Pegado'), true); return; }
    edit(null, (i, j, a, b) => { const part = matchFormat(clipboard, clip); if (hasSel()) removeRange(a, b); const at = hasSel() ? a : selA; insertAt(at, part); selA = at; selB = at + part.ch[0].length / clip.sr; });
  },
  del() { if (!hasSel()) return; edit(null, (i, j, a, b) => { removeRange(a, b); selB = selA = a; }, { needSel: true }); },
  trim() { if (!hasSel()) return toast('Selecciona la parte que quieres conservar', 'info', 'scissors'); edit('Recortado a la selección', (i, j, a, b) => { clip.ch = clip.ch.map((d) => d.slice(i, j)); selA = 0; selB = b - a; scrollT = 0; }, { needSel: true }); },
  silence: () => edit('Silenciado', (i, j) => each(i, j, () => 0), { needSel: true }),
  fadeIn: () => edit('Fundido de entrada', (i, j) => { const n = j - i; each(i, j, (v, k) => v * ((k - i) / n) ** 2); }),
  fadeOut: () => edit('Fundido de salida', (i, j) => { const n = j - i; each(i, j, (v, k) => v * ((j - k) / n) ** 2); }),
  normalize: () => edit('Normalizado a −1 dB', (i, j) => { let p = 0; clip.ch.forEach((d) => { for (let k = i; k < j; k++) p = Math.max(p, Math.abs(d[k])); }); if (!p) return false; const g = 10 ** (-1 / 20) / p; each(i, j, (v) => v * g); }),
  reverse: () => edit('Invertido', (i, j) => clip.ch.forEach((d) => d.subarray(i, j).reverse())),
  mono: () => { if (!requireClip()) return; if (clip.ch.length === 1) return toast('El audio ya es mono', 'info'); edit('Convertido a mono', () => { const m = new Float32Array(clip.ch[0].length); clip.ch.forEach((d) => d.forEach((v, k) => { m[k] += v / clip.ch.length; })); clip.ch = [m]; }); },
  selectAll() { if (!clip) return; selA = 0; selB = dur(); renderAll(); },
};
function copySel() { if (!clip || !hasSel()) return; const [a, b] = range(); clipboard = slice(clip, a, b); toast('Copiado', 'info', 'copy'); }

/* ---------- Efectos con parámetros */
async function ask(title, ic, fields, okLabel = 'Aplicar') {
  const inputs = {};
  const body = h('div', { class: 'fx-form' }, fields.map((f) => {
    if (f.type === 'select') { inputs[f.key] = h('select', { class: 'select' }, f.options.map(([v, l]) => h('option', { value: v, selected: v === f.value }, l))); return h('div', { class: 'field' }, h('label', {}, f.label), inputs[f.key]); }
    const out = h('output', {}, fmtVal(f, f.value));
    const r = h('input', { type: 'range', min: f.min, max: f.max, step: f.step, value: f.value }); r.addEventListener('input', () => { out.textContent = fmtVal(f, +r.value); });
    inputs[f.key] = r;
    return h('div', { class: 'field' }, h('label', {}, f.label, out), r);
  }));
  const preview = h('button', { class: 'btn outline', onclick: async () => { const v = Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.tagName === 'SELECT' ? el.value : +el.value])); await previewFx(fields.fx, v); } }, icon('headphones'), 'Escuchar');
  const r = await modal({ title, icon: ic, body: h('div', {}, body, fields.fx ? h('div', { class: 'fx-prev' }, preview, h('small', {}, hasSel() ? 'Se aplicará a la selección' : 'Se aplicará a todo el audio')) : null),
    actions: [{ label: 'Cancelar', value: null }, { label: okLabel, primary: true, onClick: () => Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.tagName === 'SELECT' ? el.value : +el.value])) }] });
  stop();
  return r;
}
function fmtVal(f, v) { return f.fmt ? f.fmt(v) : `${v}${f.unit || ''}`; }
// Procesa un fragmento con un grafo de Web Audio (filtros, eco, velocidad…)
async function renderGraph(part, build, outLen) {
  const len = outLen || part.ch[0].length;
  const oc = new OfflineAudioContext(part.ch.length, Math.max(1, len), part.sr);
  const s = oc.createBufferSource(); const b = oc.createBuffer(part.ch.length, part.ch[0].length || 1, part.sr);
  part.ch.forEach((d, i) => b.copyToChannel(d, i)); s.buffer = b;
  const out = build(oc, s); out.connect(oc.destination); s.start();
  return fromAudioBuffer(await oc.startRendering());
}
const FX = {
  gain: { title: 'Volumen', icon: 'volume-2', fields: [{ key: 'db', label: 'Ganancia', min: -24, max: 24, step: 0.5, value: 3, unit: ' dB' }],
    run: (p, v) => ({ sr: p.sr, ch: p.ch.map((d) => d.map((x) => Math.max(-1, Math.min(1, x * 10 ** (v.db / 20))))) }) },
  eq: { title: 'Ecualizador', icon: 'sliders-horizontal', fields: [{ key: 'bass', label: 'Graves', min: -15, max: 15, step: 0.5, value: 4, unit: ' dB' }, { key: 'mid', label: _tc('Medios', 'ecualizador'), min: -15, max: 15, step: 0.5, value: 0, unit: ' dB' }, { key: 'treble', label: 'Agudos', min: -15, max: 15, step: 0.5, value: 2, unit: ' dB' }],
    run: (p, v) => renderGraph(p, (oc, s) => { const a = oc.createBiquadFilter(); a.type = 'lowshelf'; a.frequency.value = 200; a.gain.value = v.bass; const m = oc.createBiquadFilter(); m.type = 'peaking'; m.frequency.value = 1200; m.Q.value = 0.8; m.gain.value = v.mid; const t = oc.createBiquadFilter(); t.type = 'highshelf'; t.frequency.value = 4000; t.gain.value = v.treble; s.connect(a).connect(m).connect(t); return t; }) },
  highpass: { title: 'Quitar zumbido grave', icon: 'audio-waveform', fields: [{ key: 'f', label: 'Cortar por debajo de', min: 40, max: 400, step: 5, value: 90, unit: ' Hz' }],
    run: (p, v) => renderGraph(p, (oc, s) => { const f = oc.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = v.f; f.Q.value = 0.7; const f2 = oc.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = v.f; f2.Q.value = 0.7; s.connect(f).connect(f2); return f2; }) },
  echo: { title: 'Eco', icon: 'repeat', fields: [{ key: 'delay', label: 'Retardo', min: 0.05, max: 1, step: 0.01, value: 0.3, unit: ' s' }, { key: 'fb', label: 'Repeticiones', min: 0, max: 0.85, step: 0.05, value: 0.4, fmt: (x) => Math.round(x * 100) + ' %' }, { key: 'mix', label: 'Intensidad', min: 0, max: 1, step: 0.05, value: 0.5, fmt: (x) => Math.round(x * 100) + ' %' }],
    run: (p, v) => renderGraph(p, (oc, s) => { const out = oc.createGain(); const d = oc.createDelay(2); d.delayTime.value = v.delay; const fb = oc.createGain(); fb.gain.value = v.fb; const wet = oc.createGain(); wet.gain.value = v.mix; s.connect(out); s.connect(d); d.connect(fb).connect(d); d.connect(wet).connect(out); return out; }) },
  reverb: { title: 'Reverberación', icon: 'waves', fields: [{ key: 'size', label: 'Tamaño de la sala', min: 0.3, max: 5, step: 0.1, value: 1.8, unit: ' s' }, { key: 'mix', label: 'Intensidad', min: 0, max: 1, step: 0.05, value: 0.35, fmt: (x) => Math.round(x * 100) + ' %' }],
    run: (p, v) => renderGraph(p, (oc, s) => {
      const n = Math.round(v.size * p.sr); const ir = oc.createBuffer(2, n, p.sr);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.5; }
      const cv = oc.createConvolver(); cv.buffer = ir; const wet = oc.createGain(); wet.gain.value = v.mix; const dry = oc.createGain(); dry.gain.value = 1 - v.mix * 0.4; const out = oc.createGain();
      s.connect(dry).connect(out); s.connect(cv).connect(wet).connect(out); return out;
    }) },
  speed: { title: 'Velocidad', icon: 'gauge', fields: [{ key: 'rate', label: 'Velocidad (también cambia el tono)', min: 0.5, max: 2, step: 0.05, value: 1.25, fmt: (x) => x.toFixed(2) + '×' }],
    run: (p, v) => renderGraph(p, (oc, s) => { s.playbackRate.value = v.rate; return s; }, Math.round(p.ch[0].length / v.rate)), resizes: true },
  gate: { title: 'Reducir ruido de fondo', icon: 'wind', fields: [{ key: 'th', label: 'Umbral', min: -70, max: -20, step: 1, value: -45, unit: ' dB' }, { key: 'red', label: 'Reducción', min: 0, max: 1, step: 0.05, value: 0.85, fmt: (x) => Math.round(x * 100) + ' %' }],
    run: (p, v) => {
      // puerta de ruido suave: atenúa los tramos por debajo del umbral
      const th = 10 ** (v.th / 20); const win = Math.round(p.sr * 0.02); const att = 1 - v.red;
      const n = p.ch[0].length; const env = new Float32Array(n); let g = 1;
      let acc = 0; const sq = (i) => p.ch.reduce((s, d) => s + d[i] * d[i], 0) / p.ch.length;
      for (let i = 0; i < n; i++) { acc += sq(i); if (i >= win) acc -= sq(i - win); const rms = Math.sqrt(Math.max(0, acc) / Math.min(i + 1, win)); const target = rms >= th ? 1 : att; g += (target - g) * (target > g ? 0.02 : 0.0015); env[i] = g; }
      return { sr: p.sr, ch: p.ch.map((d) => d.map((x, i) => x * env[i])) };
    } },
  silences: { title: 'Quitar silencios', icon: 'scissors-line-dashed', fields: [{ key: 'th', label: 'Se considera silencio por debajo de', min: -70, max: -20, step: 1, value: -42, unit: ' dB' }, { key: 'min', label: 'Silencios más largos de', min: 0.2, max: 3, step: 0.1, value: 0.6, unit: ' s' }, { key: 'keep', label: 'Dejar una pausa de', min: 0, max: 1, step: 0.05, value: 0.2, unit: ' s' }],
    run: (p, v) => {
      const th = 10 ** (v.th / 20); const blk = Math.round(p.sr * 0.01); const n = p.ch[0].length; const keep = Math.round(v.keep * p.sr); const minLen = Math.round(v.min * p.sr);
      const loud = []; for (let i = 0; i < n; i += blk) { let pk = 0; for (const d of p.ch) for (let k = i; k < Math.min(n, i + blk); k++) pk = Math.max(pk, Math.abs(d[k])); loud.push(pk >= th); }
      const keepMask = new Uint8Array(n).fill(1); let runStart = -1;
      const flush = (end) => { const a = runStart * blk; const b = Math.min(n, end * blk); if (b - a > minLen) { const cutA = a + Math.floor(keep / 2); const cutB = b - Math.ceil(keep / 2); for (let k = cutA; k < cutB; k++) keepMask[k] = 0; } };
      loud.forEach((l, i) => { if (!l && runStart < 0) runStart = i; if (l && runStart >= 0) { flush(i); runStart = -1; } });
      if (runStart >= 0) flush(loud.length);
      const total = keepMask.reduce((s, x) => s + x, 0);
      return { sr: p.sr, ch: p.ch.map((d) => { const o = new Float32Array(total); let j = 0; for (let k = 0; k < n; k++) if (keepMask[k]) o[j++] = d[k]; return o; }) };
    }, resizes: true },
};
async function runFx(key) {
  if (!requireClip()) return;
  const fx = FX[key]; const fields = fx.fields; fields.fx = key;
  const v = await ask(fx.title, fx.icon, fields); if (!v) return;
  busy(true, fx.title + '…');
  try {
    pushUndo();
    const [a, b] = range(); const i = idx(a); const j = idx(b);
    const part = { sr: clip.sr, ch: clip.ch.map((d) => d.slice(i, j)) };
    const res = matchFormat(await fx.run(part, v), clip);
    if (fx.resizes || res.ch[0].length !== j - i) { removeRange(a, b); insertAt(a, res); if (hasSel()) selB = a + res.ch[0].length / clip.sr; }
    else clip.ch.forEach((d, c) => d.set(res.ch[c].subarray(0, j - i), i));
    changed(); toast(fx.title + ' aplicado', 'ok', fx.icon);
  } catch (e) { undoStack.pop(); toast('Error: ' + e.message, 'error'); }
  busy(false);
}
async function previewFx(key, v) {
  if (!key) return;
  const [a, b0] = range(); const b = Math.min(b0, a + 8);
  const part = slice(clip, a, b);
  const res = await FX[key].run(part, v);
  stop(true); src = actx.createBufferSource(); src.buffer = toAudioBuffer(res); src.connect(master); src.start(); const me = src; src.onended = () => { if (src === me) src = null; };
}
async function generate(kind) {
  const isTone = kind === 'tone';
  const v = await ask(isTone ? 'Generar tono' : 'Insertar silencio', isTone ? 'audio-lines' : 'pause', isTone
    ? [{ key: 'f', label: 'Frecuencia', min: 40, max: 4000, step: 10, value: 440, unit: ' Hz' }, { key: 'd', label: 'Duración', min: 0.1, max: 30, step: 0.1, value: 1, unit: ' s' }, { key: 'vol', label: 'Volumen', min: 0.05, max: 1, step: 0.05, value: 0.5, fmt: (x) => Math.round(x * 100) + ' %' }, { key: 'wave', label: 'Forma de onda', type: 'select', value: 'sine', options: [['sine', 'Senoidal'], ['square', 'Cuadrada'], ['sawtooth', 'Diente de sierra'], ['triangle', 'Triangular']] }]
    : [{ key: 'd', label: 'Duración', min: 0.1, max: 30, step: 0.1, value: 1, unit: ' s' }], 'Insertar');
  if (!v) return;
  const sr = clip?.sr || 48000; const n = Math.round(v.d * sr); const d = new Float32Array(n);
  if (isTone) for (let i = 0; i < n; i++) { const ph = (i * v.f / sr) % 1; const s = v.wave === 'square' ? (ph < 0.5 ? 1 : -1) : v.wave === 'sawtooth' ? 2 * ph - 1 : v.wave === 'triangle' ? 1 - 4 * Math.abs(ph - 0.5) : Math.sin(2 * Math.PI * ph); const env = Math.min(1, i / (sr * 0.01), (n - i) / (sr * 0.01)); d[i] = s * v.vol * env * (v.wave === 'square' || v.wave === 'sawtooth' ? 0.6 : 1); }
  const part = { sr, ch: [d] };
  if (!clip) { setClip(part, isTone ? _tc('Tono', 'audio') : _t('Silencio'), true); return; }
  pushUndo(); const at = hasSel() ? range()[0] : selA; insertAt(at, matchFormat(part, clip)); selA = at; selB = at + v.d; changed();
}
async function insertFile() {
  if (!requireClip()) return;
  const f = await astro.file.open({ title: 'Insertar audio', filters: [{ name: 'Audio', extensions: AUDIO_EXT }] }); if (!f) return;
  busy(true, 'Leyendo audio…');
  try { const part = matchFormat(await decode(f.data), clip); pushUndo(); const at = selA; insertAt(at, part); selA = at; selB = at + part.ch[0].length / clip.sr; changed(); } catch (e) { toast('No se pudo leer: ' + e.message, 'error'); }
  busy(false);
}

/* ============================================================ Exportar (WAV y MP3) */
function encodeWAV(c) {
  const n = c.ch[0].length; const nc = c.ch.length; const out = new DataView(new ArrayBuffer(44 + n * nc * 2));
  const w = (o, s) => [...s].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
  w(0, 'RIFF'); out.setUint32(4, 36 + n * nc * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, nc, true);
  out.setUint32(24, c.sr, true); out.setUint32(28, c.sr * nc * 2, true); out.setUint16(32, nc * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * nc * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let k = 0; k < nc; k++) { const s = Math.max(-1, Math.min(1, c.ch[k][i])); out.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  return new Uint8Array(out.buffer);
}
async function encodeMP3(c, kbps = 192) {
  const nc = Math.min(2, c.ch.length); let sr = c.sr;
  let data = c;
  if (![32000, 44100, 48000, 22050, 24000, 16000].includes(sr)) { data = matchFormat(c, { sr: 44100, ch: c.ch.slice(0, nc) }); sr = 44100; }
  const enc = new Mp3Encoder(nc, sr, kbps); const chunks = []; const blk = 1152;
  const toI16 = (d, i, j) => { const o = new Int16Array(j - i); for (let k = i; k < j; k++) { const s = Math.max(-1, Math.min(1, d[k])); o[k - i] = s < 0 ? s * 0x8000 : s * 0x7fff; } return o; };
  const n = data.ch[0].length;
  for (let i = 0; i < n; i += blk) {
    const j = Math.min(n, i + blk);
    const buf = nc === 2 ? enc.encodeBuffer(toI16(data.ch[0], i, j), toI16(data.ch[1], i, j)) : enc.encodeBuffer(toI16(data.ch[0], i, j));
    if (buf.length) chunks.push(new Uint8Array(buf));
    if (i % (blk * 400) === 0) await new Promise((r) => setTimeout(r, 0));
  }
  const end = enc.flush(); if (end.length) chunks.push(new Uint8Array(end));
  const out = new Uint8Array(chunks.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of chunks) { out.set(x, o); o += x.length; }
  return out;
}
async function exportDialog() {
  if (!requireClip()) return;
  let fmt = meta.ext === 'mp3' ? 'mp3' : 'wav'; let kbps = 192; let onlySel = false;
  const seg = h('div', { class: 'seg' }); const q = h('select', { class: 'select' }, [[128, '128 kbps (ligero)'], [192, '192 kbps (recomendado)'], [256, '256 kbps'], [320, '320 kbps (máxima)']].map(([v, l]) => h('option', { value: v, selected: v === kbps }, l)));
  const qField = h('div', { class: 'field' }, h('label', {}, 'Calidad MP3'), q);
  const selChk = h('input', { type: 'checkbox', disabled: !hasSel() });
  const paint = () => { seg.replaceChildren(...[['wav', 'WAV', 'Sin pérdida'], ['mp3', 'MP3', 'Compatible y ligero']].map(([k, l, d]) => h('button', { class: fmt === k ? 'on' : '', onclick: () => { fmt = k; paint(); } }, h('b', {}, l), h('small', {}, d)))); qField.style.display = fmt === 'mp3' ? '' : 'none'; };
  paint();
  const ok = await modal({ title: 'Exportar audio', icon: 'download', body: h('div', { class: 'col' }, h('div', { class: 'field' }, h('label', {}, 'Formato'), seg), qField,
    h('label', { class: 'chk' + (hasSel() ? '' : ' off') }, selChk, 'Exportar solo la selección'), h('small', { class: 'muted' }, `${clip.ch.length === 1 ? 'Mono' : 'Estéreo'} · ${clip.sr} Hz · ${fmtT(hasSel() ? range()[1] - range()[0] : dur(), false)}`)),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Exportar', primary: true, value: true }] });
  if (!ok) return;
  kbps = +q.value; onlySel = selChk.checked;
  const c = onlySel ? slice(clip, ...range()) : clip;
  busy(true, 'Codificando…');
  try {
    const data = fmt === 'mp3' ? await encodeMP3(c, kbps) : encodeWAV(c);
    const r = await astro.file.save({ defaultName: `${meta.name}${onlySel ? ' (fragmento)' : ''}.${fmt}`, filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }], data });
    if (r) { if (!onlySel) { meta.path = r.path; meta.ext = fmt; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false); } toast('Audio exportado', 'ok', 'download'); }
  } catch (e) { toast('No se pudo exportar: ' + e.message, 'error'); }
  busy(false);
}
async function save() {
  if (!requireClip()) return;
  if (meta.path && ['wav', 'mp3'].includes(meta.ext)) {
    busy(true, 'Guardando…');
    const data = meta.ext === 'mp3' ? await encodeMP3(clip) : encodeWAV(clip);
    const r = await astro.file.save({ path: meta.path, data }); busy(false);
    if (r) { setDirty(false); toast('Guardado', 'ok', 'save'); }
    return;
  }
  exportDialog();
}

/* ============================================================ Interfaz */
await initTheme('audio');
const tb = Titlebar({
  appId: 'audio', docName: _t('Sin título'), onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'folder-open', title: `Abrir (${modKey()}+O)`, onClick: () => openDialog() },
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: async () => { await cycleTheme(); draw(); } },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('audio') },
  ],
});
const exportBtn = h('button', { class: 'btn primary export-btn', onclick: () => exportDialog() }, icon('download'), 'Exportar');
tb.el.querySelector('.tb-right').prepend(exportBtn);
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); }

const recBtn = h('button', { class: 'tp rec', title: 'Grabar (R)', onclick: () => startRecording() }, h('i'));
const playBtn = h('button', { class: 'tp play', title: 'Reproducir / pausa (Espacio)', onclick: () => togglePlay() }, icon('play'));
const stopBtn = h('button', { class: 'tp', title: 'Detener', onclick: () => { stop(); } }, icon('square'));
const homeBtn = h('button', { class: 'tp', title: 'Ir al inicio (Inicio)', onclick: () => { selA = selB = 0; scrollT = 0; renderAll(); } }, icon('skip-back'));
const endBtn = h('button', { class: 'tp', title: 'Ir al final (Fin)', onclick: () => { selA = selB = dur(); scrollT = Math.max(0, dur() - wave.clientWidth / pps * 0.9); renderAll(); } }, icon('skip-forward'));
const loopBtn = h('button', { class: 'tp', title: 'Repetir la selección', onclick: () => { looping = !looping; loopBtn.classList.toggle('on', looping); if (playing()) play(); } }, icon('repeat'));
const micBtn = h('button', { class: 'tp small', title: 'Elegir micrófono', onclick: (e) => pickDevice(e.currentTarget) }, icon('chevron-down'));
const timeEl = h('div', { class: 'time' }, '0:00.00');
const selInfo = h('div', { class: 'sel-info' });
const meterL = h('i'); const meterR = h('i'); const meterEl = h('div', { class: 'meter' }, h('div', { class: 'mbar' }, meterL), h('div', { class: 'mbar' }, meterR));
const volIn = h('input', { type: 'range', min: 0, max: 1.5, step: 0.01, value: 1, title: 'Volumen de escucha' });
volIn.addEventListener('input', () => { master.gain.value = +volIn.value; });
const transport = h('div', { class: 'transport' },
  h('div', { class: 'tp-group' }, recBtn, micBtn), h('div', { class: 'tp-group' }, homeBtn, playBtn, stopBtn, endBtn, loopBtn),
  h('div', { class: 'time-box' }, timeEl, selInfo), h('div', { class: 'grow' }),
  h('div', { class: 'vol' }, icon('volume-2'), volIn), meterEl);

const grp = (title, items) => h('div', { class: 'fx-group' }, h('span', { class: 'fx-title' }, title), h('div', { class: 'fx-btns' }, items.map(([ic, label, fn, tip]) => h('button', { class: 'fxb', title: tip || label, onclick: fn }, icon(ic), h('span', {}, label)))));
const toolbar = h('div', { class: 'toolbar' },
  grp('Editar', [['scissors', 'Cortar', OPS.cut, `Cortar (${modKey()}+X)`], ['copy', 'Copiar', OPS.copy, `Copiar (${modKey()}+C)`], ['clipboard-paste', 'Pegar', OPS.paste, `Pegar (${modKey()}+V)`], ['trash-2', 'Borrar', OPS.del, 'Borrar selección (Supr)'], ['crop', _tc('Recortar', 'audio'), OPS.trim, 'Conservar solo la selección (Ctrl+T)'], ['volume-x', _tc('Silenciar', 'audio'), OPS.silence, 'Silenciar la selección']]),
  grp('Efectos', [['trending-up', _tc('Entrada', 'fundido'), OPS.fadeIn, 'Fundido de entrada'], ['trending-down', _tc('Salida', 'fundido'), OPS.fadeOut, 'Fundido de salida'], ['maximize-2', 'Normalizar', OPS.normalize], ['volume-2', 'Volumen', () => runFx('gain')], ['sliders-horizontal', 'Ecualizar', () => runFx('eq')],
    ['repeat', 'Eco', () => runFx('echo')], ['waves', 'Reverb', () => runFx('reverb')], ['gauge', 'Velocidad', () => runFx('speed')], ['undo-dot', _tc('Invertir', 'audio'), OPS.reverse, 'Reproducir al revés']]),
  grp('Limpiar', [['wind', 'Ruido', () => runFx('gate'), 'Reducir ruido de fondo'], ['audio-waveform', 'Zumbido', () => runFx('highpass'), 'Quitar zumbido grave'], ['scissors-line-dashed', 'Silencios', () => runFx('silences'), 'Quitar silencios largos']]),
  grp('Insertar', [['audio-lines', _tc('Tono', 'audio'), () => generate('tone'), 'Generar tono'], ['pause', 'Silencio', () => generate('silence'), 'Insertar silencio'], ['file-audio', 'Archivo', () => insertFile(), 'Insertar otro audio en el cursor']]));

const ruler = h('canvas', { class: 'ruler' });
const wave = h('canvas', { class: 'wave', tabindex: 0 });
const overview = h('canvas', { class: 'overview', title: 'Vista general: haz clic para desplazarte' });
const zoomBox = h('div', { class: 'zoombox' },
  h('button', { title: 'Alejar', onclick: () => zoomBy(1 / 1.5) }, icon('zoom-out')), h('button', { title: 'Ajustar todo', onclick: () => fitAll() }, icon('maximize')),
  h('button', { title: 'Zoom a la selección', onclick: () => zoomSel() }, icon('scan')), h('button', { title: 'Acercar', onclick: () => zoomBy(1.5) }, icon('zoom-in')));
const waveWrap = h('div', { class: 'wave-wrap' }, ruler, h('div', { class: 'wave-box' }, wave, zoomBox), overview);
const infoBar = h('div', { class: 'infobar' });
const busyEl = h('div', { class: 'busy' }, h('div', { class: 'spinner' }), h('span'));
const editor = h('div', { class: 'editor' }, toolbar, waveWrap, transport, infoBar);
const startEl = h('div', { class: 'start' });
const app = document.getElementById('app');
app.append(tb.el, editor, startEl, busyEl);
function busy(on, txt = '') { busyEl.classList.toggle('on', on); busyEl.querySelector('span').textContent = txt; }

/* ---------- Pantalla inicial */
function showStart() {
  app.classList.add('start-mode');
  const bars = h('div', { class: 'hero-bars' }, [...Array(48).keys()].map((i) => cssVar(h('i'), '--d', `${(i * 0.07) % 1.2}s`)));
  startEl.replaceChildren(h('div', { class: 'start-in' },
    h('div', { class: 'start-hero' }, bars, h('h1', {}, 'Graba, edita y mejora tu audio'), h('p', {}, 'Podcasts, notas de voz, música o entrevistas. Recorta, limpia el ruido y exporta a MP3 o WAV.'),
      h('div', { class: 'hero-btns' },
        h('button', { class: 'big-rec', onclick: () => startRecording() }, h('span', { class: 'dot' }), 'Empezar a grabar'),
        h('button', { class: 'btn outline hero-open', onclick: () => openDialog() }, icon('folder-open'), 'Abrir un audio…'))),
    h('div', { class: 'start-cards' },
      [['mic', 'Grabar con el micrófono', 'Elige el micrófono con la flecha junto al botón de grabar.'], ['scissors', 'Cortar y unir', 'Selecciona con el ratón, corta, copia y pega fragmentos.'], ['wand-sparkles', 'Mejorar el sonido', 'Normaliza, quita ruido, zumbidos y silencios largos.'], ['download', 'Exportar', 'Guarda en MP3 o WAV, todo el audio o solo un fragmento.']]
        .map(([ic, t, d]) => h('div', { class: 'scard' }, h('span', { class: 's-ico' }, icon(ic)), h('b', {}, t), h('small', {}, d)))),
    h('div', { class: 'recent-box' })));
  recentSection('audio', openPath)(startEl.querySelector('.recent-box')).then(() => { const b = startEl.querySelector('.recent-box'); if (b.querySelector('.empty')) b.replaceChildren(); });
  renderTransport();
}
const cssVar = (el, k, v) => { el.style.setProperty(k, v); return el; };
function setClip(c, name, isNew = false) {
  stop(); clip = c; peaksCache = null; undoStack = []; redoStack = []; selA = selB = 0; scrollT = 0;
  meta = { name, path: null, ext: 'wav' }; tb.setName(name);
  app.classList.remove('start-mode'); startEl.replaceChildren();
  requestAnimationFrame(() => { fitAll(); });
  setDirty(isNew);
}

/* ---------- Dibujo de la onda */
let peaksCache = null;
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function sizeCanvas(c) { const dpr = devicePixelRatio || 1; const r = c.getBoundingClientRect(); if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); } return { w: r.width, h: r.height, dpr }; }
function draw() {
  drawRuler(); drawWave(); drawOverview(); renderInfo();
}
function drawWave() {
  const { w, h: H, dpr } = sizeCanvas(wave); const ctx = wave.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, H);
  const accent = css('--wave') || '#d946ef'; const accent2 = css('--wave-2') || '#7c3aed';
  if (rec) { drawLive(ctx, w, H); return; }
  if (!clip) return;
  const nc = clip.ch.length; const laneH = H / nc;
  // selección
  if (hasSel()) { const [a, b] = range(); const x1 = (a - scrollT) * pps; const x2 = (b - scrollT) * pps; ctx.fillStyle = css('--sel-bg'); ctx.fillRect(x1, 0, x2 - x1, H); }
  const spp = clip.sr / pps; // muestras por píxel
  for (let c = 0; c < nc; c++) {
    const d = clip.ch[c]; const mid = laneH * c + laneH / 2; const amp = laneH / 2 - 6;
    ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, mid + 0.5); ctx.lineTo(w, mid + 0.5); ctx.stroke();
    const g = ctx.createLinearGradient(0, mid - amp, 0, mid + amp); g.addColorStop(0, accent); g.addColorStop(0.5, accent2); g.addColorStop(1, accent);
    ctx.fillStyle = g;
    if (spp < 2) {
      ctx.strokeStyle = accent; ctx.lineWidth = 1.4; ctx.beginPath();
      const s0 = Math.floor(scrollT * clip.sr); const s1 = Math.min(d.length, Math.ceil((scrollT + w / pps) * clip.sr) + 1);
      for (let s = s0; s < s1; s++) { const x = (s / clip.sr - scrollT) * pps; const y = mid - d[s] * amp; if (s === s0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
      if (spp < 0.12) { ctx.fillStyle = accent; for (let s = s0; s < s1; s++) { const x = (s / clip.sr - scrollT) * pps; ctx.beginPath(); ctx.arc(x, mid - d[s] * amp, 2.2, 0, 7); ctx.fill(); } }
    } else {
      const step = Math.max(1, Math.floor(spp / 64));
      for (let x = 0; x < w; x++) {
        const s0 = Math.floor((scrollT + x / pps) * clip.sr); const s1 = Math.min(d.length, Math.floor((scrollT + (x + 1) / pps) * clip.sr));
        if (s0 >= d.length) break;
        let mn = 1; let mx = -1; let sum = 0; let cnt = 0;
        for (let s = s0; s < Math.max(s1, s0 + 1); s += step) { const v = d[s]; if (v < mn) mn = v; if (v > mx) mx = v; sum += v * v; cnt++; }
        const y1 = mid - mx * amp; const y2 = mid - mn * amp;
        ctx.globalAlpha = 0.55; ctx.fillRect(x, y1, 1, Math.max(1, y2 - y1));
        const rms = Math.sqrt(sum / Math.max(1, cnt)) * amp; ctx.globalAlpha = 1; ctx.fillRect(x, mid - rms, 1, Math.max(1, rms * 2));
      }
      ctx.globalAlpha = 1;
    }
    if (nc > 1) { ctx.fillStyle = css('--text-3'); ctx.font = '600 10px Inter Variable, sans-serif'; ctx.fillText(c === 0 ? _tc('I', 'canal') : _tc('D', 'canal'), 6, laneH * c + 14); }
  }
  // fin del audio
  const xe = (dur() - scrollT) * pps; if (xe < w) { ctx.fillStyle = css('--past-end'); ctx.fillRect(xe, 0, w - xe, H); }
  // cursor / cabezal
  const p = playhead();
  const line = (t, col, wdt = 2) => { const x = (t - scrollT) * pps; if (x < -2 || x > w + 2) return; ctx.fillStyle = col; ctx.fillRect(Math.round(x) - wdt / 2, 0, wdt, H); };
  if (hasSel()) { line(range()[0], css('--sel-edge'), 1.5); line(range()[1], css('--sel-edge'), 1.5); }
  else line(selA, css('--text'), 1.5);
  if (p != null) { line(p, '#f43f5e', 2); const x = (p - scrollT) * pps; ctx.fillStyle = '#f43f5e'; ctx.beginPath(); ctx.moveTo(x - 6, 0); ctx.lineTo(x + 6, 0); ctx.lineTo(x, 8); ctx.fill(); }
}
function drawLive(ctx, w, H) {
  const buf = new Float32Array(rec.an.fftSize); rec.an.getFloatTimeDomainData(buf);
  let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v));
  rec.live.push(pk); if (rec.live.length > w / 3) rec.live.shift();
  const mid = H / 2;
  const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(244,63,94,.25)'); g.addColorStop(1, '#f43f5e'); ctx.fillStyle = g;
  rec.live.forEach((v, i) => { const hgt = Math.max(2, v * (H - 30)); ctx.beginPath(); ctx.roundRect(i * 3, mid - hgt / 2, 2, hgt, 1); ctx.fill(); });
  const secs = (performance.now() - rec.t0) / 1000;
  ctx.fillStyle = '#f43f5e'; ctx.font = '700 13px Inter Variable, sans-serif'; ctx.fillText(`● ${_t('GRABANDO')}  ${fmtT(secs, false)}`, 14, 24);
  timeEl.textContent = fmtT(secs);
}
function niceStep(pxPerSec) { const steps = [0.001, 0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]; return steps.find((s) => s * pxPerSec >= 70) || 600; }
function drawRuler() {
  const { w, h: H, dpr } = sizeCanvas(ruler); const ctx = ruler.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, H);
  if (!clip) return;
  const st = niceStep(pps); const t0 = Math.floor(scrollT / st) * st;
  ctx.fillStyle = css('--text-3'); ctx.strokeStyle = css('--border-strong'); ctx.font = '500 10.5px Inter Variable, sans-serif';
  for (let t = t0; t < scrollT + w / pps; t += st) {
    const x = Math.round((t - scrollT) * pps) + 0.5; ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x, H - 8); ctx.stroke();
    for (let k = 1; k < 5; k++) { const xs = x + (k * st * pps) / 5; ctx.beginPath(); ctx.moveTo(xs, H); ctx.lineTo(xs, H - 4); ctx.stroke(); }
    ctx.fillText(st < 1 ? fmtT(t).replace(/0+$/, '').replace(/\.$/, '') : fmtT(t, false), x + 4, H - 10);
  }
}
function drawOverview() {
  const { w, h: H, dpr } = sizeCanvas(overview); const ctx = overview.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, H);
  if (!clip) return;
  if (!peaksCache || peaksCache.length !== Math.round(w)) {
    peaksCache = new Float32Array(Math.round(w)); const n = clip.ch[0].length; const per = n / w; const step = Math.max(1, Math.floor(per / 200));
    for (let x = 0; x < w; x++) { let pk = 0; for (const d of clip.ch) for (let s = Math.floor(x * per); s < Math.min(n, (x + 1) * per); s += step) pk = Math.max(pk, Math.abs(d[s])); peaksCache[x] = pk; }
  }
  ctx.fillStyle = css('--wave-2') || '#7c3aed'; ctx.globalAlpha = 0.6;
  peaksCache.forEach((v, x) => { const hh = Math.max(1, v * (H - 6)); ctx.fillRect(x, (H - hh) / 2, 1, hh); });
  ctx.globalAlpha = 1;
  const vx = (scrollT / dur()) * w; const vw = Math.min(w, ((wave.clientWidth / pps) / dur()) * w);
  ctx.strokeStyle = css('--text-2'); ctx.lineWidth = 1.5; ctx.fillStyle = css('--view-bg'); ctx.fillRect(vx, 0, vw, H); ctx.strokeRect(vx + 0.75, 0.75, Math.max(4, vw - 1.5), H - 1.5);
}
function renderInfo() {
  if (!clip) { infoBar.replaceChildren(); selInfo.textContent = ''; return; }
  const [a, b] = range();
  selInfo.textContent = hasSel() ? `Selección ${fmtT(a)} – ${fmtT(b)} (${fmtT(b - a)})` : `Duración ${fmtT(dur())}`;
  if (!playing() && !rec) timeEl.textContent = fmtT(selA);
  infoBar.replaceChildren(
    h('span', {}, icon('audio-lines'), clip.ch.length === 1 ? 'Mono' : `Estéreo (${clip.ch.length} canales)`), h('span', {}, icon('activity'), `${clip.sr.toLocaleString(locale())} Hz`),
    h('span', {}, icon('clock'), fmtT(dur())), h('span', {}, icon('hard-drive'), `${_dec((clip.ch[0].length * clip.ch.length * 2 / 1e6).toFixed(1))} MB en WAV`),
    h('span', { class: 'grow' }), h('span', { class: 'hint' }, 'Arrastra para seleccionar · Mayús+clic amplía · ' + modKey() + '+rueda: zoom · Espacio: reproducir'));
}
function renderTransport() {
  playBtn.replaceChildren(icon(playing() ? 'pause' : 'play'));
  recBtn.classList.toggle('on', !!rec); recBtn.title = rec ? 'Detener grabación (R)' : 'Grabar (R)';
  app.classList.toggle('recording', !!rec);
}
function renderAll() { renderTransport(); draw(); }
function meter() {
  const set = (el, v) => { const d = Math.max(-60, db(v)); el.style.width = ((d + 60) / 60) * 100 + '%'; el.classList.toggle('hot', d > -3); };
  const an = rec ? rec.an : analyser; const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf);
  let pk = 0; for (const v of buf) pk = Math.max(pk, Math.abs(v));
  set(meterL, pk); set(meterR, pk * (rec ? 1 : 0.97));
}
setInterval(() => { if (!src && !rec) { meterL.style.width = '0%'; meterR.style.width = '0%'; } }, 300);

/* ---------- Ratón sobre la onda */
const tAt = (ev) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(dur(), scrollT + (ev.clientX - r.left) / pps)); };
let dragSel = null;
wave.addEventListener('pointerdown', (ev) => {
  if (!clip || ev.button !== 0) return;
  wave.focus(); const t = tAt(ev);
  // arrastrar el borde de una selección existente
  if (hasSel()) { const [a, b] = range(); const near = (x) => Math.abs((x - t) * pps) < 6; if (near(a)) { selA = b; selB = a; } else if (near(b)) { selA = a; selB = b; } else if (ev.shiftKey) { selB = t; } else { selA = selB = t; } }
  else if (ev.shiftKey) selB = t; else selA = selB = t;
  dragSel = true; wave.setPointerCapture(ev.pointerId);
  if (playing()) play(selA); else draw();
});
wave.addEventListener('pointermove', (ev) => {
  if (!clip) return;
  const t = tAt(ev);
  if (hasSel()) { const [a, b] = range(); wave.style.cursor = Math.abs((a - t) * pps) < 6 || Math.abs((b - t) * pps) < 6 ? 'ew-resize' : 'text'; }
  if (!dragSel) return;
  selB = t;
  const r = wave.getBoundingClientRect();
  if (ev.clientX > r.right - 20) scrollT = Math.min(Math.max(0, dur() - r.width / pps), scrollT + 8 / pps);
  if (ev.clientX < r.left + 20) scrollT = Math.max(0, scrollT - 8 / pps);
  draw();
});
wave.addEventListener('pointerup', () => { if (dragSel) { dragSel = null; if (playing() && hasSel()) play(); renderAll(); } });
wave.addEventListener('dblclick', () => { OPS.selectAll(); });
wave.addEventListener('wheel', (ev) => {
  if (!clip) return; ev.preventDefault();
  if (ev.ctrlKey || ev.metaKey) { const r = wave.getBoundingClientRect(); const at = scrollT + (ev.clientX - r.left) / pps; zoomBy(ev.deltaY < 0 ? 1.25 : 0.8, at, ev.clientX - r.left); }
  else { scrollT = clampScroll(scrollT + (ev.deltaX || ev.deltaY) / pps); draw(); }
}, { passive: false });
wave.addEventListener('contextmenu', (ev) => {
  if (!clip) return;
  contextMenu(ev, [
    { label: 'Reproducir selección', icon: 'play', onClick: () => play() }, '-',
    { label: 'Cortar', icon: 'scissors', kbd: `${modKey()}+X`, onClick: OPS.cut }, { label: 'Copiar', icon: 'copy', kbd: `${modKey()}+C`, onClick: OPS.copy }, { label: 'Pegar', icon: 'clipboard-paste', kbd: `${modKey()}+V`, onClick: OPS.paste },
    { label: 'Borrar', icon: 'trash-2', kbd: 'Supr', onClick: OPS.del }, { label: _tc('Recortar a la selección', 'audio'), icon: 'crop', onClick: OPS.trim }, '-',
    { label: 'Fundido de entrada', icon: 'trending-up', onClick: OPS.fadeIn }, { label: 'Fundido de salida', icon: 'trending-down', onClick: OPS.fadeOut }, { label: 'Normalizar', icon: 'maximize-2', onClick: OPS.normalize },
    { label: 'Seleccionar todo', icon: 'text-select', kbd: `${modKey()}+A`, onClick: OPS.selectAll }]);
});
overview.addEventListener('pointerdown', (ev) => {
  if (!clip) return;
  const move = (e) => { const r = overview.getBoundingClientRect(); const t = ((e.clientX - r.left) / r.width) * dur(); scrollT = clampScroll(t - (wave.clientWidth / pps) / 2); draw(); };
  move(ev); overview.setPointerCapture(ev.pointerId);
  overview.onpointermove = (e) => e.buttons && move(e);
});
const clampScroll = (t) => Math.max(0, Math.min(t, Math.max(0, dur() - wave.clientWidth / pps * 0.9)));
function fitAll() { if (!clip) return; pps = Math.max(0.5, (wave.clientWidth - 10) / Math.max(0.01, dur())); scrollT = 0; draw(); }
function zoomBy(f, at, px) {
  if (!clip) return;
  const w = wave.clientWidth; at ??= hasSel() ? (range()[0] + range()[1]) / 2 : selA; px ??= w / 2;
  pps = Math.max((w - 10) / Math.max(0.01, dur()) * 0.5, Math.min(clip.sr * 12, pps * f));
  scrollT = clampScroll(at - px / pps); draw();
}
function zoomSel() { if (!hasSel()) return fitAll(); const [a, b] = range(); pps = (wave.clientWidth - 40) / (b - a); scrollT = clampScroll(a - 20 / pps); draw(); }
new ResizeObserver(() => { if (clip && pps < (wave.clientWidth - 10) / dur()) fitAll(); else draw(); }).observe(wave);

/* ============================================================ Archivos */
const AUDIO_EXT = ['wav', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'webm', 'mp4'];
async function openFile(f) {
  if (dirty && clip && !(await confirmDialog('Cambios sin guardar', '¿Abrir otro audio y descartar los cambios?', 'Descartar y abrir', true))) return;
  busy(true, 'Leyendo ' + f.name + '…');
  try {
    const bytes = typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data;
    const c = await decode(bytes);
    setClip(c, fileBase(f.name));
    meta.path = f.path || null; meta.ext = extOf(f.name);
    if (!['wav', 'mp3'].includes(meta.ext)) meta.path = null; // se guarda como WAV o MP3 nuevo
    setDirty(false);
  } catch (e) { toast('No se pudo abrir el audio: ' + (e.message || 'formato no compatible'), 'error'); }
  busy(false);
}
async function openDialog() { const f = await astro.file.open({ title: 'Abrir audio', filters: [{ name: 'Audio', extensions: AUDIO_EXT }] }); if (f) openFile(f); }
async function openPath(p) { try { openFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } }
async function newAudio() {
  if (dirty && clip && !(await confirmDialog('Nuevo', '¿Descartar los cambios sin guardar?', 'Descartar', true))) return;
  stop(); clip = null; setDirty(false); meta = { name: _t('Sin título'), path: null, ext: 'wav' }; tb.setName(meta.name); showStart();
}
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); app.classList.add('dropping'); } });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) app.classList.remove('dropping'); });
window.addEventListener('drop', async (e) => {
  app.classList.remove('dropping');
  const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault();
  const data = new Uint8Array(await f.arrayBuffer());
  if (clip && e.altKey) { try { const part = matchFormat(await decode(data), clip); pushUndo(); insertAt(selA, part); changed(); } catch (err) { toast(err.message, 'error'); } return; }
  openFile({ name: f.name, data, path: null });
});

/* ============================================================ Teclado */
function openPalette() {
  commandPalette([
    { label: 'Grabar', icon: 'mic', kbd: 'R', run: () => startRecording() }, { label: 'Reproducir / pausa', icon: 'play', kbd: 'Espacio', run: () => togglePlay() },
    { label: 'Abrir audio', icon: 'folder-open', kbd: `${modKey()}+O`, run: () => openDialog() }, { label: 'Nuevo', icon: 'file-plus', run: () => newAudio() },
    { label: 'Exportar a MP3 o WAV', icon: 'download', kbd: `${modKey()}+E`, run: () => exportDialog() },
    ...Object.entries(FX).map(([k, f]) => ({ label: f.title, icon: f.icon, run: () => runFx(k) })),
    { label: 'Fundido de entrada', icon: 'trending-up', run: OPS.fadeIn }, { label: 'Fundido de salida', icon: 'trending-down', run: OPS.fadeOut },
    { label: 'Normalizar', icon: 'maximize-2', run: OPS.normalize }, { label: _tc('Invertir', 'audio'), icon: 'undo-dot', run: OPS.reverse }, { label: 'Convertir a mono', icon: 'merge', run: OPS.mono },
    { label: 'Generar tono', icon: 'audio-lines', run: () => generate('tone') }, { label: 'Insertar silencio', icon: 'pause', run: () => generate('silence') },
    { label: 'Insertar archivo de audio', icon: 'file-audio', run: () => insertFile() }, { label: 'Cambiar tema', icon: 'sun-moon', run: async () => { await cycleTheme(); draw(); } },
  ]);
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-backdrop, .palette')) return;
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && e.key !== 'Escape') return;
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (mod && k === 'o') { e.preventDefault(); openDialog(); }
  else if (mod && k === 'n') { e.preventDefault(); newAudio(); }
  else if (mod && k === 's') { e.preventDefault(); save(); }
  else if (mod && k === 'e') { e.preventDefault(); exportDialog(); }
  else if (mod && k === 'k') { e.preventDefault(); openPalette(); }
  else if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  else if (mod && k === 'y') { e.preventDefault(); redo(); }
  else if (mod && k === 'x') { e.preventDefault(); OPS.cut(); }
  else if (mod && k === 'c') { e.preventDefault(); OPS.copy(); }
  else if (mod && k === 'v') { e.preventDefault(); OPS.paste(); }
  else if (mod && k === 'a') { e.preventDefault(); OPS.selectAll(); }
  else if (mod && k === 't') { e.preventDefault(); OPS.trim(); }
  else if (mod && (k === '+' || k === '=')) { e.preventDefault(); zoomBy(1.5); }
  else if (mod && k === '-') { e.preventDefault(); zoomBy(1 / 1.5); }
  else if (mod && k === '0') { e.preventDefault(); fitAll(); }
  else if (mod) return;
  else if (k === ' ') { e.preventDefault(); togglePlay(); }
  else if (k === 'r') { e.preventDefault(); startRecording(); }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); OPS.del(); }
  else if (k === 'escape') { if (rec) stopRecording(); else { selB = selA; renderAll(); } }
  else if (k === 'home') { selA = selB = 0; scrollT = 0; renderAll(); }
  else if (k === 'end') { selA = selB = dur(); scrollT = clampScroll(dur()); renderAll(); }
  else if (k === 'arrowleft' || k === 'arrowright') { if (!clip) return; const st = (e.shiftKey ? 5 : 1) * (k === 'arrowleft' ? -1 : 1); selA = selB = Math.max(0, Math.min(dur(), selA + st)); renderAll(); }
  else if (k === 'l') { loopBtn.click(); }
});

/* ============================================================ Arranque */
showStart();
astro.onOpenFile((p) => openPath(p));
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
globalThis.__astroTest = {
  clip: () => clip, setClip, sel: (a, b) => { selA = a; selB = b; renderAll(); }, range, OPS, runFxDirect: async (k, v) => { pushUndo(); const [a, b] = range(); const i = idx(a); const j = idx(b); const part = { sr: clip.sr, ch: clip.ch.map((d) => d.slice(i, j)) }; const res = matchFormat(await FX[k].run(part, v), clip); removeRange(a, b); insertAt(a, res); changed(); },
  encodeWAV, encodeMP3, decode, undo, redo, dur, startRecording, stopRecording, openBytes: (bytes, name) => { dirty = false; return openFile({ name, data: bytes }); }, play, stop, draw,
};
