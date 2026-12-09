import { t as _t, tc as _tc } from '../../shared/i18n.js';
import './photo.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, closePopover, contextMenu,
  commandPalette, aboutDialog, debounce, fileBase, extOf, decodeText, modKey, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

/* ============================================================ Documento */
const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Trama'], ['overlay', 'Superponer'], ['darken', 'Oscurecer'], ['lighten', 'Aclarar'],
  ['color-dodge', 'Sobreexponer color'], ['color-burn', 'Subexponer color'], ['hard-light', 'Luz fuerte'], ['soft-light', 'Luz suave'], ['difference', 'Diferencia'],
  ['exclusion', 'Exclusión'], ['hue', 'Tono'], ['saturation', 'Saturación'], ['color', 'Color'], ['luminosity', 'Luminosidad']];
const PRESETS = [['HD', 1920, 1080], ['4K', 3840, 2160], ['Instagram', 1080, 1080], ['Historia / Reel', 1080, 1920], ['Miniatura YouTube', 1280, 720], ['A4 (150 ppp)', 1240, 1754], ['Icono', 512, 512], ['Banner web', 1500, 500], ['Lienzo libre', 1600, 1200]];
const uid = () => Math.random().toString(36).slice(2, 9);
function makeCanvas(w, hh) { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; }
function cloneCanvas(src) { const c = makeCanvas(src.width, src.height); c.getContext('2d').drawImage(src, 0, 0); return c; }

let doc = null;
let meta = { name: _t('Sin título'), path: null };
let dirty = false;
let zoom = 1;
let history = []; let hIndex = -1;
let tool = 'brush';
let fg = '#7c3aed'; let bg = '#ffffff';
let sel = null;
let cloneSrc = null; // { path: Path2D, bounds, inverted }
let antsOffset = 0;
const opts = {
  brush: { size: 24, hardness: 70, opacity: 100, flow: 100, pressure: true },
  eraser: { size: 40, hardness: 60, opacity: 100, pressure: true },
  fill: { tolerance: 32, contiguous: true },
  gradient: { kind: 'linear', mode: 'fg-bg' },
  shape: { kind: 'rect', fill: true, stroke: false, strokeW: 6, radius: 0 },
  clone: { size: 40, opacity: 100, flow: 100, hardness: 100, pressure: false },
  wand: { tolerance: 32, contiguous: true },
  crop: { ratio: 'free' },
  text: { font: "'Montserrat Variable'", size: 96, bold: true },
  select: { mode: 'rect' },
};

function newDoc(w, hh, background = '#ffffff', name = _t('Sin título')) {
  const base = { id: uid(), name: _t('Fondo'), canvas: makeCanvas(w, hh), visible: true, opacity: 1, blend: 'source-over', locked: false };
  if (background) { const g = base.canvas.getContext('2d'); g.fillStyle = background; g.fillRect(0, 0, w, hh); }
  doc = { w, hh, layers: [base], active: base.id };
  meta = { name, path: null };
  sel = null;
  history = []; hIndex = -1;
  commit('Nuevo documento');
  layoutCanvas(); fitZoom(); renderAll(); setDirty(false);
}
const layer = (id = doc.active) => doc.layers.find((l) => l.id === id);
const activeIdx = () => doc.layers.findIndex((l) => l.id === doc.active);

/* ============================================================ Historial (copia en escritura) */
function snapshot() { return { w: doc.w, hh: doc.hh, active: doc.active, layers: doc.layers.map((l) => ({ ...l })), sel }; }
function commit(label) {
  history = history.slice(0, hIndex + 1);
  history.push({ label, state: snapshot() });
  if (history.length > 40) history.shift();
  hIndex = history.length - 1;
  setDirty(true); renderHistory();
}
// Antes de pintar en una capa: se trabaja sobre una copia para no alterar el historial.
function editable(l = layer()) { l.canvas = cloneCanvas(l.canvas); return l; }
function restore(i) {
  hIndex = i;
  const s = history[i].state;
  doc.w = s.w; doc.hh = s.hh; doc.active = s.active; doc.layers = s.layers.map((l) => ({ ...l })); sel = s.sel;
  layoutCanvas(); renderAll(); setDirty(true);
}
function undo() { if (hIndex > 0) restore(hIndex - 1); }
function redo() { if (hIndex < history.length - 1) restore(hIndex + 1); }

/* ============================================================ Layout */
await initTheme('photo', 'dark');
const tb = Titlebar({
  appId: 'photo', docName: meta.name, onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'save', title: `Guardar proyecto (${modKey()}+S)`, onClick: () => saveProject() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'image-down', title: 'Exportar imagen (Ctrl+Shift+E)', onClick: () => exportDialog() },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('photo') },
  ],
});
const menubar = h('div', { class: 'menubar' });
const optbar = h('div', { class: 'optbar' });
const toolsEl = h('div', { class: 'tools' });
const view = h('canvas', { class: 'view' });
const overlay = h('canvas');
const box = h('div', { class: 'canvas-box' }, view, overlay);
const stageInner = h('div', { class: 'stage-inner' }, box);
const stage = h('div', { class: 'stage' }, stageInner);
const cursorEl = h('div', { class: 'brush-cursor' });
const navCanvas = h('canvas');
const zoomRange = h('input', { type: 'range', min: 5, max: 800, value: 100 });
const zoomLbl = h('span', {}, '100%');
zoomRange.addEventListener('input', () => setZoom(zoomRange.value / 100));
const layersEl = h('div', { class: 'layers' });
const blendSel = h('select', {}, BLENDS.map(([v, l]) => h('option', { value: v }, l)));
const opacityIn = h('input', { type: 'range', min: 0, max: 100, value: 100 });
blendSel.addEventListener('change', () => { layer().blend = blendSel.value; render(); commit('Modo de fusión'); });
opacityIn.addEventListener('input', () => { layer().opacity = opacityIn.value / 100; render(); });
opacityIn.addEventListener('change', () => commit('Opacidad de capa'));
const historyEl = h('div', { class: 'history' });
const side = h('aside', { class: 'side' },
  h('div', { class: 'sec' }, h('div', { class: 'panel-title' }, icon('compass', 14), 'Navegador'), h('div', { class: 'navi' }, navCanvas, h('div', { class: 'zrow' }, icon('zoom-out', 14), zoomRange, zoomLbl))),
  h('div', { class: 'sec grow' }, h('div', { class: 'panel-title' }, icon('layers', 14), 'Capas'),
    h('div', { class: 'layer-ctrl' }, h('label', {}, 'Fusión', blendSel), h('label', {}, 'Opacidad', opacityIn)), layersEl,
    h('div', { class: 'layer-btns' },
      h('button', { class: 'icon-btn', title: 'Nueva capa (Ctrl+Shift+N)', onclick: () => addLayer() }, icon('square-plus')),
      h('button', { class: 'icon-btn', title: 'Duplicar capa (Ctrl+J)', onclick: () => duplicateLayer() }, icon('copy')),
      h('button', { class: 'icon-btn', title: 'Subir', onclick: () => moveLayer(1) }, icon('arrow-up')),
      h('button', { class: 'icon-btn', title: 'Bajar', onclick: () => moveLayer(-1) }, icon('arrow-down')),
      h('button', { class: 'icon-btn', title: 'Combinar hacia abajo (Ctrl+E)', onclick: () => mergeDown() }, icon('merge')),
      h('button', { class: 'icon-btn', title: 'Eliminar capa', onclick: () => deleteLayer() }, icon('trash-2')))),
  h('div', { class: 'sec' }, h('div', { class: 'panel-title' }, icon('history', 14), 'Historial'), historyEl));
const coords = h('span', { class: 'coords' }, '');
const sizeInfo = h('span', {});
const statusbar = h('footer', { class: 'statusbar' }, h('span', { class: 'pill' }, icon('image'), sizeInfo), h('span', { class: 'pill' }, icon('crosshair'), coords), h('span', { class: 'grow' }),
  h('span', { class: 'pill', id: 'selinfo' }, ''));
const app = document.getElementById('app');
app.append(tb.el, menubar, optbar, h('div', { class: 'work' }, toolsEl, stage, side), statusbar, cursorEl);

/* ============================================================ Render */
function layoutCanvas() {
  view.width = overlay.width = doc.w; view.height = overlay.height = doc.hh;
  applyZoom();
  const k = Math.min(246 / doc.w, 140 / doc.hh);
  navCanvas.width = Math.round(doc.w * k); navCanvas.height = Math.round(doc.hh * k);
  sizeInfo.textContent = `${doc.w} × ${doc.hh} px`;
}
let strokeLayer = null; // { canvas, alpha, erase }
function composite(g, { skipHidden = true, withStroke = true } = {}) {
  g.clearRect(0, 0, doc.w, doc.hh);
  for (const l of doc.layers) {
    if (skipHidden && !l.visible) continue;
    let src = l.canvas;
    if (withStroke && strokeLayer && l.id === doc.active) {
      const tmp = cloneCanvas(l.canvas); const tg = tmp.getContext('2d');
      tg.save(); if (sel) clipSel(tg);
      tg.globalAlpha = strokeLayer.alpha; tg.globalCompositeOperation = strokeLayer.erase ? 'destination-out' : 'source-over';
      tg.drawImage(strokeLayer.canvas, 0, 0); tg.restore();
      src = tmp;
    }
    g.save(); g.globalAlpha = l.opacity; g.globalCompositeOperation = l.blend; g.drawImage(src, 0, 0); g.restore();
  }
}
let raf = 0;
function render() {
  if (raf) return;
  raf = requestAnimationFrame(() => { raf = 0; composite(view.getContext('2d')); drawNav(); });
}
const drawNav = debounce(() => { const g = navCanvas.getContext('2d'); g.clearRect(0, 0, navCanvas.width, navCanvas.height); g.drawImage(view, 0, 0, navCanvas.width, navCanvas.height); renderLayerThumbs(); }, 120);
function clipSel(g) {
  if (!sel) return;
  if (sel.inverted) { const p = new Path2D(); p.rect(0, 0, doc.w, doc.hh); p.addPath(sel.path); g.clip(p, 'evenodd'); } else g.clip(sel.path);
}
function drawOverlay(preview) {
  const g = overlay.getContext('2d');
  g.clearRect(0, 0, doc.w, doc.hh);
  if (preview) preview(g);
  if (sel) {
    g.save(); g.lineWidth = 1.2 / zoom;
    g.setLineDash([5 / zoom, 5 / zoom]);
    if (sel.tint) g.drawImage(sel.tint, 0, 0);
    g.strokeStyle = '#000'; g.lineDashOffset = -antsOffset / zoom; g.stroke(sel.outline || sel.path);
    g.strokeStyle = '#fff'; g.lineDashOffset = (-antsOffset + 5) / zoom; g.stroke(sel.outline || sel.path);
    g.restore();
  }
}
setInterval(() => { if (sel && !dragging) { antsOffset = (antsOffset + 1) % 10; drawOverlay(); } }, 90);

/* ============================================================ Zoom */
function applyZoom() {
  box.style.width = doc.w * zoom + 'px'; box.style.height = doc.hh * zoom + 'px';
  box.classList.toggle('pixelated', zoom >= 2);
  zoomRange.value = Math.round(zoom * 100); zoomLbl.textContent = Math.round(zoom * 100) + '%';
  drawOverlay();
}
function setZoom(z, cx, cy) {
  const old = zoom;
  zoom = Math.max(0.05, Math.min(8, z));
  const r = stage.getBoundingClientRect();
  const px = cx ?? r.left + r.width / 2; const py = cy ?? r.top + r.height / 2;
  const sx = stage.scrollLeft + px - r.left; const sy = stage.scrollTop + py - r.top;
  applyZoom();
  stage.scrollLeft = (sx * zoom) / old - (px - r.left);
  stage.scrollTop = (sy * zoom) / old - (py - r.top);
}
function fitZoom() { const r = stage.getBoundingClientRect(); zoom = Math.max(0.05, Math.min(1, (r.width - 120) / doc.w, (r.height - 120) / doc.hh)); applyZoom(); }
stage.addEventListener('wheel', (e) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.15 : 0.87), e.clientX, e.clientY); } }, { passive: false });

/* ============================================================ Herramientas */
const TOOLS = [
  ['move', 'move', 'Mover', 'V'], ['select', 'square-dashed', 'Selección', 'M'], ['lasso', 'lasso', 'Lazo', 'L'], ['wand', 'wand-sparkles', 'Varita mágica', 'W'], ['crop', 'crop', 'Recortar', 'C'], '-',
  ['brush', 'brush', 'Pincel', 'B'], ['eraser', 'eraser', 'Borrador', 'E'], ['clone', 'stamp', 'Tampón de clonar', 'S'], ['fill', 'paint-bucket', 'Bote de pintura', 'G'], ['gradient', 'blend', 'Degradado', 'D'], '-',
  ['shape', 'shapes', 'Formas', 'U'], ['text', 'type', 'Texto', 'T'], ['picker', 'pipette', 'Cuentagotas', 'I'], '-', ['hand', 'hand', 'Mano', 'H'], ['zoom', 'zoom-in', 'Zoom', 'Z'],
];
function renderTools() {
  const fgIn = h('input', { type: 'color', value: fg }); const bgIn = h('input', { type: 'color', value: bg });
  fgIn.addEventListener('input', () => { fg = fgIn.value; renderTools(); });
  bgIn.addEventListener('input', () => { bg = bgIn.value; renderTools(); });
  toolsEl.replaceChildren(...TOOLS.map((t) => t === '-' ? h('div', { class: 'sep' }) :
    h('button', { class: 'tool' + (tool === t[0] ? ' on' : ''), title: `${t[2]} (${t[3]})`, onclick: () => setTool(t[0]) }, icon(t[1], 19), h('span', { class: 'k' }, t[3]))),
  h('div', { class: 'sep' }),
  h('div', { class: 'colors' }, h('div', { class: 'fg', title: 'Color principal', style: { background: fg }, onclick: () => fgIn.click() }), h('div', { class: 'bg', title: 'Color de fondo', style: { background: bg }, onclick: () => bgIn.click() }), fgIn, bgIn),
  h('button', { class: 'swapc', title: 'Intercambiar colores (X)', onclick: () => { [fg, bg] = [bg, fg]; renderTools(); } }, icon('arrow-left-right')),
  h('button', { class: 'swapc', title: 'Colores por defecto (D)', onclick: () => { fg = '#000000'; bg = '#ffffff'; renderTools(); } }, icon('rotate-ccw')));
}
function setTool(t) { if (tool === 'crop' && t !== 'crop') cropRect = null; tool = t; renderTools(); renderOptbar(); updateCursorStyle(); drawOverlay(); }
function rangeOpt(label, obj, key, min, max, unit = '') {
  const val = h('span', { class: 'val' }, obj[key] + unit);
  const r = h('input', { type: 'range', min, max, value: obj[key] });
  r.addEventListener('input', () => { obj[key] = +r.value; val.textContent = r.value + unit; updateCursorStyle(); });
  return h('label', {}, label, r, val);
}
function checkOpt(label, obj, key) { const c = h('input', { type: 'checkbox', checked: obj[key] }); c.addEventListener('change', () => { obj[key] = c.checked; }); return h('label', {}, c, label); }
function segOpt(obj, key, items) {
  return h('div', { class: 'seg' }, items.map(([v, l, ic]) => h('button', { class: obj[key] === v ? 'on' : '', title: l, onclick: () => { obj[key] = v; renderOptbar(); } }, ic ? icon(ic, 14) : l)));
}
function renderOptbar() {
  const t = TOOLS.find((x) => x[0] === tool);
  const items = [h('span', { class: 'tname' }, icon(t[1], 16), t[2])];
  const o = opts;
  if (tool === 'brush') items.push(rangeOpt('Tamaño', o.brush, 'size', 1, 500, ' px'), rangeOpt('Dureza', o.brush, 'hardness', 0, 100, ' %'), rangeOpt('Opacidad', o.brush, 'opacity', 1, 100, ' %'), rangeOpt('Flujo', o.brush, 'flow', 1, 100, ' %'), checkOpt('Presión del lápiz', o.brush, 'pressure'));
  if (tool === 'eraser') items.push(rangeOpt('Tamaño', o.eraser, 'size', 1, 500, ' px'), rangeOpt('Dureza', o.eraser, 'hardness', 0, 100, ' %'), rangeOpt('Opacidad', o.eraser, 'opacity', 1, 100, ' %'), checkOpt('Presión', o.eraser, 'pressure'));
  if (tool === 'fill') items.push(rangeOpt('Tolerancia', o.fill, 'tolerance', 0, 255), checkOpt('Contiguo', o.fill, 'contiguous'));
  if (tool === 'gradient') items.push(segOpt(o.gradient, 'kind', [['linear', 'Lineal'], ['radial', 'Radial']]), segOpt(o.gradient, 'mode', [['fg-bg', 'Principal → fondo'], ['fg-clear', 'Principal → transparente']]));
  if (tool === 'shape') items.push(segOpt(o.shape, 'kind', [['rect', 'Rectángulo', 'square'], ['ellipse', 'Elipse', 'circle'], ['line', 'Línea', 'minus'], ['arrow', 'Flecha', 'move-right'], ['star', 'Estrella', 'star']]), checkOpt('Relleno', o.shape, 'fill'), checkOpt('Contorno', o.shape, 'stroke'), rangeOpt('Grosor', o.shape, 'strokeW', 1, 80, ' px'), rangeOpt('Esquinas', o.shape, 'radius', 0, 200, ' px'));
  if (tool === 'select') items.push(segOpt(o.select, 'mode', [['rect', 'Rectangular', 'square-dashed'], ['ellipse', 'Elíptica', 'circle-dashed']]), h('span', {}, 'Mayús = proporción 1:1 · Ctrl+D quita la selección'));
  if (tool === 'lasso') items.push(h('span', {}, 'Dibuja libremente para seleccionar · suelta para cerrar'));
  if (tool === 'clone') items.push(rangeOpt('Tamaño', o.clone, 'size', 1, 400, ' px'), rangeOpt('Opacidad', o.clone, 'opacity', 1, 100, ' %'), h('span', {}, cloneSrc ? 'Origen fijado ✓ · Alt+clic para cambiarlo' : 'Alt+clic para elegir el punto de origen'));
  if (tool === 'wand') items.push(rangeOpt('Tolerancia', o.wand, 'tolerance', 0, 255), checkOpt('Contiguo', o.wand, 'contiguous'), h('span', {}, 'Clic para seleccionar zonas de color parecido'));
  if (tool === 'crop') items.push(segOpt(o.crop, 'ratio', [['free', 'Libre'], ['1', '1:1'], ['1.3333', '4:3'], ['1.7778', '16:9'], ['0.5625', '9:16']]));
  if (tool === 'crop') items.push(h('span', {}, 'Dibuja el área y pulsa Intro para recortar'), h('button', { class: 'btn primary', style: { height: '28px' }, onclick: () => applyCrop() }, icon('check', 14), 'Aplicar'));
  if (tool === 'text') {
    const font = h('select', {}, [["'Montserrat Variable'", 'Montserrat'], ["'Inter Variable'", 'Inter'], ["'Playfair Display Variable'", 'Playfair'], ["'Lora Variable'", 'Lora'], ["'JetBrains Mono Variable'", 'JetBrains Mono'], ['Georgia', 'Georgia'], ['Impact', 'Impact']].map(([v, l]) => h('option', { value: v, selected: o.text.font === v }, l)));
    font.addEventListener('change', () => (o.text.font = font.value));
    items.push(h('label', {}, 'Fuente', font), rangeOpt('Tamaño', o.text, 'size', 8, 600, ' px'), checkOpt('Negrita', o.text, 'bold'), h('span', {}, 'Haz clic en la imagen para escribir'));
  }
  if (tool === 'move') items.push(h('span', {}, 'Arrastra para mover la capa activa (o la selección)'));
  if (tool === 'picker') items.push(h('span', {}, 'Clic: color principal · Alt+clic: color de fondo'));
  if (tool === 'zoom' || tool === 'hand') items.push(h('button', { class: 'btn outline', style: { height: '28px' }, onclick: () => fitZoom() }, 'Ajustar a la ventana'), h('button', { class: 'btn outline', style: { height: '28px' }, onclick: () => setZoom(1) }, '100 %'));
  optbar.replaceChildren(...items);
}
function updateCursorStyle() {
  const map = { wand: 'crosshair', move: 'move', hand: 'grab', zoom: 'zoom-in', picker: 'crosshair', text: 'text', fill: 'crosshair', gradient: 'crosshair', shape: 'crosshair', select: 'crosshair', lasso: 'crosshair', crop: 'crosshair' };
  overlay.style.cursor = tool === 'brush' || tool === 'eraser' || tool === 'clone' ? 'none' : map[tool] || 'default';
}

/* ============================================================ Interacción */
let dragging = false;
let cropRect = null;
const pt = (e) => { const r = overlay.getBoundingClientRect(); return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom, p: e.pointerType === 'pen' ? e.pressure || 0.5 : 1 }; };
overlay.addEventListener('pointermove', (e) => {
  const p = pt(e);
  coords.textContent = `X ${Math.round(p.x)}  Y ${Math.round(p.y)}`;
  if (tool === 'brush' || tool === 'eraser' || tool === 'clone') {
    const s = opts[tool].size * zoom;
    Object.assign(cursorEl.style, { display: 'block', width: s + 'px', height: s + 'px', left: e.clientX + 'px', top: e.clientY + 'px' });
  }
});
overlay.addEventListener('pointerleave', () => { cursorEl.style.display = 'none'; });
let spaceDown = false;
overlay.addEventListener('pointerdown', (e) => {
  if (e.button === 2) return;
  e.preventDefault();
  overlay.setPointerCapture(e.pointerId);
  const p0 = pt(e);
  const t = spaceDown || e.button === 1 ? 'hand' : tool;
  const L = layer();
  const needsLayer = ['brush', 'eraser', 'clone', 'fill', 'gradient', 'move'].includes(t);
  if (needsLayer && (!L.visible || L.locked)) { toast(L.locked ? 'La capa está bloqueada' : 'La capa está oculta', 'info', 'lock'); return; }
  dragging = true;
  let onMove = () => {}; let onUp = () => {};
  if (t === 'hand') {
    const sx = e.clientX; const sy = e.clientY; const l0 = stage.scrollLeft; const t0 = stage.scrollTop;
    onMove = (ev) => { stage.scrollLeft = l0 - (ev.clientX - sx); stage.scrollTop = t0 - (ev.clientY - sy); };
  } else if (t === 'zoom') {
    setZoom(zoom * (e.altKey ? 0.67 : 1.5), e.clientX, e.clientY);
  } else if (t === 'clone' && e.altKey) {
    cloneSrc = { x: p0.x, y: p0.y }; dragging = false; renderOptbar(); toast('Origen del tampón fijado', 'info', 'stamp'); return;
  } else if (t === 'clone' && !cloneSrc) {
    dragging = false; toast('Primero haz Alt+clic sobre la zona que quieres copiar', 'info', 'stamp'); return;
  } else if (t === 'wand') {
    dragging = false; magicWand(Math.floor(p0.x), Math.floor(p0.y)); return;
  } else if (t === 'brush' || t === 'eraser' || t === 'clone') {
    const o = opts[t];
    const cloneSnap = t === 'clone' ? cloneCanvas(L.canvas) : null;
    const cOff = t === 'clone' ? { x: cloneSrc.x - p0.x, y: cloneSrc.y - p0.y } : null;
    const sc = makeCanvas(doc.w, doc.hh); const g = sc.getContext('2d');
    strokeLayer = { canvas: sc, alpha: o.opacity / 100, erase: t === 'eraser' };
    let last = p0;
    const dab = (q) => {
      const r = Math.max(0.5, (o.size / 2) * (o.pressure ? Math.max(0.15, q.p) : 1));
      const hard = o.hardness / 100;
      const grad = g.createRadialGradient(q.x, q.y, r * hard * 0.98, q.x, q.y, r);
      if (cloneSnap) { g.save(); g.globalAlpha = (o.flow ?? 100) / 100; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.clip(); g.drawImage(cloneSnap, -cOff.x, -cOff.y); g.restore(); return; }
      const col = t === 'eraser' ? '#000000' : fg;
      grad.addColorStop(0, col); grad.addColorStop(1, col + '00');
      g.globalAlpha = (o.flow ?? 100) / 100; g.fillStyle = hard >= 0.99 ? col : grad;
      g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill();
    };
    dab(p0);
    onMove = (ev) => {
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : [ev];
      for (const ce of evs) {
        const q = pt(ce);
        const dist = Math.hypot(q.x - last.x, q.y - last.y);
        const step = Math.max(1, (o.size / 2) * 0.25);
        for (let d = step; d <= dist; d += step) { const k = d / dist; dab({ x: last.x + (q.x - last.x) * k, y: last.y + (q.y - last.y) * k, p: last.p + (q.p - last.p) * k }); }
        if (dist >= step) last = q;
      }
      render();
    };
    onUp = () => {
      const l = editable(); const lg = l.canvas.getContext('2d');
      lg.save(); if (sel) clipSel(lg);
      lg.globalAlpha = strokeLayer.alpha; lg.globalCompositeOperation = strokeLayer.erase ? 'destination-out' : 'source-over';
      lg.drawImage(sc, 0, 0); lg.restore();
      strokeLayer = null; render(); commit(t === 'eraser' ? 'Borrador' : t === 'clone' ? 'Tampón de clonar' : 'Pincel');
    };
    render();
  } else if (t === 'fill') {
    floodFill(Math.floor(p0.x), Math.floor(p0.y));
  } else if (t === 'picker') {
    const d = view.getContext('2d').getImageData(Math.floor(p0.x), Math.floor(p0.y), 1, 1).data;
    const hex = '#' + [d[0], d[1], d[2]].map((x) => x.toString(16).padStart(2, '0')).join('');
    if (e.altKey) bg = hex; else fg = hex; renderTools();
  } else if (t === 'text') {
    dragging = false; addTextAt(p0); return;
  } else if (t === 'move') {
    const l = L; const src = l.canvas; let dx = 0; let dy = 0;
    const movingSel = sel && !sel.inverted;
    let floating = null;
    if (movingSel) {
      floating = makeCanvas(doc.w, doc.hh); const fg2 = floating.getContext('2d');
      fg2.save(); fg2.clip(sel.path); fg2.drawImage(src, 0, 0); fg2.restore();
    }
    onMove = (ev) => {
      const q = pt(ev); dx = Math.round(q.x - p0.x); dy = Math.round(q.y - p0.y);
      const tmp = makeCanvas(doc.w, doc.hh); const tg = tmp.getContext('2d');
      if (floating) { tg.drawImage(src, 0, 0); tg.save(); tg.clip(sel.path); tg.clearRect(0, 0, doc.w, doc.hh); tg.restore(); tg.drawImage(floating, dx, dy); }
      else tg.drawImage(src, dx, dy);
      l.canvas = tmp; render();
      if (floating) { const m = new DOMMatrix().translate(dx, dy); drawOverlay((g) => { g.save(); g.setTransform(m); g.setLineDash([4 / zoom, 4 / zoom]); g.strokeStyle = '#fff'; g.lineWidth = 1 / zoom; g.stroke(sel.path); g.restore(); }); }
    };
    onUp = () => {
      if (!dx && !dy) { l.canvas = src; return; }
      if (floating) { const p2 = new Path2D(); p2.addPath(sel.path, new DOMMatrix().translate(dx, dy)); sel = { ...sel, path: p2, bounds: { ...sel.bounds, x: sel.bounds.x + dx, y: sel.bounds.y + dy } }; }
      commit('Mover');
    };
  } else if (t === 'select' || t === 'crop') {
    onMove = (ev) => {
      const q = pt(ev);
      let w = q.x - p0.x; let hh = q.y - p0.y;
      if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
      const r = { x: Math.min(p0.x, p0.x + w), y: Math.min(p0.y, p0.y + hh), w: Math.abs(w), h: Math.abs(hh) };
      if (t === 'crop' && opts.crop.ratio !== 'free') { const ratio = +opts.crop.ratio; r.h = r.w / ratio; if (q.y < p0.y) r.y = p0.y - r.h; }
      if (t === 'crop') { cropRect = r; drawOverlay((g) => drawCropShade(g, r)); return; }
      const path = new Path2D();
      if (opts.select.mode === 'ellipse') path.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); else path.rect(r.x, r.y, r.w, r.h);
      sel = r.w > 1 && r.h > 1 ? { path, bounds: r, inverted: false } : null;
      drawOverlay();
    };
    onUp = () => { if (t === 'select') { if (!sel) drawOverlay(); updateSelInfo(); } };
    if (t === 'select') { sel = null; drawOverlay(); }
  } else if (t === 'lasso') {
    const pts = [p0];
    onMove = (ev) => { pts.push(pt(ev)); drawOverlay((g) => { g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y))); g.strokeStyle = '#fff'; g.lineWidth = 1.5 / zoom; g.setLineDash([4 / zoom, 4 / zoom]); g.stroke(); }); };
    onUp = () => {
      if (pts.length < 3) { sel = null; drawOverlay(); return; }
      const path = new Path2D(); pts.forEach((q, i) => (i ? path.lineTo(q.x, q.y) : path.moveTo(q.x, q.y))); path.closePath();
      const xs = pts.map((q) => q.x); const ys = pts.map((q) => q.y);
      sel = { path, bounds: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }, inverted: false };
      drawOverlay(); updateSelInfo();
    };
  } else if (t === 'gradient' || t === 'shape') {
    let q = p0;
    const paint = (g, a, b, shift) => (t === 'gradient' ? paintGradient(g, a, b) : paintShape(g, a, b, shift));
    onMove = (ev) => { q = pt(ev); drawOverlay((g) => { g.save(); if (sel) clipSel(g); g.globalAlpha = 0.85; paint(g, p0, q, ev.shiftKey); g.restore(); }); q.shift = ev.shiftKey; };
    onUp = () => {
      if (Math.hypot(q.x - p0.x, q.y - p0.y) < 2) { drawOverlay(); return; }
      if (t === 'shape') { addLayer(_t('Forma'), false); }
      const l = editable(); const g = l.canvas.getContext('2d');
      g.save(); if (sel) clipSel(g); paint(g, p0, q, q.shift); g.restore();
      drawOverlay(); render(); commit(t === 'gradient' ? 'Degradado' : 'Forma');
    };
  }
  const mm = (ev) => onMove(ev);
  const mu = () => { dragging = false; overlay.removeEventListener('pointermove', mm); overlay.removeEventListener('pointerup', mu); overlay.removeEventListener('pointercancel', mu); onUp(); renderLayers(); };
  overlay.addEventListener('pointermove', mm); overlay.addEventListener('pointerup', mu); overlay.addEventListener('pointercancel', mu);
});
overlay.addEventListener('contextmenu', (e) => contextMenu(e, [
  { label: 'Deshacer', icon: 'undo-2', kbd: 'Ctrl+Z', onClick: undo },
  ...(sel ? [{ label: 'Deseleccionar', icon: 'square-x', kbd: 'Ctrl+D', onClick: deselect }, { label: 'Invertir selección', icon: 'flip-vertical-2', onClick: invertSel }, { label: 'Capa vía copiar', icon: 'copy-plus', kbd: 'Ctrl+J', onClick: layerViaCopy }, { label: 'Recortar a la selección', icon: 'crop', onClick: cropToSelection }, { label: 'Borrar contenido', icon: 'eraser', kbd: 'Supr', onClick: clearSelection }, { label: 'Rellenar con color principal', icon: 'paint-bucket', onClick: fillSelection }] : [{ label: 'Seleccionar todo', icon: 'square-dashed', kbd: 'Ctrl+A', onClick: selectAll }]),
  '-', { label: 'Nueva capa', icon: 'square-plus', onClick: () => addLayer() }, { label: 'Ajustar a la ventana', icon: 'scan', onClick: fitZoom }]));

function drawCropShade(g, r) {
  g.save(); g.fillStyle = 'rgba(0,0,0,.55)';
  const p = new Path2D(); p.rect(0, 0, doc.w, doc.hh); p.rect(r.x, r.y, r.w, r.h); g.fill(p, 'evenodd');
  g.strokeStyle = '#fff'; g.lineWidth = 1.5 / zoom; g.strokeRect(r.x, r.y, r.w, r.h);
  g.globalAlpha = 0.5; g.lineWidth = 1 / zoom;
  for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(r.x + (r.w * i) / 3, r.y); g.lineTo(r.x + (r.w * i) / 3, r.y + r.h); g.moveTo(r.x, r.y + (r.h * i) / 3); g.lineTo(r.x + r.w, r.y + (r.h * i) / 3); g.stroke(); }
  g.restore();
}
function paintGradient(g, a, b) {
  const o = opts.gradient;
  const gr = o.kind === 'radial' ? g.createRadialGradient(a.x, a.y, 0, a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y)) : g.createLinearGradient(a.x, a.y, b.x, b.y);
  gr.addColorStop(0, fg); gr.addColorStop(1, o.mode === 'fg-clear' ? fg + '00' : bg);
  g.fillStyle = gr; g.fillRect(0, 0, doc.w, doc.hh);
}
function paintShape(g, a, b, shift) {
  const o = opts.shape;
  let w = b.x - a.x; let hh = b.y - a.y;
  if (shift && o.kind !== 'line' && o.kind !== 'arrow') { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
  const x = Math.min(a.x, a.x + w); const y = Math.min(a.y, a.y + hh); const W = Math.abs(w); const Hh = Math.abs(hh);
  g.fillStyle = fg; g.strokeStyle = o.fill ? bg : fg; g.lineWidth = o.strokeW; g.lineJoin = 'round'; g.lineCap = 'round';
  const p = new Path2D();
  if (o.kind === 'rect') p.roundRect(x, y, W, Hh, Math.min(o.radius, W / 2, Hh / 2));
  else if (o.kind === 'ellipse') p.ellipse(x + W / 2, y + Hh / 2, W / 2, Hh / 2, 0, 0, Math.PI * 2);
  else if (o.kind === 'star') { for (let i = 0; i < 10; i++) { const ang = (Math.PI / 5) * i - Math.PI / 2; const r = i % 2 ? 0.4 : 1; const px = x + W / 2 + (W / 2) * r * Math.cos(ang); const py = y + Hh / 2 + (Hh / 2) * r * Math.sin(ang); i ? p.lineTo(px, py) : p.moveTo(px, py); } p.closePath(); }
  else {
    g.strokeStyle = fg; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    if (o.kind === 'arrow') { const ang = Math.atan2(b.y - a.y, b.x - a.x); const s = o.strokeW * 4; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - s * Math.cos(ang - 0.45), b.y - s * Math.sin(ang - 0.45)); g.lineTo(b.x - s * Math.cos(ang + 0.45), b.y - s * Math.sin(ang + 0.45)); g.closePath(); g.fillStyle = fg; g.fill(); }
    return;
  }
  if (o.fill) g.fill(p);
  if (o.stroke || !o.fill) g.stroke(p);
}
function floodFill(x0, y0) {
  if (x0 < 0 || y0 < 0 || x0 >= doc.w || y0 >= doc.hh) return;
  const l = editable(); const g = l.canvas.getContext('2d');
  const img = g.getImageData(0, 0, doc.w, doc.hh); const d = img.data;
  const W = doc.w; const i0 = (y0 * W + x0) * 4;
  const [r0, g0, b0, a0] = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
  const tol = opts.fill.tolerance;
  const [fr, fgc, fb] = [1, 3, 5].map((k) => parseInt(fg.slice(k, k + 2), 16));
  const match = (i) => Math.abs(d[i] - r0) <= tol && Math.abs(d[i + 1] - g0) <= tol && Math.abs(d[i + 2] - b0) <= tol && Math.abs(d[i + 3] - a0) <= tol;
  const mask = new Uint8Array(W * doc.hh);
  if (opts.fill.contiguous) {
    const stack = [x0, y0];
    while (stack.length) {
      const y = stack.pop(); let x = stack.pop();
      while (x >= 0 && match((y * W + x) * 4) && !mask[y * W + x]) x--;
      x++;
      let up = false; let dn = false;
      while (x < W && match((y * W + x) * 4) && !mask[y * W + x]) {
        mask[y * W + x] = 1;
        if (y > 0) { const m = match(((y - 1) * W + x) * 4) && !mask[(y - 1) * W + x]; if (m && !up) { stack.push(x, y - 1); up = true; } else if (!m) up = false; }
        if (y < doc.hh - 1) { const m = match(((y + 1) * W + x) * 4) && !mask[(y + 1) * W + x]; if (m && !dn) { stack.push(x, y + 1); dn = true; } else if (!m) dn = false; }
        x++;
      }
    }
  } else for (let i = 0; i < mask.length; i++) if (match(i * 4)) mask[i] = 1;
  const out = new ImageData(W, doc.hh);
  for (let i = 0; i < mask.length; i++) if (mask[i]) { out.data[i * 4] = fr; out.data[i * 4 + 1] = fgc; out.data[i * 4 + 2] = fb; out.data[i * 4 + 3] = 255; }
  const tmp = makeCanvas(W, doc.hh); tmp.getContext('2d').putImageData(out, 0, 0);
  g.save(); if (sel) clipSel(g); g.drawImage(tmp, 0, 0); g.restore();
  render(); commit('Bote de pintura');
}
async function addTextAt(p) {
  const ta = h('textarea', { class: 'input', rows: 3, placeholder: 'Escribe tu texto…' });
  const ok = await modal({ title: 'Añadir texto', icon: 'type', body: h('div', { class: 'field' }, h('label', {}, `Fuente: ${opts.text.font.replace(/'| Variable/g, '')} · ${opts.text.size} px · color principal`), ta),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Añadir', primary: true, value: true }] });
  if (!ok || !ta.value.trim()) return;
  addLayer(_t('Texto') + ': ' + ta.value.trim().slice(0, 18), false);
  const l = editable(); const g = l.canvas.getContext('2d');
  const o = opts.text;
  g.font = `${o.bold ? 800 : 400} ${o.size}px ${o.font}, sans-serif`; g.fillStyle = fg; g.textBaseline = 'top';
  ta.value.split('\n').forEach((line, i) => g.fillText(line, p.x, p.y + i * o.size * 1.2));
  render(); commit('Texto'); renderLayers();
}

/* ============================================================ Varita mágica */
function magicWand(x0, y0) {
  if (x0 < 0 || y0 < 0 || x0 >= doc.w || y0 >= doc.hh) return;
  const W = doc.w; const Hh = doc.hh;
  const d = layer().canvas.getContext('2d').getImageData(0, 0, W, Hh).data;
  const i0 = (y0 * W + x0) * 4; const ref = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]];
  const tol = opts.wand.tolerance;
  const ok = (i) => Math.abs(d[i] - ref[0]) <= tol && Math.abs(d[i + 1] - ref[1]) <= tol && Math.abs(d[i + 2] - ref[2]) <= tol && Math.abs(d[i + 3] - ref[3]) <= tol;
  const mask = new Uint8Array(W * Hh);
  if (opts.wand.contiguous) {
    const stack = [y0 * W + x0]; mask[y0 * W + x0] = 1;
    while (stack.length) {
      const p = stack.pop(); const x = p % W; const y = (p - x) / W;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= Hh) continue;
        const q = ny * W + nx; if (mask[q] || !ok(q * 4)) continue;
        mask[q] = 1; stack.push(q);
      }
    }
  } else for (let q = 0; q < mask.length; q++) if (ok(q * 4)) mask[q] = 1;
  // Zona seleccionable (tramos por fila) y contorno para las «hormigas»
  const path = new Path2D(); const outline = new Path2D();
  let minX = W; let minY = Hh; let maxX = 0; let maxY = 0; let count = 0;
  for (let y = 0; y < Hh; y++) {
    let x = 0;
    while (x < W) {
      if (!mask[y * W + x]) { x++; continue; }
      const sx = x; while (x < W && mask[y * W + x]) x++;
      path.rect(sx, y, x - sx, 1); count += x - sx;
      minX = Math.min(minX, sx); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y + 1);
    }
  }
  if (!count) return;
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    if (!mask[y * W + x]) continue;
    if (y === 0 || !mask[(y - 1) * W + x]) { outline.moveTo(x, y); outline.lineTo(x + 1, y); }
    if (y === Hh - 1 || !mask[(y + 1) * W + x]) { outline.moveTo(x, y + 1); outline.lineTo(x + 1, y + 1); }
    if (x === 0 || !mask[y * W + x - 1]) { outline.moveTo(x, y); outline.lineTo(x, y + 1); }
    if (x === W - 1 || !mask[y * W + x + 1]) { outline.moveTo(x + 1, y); outline.lineTo(x + 1, y + 1); }
  }
  const tint = makeCanvas(W, Hh); const tg = tint.getContext('2d'); tg.fillStyle = 'rgba(80,120,255,0.18)'; tg.fill(path);
  sel = { path, outline, tint, bounds: { x: minX, y: minY, w: maxX - minX, h: maxY - minY }, inverted: false };
  drawOverlay(); updateSelInfo();
  toast(`Seleccionados ${count.toLocaleString(locale())} píxeles`, 'info', 'wand-sparkles');
}

/* ============================================================ Transformar y efectos de capa */
async function transformDialog() {
  const l = layer(); const base = l.canvas;
  const v = { scale: 100, rot: 0, fx: false, fy: false };
  const make = () => { const c = makeCanvas(doc.w, doc.hh); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.translate(doc.w / 2, doc.hh / 2); g.rotate((v.rot * Math.PI) / 180); g.scale((v.fx ? -1 : 1) * v.scale / 100, (v.fy ? -1 : 1) * v.scale / 100); g.drawImage(base, -doc.w / 2, -doc.hh / 2); return c; };
  const preview = debounce(() => { l.canvas = make(); render(); }, 30);
  const row = (name, key, min, max, unit) => { const out = h('span', {}, v[key] + unit); const r = h('input', { type: 'range', min, max, value: v[key] }); r.addEventListener('input', () => { v[key] = +r.value; out.textContent = r.value + unit; preview(); }); return h('div', { class: 'adj-row' }, h('span', {}, name), r, out); };
  const chk = (label, key) => { const c = h('input', { type: 'checkbox' }); c.addEventListener('change', () => { v[key] = c.checked; preview(); }); return h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, c, label); };
  const ok = await modal({ title: 'Transformar capa', icon: 'scaling', body: h('div', { class: 'adj-body' }, row('Escala', 'scale', 5, 400, ' %'), row('Rotación', 'rot', -180, 180, '°'), chk('Voltear horizontal', 'fx'), chk('Voltear vertical', 'fy'), h('div', { style: { fontSize: '12px' } }, `Capa «${l.name}» · se transforma desde el centro del lienzo.`)),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  l.canvas = base;
  if (ok) { l.canvas = make(); render(); commit('Transformar'); renderLayers(); } else render();
}
async function layerEffect(kind) {
  const l = layer(); const base = l.canvas;
  const v = kind === 'shadow' ? { dx: 12, dy: 12, blur: 18, op: 55, color: '#000000' } : { size: 6, op: 100, color: '#ffffff' };
  const make = () => {
    const c = makeCanvas(doc.w, doc.hh); const g = c.getContext('2d');
    if (kind === 'shadow') { g.shadowColor = v.color + Math.round(v.op * 2.55).toString(16).padStart(2, '0'); g.shadowBlur = v.blur; g.shadowOffsetX = v.dx; g.shadowOffsetY = v.dy; g.drawImage(base, 0, 0); g.shadowColor = 'transparent'; return c; }
    const sil = makeCanvas(doc.w, doc.hh); const sg = sil.getContext('2d'); sg.drawImage(base, 0, 0); sg.globalCompositeOperation = 'source-in'; sg.fillStyle = v.color; sg.fillRect(0, 0, doc.w, doc.hh);
    g.globalAlpha = v.op / 100;
    for (let a = 0; a < 24; a++) { const ang = (a / 24) * Math.PI * 2; g.drawImage(sil, Math.cos(ang) * v.size, Math.sin(ang) * v.size); }
    g.globalAlpha = 1; g.drawImage(base, 0, 0); return c;
  };
  const preview = debounce(() => { l.canvas = make(); render(); }, 40);
  const row = (name, key, min, max, unit) => { const out = h('span', {}, v[key] + unit); const r = h('input', { type: 'range', min, max, value: v[key] }); r.addEventListener('input', () => { v[key] = +r.value; out.textContent = r.value + unit; preview(); }); return h('div', { class: 'adj-row' }, h('span', {}, name), r, out); };
  const col = h('input', { type: 'color', value: v.color }); col.addEventListener('input', () => { v.color = col.value; preview(); });
  const rows = kind === 'shadow' ? [row('Distancia X', 'dx', -80, 80, ' px'), row('Distancia Y', 'dy', -80, 80, ' px'), row('Desenfoque', 'blur', 0, 80, ' px'), row('Opacidad', 'op', 0, 100, ' %')] : [row('Grosor', 'size', 1, 40, ' px'), row('Opacidad', 'op', 0, 100, ' %')];
  preview();
  const ok = await modal({ title: kind === 'shadow' ? 'Sombra paralela' : 'Contorno', icon: 'sparkles', body: h('div', { class: 'adj-body' }, rows, h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, col, 'Color')),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  setTimeout(() => { l.canvas = base; if (ok) { l.canvas = make(); commit(kind === 'shadow' ? 'Sombra paralela' : 'Contorno'); renderLayers(); } render(); }, 60);
}

/* ============================================================ Selección */
function selectAll() { const p = new Path2D(); p.rect(0, 0, doc.w, doc.hh); sel = { path: p, bounds: { x: 0, y: 0, w: doc.w, h: doc.hh }, inverted: false }; drawOverlay(); updateSelInfo(); }
function deselect() { sel = null; drawOverlay(); updateSelInfo(); }
function invertSel() { if (sel) { sel = { ...sel, inverted: !sel.inverted }; drawOverlay(); } }
function updateSelInfo() { document.getElementById('selinfo').textContent = sel ? `Selección ${Math.round(sel.bounds.w)} × ${Math.round(sel.bounds.h)}${sel.inverted ? ' (invertida)' : ''}` : ''; }
function clearSelection() { if (!sel) return; const l = editable(); const g = l.canvas.getContext('2d'); g.save(); clipSel(g); g.clearRect(0, 0, doc.w, doc.hh); g.restore(); render(); commit('Borrar'); }
function fillSelection(color = fg) { const l = editable(); const g = l.canvas.getContext('2d'); g.save(); if (sel) clipSel(g); g.fillStyle = color; g.fillRect(0, 0, doc.w, doc.hh); g.restore(); render(); commit('Rellenar'); }
function layerViaCopy() {
  const src = layer();
  const c = makeCanvas(doc.w, doc.hh); const g = c.getContext('2d');
  g.save(); if (sel) clipSel(g); g.drawImage(src.canvas, 0, 0); g.restore();
  insertLayer({ id: uid(), name: src.name + _t(' (copia)'), canvas: c, visible: true, opacity: 1, blend: 'source-over', locked: false });
  commit('Capa vía copiar');
}
function cropTo(r) {
  r = { x: Math.max(0, Math.round(r.x)), y: Math.max(0, Math.round(r.y)), w: Math.round(r.w), h: Math.round(r.h) };
  r.w = Math.min(r.w, doc.w - r.x); r.h = Math.min(r.h, doc.hh - r.y);
  if (r.w < 2 || r.h < 2) return;
  doc.layers = doc.layers.map((l) => { const c = makeCanvas(r.w, r.h); c.getContext('2d').drawImage(l.canvas, -r.x, -r.y); return { ...l, canvas: c }; });
  doc.w = r.w; doc.hh = r.h; sel = null; cropRect = null;
  layoutCanvas(); renderAll(); commit('Recortar');
}
function cropToSelection() { if (sel) cropTo(sel.bounds); }
function applyCrop() { if (cropRect) cropTo(cropRect); else toast('Dibuja primero el área de recorte', 'info', 'crop'); }

/* ============================================================ Capas */
function insertLayer(l, above = true) { doc.layers.splice(activeIdx() + (above ? 1 : 0), 0, l); doc.active = l.id; renderLayers(); render(); }
function addLayer(name, doCommit = true) {
  let n = doc.layers.length; while (doc.layers.some((l) => l.name === _t('Capa {0}', n))) n++;
  insertLayer({ id: uid(), name: name || _t('Capa {0}', n), canvas: makeCanvas(doc.w, doc.hh), visible: true, opacity: 1, blend: 'source-over', locked: false });
  if (doCommit) commit('Nueva capa');
}
function duplicateLayer() { const l = layer(); insertLayer({ ...l, id: uid(), name: l.name + _t(' (copia)'), canvas: cloneCanvas(l.canvas) }); commit('Duplicar capa'); }
function deleteLayer() {
  if (doc.layers.length === 1) { toast('El documento necesita al menos una capa', 'error'); return; }
  const i = activeIdx(); doc.layers.splice(i, 1); doc.active = doc.layers[Math.max(0, i - 1)].id; renderLayers(); render(); commit('Eliminar capa');
}
function moveLayer(d) { const i = activeIdx(); const j = i + d; if (j < 0 || j >= doc.layers.length) return; [doc.layers[i], doc.layers[j]] = [doc.layers[j], doc.layers[i]]; renderLayers(); render(); commit('Ordenar capas'); }
function mergeDown() {
  const i = activeIdx(); if (i === 0) return;
  const top = doc.layers[i]; const below = doc.layers[i - 1];
  const c = cloneCanvas(below.canvas); const g = c.getContext('2d');
  g.globalAlpha = top.opacity; g.globalCompositeOperation = top.blend; g.drawImage(top.canvas, 0, 0);
  doc.layers.splice(i - 1, 2, { ...below, canvas: c }); doc.active = below.id; renderLayers(); render(); commit('Combinar hacia abajo');
}
function flatten() {
  const c = makeCanvas(doc.w, doc.hh); composite(c.getContext('2d'), { withStroke: false });
  const l = { id: uid(), name: _t('Fondo'), canvas: c, visible: true, opacity: 1, blend: 'source-over', locked: false };
  doc.layers = [l]; doc.active = l.id; renderLayers(); render(); commit('Acoplar imagen');
}
async function renameLayer(l) {
  const inp = h('input', { class: 'input', value: l.name });
  const ok = await modal({ title: 'Nombre de la capa', icon: 'pencil', body: inp, actions: [{ label: 'Cancelar', value: false }, { label: 'Aceptar', primary: true, value: true }] });
  if (ok && inp.value.trim()) { l.name = inp.value.trim(); renderLayers(); commit('Cambiar nombre'); }
}
const thumbCache = new WeakMap();
function renderLayers() {
  const L = layer();
  blendSel.value = L.blend; opacityIn.value = Math.round(L.opacity * 100);
  layersEl.replaceChildren(...[...doc.layers].reverse().map((l) => {
    const th = makeCanvas(88, 68); thumbCache.set(l, th);
    const el = h('div', { class: 'layer' + (l.id === doc.active ? ' on' : '') + (l.visible ? '' : ' hidden'), onclick: () => { doc.active = l.id; renderLayers(); } },
      h('div', { class: 'lthumb' }, th), h('span', { class: 'lname', 'data-i18n-skip': '', ondblclick: () => renameLayer(l) }, l.name),
      h('button', { class: 'icon-btn', title: l.locked ? 'Desbloquear' : 'Bloquear', onclick: (e) => { e.stopPropagation(); l.locked = !l.locked; renderLayers(); } }, icon(l.locked ? 'lock' : 'lock-open', 14)),
      h('button', { class: 'icon-btn', title: l.visible ? 'Ocultar' : 'Mostrar', onclick: (e) => { e.stopPropagation(); l.visible = !l.visible; renderLayers(); render(); commit(l.visible ? 'Mostrar capa' : 'Ocultar capa'); } }, icon(l.visible ? 'eye' : 'eye-off', 14)));
    el.addEventListener('contextmenu', (e) => { doc.active = l.id; renderLayers(); contextMenu(e, [
      { label: 'Cambiar nombre', icon: 'pencil', onClick: () => renameLayer(l) }, { label: 'Duplicar', icon: 'copy', onClick: duplicateLayer },
      { label: 'Combinar hacia abajo', icon: 'merge', onClick: mergeDown }, { label: 'Acoplar imagen', icon: 'layers-2', onClick: flatten },
      '-', { label: 'Eliminar capa', icon: 'trash-2', danger: true, onClick: deleteLayer }]); });
    return el;
  }));
  renderLayerThumbs();
}
function renderLayerThumbs() {
  for (const l of doc.layers) {
    const th = thumbCache.get(l); if (!th) continue;
    const g = th.getContext('2d'); g.clearRect(0, 0, 88, 68);
    const k = Math.min(88 / doc.w, 68 / doc.hh);
    g.drawImage(l.canvas, (88 - doc.w * k) / 2, (68 - doc.hh * k) / 2, doc.w * k, doc.hh * k);
  }
}
function renderHistory() {
  historyEl.replaceChildren(...history.map((s, i) => h('div', { class: 'hitem' + (i === hIndex ? ' cur' : i > hIndex ? ' future' : ''), onclick: () => restore(i) }, icon(i === 0 ? 'file-plus' : 'circle-dot'), s.label)));
  historyEl.lastChild?.scrollIntoView({ block: 'nearest' });
}
function renderAll() { renderLayers(); render(); renderHistory(); drawOverlay(); updateSelInfo(); }

/* ============================================================ Ajustes y filtros */
function pixelOp(fn) { return (src, v) => { const c = cloneCanvas(src); const g = c.getContext('2d'); const img = g.getImageData(0, 0, c.width, c.height); fn(img.data, v, c.width, c.height); g.putImageData(img, 0, 0); return c; }; }
function cssOp(filterFn) { return (src, v) => { const c = makeCanvas(src.width, src.height); const g = c.getContext('2d'); g.filter = filterFn(v); g.drawImage(src, 0, 0); return c; }; }
function convolve(d, w, hh, k) {
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
    let s = 0; let n = 0;
    for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) s += src[((y + ky) * w + x + kx) * 4 + c] * k[n++];
    d[(y * w + x) * 4 + c] = s;
  }
}
const ADJUST = {
  brightness: { name: 'Brillo y contraste', params: [['Brillo', -100, 100, 0], ['Contraste', -100, 100, 0]], fn: cssOp(([b, c]) => `brightness(${100 + b}%) contrast(${100 + c}%)`) },
  huesat: { name: 'Tono y saturación', params: [['Tono', -180, 180, 0], ['Saturación', -100, 100, 0], ['Luminosidad', -100, 100, 0]], fn: cssOp(([hh, s, l]) => `hue-rotate(${hh}deg) saturate(${100 + s}%) brightness(${100 + l}%)`) },
  exposure: { name: 'Exposición y temperatura', params: [['Exposición', -100, 100, 0], ['Temperatura', -100, 100, 0], ['Matiz', -100, 100, 0]], fn: pixelOp((d, [ex, temp, tint]) => { const k = 2 ** (ex / 50); for (let i = 0; i < d.length; i += 4) { d[i] = d[i] * k + temp * 0.6; d[i + 1] = d[i + 1] * k + tint * 0.6; d[i + 2] = d[i + 2] * k - temp * 0.6; } }) },
  levels: { name: 'Niveles', params: [['Negros', 0, 254, 0], ['Blancos', 1, 255, 255], ['Gamma ×100', 10, 300, 100]], fn: pixelOp((d, [lo, hi, gm]) => { const lut = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) lut[v] = 255 * Math.pow(Math.min(1, Math.max(0, (v - lo) / Math.max(1, hi - lo))), 100 / gm); for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; } }) },
  vibrance: { name: _tc('Intensidad', 'color'), params: [['Intensidad', -100, 100, 0]], fn: pixelOp((d, [v]) => { const k = v / 100; for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]); const avg = (d[i] + d[i + 1] + d[i + 2]) / 3; const amt = ((Math.abs(mx - avg) * 2) / 255) * -3 * k; d[i] += (mx - d[i]) * amt; d[i + 1] += (mx - d[i + 1]) * amt; d[i + 2] += (mx - d[i + 2]) * amt; } }) },
  blur: { name: 'Desenfoque gaussiano', params: [['Radio', 0, 60, 4]], fn: cssOp(([r]) => `blur(${r}px)`) },
  sharpen: { name: 'Enfocar', params: [['Intensidad', 0, 100, 50]], fn: pixelOp((d, [a], w, hh) => { const k = a / 100; convolve(d, w, hh, [0, -k, 0, -k, 1 + 4 * k, -k, 0, -k, 0]); }) },
  pixelate: { name: 'Pixelar', params: [['Tamaño', 2, 80, 12]], fn: (src, [s]) => { const sm = makeCanvas(Math.max(1, Math.round(src.width / s)), Math.max(1, Math.round(src.height / s))); sm.getContext('2d').drawImage(src, 0, 0, sm.width, sm.height); const c = makeCanvas(src.width, src.height); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(sm, 0, 0, c.width, c.height); return c; } },
  noise: { name: 'Añadir ruido', params: [[_tc('Cantidad', 'efecto'), 0, 100, 20]], fn: pixelOp((d, [a]) => { for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * a * 2.55; d[i] += n; d[i + 1] += n; d[i + 2] += n; } }) },
  vignette: { name: 'Viñeta', params: [['Intensidad', 0, 100, 50], ['Tamaño', 10, 100, 60]], fn: (src, [a, s]) => { const c = cloneCanvas(src); const g = c.getContext('2d'); const r = Math.hypot(c.width, c.height) / 2; const gr = g.createRadialGradient(c.width / 2, c.height / 2, (r * s) / 100 * 0.5, c.width / 2, c.height / 2, r); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${a / 100})`); g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); return c; } },
  threshold: { name: 'Umbral', params: [['Nivel', 0, 255, 128]], fn: pixelOp((d, [t]) => { for (let i = 0; i < d.length; i += 4) { const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] >= t ? 255 : 0; d[i] = d[i + 1] = d[i + 2] = v; } }) },
  posterize: { name: 'Posterizar', params: [['Niveles', 2, 16, 5]], fn: pixelOp((d, [n]) => { const s = 255 / (n - 1); for (let i = 0; i < d.length; i += 4) { d[i] = Math.round(d[i] / s) * s; d[i + 1] = Math.round(d[i + 1] / s) * s; d[i + 2] = Math.round(d[i + 2] / s) * s; } }) },
};
const QUICK = {
  grayscale: ['Blanco y negro', cssOp(() => 'grayscale(100%)')], sepia: ['Sepia', cssOp(() => 'sepia(100%)')], invert: ['Invertir', cssOp(() => 'invert(100%)')],
  autocontrast: ['Contraste automático', pixelOp((d) => { let lo = 255; let hi = 0; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const v = (d[i] + d[i + 1] + d[i + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); } const k = 255 / Math.max(1, hi - lo); for (let i = 0; i < d.length; i += 4) { d[i] = (d[i] - lo) * k; d[i + 1] = (d[i + 1] - lo) * k; d[i + 2] = (d[i + 2] - lo) * k; } })],
  emboss: ['Relieve', pixelOp((d, _v, w, hh) => { convolve(d, w, hh, [-2, -1, 0, -1, 1, 1, 0, 1, 2]); })],
  edges: ['Hallar bordes', pixelOp((d, _v, w, hh) => { convolve(d, w, hh, [-1, -1, -1, -1, 8, -1, -1, -1, -1]); })],
};
function applyToLayer(fnResult, label) {
  const l = layer();
  const base = l.canvas;
  let out = fnResult(base);
  if (sel) { const c = cloneCanvas(base); const g = c.getContext('2d'); g.save(); clipSel(g); g.clearRect(0, 0, doc.w, doc.hh); g.drawImage(out, 0, 0); g.restore(); out = c; }
  l.canvas = out; render(); commit(label); renderLayers();
}
async function adjustDialog(key) {
  const a = ADJUST[key];
  const l = layer(); const base = l.canvas;
  const vals = a.params.map((p) => p[3]);
  const preview = debounce(() => { let out = a.fn(base, vals); if (sel) { const c = cloneCanvas(base); const g = c.getContext('2d'); g.save(); clipSel(g); g.clearRect(0, 0, doc.w, doc.hh); g.drawImage(out, 0, 0); g.restore(); out = c; } l.canvas = out; render(); }, 30);
  const rows = a.params.map(([name, min, max, def], i) => {
    const out = h('span', {}, String(def)); const r = h('input', { type: 'range', min, max, value: def });
    r.addEventListener('input', () => { vals[i] = +r.value; out.textContent = r.value; preview(); });
    return h('div', { class: 'adj-row' }, h('span', {}, name), r, out);
  });
  preview();
  const ok = await modal({ title: a.name, icon: 'sliders-horizontal', body: h('div', { class: 'adj-body' }, rows, h('div', { style: { fontSize: '12px' } }, `Se aplica a la capa «${l.name}»${sel ? ' dentro de la selección' : ''}. La vista previa es en directo.`)),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  setTimeout(() => { if (ok) { l.canvas = base; applyToLayer((src) => a.fn(src, vals), a.name); } else { l.canvas = base; render(); } }, 50);
}

/* ============================================================ Imagen */
function transformAll(label, nw, nh, drawFn) {
  doc.layers = doc.layers.map((l) => { const c = makeCanvas(nw, nh); drawFn(c.getContext('2d'), l.canvas); return { ...l, canvas: c }; });
  doc.w = nw; doc.hh = nh; sel = null; layoutCanvas(); renderAll(); commit(label);
}
const rotate = (deg) => transformAll(deg === 180 ? 'Rotar 180°' : `Rotar 90° ${deg > 0 ? 'derecha' : 'izquierda'}`, deg === 180 ? doc.w : doc.hh, deg === 180 ? doc.hh : doc.w, (g, src) => {
  g.translate(g.canvas.width / 2, g.canvas.height / 2); g.rotate((deg * Math.PI) / 180); g.drawImage(src, -src.width / 2, -src.height / 2);
});
const flip = (hor, onlyLayer) => {
  if (onlyLayer) { const l = layer(); const c = makeCanvas(doc.w, doc.hh); const g = c.getContext('2d'); g.translate(hor ? doc.w : 0, hor ? 0 : doc.hh); g.scale(hor ? -1 : 1, hor ? 1 : -1); g.drawImage(l.canvas, 0, 0); l.canvas = c; render(); commit('Voltear capa'); renderLayers(); return; }
  transformAll(hor ? 'Voltear horizontal' : 'Voltear vertical', doc.w, doc.hh, (g, src) => { g.translate(hor ? doc.w : 0, hor ? 0 : doc.hh); g.scale(hor ? -1 : 1, hor ? 1 : -1); g.drawImage(src, 0, 0); });
};
async function sizeDialog(canvasMode) {
  const w = h('input', { class: 'input', type: 'number', value: doc.w, min: 1, max: 12000 });
  const hh = h('input', { class: 'input', type: 'number', value: doc.hh, min: 1, max: 12000 });
  const lock = h('input', { type: 'checkbox', checked: !canvasMode });
  const ratio = doc.w / doc.hh;
  w.addEventListener('input', () => { if (lock.checked) hh.value = Math.round(w.value / ratio); });
  hh.addEventListener('input', () => { if (lock.checked) w.value = Math.round(hh.value * ratio); });
  const ok = await modal({ title: canvasMode ? 'Tamaño del lienzo' : 'Tamaño de imagen', icon: canvasMode ? 'frame' : 'scaling', body: h('div', { style: { display: 'grid', gap: '10px' } },
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } }, h('label', { class: 'field' }, h('label', {}, 'Ancho (px)'), w), h('label', { class: 'field' }, h('label', {}, 'Alto (px)'), hh)),
    h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, lock, 'Mantener proporciones'),
    h('div', { style: { fontSize: '12px' } }, canvasMode ? 'El contenido se mantiene centrado; el espacio nuevo queda transparente.' : 'Se remuestrean todas las capas con alta calidad.')),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  const nw = Math.max(1, Math.min(12000, Math.round(+w.value))); const nh = Math.max(1, Math.min(12000, Math.round(+hh.value)));
  if (!ok || (nw === doc.w && nh === doc.hh)) return;
  if (canvasMode) transformAll('Tamaño del lienzo', nw, nh, (g, src) => g.drawImage(src, Math.round((nw - doc.w) / 2), Math.round((nh - doc.hh) / 2)));
  else transformAll('Tamaño de imagen', nw, nh, (g, src) => { g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, nw, nh); });
  fitZoom();
}

/* ============================================================ Archivos */
const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'];
async function bytesToBitmap(data, name) {
  const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp' }[extOf(name)] || 'image/png';
  return createImageBitmap(new Blob([data], { type }));
}
async function openFile(f, asLayer = false) {
  if (!f) return;
  const ext = extOf(f.name);
  try {
    if (ext === 'aph') {
      if (!(await confirmDiscard())) return;
      const j = JSON.parse(decodeText(f.data));
      if (j.format !== 'astro-photo') throw new Error('No es un proyecto de AstroPhoto');
      const layers = [];
      for (const l of j.layers) {
        const bmp = await createImageBitmap(await (await fetch(l.data)).blob());
        const c = makeCanvas(j.w, j.h); c.getContext('2d').drawImage(bmp, 0, 0);
        layers.push({ id: uid(), name: l.name, canvas: c, visible: l.visible, opacity: l.opacity, blend: l.blend, locked: !!l.locked });
      }
      doc = { w: j.w, hh: j.h, layers, active: layers[layers.length - 1].id }; sel = null;
      meta = { name: fileBase(f.name), path: f.path }; tb.setName(meta.name);
      history = []; hIndex = -1; commit('Abrir proyecto'); layoutCanvas(); fitZoom(); renderAll(); setDirty(false);
    } else if (IMG_EXT.includes(ext)) {
      const bmp = await bytesToBitmap(f.data, f.name);
      if (asLayer && doc) {
        const c = makeCanvas(doc.w, doc.hh); const k = Math.min(1, doc.w / bmp.width, doc.hh / bmp.height);
        c.getContext('2d').drawImage(bmp, (doc.w - bmp.width * k) / 2, (doc.hh - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
        insertLayer({ id: uid(), name: fileBase(f.name), canvas: c, visible: true, opacity: 1, blend: 'source-over', locked: false });
        commit('Colocar imagen');
      } else {
        if (!(await confirmDiscard())) return;
        newDoc(bmp.width, bmp.height, null, fileBase(f.name));
        doc.layers[0].canvas.getContext('2d').drawImage(bmp, 0, 0);
        doc.layers[0].name = fileBase(f.name);
        history = []; hIndex = -1; commit('Abrir imagen'); renderAll(); setDirty(false);
        meta.path = null;
      }
    } else throw new Error(_t('Formato no compatible: {0}', '.' + ext));
    toast(`Abierto «${f.name}»`, 'ok', 'image');
  } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); }
}
async function openDialog(asLayer = false) {
  const f = await astro.file.open({ filters: [{ name: 'Imágenes y proyectos', extensions: [...IMG_EXT, 'aph'] }] });
  openFile(f, asLayer);
}
async function saveProject(as = false) {
  const data = JSON.stringify({ format: 'astro-photo', version: 1, w: doc.w, h: doc.hh, layers: doc.layers.map((l) => ({ name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, locked: l.locked, data: l.canvas.toDataURL('image/png') })) });
  const r = await astro.file.save({ path: as ? null : meta.path, defaultName: meta.name + '.aph', filters: [{ name: 'Proyecto de AstroPhoto', extensions: ['aph'] }], data });
  if (r) { meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false); toast('Proyecto guardado con todas sus capas', 'ok', 'save'); }
}
async function exportDialog() {
  const fmt = h('select', { class: 'select' }, [['png', 'PNG · sin pérdida, con transparencia'], ['jpeg', 'JPG · fotos, menor tamaño'], ['webp', 'WebP · web moderna']].map(([v, l]) => h('option', { value: v }, l)));
  const q = h('input', { type: 'range', min: 40, max: 100, value: 92, style: { accentColor: 'var(--accent)' } });
  const ql = h('span', {}, '92');
  q.addEventListener('input', () => { ql.textContent = q.value; });
  const scale = h('select', { class: 'select' }, [['1', '100 %'], ['0.5', '50 %'], ['2', '200 %']].map(([v, l]) => h('option', { value: v }, l)));
  const ok = await modal({ title: 'Exportar imagen', icon: 'image-down', body: h('div', { style: { display: 'grid', gap: '12px' } },
    h('label', { class: 'field' }, h('label', {}, 'Formato'), fmt), h('label', { class: 'field' }, h('label', {}, 'Escala'), scale),
    h('label', { class: 'field' }, h('label', {}, 'Calidad (JPG/WebP)'), h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, q, ql))),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Exportar', primary: true, value: true }] });
  if (!ok) return;
  const k = +scale.value;
  const c = makeCanvas(Math.round(doc.w * k), Math.round(doc.hh * k)); const g = c.getContext('2d');
  if (fmt.value === 'jpeg') { g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height); }
  const flat = makeCanvas(doc.w, doc.hh); composite(flat.getContext('2d'), { withStroke: false });
  g.imageSmoothingQuality = 'high'; g.drawImage(flat, 0, 0, c.width, c.height);
  const blob = await new Promise((res) => c.toBlob(res, 'image/' + fmt.value, +q.value / 100));
  const ext = fmt.value === 'jpeg' ? 'jpg' : fmt.value;
  const r = await astro.file.save({ defaultName: `${meta.name}.${ext}`, filters: [{ name: ext.toUpperCase(), extensions: [ext] }], data: new Uint8Array(await blob.arrayBuffer()), mime: blob.type, recent: false });
  if (r) toast(`Imagen exportada (${Math.round(blob.size / 1024)} KB)`, 'ok', 'image-down');
}
async function newDialog() {
  if (!(await confirmDiscard())) return;
  let pick = PRESETS[0];
  const w = h('input', { class: 'input', type: 'number', value: pick[1] }); const hh = h('input', { class: 'input', type: 'number', value: pick[2] });
  const bgSel = h('select', { class: 'select' }, [['#ffffff', 'Blanco'], ['#000000', 'Negro'], ['', 'Transparente'], ['fg', 'Color principal']].map(([v, l]) => h('option', { value: v }, l)));
  const presets = h('div', { class: 'newdoc-presets' }, PRESETS.map((p) => { const b = h('button', { class: p === pick ? 'on' : '', onclick: () => { pick = p; w.value = p[1]; hh.value = p[2]; presets.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); } }, p[0], h('small', {}, `${p[1]} × ${p[2]}`)); return b; }));
  const ok = await modal({ title: 'Nuevo documento', icon: 'file-plus', wide: true, body: h('div', { style: { display: 'grid', gap: '12px' } }, presets,
    h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' } }, h('label', { class: 'field' }, h('label', {}, 'Ancho'), w), h('label', { class: 'field' }, h('label', {}, 'Alto'), hh), h('label', { class: 'field' }, h('label', {}, 'Fondo'), bgSel))),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Crear', primary: true, value: true }] });
  if (!ok) return;
  newDoc(Math.max(1, Math.min(12000, +w.value)), Math.max(1, Math.min(12000, +hh.value)), bgSel.value === 'fg' ? fg : bgSel.value || null);
}
async function confirmDiscard() { return !dirty || confirmDialog('Cambios sin guardar', `«${meta.name}» tiene cambios sin guardar. ¿Descartarlos?`, 'Descartar', true); }
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); document.title = `${d ? '● ' : ''}${meta.name} — AstroPhoto`; }

/* ============================================================ Menús */
const MENUS = {
  Archivo: () => [
    { label: 'Nuevo…', icon: 'file-plus', kbd: 'Ctrl+N', onClick: newDialog }, { label: 'Abrir…', icon: 'folder-open', kbd: 'Ctrl+O', onClick: () => openDialog(false) },
    { label: 'Colocar imagen como capa…', icon: 'image-plus', kbd: 'Ctrl+Shift+O', onClick: () => openDialog(true) }, '-',
    { label: 'Guardar proyecto (.aph)', icon: 'save', kbd: 'Ctrl+S', onClick: () => saveProject() }, { label: 'Guardar como…', icon: 'save-all', kbd: 'Ctrl+Shift+S', onClick: () => saveProject(true) },
    { label: 'Exportar imagen…', icon: 'image-down', kbd: 'Ctrl+Shift+E', onClick: exportDialog }, '-', { label: 'Acerca de AstroPhoto', icon: 'info', onClick: () => aboutDialog('photo') }],
  Edición: () => [
    { label: 'Deshacer', icon: 'undo-2', kbd: 'Ctrl+Z', onClick: undo }, { label: 'Rehacer', icon: 'redo-2', kbd: 'Ctrl+Y', onClick: redo }, '-',
    { label: 'Copiar', icon: 'copy', kbd: 'Ctrl+C', onClick: copyImage }, { label: 'Pegar como capa', icon: 'clipboard-paste', kbd: 'Ctrl+V', onClick: pasteImage },
    { label: 'Rellenar con color principal', icon: 'paint-bucket', kbd: 'Alt+Supr', onClick: () => fillSelection(fg) }, { label: 'Rellenar con color de fondo', icon: 'paint-bucket', onClick: () => fillSelection(bg) },
    { label: 'Borrar', icon: 'eraser', kbd: 'Supr', onClick: () => (sel ? clearSelection() : (() => { const l = editable(); l.canvas.getContext('2d').clearRect(0, 0, doc.w, doc.hh); render(); commit('Borrar capa'); })()) }],
  Imagen: () => [
    { label: 'Tamaño de imagen…', icon: 'scaling', kbd: 'Ctrl+Alt+I', onClick: () => sizeDialog(false) }, { label: 'Tamaño del lienzo…', icon: 'frame', kbd: 'Ctrl+Alt+C', onClick: () => sizeDialog(true) }, '-',
    { label: 'Rotar 90° a la derecha', icon: 'rotate-cw', onClick: () => rotate(90) }, { label: 'Rotar 90° a la izquierda', icon: 'rotate-ccw', onClick: () => rotate(-90) }, { label: 'Rotar 180°', icon: 'refresh-cw', onClick: () => rotate(180) },
    { label: 'Voltear horizontal', icon: 'flip-horizontal-2', onClick: () => flip(true) }, { label: 'Voltear vertical', icon: 'flip-vertical-2', onClick: () => flip(false) }, '-',
    { label: 'Recortar a la selección', icon: 'crop', onClick: cropToSelection }, { label: 'Acoplar imagen', icon: 'layers-2', onClick: flatten }],
  Ajustes: () => [...['brightness', 'huesat', 'exposure', 'levels', 'vibrance'].map((k) => ({ label: ADJUST[k].name + '…', icon: 'sliders-horizontal', onClick: () => adjustDialog(k) })), '-',
    ...['grayscale', 'sepia', 'invert', 'autocontrast'].map((k) => ({ label: QUICK[k][0], icon: 'wand-sparkles', onClick: () => applyToLayer(QUICK[k][1], QUICK[k][0]) }))],
  Filtro: () => [...['blur', 'sharpen', 'pixelate', 'noise', 'vignette', 'threshold', 'posterize'].map((k) => ({ label: ADJUST[k].name + '…', icon: 'sparkles', onClick: () => adjustDialog(k) })), '-',
    ...['emboss', 'edges'].map((k) => ({ label: QUICK[k][0], icon: 'sparkles', onClick: () => applyToLayer(QUICK[k][1], QUICK[k][0]) }))],
  Capa: () => [
    { label: 'Transformar capa…', icon: 'scaling', kbd: 'Ctrl+T', onClick: transformDialog },
    { label: 'Sombra paralela…', icon: 'sparkles', onClick: () => layerEffect('shadow') },
    { label: 'Contorno…', icon: 'square-dashed', onClick: () => layerEffect('stroke') }, '-',
    { label: 'Nueva capa', icon: 'square-plus', kbd: 'Ctrl+Shift+N', onClick: () => addLayer() }, { label: 'Duplicar capa', icon: 'copy', onClick: duplicateLayer }, { label: 'Capa vía copiar', icon: 'copy-plus', kbd: 'Ctrl+J', onClick: layerViaCopy },
    { label: 'Eliminar capa', icon: 'trash-2', onClick: deleteLayer }, '-', { label: 'Combinar hacia abajo', icon: 'merge', kbd: 'Ctrl+E', onClick: mergeDown }, { label: 'Acoplar imagen', icon: 'layers-2', onClick: flatten }, '-',
    { label: 'Voltear capa horizontal', icon: 'flip-horizontal-2', onClick: () => flip(true, true) }, { label: 'Voltear capa vertical', icon: 'flip-vertical-2', onClick: () => flip(false, true) }],
  Selección: () => [{ label: 'Todo', icon: 'square-dashed', kbd: 'Ctrl+A', onClick: selectAll }, { label: 'Deseleccionar', icon: 'square-x', kbd: 'Ctrl+D', onClick: deselect },
    { label: 'Invertir', icon: 'flip-vertical-2', kbd: 'Ctrl+Shift+I', onClick: invertSel }],
  Vista: () => [{ label: 'Acercar', icon: 'zoom-in', kbd: 'Ctrl++', onClick: () => setZoom(zoom * 1.25) }, { label: 'Alejar', icon: 'zoom-out', kbd: 'Ctrl+-', onClick: () => setZoom(zoom / 1.25) },
    { label: 'Ajustar a la ventana', icon: 'scan', kbd: 'Ctrl+0', onClick: fitZoom }, { label: 'Píxeles reales (100 %)', icon: 'maximize', kbd: 'Ctrl+1', onClick: () => setZoom(1) }, '-',
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', onClick: cycleTheme }],
};
// El menú «Ajustes» es de ajustes de imagen (brillo, tono…): en inglés es «Adjustments», no «Settings».
const menuLabel = (name) => (name === 'Ajustes' ? _tc('Ajustes', 'imagen') : _t(name));
function renderMenubar() {
  menubar.replaceChildren(...Object.entries(MENUS).map(([name, items]) => {
    const b = h('button', { class: 'mb', onclick: () => { b.classList.add('open'); const pop = menuPopover(b, items()); const obs = new MutationObserver(() => { if (!pop.isConnected) { b.classList.remove('open'); obs.disconnect(); } }); obs.observe(document.body, { childList: true }); } }, menuLabel(name));
    return b;
  }));
}
async function copyImage() {
  const c = makeCanvas(doc.w, doc.hh); const g = c.getContext('2d');
  if (sel) clipSel(g);
  g.drawImage(layer().canvas, 0, 0);
  try { const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Copiado al portapapeles', 'ok', 'copy'); } catch { toast('No se pudo copiar', 'error'); }
}
async function pasteImage(blobArg) {
  try {
    let blob = blobArg;
    if (!blob) { const items = await navigator.clipboard.read(); for (const it of items) { const tpe = it.types.find((x) => x.startsWith('image/')); if (tpe) { blob = await it.getType(tpe); break; } } }
    if (!blob) { toast('No hay ninguna imagen en el portapapeles', 'info'); return; }
    const bmp = await createImageBitmap(blob);
    const c = makeCanvas(doc.w, doc.hh); c.getContext('2d').drawImage(bmp, Math.round((doc.w - bmp.width) / 2), Math.round((doc.hh - bmp.height) / 2));
    insertLayer({ id: uid(), name: _t('Imagen pegada'), canvas: c, visible: true, opacity: 1, blend: 'source-over', locked: false }); commit('Pegar');
  } catch { toast('No se pudo pegar la imagen', 'error'); }
}
document.addEventListener('paste', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const it = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
  if (it) { e.preventDefault(); pasteImage(it.getAsFile()); }
});

/* ============================================================ Atajos */
function openPalette() {
  const cmds = [];
  for (const [menu, items] of Object.entries(MENUS)) for (const it of items()) if (it !== '-') cmds.push({ label: `${menuLabel(menu)} › ${_t(it.label)}`, icon: it.icon, kbd: it.kbd, run: it.onClick });
  for (const t of TOOLS) if (t !== '-') cmds.push({ label: 'Herramienta: ' + t[2], icon: t[1], kbd: t[3], run: () => setTool(t[0]) });
  commandPalette(cmds);
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-backdrop')) return;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (e.key === ' ' && !spaceDown) { spaceDown = true; overlay.style.cursor = 'grab'; e.preventDefault(); return; }
  if (mod) {
    const map = {
      z: () => (e.shiftKey ? redo() : undo()), y: redo, s: () => saveProject(e.shiftKey), o: () => openDialog(e.shiftKey), n: () => (e.shiftKey ? addLayer() : newDialog()),
      t: transformDialog, a: selectAll, d: deselect, i: () => (e.shiftKey ? invertSel() : e.altKey ? sizeDialog(false) : null), j: () => (sel ? layerViaCopy() : duplicateLayer()), e: () => (e.shiftKey ? exportDialog() : mergeDown()),
      c: () => (e.altKey ? sizeDialog(true) : copyImage()), k: openPalette, p: () => e.shiftKey && openPalette(),
      '=': () => setZoom(zoom * 1.25), '+': () => setZoom(zoom * 1.25), '-': () => setZoom(zoom / 1.25), '0': fitZoom, '1': () => setZoom(1),
    };
    if (map[k]) { e.preventDefault(); map[k](); }
    return;
  }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (e.altKey) fillSelection(fg); else if (sel) clearSelection(); return; }
  if (e.key === 'Enter' && tool === 'crop') { applyCrop(); return; }
  if (e.key === 'Escape') { if (cropRect) { cropRect = null; drawOverlay(); } else deselect(); return; }
  if (e.key === '[') { const o = opts[tool]; if (o?.size) { o.size = Math.max(1, Math.round(o.size * 0.85)); renderOptbar(); } return; }
  if (e.key === ']') { const o = opts[tool]; if (o?.size) { o.size = Math.min(500, Math.round(o.size * 1.18) + 1); renderOptbar(); } return; }
  if (k === 'x') { [fg, bg] = [bg, fg]; renderTools(); return; }
  const t = TOOLS.find((x) => x !== '-' && x[3].toLowerCase() === k);
  if (t) setTool(t[0]);
});
document.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; updateCursorStyle(); } });
window.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0]; if (!f) return;
  e.preventDefault();
  openFile({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) }, extOf(f.name) !== 'aph' && !!doc);
});

/* ============================================================ Arranque */
renderMenubar(); renderTools(); renderOptbar(); updateCursorStyle();
newDoc(1600, 1000, '#ffffff');
// Lienzo en blanco (el de bienvenida solo aparece en el modo de demostración)
if (await astro.store.get('demo-content')) {
  const l = doc.layers[0]; const g = l.canvas.getContext('2d');
  const gr = g.createLinearGradient(0, 0, doc.w, doc.hh); gr.addColorStop(0, '#1b1446'); gr.addColorStop(0.55, '#5b21b6'); gr.addColorStop(1, '#f43f5e');
  g.fillStyle = gr; g.fillRect(0, 0, doc.w, doc.hh);
  g.fillStyle = 'rgba(255,255,255,.9)'; g.font = "800 92px 'Montserrat Variable', sans-serif"; g.textAlign = 'center'; g.fillText('AstroPhoto', doc.w / 2, doc.hh / 2);
  history = []; hIndex = -1; commit('Nuevo documento'); render(); setDirty(false);
}
astro.onOpenFile(async (p) => { try { openFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { openFile(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
window.addEventListener('resize', debounce(() => drawOverlay(), 100));
void closePopover;
globalThis.__astroTest = { doc: () => doc, setTool, adjustDialog, applyToLayer, QUICK, addLayer, floodFill, selectAll, composite };
