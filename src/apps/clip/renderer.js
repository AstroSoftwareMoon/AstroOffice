import { t as _t, tc as _tc } from '../../shared/i18n.js';
import './clip.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, contextMenu, menuPopover,
  commandPalette, aboutDialog, debounce, fileBase, extOf, decodeText, modKey, locale, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

/* ============================================================ Constantes */
const RATIOS = { '16:9': [1280, 720], '9:16': [720, 1280], '1:1': [1080, 1080], '4:5': [864, 1080] };
const TRACKS = [
  { id: 'v1', kind: 'video', name: 'Video', icon: 'film', color: '#3b5bdb' },
  { id: 'v2', kind: 'video', name: 'Superposición', icon: 'layers', color: '#0ca678' },
  { id: 't1', kind: 'text', name: 'Texto', icon: 'type', color: '#a855f7' },
  { id: 'a1', kind: 'audio', name: 'Audio', icon: 'audio-lines', color: '#f08c00' },
  { id: 'a2', kind: 'audio', name: 'Música', icon: 'music', color: '#e8590c' },
];
const MEDIA_EXT = { video: ['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv'], audio: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'], image: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] };
const kindOf = (name) => Object.entries(MEDIA_EXT).find(([, exts]) => exts.includes(extOf(name)))?.[0];
const FILTERS = {
  none: { name: 'Original', f: {} }, bw: { name: 'Blanco y negro', f: { grayscale: 100, contrast: 110 } }, sepia: { name: 'Sepia', f: { sepia: 80 } },
  vivid: { name: 'Vívido', f: { saturate: 150, contrast: 110 } }, cold: { name: 'Frío', f: { hue: -15, saturate: 110, brightness: 102 } },
  warm: { name: 'Cálido', f: { sepia: 25, saturate: 125 } }, cine: { name: 'Cine', f: { contrast: 125, brightness: 92, saturate: 85 } },
  dream: { name: 'Sueño', f: { blur: 1, brightness: 108, saturate: 120 } }, retro: { name: 'Retro', f: { sepia: 45, contrast: 90, saturate: 140, hue: -10 } },
  noir: { name: 'Noir', f: { grayscale: 100, contrast: 160, brightness: 85 } },
};
const TEXT_PRESETS = translateDeep([
  { name: 'Título', style: { font: "'Montserrat Variable'", size: 84, weight: 800, color: '#ffffff', y: 50, shadow: true, anim: 'zoom' }, text: 'Tu gran título' },
  { name: 'Subtítulo', style: { font: "'Inter Variable'", size: 38, weight: 600, color: '#ffffff', y: 86, box: 'rgba(0,0,0,0.55)', anim: 'fade' }, text: 'Un subtítulo legible' },
  { name: 'Tercio inferior', style: { font: "'Montserrat Variable'", size: 40, weight: 700, color: '#ffffff', y: 80, x: 8, align: 'left', bar: '#22d3ee', anim: 'slide' }, text: 'Laura Martínez\nDirectora creativa' },
  { name: 'Neón', style: { font: "'Montserrat Variable'", size: 76, weight: 800, color: '#ff5cc8', y: 50, glow: true, anim: 'fade' }, text: 'NEÓN' },
  { name: 'Elegante', style: { font: "'Playfair Display Variable'", size: 70, weight: 600, color: '#fff7e6', y: 50, shadow: true, italic: true, anim: 'fade' }, text: 'Capítulo uno' },
  { name: 'Pegatina emoji', style: { font: "'Inter Variable'", size: 180, weight: 400, color: '#ffffff', y: 50, anim: 'zoom' }, text: '🚀' },
  { name: 'Cita', style: { font: "'Playfair Display Variable'", size: 54, weight: 600, color: '#ffffff', y: 50, italic: true, box: 'rgba(0,0,0,0.45)', anim: 'fade' }, text: '«Lo esencial es invisible\na los ojos»' },
  { name: 'Contador', style: { font: "'Montserrat Variable'", size: 160, weight: 800, color: '#ffffff', y: 50, shadow: true, anim: 'zoom' }, text: '3' },
  { name: 'Máquina de escribir', style: { font: "'JetBrains Mono Variable'", size: 44, weight: 500, color: '#a7f3d0', y: 50, anim: 'type' }, text: 'Había una vez…' },
]);

/* ============================================================ Estado */
let project = newProject();
let meta = { name: _t('Sin título'), path: null };
let t = 0; let playing = false; let playT0 = 0; let wall0 = 0;
let pps = 60; // píxeles por segundo
let selId = null;
let dirty = false;
let undoStack = []; let redoStack = [];
let exporting = null;
const els = new Map(); // id de clip -> elemento multimedia
const thumbs = new Map(); // id de medio -> dataURL
let actx = null; let master = null; let recDest = null;
const audioNodes = new Map();
function newProject() { return { format: 'astro-clip', version: 1, ratio: '16:9', media: [], clips: [], bg: '#000000' }; }
const uid = () => Math.random().toString(36).slice(2, 10);
const dims = () => RATIOS[project.ratio] || RATIOS['16:9'];
const duration = () => project.clips.reduce((m, c) => Math.max(m, c.start + c.dur), 0);
const mediaOf = (c) => project.media.find((m) => m.id === c.mediaId);
const getClip = (id = selId) => project.clips.find((c) => c.id === id);
const mediaURL = (m) => m.url || (m.path ? 'astromedia://media/' + encodeURIComponent(m.path) : '');
function fmtTime(s, ms = true) {
  s = Math.max(0, s);
  const m = Math.floor(s / 60); const sec = Math.floor(s % 60); const f = Math.floor((s % 1) * 100);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}${ms ? '.' + String(f).padStart(2, '0') : ''}`;
}

/* ============================================================ Layout */
await initTheme('clip', 'dark');
const tb = Titlebar({
  appId: 'clip', docName: meta.name, onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'save', title: `Guardar proyecto (${modKey()}+S)`, onClick: () => saveProject() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'command', title: 'Paleta de comandos (Ctrl+Shift+P)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('clip') },
  ],
});
const ratioSel = h('select', { class: 'select', title: 'Formato del video' }, Object.keys(RATIOS).map((r) => h('option', { value: r }, { '16:9': '16:9 · YouTube', '9:16': '9:16 · Reels/TikTok', '1:1': '1:1 · Cuadrado', '4:5': '4:5 · Instagram' }[r])));
ratioSel.addEventListener('change', () => { pushUndo(); project.ratio = ratioSel.value; resizeCanvas(); setDirty(true); });
const toolbar = h('div', { class: 'toolbar' },
  h('button', { class: 'btn outline', title: 'Importar', onclick: () => importMedia() }, icon('file-video'), h('span', { class: 'lbl' }, 'Importar')),
  h('button', { class: 'btn outline', title: 'Abrir', onclick: () => openProject() }, icon('folder-open'), h('span', { class: 'lbl' }, 'Abrir')),
  h('div', { class: 'sep' }),
  h('button', { class: 'btn', title: 'Dividir en el cabezal (S)', onclick: () => splitAtPlayhead() }, icon('scissors'), h('span', { class: 'lbl' }, 'Dividir')),
  h('button', { class: 'btn', title: 'Duplicar (Ctrl+D)', onclick: () => duplicateClip() }, icon('copy-plus'), h('span', { class: 'lbl' }, 'Duplicar')),
  h('button', { class: 'btn danger', title: 'Eliminar (Supr)', onclick: () => deleteClip() }, icon('trash-2'), h('span', { class: 'lbl' }, 'Eliminar')),
  h('div', { class: 'grow' }),
  ratioSel,
  h('button', { class: 'btn outline', title: 'Exportar fotograma', onclick: () => exportFrame() }, icon('camera'), h('span', { class: 'lbl' }, 'Fotograma')),
  h('button', { class: 'btn primary', onclick: () => exportDialog() }, icon('clapperboard'), 'Exportar video'));

const fileInput = h('input', { type: 'file', multiple: true, accept: 'video/*,audio/*,image/*', style: { display: 'none' } });
const leftBody = h('div', { class: 'pbody' });
let leftTab = 'media';
const leftTabs = h('div', { class: 'ptabs' });
const left = h('aside', { class: 'panel left' }, leftTabs, leftBody);
const canvas = h('canvas');
const ctx = canvas.getContext('2d');
const playBtn = h('button', { class: 'icon-btn play', title: 'Reproducir (Espacio)', onclick: () => togglePlay() }, icon('play'));
const tc = h('span', { class: 'timecode' });
const center = h('section', { class: 'center' }, h('div', { class: 'preview-wrap' }, canvas),
  h('div', { class: 'transport' },
    h('button', { class: 'icon-btn', title: 'Al inicio (Inicio)', onclick: () => seek(0) }, icon('skip-back')),
    h('button', { class: 'icon-btn', title: 'Fotograma anterior (←)', onclick: () => seek(t - 1 / 30) }, icon('step-back')),
    playBtn,
    h('button', { class: 'icon-btn', title: 'Fotograma siguiente (→)', onclick: () => seek(t + 1 / 30) }, icon('step-forward')),
    h('button', { class: 'icon-btn', title: 'Al final (Fin)', onclick: () => seek(duration()) }, icon('skip-forward')), tc));
const right = h('aside', { class: 'panel right' });
const ruler = h('div', { class: 'ruler' });
const lanesBox = h('div', {});
const playhead = h('div', { class: 'playhead' });
const tlInner = h('div', { class: 'tl-inner' }, ruler, lanesBox, playhead);
const tlScroll = h('div', { class: 'tl-scroll' }, tlInner);
const zoomIn = h('input', { type: 'range', min: 10, max: 300, value: pps });
zoomIn.addEventListener('input', () => { pps = +zoomIn.value; renderTimeline(); });
const durLabel = h('span', { style: { fontSize: '12px', color: 'var(--text-3)' } });
const timeline = h('section', { class: 'timeline' },
  h('div', { class: 'tl-bar' }, icon('gallery-horizontal-end', 16), h('b', { style: { fontSize: '12.5px' } }, 'Línea de tiempo'), durLabel, h('div', { class: 'grow' }),
    h('button', { class: 'icon-btn', title: 'Ajustar a la ventana', onclick: () => { fitTimeline(); } }, icon('fold-horizontal')), icon('zoom-out', 15), zoomIn, icon('zoom-in', 15)),
  h('div', { class: 'tl-body' }, h('div', { class: 'tl-heads' }, TRACKS.map((tr) => h('div', { class: 'tl-head' }, h('span', { class: 'ic', style: { background: tr.color } }, icon(tr.icon)), tr.name))), tlScroll));
const app = document.getElementById('app');
app.append(tb.el, toolbar, h('div', { class: 'top' }, left, center, right), timeline, fileInput);

function resizeCanvas() { const [w, hh] = dims(); canvas.width = w; canvas.height = hh; ratioSel.value = project.ratio; fitPreview(); draw(); }
function fitPreview() {
  const box = canvas.parentElement; const pad = 16;
  const k = Math.min((box.clientWidth - pad * 2) / canvas.width, (box.clientHeight - pad * 2) / canvas.height);
  const w = Math.max(10, canvas.width * k); const hh = Math.max(10, canvas.height * k);
  Object.assign(canvas.style, { width: w + 'px', height: hh + 'px', left: (box.clientWidth - w) / 2 + 'px', top: (box.clientHeight - hh) / 2 + 'px' });
}
new ResizeObserver(() => fitPreview()).observe(center.querySelector('.preview-wrap'));

/* ============================================================ Panel izquierdo */
function renderLeft() {
  const tab = (id, ic, label) => h('button', { class: 'ptab' + (leftTab === id ? ' on' : ''), onclick: () => { leftTab = id; renderLeft(); } }, icon(ic, 17), label);
  leftTabs.replaceChildren(tab('media', 'clapperboard', 'Medios'), tab('text', 'type', 'Textos'), tab('fx', 'wand-sparkles', 'Filtros'));
  if (leftTab === 'media') {
    leftBody.replaceChildren(
      h('div', { class: 'drop-zone', onclick: () => importMedia() }, icon('upload'), h('div', {}, h('b', {}, 'Importar medios')), h('div', {}, 'Videos, audio e imágenes · o arrástralos aquí')),
      project.media.length ? h('div', { class: 'media-grid' }, project.media.map((m) => {
        const card = h('div', { class: 'media', draggable: 'true', title: m.name },
          h('div', { class: 'mthumb', style: thumbs.get(m.id) ? { backgroundImage: `url(${thumbs.get(m.id)})` } : {} }, thumbs.get(m.id) ? null : icon(m.type === 'audio' ? 'music' : m.type === 'image' ? 'image' : 'film', 26)),
          m.type !== 'image' ? h('span', { class: 'mdur' }, fmtTime(m.duration || 0, false)) : null,
          h('button', { class: 'madd', title: 'Añadir a la línea de tiempo', onclick: (e) => { e.stopPropagation(); addMediaClip(m); } }, icon('plus')),
          h('div', { class: 'mname', 'data-i18n-skip': '' }, m.name));
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-astro-media', m.id); });
        card.addEventListener('dblclick', () => addMediaClip(m));
        card.addEventListener('contextmenu', (e) => contextMenu(e, [{ label: 'Añadir a la línea de tiempo', icon: 'plus', onClick: () => addMediaClip(m) }, { label: 'Quitar del proyecto', icon: 'trash-2', danger: true, onClick: () => removeMedia(m) }]));
        return card;
      })) : h('div', { class: 'hint' }, 'Consejo: haz doble clic en un medio o arrástralo a la línea de tiempo. Las imágenes duran 5 s por defecto y puedes alargarlas desde el borde.'));
  } else if (leftTab === 'text') {
    leftBody.replaceChildren(h('div', { class: 'preset-list' }, TEXT_PRESETS.map((p) => h('div', { class: 'tpreset', onclick: () => addText(p) },
      h('div', { style: { font: `${p.style.italic ? 'italic ' : ''}${p.style.weight} 22px ${p.style.font}, sans-serif`, color: p.style.color, textShadow: p.style.glow ? `0 0 12px ${p.style.color}` : '' } }, p.name)))),
    h('div', { class: 'hint' }, 'Los textos se añaden en el cabezal. Edita contenido, fuente, color y animación en el panel derecho.'));
  } else {
    const c = getClip();
    leftBody.replaceChildren(h('div', { class: 'fx-grid' }, Object.entries(FILTERS).map(([k, f]) => h('div', { class: 'fx' + (c?.props?.filter === k ? ' on' : ''), onclick: () => applyFilterPreset(k) },
      h('div', { class: 'sw', style: { filter: cssFilter(f.f) } }), h('div', {}, f.name)))),
    h('div', { class: 'hint' }, c && (c.type === 'video' || c.type === 'image') ? 'Se aplica al clip seleccionado.' : 'Selecciona un clip de video o imagen para aplicar un filtro.'));
  }
}
function cssFilter(f = {}) {
  const p = [];
  if (f.brightness != null) p.push(`brightness(${f.brightness}%)`);
  if (f.contrast != null) p.push(`contrast(${f.contrast}%)`);
  if (f.saturate != null) p.push(`saturate(${f.saturate}%)`);
  if (f.grayscale) p.push(`grayscale(${f.grayscale}%)`);
  if (f.sepia) p.push(`sepia(${f.sepia}%)`);
  if (f.hue) p.push(`hue-rotate(${f.hue}deg)`);
  if (f.blur) p.push(`blur(${f.blur}px)`);
  return p.join(' ') || 'none';
}

/* ============================================================ Medios */
async function importMedia() {
  if (astro.isWeb) { fileInput.click(); return; }
  const files = await astro.file.pickMedia({ title: 'Importar medios', filters: [{ name: 'Medios', extensions: Object.values(MEDIA_EXT).flat() }] });
  for (const f of files) await addMedia({ name: f.name, path: f.path });
}
fileInput.addEventListener('change', async () => { for (const f of fileInput.files) await addMedia({ name: f.name, url: URL.createObjectURL(f) }); fileInput.value = ''; });
async function addMedia({ name, path, url }) {
  const type = kindOf(name);
  if (!type) { toast('Formato no compatible: ' + name, 'error'); return null; }
  const m = { id: uid(), name, path: path || null, url: path ? null : url, type, duration: 5, w: 0, h: 0 };
  try { await probe(m); } catch (e) { toast(`No se pudo leer «${name}»: ${e.message}`, 'error'); return null; }
  pushUndo();
  project.media.push(m);
  setDirty(true); renderLeft();
  return m;
}
function probe(m) {
  return new Promise((resolve, reject) => {
    const src = mediaURL(m);
    if (m.type === 'image') {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { m.w = img.naturalWidth; m.h = img.naturalHeight; m.duration = 5; makeThumb(m, img, img.naturalWidth, img.naturalHeight); resolve(); };
      img.onerror = () => reject(new Error('imagen no válida')); img.src = src; return;
    }
    const el = document.createElement(m.type === 'audio' ? 'audio' : 'video');
    el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.muted = true; el.src = src;
    el.onloadedmetadata = () => {
      m.duration = isFinite(el.duration) ? el.duration : 10; m.w = el.videoWidth || 0; m.h = el.videoHeight || 0;
      if (m.type === 'video') { el.currentTime = Math.min(1, m.duration / 3); el.onseeked = () => { makeThumb(m, el, el.videoWidth, el.videoHeight); resolve(); }; } else resolve();
    };
    el.onerror = () => reject(new Error('el formato o códec no es compatible'));
    setTimeout(() => resolve(), 8000);
  });
}
function makeThumb(m, src, w, hh) {
  try {
    const c = document.createElement('canvas'); c.width = 160; c.height = 90;
    const g = c.getContext('2d'); const k = Math.max(160 / w, 90 / hh);
    g.drawImage(src, (160 - w * k) / 2, (90 - hh * k) / 2, w * k, hh * k);
    thumbs.set(m.id, c.toDataURL('image/jpeg', 0.7));
  } catch { /* sin miniatura */ }
}
function removeMedia(m) {
  pushUndo();
  project.clips = project.clips.filter((c) => c.mediaId !== m.id);
  project.media = project.media.filter((x) => x !== m);
  cleanupEls(); setDirty(true); renderAll();
}
function trackEnd(track) { return project.clips.filter((c) => c.track === track).reduce((m, c) => Math.max(m, c.start + c.dur), 0); }
function addMediaClip(m, track, start) {
  track ||= m.type === 'audio' ? 'a1' : 'v1';
  pushUndo();
  const c = { id: uid(), type: m.type, mediaId: m.id, track, start: start ?? trackEnd(track), in: 0, dur: m.type === 'image' ? 5 : m.duration, name: m.name,
    props: { volume: 1, fadeIn: 0, fadeOut: 0, filter: 'none', f: {}, fit: m.type === 'image' ? 'cover' : 'contain', kenburns: false, scale: track === 'v2' ? 35 : 100, x: track === 'v2' ? 78 : 50, y: track === 'v2' ? 22 : 50, opacity: 1, radius: track === 'v2' ? 16 : 0 } };
  project.clips.push(c);
  selId = c.id; setDirty(true); renderAll();
  if (duration() > 0 && t > duration()) seek(0);
  return c;
}
function addText(p) {
  pushUndo();
  const c = { id: uid(), type: 'text', track: 't1', start: t, in: 0, dur: 4, name: p.name, props: { text: p.text, x: 50, y: 50, align: 'center', size: 60, weight: 700, color: '#ffffff', fadeIn: 0, fadeOut: 0.4, ...JSON.parse(JSON.stringify(p.style)) } };
  project.clips.push(c); selId = c.id; setDirty(true); renderAll(); draw();
}

/* ============================================================ Reproducción y dibujo */
function ensureAudio() {
  if (actx) return;
  actx = new AudioContext();
  master = actx.createGain(); master.connect(actx.destination);
  recDest = actx.createMediaStreamDestination(); master.connect(recDest);
}
function elFor(c) {
  let el = els.get(c.id);
  const m = mediaOf(c);
  if (!m) return null;
  if (el && el.dataset.src === mediaURL(m)) return el;
  if (m.type === 'image') { el = new Image(); el.crossOrigin = 'anonymous'; el.src = mediaURL(m); el.onload = () => draw(); }
  else {
    el = document.createElement(m.type === 'audio' ? 'audio' : 'video');
    el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.playsInline = true; el.src = mediaURL(m);
    el.addEventListener('seeked', () => { if (!playing) draw(); });
    el.addEventListener('loadeddata', () => { if (!playing) draw(); });
    try {
      ensureAudio();
      const src = actx.createMediaElementSource(el); const g = actx.createGain();
      src.connect(g); g.connect(master); audioNodes.set(c.id, g);
    } catch { /* sin audio */ }
  }
  el.dataset.src = mediaURL(m);
  els.set(c.id, el);
  return el;
}
function cleanupEls() { for (const [id, el] of els) if (!project.clips.find((c) => c.id === id)) { el.pause?.(); el.removeAttribute('src'); els.delete(id); audioNodes.delete(id); } }
function fadeAt(c, time) {
  const lt = time - c.start; const rem = c.start + c.dur - time;
  let a = 1;
  if (c.props.fadeIn > 0) a = Math.min(a, lt / c.props.fadeIn);
  if (c.props.fadeOut > 0) a = Math.min(a, rem / c.props.fadeOut);
  return Math.max(0, Math.min(1, a));
}
const activeAt = (time) => project.clips.filter((c) => time >= c.start && time < c.start + c.dur);
function syncMedia() {
  for (const c of project.clips) {
    if (c.type !== 'video' && c.type !== 'audio') continue;
    const el = elFor(c); if (!el) continue;
    const active = t >= c.start && t < c.start + c.dur;
    const g = audioNodes.get(c.id);
    if (!active) { if (!el.paused) el.pause(); continue; }
    const sp = c.props.speed || 1;
    const local = c.in + (t - c.start) * sp;
    if (Math.abs(el.playbackRate - sp) > 0.001) { el.playbackRate = sp; el.preservesPitch = true; }
    if (g) g.gain.value = (c.props.muted ? 0 : c.props.volume ?? 1) * fadeAt(c, t);
    if (playing) {
      if (el.paused) { el.currentTime = local; el.play().catch(() => {}); }
      else if (Math.abs(el.currentTime - local) > 0.3) el.currentTime = local;
    } else {
      if (!el.paused) el.pause();
      if (Math.abs(el.currentTime - local) > 0.04 && !el.seeking) el.currentTime = local;
    }
  }
}
// Transiciones de entrada y salida de un clip (independientes de los fundidos)
const TRANSITIONS = [['none', 'Ninguna'], ['slide', 'Deslizar'], ['up', _tc('Subir', 'transición')], ['zoom', 'Zoom'], ['wipe', 'Barrido'], ['spin', 'Giro'], ['blur', 'Desenfoque']];
function transitionAt(c, time, W, H) {
  const p = c.props; const td = p.tdur || 0.6;
  const r = { dx: 0, dy: 0, scale: 1, rot: 0, alpha: 1, wipe: 1, blur: 0 };
  const apply = (kind, k, dir) => { // k: 0 → 1 (1 = sin efecto); dir: 1 entrada, -1 salida
    const e = 1 - (1 - k) ** 3; const inv = 1 - e;
    if (kind === 'slide') r.dx += dir * inv * W;
    if (kind === 'up') r.dy += dir * inv * H * 0.6;
    if (kind === 'zoom') { r.scale *= 0.6 + 0.4 * e; r.alpha *= e; }
    if (kind === 'wipe') r.wipe = Math.min(r.wipe, e);
    if (kind === 'spin') { r.rot += dir * -inv * 90; r.scale *= 0.5 + 0.5 * e; r.alpha *= e; }
    if (kind === 'blur') { r.blur += inv * 24; r.alpha *= 0.4 + 0.6 * e; }
  };
  const lt = time - c.start; const rem = c.start + c.dur - time;
  if (p.tin && p.tin !== 'none' && lt < td) apply(p.tin, Math.max(0, lt / td), 1);
  if (p.tout && p.tout !== 'none' && rem < td) apply(p.tout, Math.max(0, rem / td), -1);
  return r;
}
function drawMedia(c, time) {
  const el = elFor(c); if (!el) return;
  const m = mediaOf(c);
  const [W, H] = dims();
  const sw = m.type === 'video' ? el.videoWidth : el.naturalWidth; const sh = m.type === 'video' ? el.videoHeight : el.naturalHeight;
  if (!sw || !sh || (m.type === 'video' && el.readyState < 2)) return;
  const p = c.props;
  const boxW = (W * (p.scale ?? 100)) / 100; const boxH = (H * (p.scale ?? 100)) / 100;
  const k = p.fit === 'cover' ? Math.max(boxW / sw, boxH / sh) : Math.min(boxW / sw, boxH / sh);
  let dw = sw * k; let dh = sh * k;
  const kb = p.kenburns ? 1 + 0.12 * ((time - c.start) / c.dur) : 1;
  dw *= kb; dh *= kb;
  const cx = (W * (p.x ?? 50)) / 100; const cy = (H * (p.y ?? 50)) / 100;
  ctx.save();
  ctx.globalAlpha = fadeAt(c, time) * (p.opacity ?? 1);
  const tr = transitionAt(c, time, W, H);
  ctx.filter = [cssFilter({ ...(FILTERS[p.filter]?.f || {}), ...(p.f || {}) }), tr.blur ? `blur(${tr.blur}px)` : ''].filter((x) => x && x !== 'none').join(' ') || 'none';
  ctx.globalAlpha *= tr.alpha;
  ctx.translate(cx + tr.dx, cy + tr.dy); ctx.rotate(((p.rot || 0) + tr.rot) * Math.PI / 180); ctx.scale(tr.scale, tr.scale); ctx.translate(-cx, -cy);
  if (tr.wipe < 1) { ctx.beginPath(); ctx.rect(0, 0, W * tr.wipe, H); ctx.clip(); }
  ctx.beginPath();
  const bx = cx - boxW / 2; const by = cy - boxH / 2;
  if (p.radius) ctx.roundRect(bx, by, boxW, boxH, p.radius); else ctx.rect(bx, by, boxW, boxH);
  ctx.clip();
  ctx.drawImage(el, cx - dw / 2, cy - dh / 2, dw, dh);
  ctx.restore();
}
function drawText(c, time) {
  const p = c.props; const [W, H] = dims();
  const lt = time - c.start;
  let alpha = fadeAt(c, time); let dy = 0; let sc = 1; let text = p.text || '';
  const inD = 0.6; const k = Math.min(1, lt / inD); const ease = 1 - (1 - k) ** 3;
  if (p.anim === 'fade') alpha *= ease;
  if (p.anim === 'slide') { alpha *= ease; dy = (1 - ease) * 60; }
  if (p.anim === 'zoom') { alpha *= ease; sc = 0.7 + 0.3 * ease; }
  if (p.anim === 'type') text = text.slice(0, Math.floor(text.length * Math.min(1, lt / Math.max(0.5, c.dur * 0.6))));
  const lines = text.split('\n');
  const size = p.size || 60;
  ctx.save();
  ctx.globalAlpha = alpha;
  const x = (W * (p.x ?? 50)) / 100; const y = (H * (p.y ?? 50)) / 100 + dy;
  ctx.translate(x, y); ctx.scale(sc, sc);
  ctx.font = `${p.italic ? 'italic ' : ''}${p.weight || 700} ${size}px ${p.font || "'Inter Variable'"}, sans-serif`;
  ctx.textAlign = p.align || 'center'; ctx.textBaseline = 'middle';
  const lh = size * 1.2;
  const widths = lines.map((l) => ctx.measureText(l).width);
  const bw = Math.max(...widths, 1); const bh = lh * lines.length;
  const left = p.align === 'left' ? 0 : p.align === 'right' ? -bw : -bw / 2;
  if (p.box) { ctx.fillStyle = p.box; ctx.beginPath(); ctx.roundRect(left - size * 0.4, -bh / 2 - size * 0.25, bw + size * 0.8, bh + size * 0.5, size * 0.25); ctx.fill(); }
  if (p.bar) { ctx.fillStyle = p.bar; ctx.fillRect(left - size * 0.45, -bh / 2, size * 0.14, bh); }
  if (p.shadow) { ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = size * 0.3; ctx.shadowOffsetY = size * 0.06; }
  if (p.glow) { ctx.shadowColor = p.color; ctx.shadowBlur = size * 0.6; }
  ctx.fillStyle = p.color || '#fff';
  lines.forEach((l, i) => {
    const ly = -bh / 2 + lh * (i + 0.5);
    if (p.stroke) { ctx.lineWidth = size * 0.08; ctx.strokeStyle = p.stroke; ctx.strokeText(l, 0, ly); }
    ctx.font = `${p.italic ? 'italic ' : ''}${i > 0 && p.bar ? 500 : p.weight || 700} ${i > 0 && p.bar ? size * 0.65 : size}px ${p.font || "'Inter Variable'"}, sans-serif`;
    ctx.fillText(l, 0, i > 0 && p.bar ? ly - size * 0.12 : ly);
  });
  ctx.restore();
}
function draw() {
  const [W, H] = dims();
  ctx.save(); ctx.fillStyle = project.bg || '#000'; ctx.fillRect(0, 0, W, H); ctx.restore();
  const act = activeAt(t);
  for (const tr of ['v1', 'v2']) for (const c of act.filter((x) => x.track === tr)) drawMedia(c, t);
  for (const c of act.filter((x) => x.type === 'text')) drawText(c, t);
  if (!project.clips.length) {
    ctx.save(); ctx.fillStyle = '#7b809e'; ctx.font = "600 30px 'Inter Variable', sans-serif"; ctx.textAlign = 'center';
    ctx.fillText(_t('Importa videos, imágenes o música para empezar'), W / 2, H / 2); ctx.restore();
  }
}
function loop() {
  if (playing) {
    t = playT0 + (performance.now() - wall0) / 1000;
    const end = duration();
    if (t >= end) { t = end; if (exporting) finishExport(); else pause(); }
  }
  syncMedia();
  if (playing) draw();
  updatePlayhead();
  requestAnimationFrame(loop);
}
function play() {
  if (!project.clips.length) return;
  ensureAudio(); actx.resume();
  if (t >= duration() - 0.01) t = 0;
  playing = true; playT0 = t; wall0 = performance.now();
  playBtn.replaceChildren(icon('pause'));
}
function pause() { playing = false; playBtn.replaceChildren(icon('play')); syncMedia(); draw(); }
function togglePlay() { playing ? pause() : play(); }
function seek(time) { t = Math.max(0, Math.min(duration(), time)); if (playing) { playT0 = t; wall0 = performance.now(); } syncMedia(); draw(); updatePlayhead(); }
function updatePlayhead() {
  playhead.style.left = t * pps + 'px';
  tc.textContent = `${fmtTime(t)} / ${fmtTime(duration())}`;
  if (playing) { const x = t * pps; if (x > tlScroll.scrollLeft + tlScroll.clientWidth - 40) tlScroll.scrollLeft = x - 80; }
}

/* ============================================================ Línea de tiempo */
function renderTimeline() {
  const total = Math.max(duration() + 10, tlScroll.clientWidth / pps);
  tlInner.style.width = total * pps + 'px';
  const step = pps >= 120 ? 1 : pps >= 50 ? 2 : pps >= 25 ? 5 : 10;
  const ticks = [];
  for (let s = 0; s <= total; s += step) {
    ticks.push(h('div', { class: 'tick', style: { left: s * pps + 'px' } }, fmtTime(s, false)));
    for (let k = 1; k < 4; k++) ticks.push(h('div', { class: 'tick minor', style: { left: (s + (k * step) / 4) * pps + 'px' } }));
  }
  ruler.replaceChildren(...ticks);
  lanesBox.replaceChildren(...TRACKS.map((tr) => {
    const lane = h('div', { class: 'lane', dataset: { track: tr.id } });
    for (const c of project.clips.filter((x) => x.track === tr.id)) lane.append(clipEl(c));
    lane.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-astro-media')) { e.preventDefault(); lane.classList.add('drop'); } });
    lane.addEventListener('dragleave', () => lane.classList.remove('drop'));
    lane.addEventListener('drop', (e) => {
      lane.classList.remove('drop');
      const m = project.media.find((x) => x.id === e.dataTransfer.getData('text/x-astro-media'));
      if (!m) return;
      e.preventDefault();
      const okTrack = (m.type === 'audio') === (tr.kind === 'audio') && tr.kind !== 'text';
      const x = e.clientX - lane.getBoundingClientRect().left;
      addMediaClip(m, okTrack ? tr.id : undefined, Math.max(0, x / pps));
    });
    return lane;
  }));
  if (!project.clips.length) lanesBox.append(h('div', { class: 'empty-tl' }, icon('mouse-pointer-click', 16), 'Arrastra aquí tus medios o haz doble clic en ellos'));
  durLabel.textContent = '· ' + fmtTime(duration(), false);
  updatePlayhead();
}
function clipEl(c) {
  const m = mediaOf(c);
  const el = h('div', { class: `clip ${c.type}${c.id === selId ? ' sel' : ''}`, dataset: { id: c.id }, style: { left: c.start * pps + 'px', width: Math.max(8, c.dur * pps) + 'px' } },
    h('div', { class: 'trim l' }), h('span', { 'data-i18n-skip': '' }, c.type === 'text' ? '✦ ' + (c.props.text || '').split('\n')[0] : c.name),
    c.props.fadeIn || c.props.fadeOut ? h('span', { class: 'fadebadge' }, '◐') : null, h('div', { class: 'trim r' }));
  if (m && thumbs.get(m.id) && c.type !== 'audio') el.style.backgroundImage = `url(${thumbs.get(m.id)})`;
  el.addEventListener('mousedown', (e) => clipDrag(e, c));
  el.addEventListener('contextmenu', (e) => { select(c.id); contextMenu(e, [
    { label: 'Dividir en el cabezal', icon: 'scissors', kbd: 'S', onClick: splitAtPlayhead },
    { label: 'Duplicar', icon: 'copy-plus', kbd: 'Ctrl+D', onClick: duplicateClip },
    { label: 'Fundido de entrada y salida', icon: 'blend', onClick: () => { pushUndo(); c.props.fadeIn = 0.5; c.props.fadeOut = 0.5; setDirty(true); renderAll(); } },
    ...(c.type === 'video' ? [{ label: c.props.muted ? 'Activar sonido' : 'Silenciar', icon: c.props.muted ? 'volume-2' : 'volume-x', onClick: () => { pushUndo(); c.props.muted = !c.props.muted; setDirty(true); renderAll(); } }] : []),
    '-', { label: 'Eliminar', icon: 'trash-2', kbd: 'Supr', danger: true, onClick: deleteClip }]); });
  return el;
}
function snapPoints(except) {
  const pts = [0, t];
  for (const c of project.clips) if (c.id !== except) pts.push(c.start, c.start + c.dur);
  return pts;
}
function clipDrag(e, c) {
  if (e.button !== 0) return;
  e.preventDefault(); e.stopPropagation();
  select(c.id);
  const mode = e.target.classList.contains('l') ? 'l' : e.target.classList.contains('r') ? 'r' : 'move';
  const m = mediaOf(c);
  const o = { start: c.start, in: c.in, dur: c.dur, track: c.track };
  const x0 = e.clientX; let moved = false; let snapEl = null;
  const pts = snapPoints(c.id);
  const snap = (v) => { const th = 8 / pps; for (const p of pts) if (Math.abs(v - p) < th) return p; return null; };
  const mm = (ev) => {
    const d = (ev.clientX - x0) / pps;
    if (!moved && Math.abs(ev.clientX - x0) < 3) return;
    if (!moved) { pushUndo(); moved = true; }
    snapEl?.remove(); snapEl = null;
    const maxDur = m && m.type !== 'image' ? m.duration / (c.props.speed || 1) : Infinity;
    if (mode === 'move') {
      let ns = Math.max(0, o.start + d);
      const s1 = snap(ns); const s2 = snap(ns + c.dur);
      if (s1 != null) ns = s1; else if (s2 != null) ns = s2 - c.dur;
      c.start = Math.max(0, ns);
      const lane = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('.lane');
      const tr = TRACKS.find((x) => x.id === lane?.dataset.track);
      if (tr && ((c.type === 'text') === (tr.kind === 'text')) && ((c.type === 'audio') === (tr.kind === 'audio'))) c.track = tr.id;
      if (s1 != null || s2 != null) { snapEl = h('div', { class: 'snapline', style: { left: (s1 != null ? s1 : s2) * pps + 'px' } }); tlInner.append(snapEl); }
    } else if (mode === 'l') {
      let delta = d;
      const sp = snap(o.start + d); if (sp != null) delta = sp - o.start;
      delta = Math.max(-o.start, Math.min(o.dur - 0.1, delta));
      if (c.type === 'video' || c.type === 'audio') delta = Math.max(-o.in, delta);
      c.start = o.start + delta; c.dur = o.dur - delta; if (c.type === 'video' || c.type === 'audio') c.in = o.in + delta;
    } else {
      let nd = o.dur + d;
      const sp = snap(o.start + nd); if (sp != null) nd = sp - o.start;
      c.dur = Math.max(0.1, Math.min(nd, maxDur - c.in / (c.props.speed || 1)));
    }
    renderTimeline(); draw();
  };
  const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); snapEl?.remove(); if (moved) { setDirty(true); renderAll(); } };
  window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
}
tlScroll.addEventListener('mousedown', (e) => {
  if (e.target.closest('.clip') || e.button !== 0) return;
  const r = tlInner.getBoundingClientRect();
  const setT = (ev) => seek((ev.clientX - r.left) / pps);
  setT(e);
  if (!e.target.closest('.ruler')) select(null);
  const mm = (ev) => setT(ev);
  const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); };
  window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
});
tlScroll.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); pps = Math.max(10, Math.min(300, pps * (e.deltaY < 0 ? 1.15 : 0.87))); zoomIn.value = pps; renderTimeline(); } }, { passive: false });
function fitTimeline() { const d = duration() || 10; pps = Math.max(10, Math.min(300, (tlScroll.clientWidth - 40) / d)); zoomIn.value = pps; renderTimeline(); }

/* ============================================================ Edición */
function select(id) { selId = id; renderTimeline(); renderProps(); if (leftTab === 'fx') renderLeft(); }
function splitAtPlayhead() {
  const c = getClip() && t > getClip().start && t < getClip().start + getClip().dur ? getClip() : activeAt(t).find((x) => x.track === 'v1') || activeAt(t)[0];
  if (!c || t <= c.start + 0.05 || t >= c.start + c.dur - 0.05) { toast('Coloca el cabezal sobre un clip para dividirlo', 'info', 'scissors'); return; }
  pushUndo();
  const cut = t - c.start;
  const b = JSON.parse(JSON.stringify(c));
  b.id = uid(); b.start = t; b.dur = c.dur - cut; if (c.type === 'video' || c.type === 'audio') b.in = c.in + cut * (c.props.speed || 1);
  c.dur = cut; c.props.fadeOut = 0; b.props.fadeIn = 0;
  project.clips.push(b); selId = b.id; setDirty(true); renderAll();
}
function duplicateClip() {
  const c = getClip(); if (!c) return;
  pushUndo();
  const b = JSON.parse(JSON.stringify(c)); b.id = uid(); b.start = trackEnd(c.track);
  project.clips.push(b); selId = b.id; setDirty(true); renderAll();
}
function deleteClip() {
  const c = getClip(); if (!c) return;
  pushUndo(); project.clips = project.clips.filter((x) => x !== c); selId = null; cleanupEls(); setDirty(true); renderAll(); draw();
}
function applyFilterPreset(k) {
  const c = getClip();
  if (!c || (c.type !== 'video' && c.type !== 'image')) { toast('Selecciona un clip de video o imagen', 'info'); return; }
  pushUndo(); c.props.filter = k; c.props.f = {}; setDirty(true); renderLeft(); renderProps(); draw();
}

/* ============================================================ Propiedades */
function slider(label, value, min, max, step, onInput, unit = '') {
  const out = h('span', {}, value + unit);
  const r = h('input', { type: 'range', min, max, step, value });
  r.addEventListener('pointerdown', () => pushUndo());
  r.addEventListener('input', () => { out.textContent = r.value + unit; onInput(+r.value); draw(); setDirty(true); });
  r.addEventListener('change', () => renderTimeline());
  return h('label', { class: 'slider' }, h('span', {}, label), r, out);
}
function pf(label, input) { return h('label', { class: 'pfield' }, label, input); }
function renderProps() {
  const c = getClip();
  if (!c) {
    const bg = h('input', { type: 'color', value: project.bg || '#000000' });
    bg.addEventListener('input', () => { project.bg = bg.value; draw(); setDirty(true); });
    right.replaceChildren(h('div', { class: 'panel-title' }, icon('clapperboard', 14), 'Proyecto'),
      h('div', { class: 'props-sec' },
        h('div', { class: 'hint', style: { marginTop: 0 } }, `${project.media.length === 1 ? _t('1 medio') : _t('{0} medios', project.media.length)} · ${project.clips.length === 1 ? _t('1 clip') : _t('{0} clips', project.clips.length)} · ${fmtTime(duration())}`),
        h('label', { class: 'ccol' }, bg, 'Color de fondo'),
        h('div', { class: 'hint' }, 'Atajos: Espacio reproducir · S dividir · Supr eliminar · ←/→ mover fotograma · Ctrl+rueda zoom en la línea de tiempo.')));
    return;
  }
  const p = c.props;
  const secs = [h('div', { class: 'panel-title' }, icon({ video: 'film', image: 'image', text: 'type', audio: 'music' }[c.type], 14), { video: 'Clip de video', image: 'Imagen', text: 'Texto', audio: 'Audio' }[c.type],
    h('button', { class: 'icon-btn', title: 'Eliminar', onclick: deleteClip }, icon('trash-2')))];
  const timing = h('div', { class: 'props-sec' },
    h('div', { class: 'prow2' }, pf('Inicio (s)', numIn(c.start, (v) => { c.start = Math.max(0, v); })), pf('Duración (s)', numIn(c.dur, (v) => { const m = mediaOf(c); c.dur = Math.max(0.1, m && m.type !== 'image' ? Math.min(v, m.duration - c.in) : v); }))),
    slider('Fundido ent.', p.fadeIn || 0, 0, 3, 0.1, (v) => (p.fadeIn = v), ' s'), slider('Fundido sal.', p.fadeOut || 0, 0, 3, 0.1, (v) => (p.fadeOut = v), ' s'));
  if (c.type === 'text') {
    const ta = h('textarea', {}, p.text);
    ta.addEventListener('focus', () => pushUndo());
    ta.addEventListener('input', () => { p.text = ta.value; draw(); setDirty(true); debounce(renderTimeline, 300)(); });
    const font = h('select', {}, [["'Inter Variable'", 'Inter'], ["'Montserrat Variable'", 'Montserrat'], ["'Playfair Display Variable'", 'Playfair'], ["'Lora Variable'", 'Lora'], ["'JetBrains Mono Variable'", 'JetBrains Mono']].map(([v, l]) => h('option', { value: v, selected: p.font === v }, l)));
    font.addEventListener('change', () => { pushUndo(); p.font = font.value; draw(); setDirty(true); });
    const anim = h('select', {}, [['none', 'Sin animación'], ['fade', 'Aparecer'], ['slide', 'Deslizar hacia arriba'], ['zoom', 'Zoom'], ['type', 'Máquina de escribir']].map(([v, l]) => h('option', { value: v, selected: (p.anim || 'none') === v }, l)));
    anim.addEventListener('change', () => { pushUndo(); p.anim = anim.value; draw(); setDirty(true); });
    const col = h('input', { type: 'color', value: p.color || '#ffffff' }); col.addEventListener('input', () => { p.color = col.value; draw(); setDirty(true); });
    const boxOn = h('input', { type: 'checkbox', checked: !!p.box }); boxOn.addEventListener('change', () => { pushUndo(); p.box = boxOn.checked ? 'rgba(0,0,0,0.55)' : null; draw(); setDirty(true); });
    const sh = h('input', { type: 'checkbox', checked: !!p.shadow }); sh.addEventListener('change', () => { pushUndo(); p.shadow = sh.checked; draw(); setDirty(true); });
    secs.push(h('div', { class: 'props-sec' }, pf('Texto', ta), h('div', { class: 'prow2' }, pf('Fuente', font), pf('Animación', anim)),
      slider('Tamaño', p.size, 12, 220, 1, (v) => (p.size = v), ' px'), slider('Posición X', p.x ?? 50, 0, 100, 1, (v) => (p.x = v), ' %'), slider('Posición Y', p.y ?? 50, 0, 100, 1, (v) => (p.y = v), ' %'),
      h('label', { class: 'ccol' }, col, 'Color'), h('label', { class: 'ccol' }, boxOn, 'Fondo detrás del texto'), h('label', { class: 'ccol' }, sh, 'Sombra')), timing);
  } else {
    if (c.type === 'video' || c.type === 'image') {
      const fit = h('select', {}, [['contain', 'Ajustar'], ['cover', 'Rellenar']].map(([v, l]) => h('option', { value: v, selected: p.fit === v }, l)));
      fit.addEventListener('change', () => { pushUndo(); p.fit = fit.value; draw(); setDirty(true); });
      const kb = h('input', { type: 'checkbox', checked: !!p.kenburns }); kb.addEventListener('change', () => { pushUndo(); p.kenburns = kb.checked; draw(); setDirty(true); });
      const f = (p.f ||= {});
      secs.push(h('div', { class: 'props-sec' }, h('div', { class: 'prow2' }, pf('Encuadre', fit), pf('Filtro', (() => {
        const s = h('select', {}, Object.entries(FILTERS).map(([k, x]) => h('option', { value: k, selected: (p.filter || 'none') === k }, x.name)));
        s.addEventListener('change', () => applyFilterPreset(s.value)); return s;
      })())),
      slider('Escala', p.scale ?? 100, 10, 200, 1, (v) => (p.scale = v), ' %'), slider('Posición X', p.x ?? 50, 0, 100, 1, (v) => (p.x = v), ' %'), slider('Posición Y', p.y ?? 50, 0, 100, 1, (v) => (p.y = v), ' %'),
      slider('Opacidad', Math.round((p.opacity ?? 1) * 100), 0, 100, 1, (v) => (p.opacity = v / 100), ' %'), slider('Esquinas', p.radius || 0, 0, 120, 1, (v) => (p.radius = v), ' px'),
      slider('Rotación', p.rot || 0, -180, 180, 1, (v) => (p.rot = v), '°'),
      h('label', { class: 'ccol' }, kb, 'Efecto Ken Burns (zoom lento)')),
      h('div', { class: 'props-sec' }, h('div', { class: 'pfield' }, 'Ajustes de color'),
        slider('Brillo', f.brightness ?? 100, 0, 200, 1, (v) => (f.brightness = v), ' %'), slider('Contraste', f.contrast ?? 100, 0, 200, 1, (v) => (f.contrast = v), ' %'),
        slider('Saturación', f.saturate ?? 100, 0, 300, 1, (v) => (f.saturate = v), ' %'), slider('Tono', f.hue ?? 0, -180, 180, 1, (v) => (f.hue = v), '°'), slider('Desenfoque', f.blur ?? 0, 0, 20, 0.5, (v) => (f.blur = v), ' px'),
        h('button', { class: 'btn outline', onclick: () => { pushUndo(); p.f = {}; renderProps(); draw(); } }, icon('rotate-ccw'), 'Restablecer')));
    }
    if (c.type === 'video' || c.type === 'image') {
      const sel = (key, def) => { const x = h('select', {}, TRANSITIONS.map(([v, l]) => h('option', { value: v, selected: (p[key] || def) === v }, l))); x.addEventListener('change', () => { pushUndo(); p[key] = x.value; setDirty(true); draw(); }); return x; };
      secs.push(h('div', { class: 'props-sec' }, h('div', { class: 'pfield' }, 'Transiciones'),
        h('div', { class: 'prow2' }, pf('Entrada', sel('tin', 'none')), pf('Salida', sel('tout', 'none'))),
        slider('Duración', p.tdur || 0.6, 0.2, 2, 0.1, (v) => (p.tdur = v), ' s'),
        h('button', { class: 'btn outline', onclick: () => { const was = t; seek(c.start); play(); setTimeout(() => { if (playing && t > c.start + (p.tdur || 0.6) + 0.3) { pause(); seek(was); } }, ((p.tdur || 0.6) + 0.4) * 1000); } }, icon('play'), 'Ver la entrada')));
    }
    if (c.type === 'video') {
      const m = mediaOf(c);
      secs.push(h('div', { class: 'props-sec' }, slider('Velocidad', p.speed || 1, 0.25, 4, 0.25, (v) => { p.speed = v; if (m) c.dur = Math.min(c.dur, (m.duration - c.in) / v); }, '×'),
        h('div', { class: 'hint', style: { marginTop: 0 } }, 'Menos de 1× = cámara lenta · más de 1× = cámara rápida')));
    }
    if (c.type === 'video' || c.type === 'audio') {
      const mute = h('input', { type: 'checkbox', checked: !!p.muted }); mute.addEventListener('change', () => { pushUndo(); p.muted = mute.checked; setDirty(true); });
      secs.push(h('div', { class: 'props-sec' }, slider('Volumen', Math.round((p.volume ?? 1) * 100), 0, 200, 1, (v) => (p.volume = v / 100), ' %'), h('label', { class: 'ccol' }, mute, 'Silenciar')));
    }
    secs.push(timing);
  }
  right.replaceChildren(...secs);
}
function numIn(v, set) {
  const i = h('input', { type: 'number', step: 0.1, value: +v.toFixed(2) });
  i.addEventListener('change', () => { pushUndo(); set(+i.value); setDirty(true); renderAll(); draw(); });
  return i;
}

/* ============================================================ Deshacer */
const snapshot = () => JSON.stringify(project);
function pushUndo() { undoStack.push(snapshot()); if (undoStack.length > 100) undoStack.shift(); redoStack = []; }
function restore(s) { project = JSON.parse(s); cleanupEls(); if (!getClip()) selId = null; resizeCanvas(); renderAll(); setDirty(true); }
function undo() { if (undoStack.length) { redoStack.push(snapshot()); restore(undoStack.pop()); } }
function redo() { if (redoStack.length) { undoStack.push(snapshot()); restore(redoStack.pop()); } }
function renderAll() { renderLeft(); renderTimeline(); renderProps(); }
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); document.title = `${d ? '● ' : ''}${meta.name} — AstroClip`; }

/* ============================================================ Exportación */
function bestMime(fmt) {
  const opts = fmt === 'mp4' ? ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return opts.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m));
}
async function exportDialog() {
  if (!project.clips.length) { toast('Añade clips a la línea de tiempo antes de exportar', 'info'); return; }
  const mp4 = !!bestMime('mp4');
  const fmt = h('select', { class: 'select' }, [mp4 ? h('option', { value: 'mp4' }, 'MP4 (H.264) · máxima compatibilidad') : null, h('option', { value: 'webm' }, 'WebM (VP9) · web y YouTube')]);
  const q = h('select', { class: 'select' }, [['4', 'Estándar · 4 Mbps'], ['8', 'Alta · 8 Mbps'], ['16', 'Máxima · 16 Mbps']].map(([v, l]) => h('option', { value: v, selected: v === '8' }, l)));
  const [W, H] = dims();
  const ok = await modal({ title: 'Exportar video', icon: 'clapperboard', body: h('div', { style: { display: 'grid', gap: '12px' } },
    h('div', {}, `Resolución ${W}×${H} · ${fmtTime(duration())} · 30 fps`), h('label', { class: 'field' }, h('label', {}, 'Formato'), fmt), h('label', { class: 'field' }, h('label', {}, 'Calidad'), q),
    h('div', { class: 'hint' }, 'La exportación se hace en tiempo real y en tu equipo: nada se sube a internet.')),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Exportar', primary: true, value: true }] });
  if (ok) startExport(fmt.value, +q.value);
}
function startExport(fmt, mbps) {
  ensureAudio(); actx.resume();
  const mime = bestMime(fmt) || bestMime('webm');
  const stream = canvas.captureStream(30);
  for (const tr of recDest.stream.getAudioTracks()) stream.addTrack(tr);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: mbps * 1e6, audioBitsPerSecond: 192000 });
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const bar = h('i'); const label = h('div', {}, 'Preparando…');
  const bd = h('div', { class: 'modal-backdrop' }, h('div', { class: 'modal' }, h('div', { class: 'modal-head' }, h('h3', {}, 'Exportando video…')),
    h('div', { class: 'modal-body export-prog' }, label, h('div', { class: 'bar' }, bar), h('div', { class: 'hint' }, 'Mantén la ventana abierta hasta que termine.')),
    h('div', { class: 'modal-foot' }, h('button', { class: 'btn outline', onclick: () => { exporting.cancelled = true; finishExport(); } }, 'Cancelar'))));
  document.body.append(bd);
  exporting = { rec, chunks, bd, fmt: mime.startsWith('video/mp4') ? 'mp4' : 'webm', bar, label, cancelled: false };
  pause(); seek(0); select(null);
  setTimeout(() => {
    rec.start(500); play();
    exporting.tick = setInterval(() => { const p = duration() ? t / duration() : 0; bar.style.width = p * 100 + '%'; label.textContent = `${Math.round(p * 100)} % · ${fmtTime(t)} de ${fmtTime(duration())}`; }, 200);
  }, 400);
}
function finishExport() {
  const ex = exporting; if (!ex || ex.finishing) return;
  ex.finishing = true;
  pause(); clearInterval(ex.tick);
  ex.rec.onstop = async () => {
    ex.bd.remove(); exporting = null;
    if (ex.cancelled) { toast('Exportación cancelada', 'info'); return; }
    const blob = new Blob(ex.chunks, { type: ex.rec.mimeType });
    const data = new Uint8Array(await blob.arrayBuffer());
    const r = await astro.file.save({ defaultName: `${meta.name}.${ex.fmt}`, filters: [{ name: ex.fmt === 'mp4' ? 'Video MP4' : 'Video WebM', extensions: [ex.fmt] }], data, mime: blob.type, recent: false });
    if (r) toast(`Video exportado (${(data.length / 1e6).toFixed(1)} MB)`, 'ok', 'clapperboard');
  };
  setTimeout(() => ex.rec.state !== 'inactive' ? ex.rec.stop() : ex.rec.onstop(), 300);
}
async function exportFrame() {
  draw();
  try {
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    const r = await astro.file.save({ defaultName: `${meta.name}-${fmtTime(t).replace(/[:.]/g, '-')}.png`, filters: [{ name: 'Imagen PNG', extensions: ['png'] }], data: new Uint8Array(await blob.arrayBuffer()), recent: false });
    if (r) toast('Fotograma guardado', 'ok', 'camera');
  } catch (e) { toast('No se pudo exportar el fotograma: ' + e.message, 'error'); }
}

/* ============================================================ Proyecto */
async function saveProject(as = false) {
  if (astro.isWeb && project.media.some((m) => !m.path)) toast('En la versión web los medios no se guardan dentro del proyecto', 'info');
  const data = JSON.stringify({ ...project, media: project.media.map(({ url, ...m }) => m), name: meta.name, savedAt: new Date().toISOString() });
  const r = await astro.file.save({ path: as ? null : meta.path, defaultName: `${meta.name}.acp`, filters: [{ name: 'Proyecto de AstroClip', extensions: ['acp'] }], data });
  if (r) { meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false); toast('Proyecto guardado', 'ok', 'save'); }
}
async function confirmDiscard() { return !dirty || confirmDialog('Cambios sin guardar', '¿Descartar los cambios del proyecto actual?', 'Descartar', true); }
async function openProject(f) {
  if (!(await confirmDiscard())) return;
  f ||= await astro.file.open({ filters: [{ name: 'Proyecto de AstroClip', extensions: ['acp'] }] });
  if (!f) return;
  try {
    const j = JSON.parse(decodeText(f.data));
    if (j.format !== 'astro-clip') throw new Error('No es un proyecto de AstroClip');
    pause(); for (const [, el] of els) { el.pause?.(); } els.clear(); audioNodes.clear(); thumbs.clear();
    project = { ...newProject(), ...j };
    const missing = [];
    for (const m of project.media) { try { await probe(m); } catch { missing.push(m.name); } }
    meta = { name: fileBase(f.name), path: f.path }; tb.setName(meta.name);
    undoStack = []; redoStack = []; selId = null; t = 0;
    resizeCanvas(); renderAll(); fitTimeline(); setDirty(false);
    if (missing.length) toast('No se encontraron: ' + missing.join(', '), 'error');
    else toast(`Abierto «${f.name}»`, 'ok', 'folder-open');
  } catch (e) { toast('No se pudo abrir el proyecto: ' + e.message, 'error'); }
}

/* ============================================================ Arrastrar archivos, atajos */
window.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const files = [...(e.dataTransfer?.files || [])];
  if (!files.length) return;
  e.preventDefault();
  for (const f of files) {
    if (extOf(f.name) === 'acp') { openProject(await astro.file.fromDropped(f)); return; }
    const p = astro.isWeb ? null : astro.file.pathOf(f);
    const m = await addMedia(p ? { name: f.name, path: p } : { name: f.name, url: URL.createObjectURL(f) });
    if (m && !project.clips.length) addMediaClip(m);
  }
});
function openPalette() {
  commandPalette([
    { label: 'Importar medios', icon: 'file-video', kbd: 'Ctrl+I', run: importMedia },
    { label: 'Reproducir / pausar', icon: 'play', kbd: 'Espacio', run: togglePlay },
    { label: 'Dividir en el cabezal', icon: 'scissors', kbd: 'S', run: splitAtPlayhead },
    { label: 'Exportar video', icon: 'clapperboard', kbd: 'Ctrl+E', run: exportDialog },
    { label: 'Exportar fotograma (PNG)', icon: 'camera', run: exportFrame },
    { label: 'Guardar proyecto', icon: 'save', kbd: 'Ctrl+S', run: () => saveProject() },
    { label: 'Guardar proyecto como…', icon: 'save-all', run: () => saveProject(true) },
    { label: 'Abrir proyecto', icon: 'folder-open', kbd: 'Ctrl+O', run: () => openProject() },
    { label: 'Nuevo proyecto', icon: 'file-plus', kbd: 'Ctrl+N', run: newProjectCmd },
    ...TEXT_PRESETS.map((p) => ({ label: 'Añadir texto: ' + p.name, icon: 'type', run: () => addText(p) })),
    ...Object.entries(FILTERS).map(([k, f]) => ({ label: 'Filtro: ' + f.name, icon: 'wand-sparkles', run: () => applyFilterPreset(k) })),
    ...Object.keys(RATIOS).map((r) => ({ label: 'Formato ' + r, icon: 'ratio', run: () => { pushUndo(); project.ratio = r; resizeCanvas(); setDirty(true); } })),
    { label: 'Ajustar línea de tiempo', icon: 'fold-horizontal', run: fitTimeline },
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: cycleTheme },
    { label: 'Acerca de AstroClip', icon: 'info', run: () => aboutDialog('clip') },
  ]);
}
async function newProjectCmd() {
  if (!(await confirmDiscard())) return;
  pause(); els.clear(); audioNodes.clear(); thumbs.clear();
  project = newProject(); meta = { name: _t('Sin título'), path: null }; tb.setName(meta.name);
  undoStack = []; redoStack = []; selId = null; t = 0; resizeCanvas(); renderAll(); setDirty(false);
}
document.addEventListener('keydown', (e) => {
  if (exporting || document.querySelector('.modal-backdrop')) return;
  const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (mod) {
    const map = { s: () => saveProject(e.shiftKey), o: () => openProject(), n: newProjectCmd, i: importMedia, e: exportDialog, p: () => e.shiftKey && openPalette(), k: openPalette };
    if (!inField) Object.assign(map, { z: () => (e.shiftKey ? redo() : undo()), y: redo, d: duplicateClip });
    if (map[k]) { e.preventDefault(); map[k](); }
    return;
  }
  if (inField) return;
  if (e.key === ' ') { e.preventDefault(); togglePlay(); }
  else if (k === 's') splitAtPlayhead();
  else if (e.key === 'Delete' || e.key === 'Backspace') deleteClip();
  else if (e.key === 'ArrowLeft') seek(t - (e.shiftKey ? 1 : 1 / 30));
  else if (e.key === 'ArrowRight') seek(t + (e.shiftKey ? 1 : 1 / 30));
  else if (e.key === 'Home') seek(0);
  else if (e.key === 'End') seek(duration());
});
window.addEventListener('resize', debounce(renderTimeline, 100));

/* ============================================================ Arranque */
resizeCanvas(); renderAll(); requestAnimationFrame(loop);
astro.onOpenFile(async (p) => { try { openProject(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { openProject(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
// Ganchos para las pruebas automáticas
globalThis.__astroTest = { addMedia, addMediaClip, addText, project: () => project, seek, draw, startExport, splitAtPlayhead };
