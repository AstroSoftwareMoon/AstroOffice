import { t as _t } from '../../shared/i18n.js';
import './board.css';
import { PDFDocument } from 'pdf-lib';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, popover, closePopover, menuPopover, contextMenu,
  commandPalette, aboutDialog, debounce, extOf, fileBase, modKey, askText, PALETTE, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { TEMPLATES } from './templates.js';

/* ============================================================ Utilidades */
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const SVGNS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const k of kids.flat()) if (k != null) el.append(k);
  return el;
};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FONT = "'Inter Variable', 'Segoe UI', Arial, sans-serif";
const NOTE_COLORS = ['#fef08a', '#fbcfe8', '#bfdbfe', '#bbf7d0', '#fed7aa', '#ddd6fe', '#e5e7eb', '#ffffff'];
const INK_COLORS = ['#111827', '#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#0891b2', '#ffffff'];
const SHAPE_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];

/* ============================================================ Estado */
let items = [];
let view = { x: 0, y: 0, z: 1 };
let meta = { name: _t('Sin título'), path: null };
let tool = 'select';
let sel = new Set();
let history = []; let hIndex = -1;
let dirty = false;
let clipboard = null;
const style = {
  note: { color: '#fef08a' }, shape: { color: '#6366f1', solid: false }, text: { color: '#111827', size: 24, bold: false },
  pen: { color: '#111827', width: 3 }, line: { color: '#475569', width: 2.5, curve: true, arrowEnd: true, arrowStart: false, dash: false },
};
let lookup = null; // permite resolver conectores de listas que aún no están en la pizarra
const byId = (id) => lookup?.get(id) || items.find((i) => i.id === id);
function withLookup(list, fn) { const prev = lookup; lookup = new Map(list.map((i) => [i.id, i])); try { return fn(); } finally { lookup = prev; } }

function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); }
function commit() {
  history = history.slice(0, hIndex + 1);
  history.push(JSON.stringify(items));
  if (history.length > 100) history.shift();
  hIndex = history.length - 1;
  setDirty(true);
}
function restore(i) { hIndex = i; items = JSON.parse(history[i]); sel = new Set([...sel].filter((id) => byId(id))); render(); setDirty(true); }
const undo = () => { if (hIndex > 0) restore(hIndex - 1); };
const redo = () => { if (hIndex < history.length - 1) restore(hIndex + 1); };

/* ============================================================ Interfaz */
await initTheme('board');
const tb = Titlebar({
  appId: 'board', docName: _t('Sin título'), onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'folder-open', title: `Abrir (${modKey()}+O)`, onClick: () => openDialog() },
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'layout-template', title: 'Plantillas', onClick: () => templatesDialog() },
    { icon: 'share', title: 'Exportar', onClick: (e) => exportMenu(e.currentTarget) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('board') },
  ],
});
const frames = h('div', { class: 'layer frames', 'data-i18n-skip': '' }); // contenido del usuario
const itemsL = h('div', { class: 'layer items', 'data-i18n-skip': '' });
const svg = s('svg', { class: 'layer lines', 'data-i18n-skip': '' });
const overlay = h('div', { class: 'layer overlay' });
const world = h('div', { class: 'world' }, frames, itemsL, svg, overlay);
const marquee = h('div', { class: 'marquee', hidden: true });
const hint = h('div', { class: 'empty-hint' },
  h('div', { class: 'eh-ico' }, icon('sticky-note')),
  h('b', {}, 'Tu pizarra está vacía'),
  h('span', {}, 'Doble clic para crear una nota, elige una herramienta abajo o empieza con una plantilla.'),
  h('button', { class: 'btn outline', onclick: () => templatesDialog() }, icon('layout-template'), 'Ver plantillas'));
const stage = h('div', { class: 'stage', tabindex: '-1' }, world, marquee, hint);
const TOOLS = [
  ['select', 'mouse-pointer-2', 'Seleccionar', 'V'], ['hand', 'hand', 'Mover lienzo', 'H'], '-',
  ['note', 'sticky-note', 'Nota adhesiva', 'N'], ['rect', 'square', 'Rectángulo', 'R'], ['ellipse', 'circle', 'Elipse', 'O'], ['diamond', 'diamond', 'Rombo', 'D'],
  ['text', 'type', 'Texto', 'T'], ['line', 'spline', 'Conector / flecha', 'L'], ['pen', 'pencil', 'Lápiz', 'P'], ['eraser', 'eraser', 'Borrador', 'E'], '-',
  ['frame', 'frame', 'Sección', 'F'], ['image', 'image-plus', 'Imagen', 'I'],
];
const toolBtns = {};
const dock = h('div', { class: 'dock' }, TOOLS.map((t) => t === '-' ? h('div', { class: 'dsep' }) :
  (toolBtns[t[0]] = h('button', { class: 'dbtn', title: `${t[2]} (${t[3]})`, onclick: () => setTool(t[0]) }, icon(t[1]), h('span', { class: 'k' }, t[3])))));
const zoomLbl = h('button', { class: 'zl', title: 'Restablecer zoom', onclick: () => zoomTo(1) });
const zoomBox = h('div', { class: 'zoombox' },
  h('button', { title: 'Alejar', onclick: () => zoomTo(view.z / 1.25) }, icon('minus')), zoomLbl,
  h('button', { title: 'Acercar', onclick: () => zoomTo(view.z * 1.25) }, icon('plus')),
  h('button', { title: 'Ver todo (Mayús+1)', onclick: () => fitAll() }, icon('scan')));
const propbar = h('div', { class: 'propbar', hidden: true });
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'board-wrap' }, stage, dock, zoomBox, propbar));

/* ============================================================ Vista */
const toWorld = (cx, cy) => { const r = stage.getBoundingClientRect(); return [(cx - r.left - view.x) / view.z, (cy - r.top - view.y) / view.z]; };
function applyView() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  const g = 26 * view.z;
  stage.style.backgroundSize = `${g}px ${g}px`;
  stage.style.backgroundPosition = `${view.x}px ${view.y}px`;
  zoomLbl.textContent = Math.round(view.z * 100) + ' %';
  stage.style.setProperty('--z', view.z);
  positionPropbar();
}
function zoomTo(z, cx, cy) {
  const r = stage.getBoundingClientRect();
  cx ??= r.left + r.width / 2; cy ??= r.top + r.height / 2;
  const [wx, wy] = toWorld(cx, cy);
  view.z = clamp(z, 0.1, 4);
  view.x = cx - r.left - wx * view.z; view.y = cy - r.top - wy * view.z;
  applyView();
}
function bounds(list = items) {
  if (!list.length) return null;
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const it of list) { const b = bbox(it); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
function fitAll(list = items) {
  const b = bounds(list); const r = stage.getBoundingClientRect();
  if (!b) { view = { x: r.width / 2, y: r.height / 2, z: 1 }; applyView(); return; }
  const z = clamp(Math.min((r.width - 160) / Math.max(b.w, 1), (r.height - 200) / Math.max(b.h, 1)), 0.1, 1.5);
  view.z = z; view.x = r.width / 2 - (b.x + b.w / 2) * z; view.y = r.height / 2 - (b.y + b.h / 2) * z - 20;
  applyView();
}
function viewCenter() { const r = stage.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2); }

/* ============================================================ Geometría */
function bbox(it) {
  if (it.type === 'ink') { const xs = it.pts.map((p) => p[0]); const ys = it.pts.map((p) => p[1]); const pad = it.width / 2; return { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 }; }
  if (it.type === 'line') { const [a, b] = lineEnds(it); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; }
  return { x: it.x, y: it.y, w: it.w, h: it.h };
}
const center = (it) => { const b = bbox(it); return [b.x + b.w / 2, b.y + b.h / 2]; };
// Punto del borde de un elemento en dirección a (tx, ty)
function edgePoint(it, tx, ty) {
  const [cx, cy] = center(it); const dx = tx - cx; const dy = ty - cy;
  if (!dx && !dy) return [cx, cy];
  const hw = it.w / 2 + 3; const hh = it.h / 2 + 3;
  if (it.kind === 'ellipse') { const t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh)); return [cx + dx * t, cy + dy * t]; }
  if (it.kind === 'diamond') { const t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh); return [cx + dx * t, cy + dy * t]; }
  const t = Math.min(hw / Math.abs(dx || 1e-9), hh / Math.abs(dy || 1e-9));
  return [cx + dx * t, cy + dy * t];
}
function lineEnds(l) {
  const A = l.a.id && byId(l.a.id); const B = l.b.id && byId(l.b.id);
  const pa = A ? center(A) : [l.a.x, l.a.y]; const pb = B ? center(B) : [l.b.x, l.b.y];
  return [A ? edgePoint(A, ...pb) : pa, B ? edgePoint(B, ...pa) : pb];
}
function linePath(l) {
  const [a, b] = lineEnds(l);
  if (!l.curve) return { d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`, a, b, ta: [b[0] - a[0], b[1] - a[1]], tb: [b[0] - a[0], b[1] - a[1]], mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
  const dx = b[0] - a[0]; const dy = b[1] - a[1];
  const horiz = Math.abs(dx) >= Math.abs(dy); const k = (horiz ? Math.abs(dx) : Math.abs(dy)) * 0.45;
  const c1 = horiz ? [a[0] + Math.sign(dx) * k, a[1]] : [a[0], a[1] + Math.sign(dy) * k];
  const c2 = horiz ? [b[0] - Math.sign(dx) * k, b[1]] : [b[0], b[1] - Math.sign(dy) * k];
  const mid = [0.125 * a[0] + 0.375 * c1[0] + 0.375 * c2[0] + 0.125 * b[0], 0.125 * a[1] + 0.375 * c1[1] + 0.375 * c2[1] + 0.125 * b[1]];
  return { d: `M${a[0]} ${a[1]}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${b[0]} ${b[1]}`, a, b, ta: [c1[0] - a[0], c1[1] - a[1]], tb: [b[0] - c2[0], b[1] - c2[1]], mid };
}
function arrowHead(p, dir, w) {
  const ang = Math.atan2(dir[1], dir[0]); const L = 9 + w * 2.2;
  const p1 = [p[0] - L * Math.cos(ang - 0.42), p[1] - L * Math.sin(ang - 0.42)]; const p2 = [p[0] - L * Math.cos(ang + 0.42), p[1] - L * Math.sin(ang + 0.42)];
  return `M${p1[0]} ${p1[1]}L${p[0]} ${p[1]}L${p2[0]} ${p2[1]}Z`;
}
const inkPath = (pts) => {
  if (pts.length < 3) return pts.length ? `M${pts[0][0]} ${pts[0][1]}` + pts.slice(1).map((p) => `L${p[0]} ${p[1]}`).join('') + (pts.length === 1 ? 'l0.01 0' : '') : '';
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2; const my = (pts[i][1] + pts[i + 1][1]) / 2; d += `Q${pts[i][0]} ${pts[i][1]} ${mx} ${my}`; }
  const l = pts[pts.length - 1]; return d + `L${l[0]} ${l[1]}`;
};
function shapeSvg(kind, w, hh, sw) {
  const i = sw / 2;
  if (kind === 'ellipse') return ['ellipse', { cx: w / 2, cy: hh / 2, rx: Math.max(1, w / 2 - i), ry: Math.max(1, hh / 2 - i) }];
  if (kind === 'diamond') return ['path', { d: `M${w / 2} ${i}L${w - i} ${hh / 2}L${w / 2} ${hh - i}L${i} ${hh / 2}Z` }];
  return ['rect', { x: i, y: i, width: Math.max(1, w - sw), height: Math.max(1, hh - sw), rx: Math.min(14, w / 6, hh / 6) }];
}

/* ============================================================ Render */
const els = new Map();
let editing = null;
function render() {
  const live = new Set();
  for (const it of items) {
    if (it.type === 'ink' || it.type === 'line') continue;
    live.add(it.id);
    let el = els.get(it.id);
    if (!el) { el = makeEl(it); els.set(it.id, el); }
    const parent = it.type === 'frame' ? frames : itemsL;
    if (el.parentNode !== parent) parent.append(el);
    updateEl(it, el);
  }
  for (const [id, el] of els) if (!live.has(id)) { el.remove(); els.delete(id); }
  // orden de apilado
  for (const it of items) { const el = els.get(it.id); if (el) el.parentNode.append(el); }
  renderSvg();
  renderOverlay();
  hint.hidden = items.length > 0;
}
function makeEl(it) {
  const el = h('div', { class: 'it ' + it.type, dataset: { id: it.id } });
  if (it.type === 'image') el.append(h('img', { draggable: false }));
  else if (it.type === 'frame') el.append(h('div', { class: 'ftitle' }));
  else { if (it.type === 'shape') el.append(s('svg', { class: 'shp' })); el.append(h('div', { class: 'txt' })); }
  return el;
}
function updateEl(it, el) {
  Object.assign(el.style, { left: it.x + 'px', top: it.y + 'px', width: it.w + 'px', height: it.type === 'text' ? 'auto' : it.h + 'px' });
  el.classList.toggle('sel', sel.has(it.id));
  const txt = el.querySelector('.txt');
  if (txt && editing !== it.id) txt.textContent = it.text || '';
  if (it.type === 'note') { el.style.background = it.color; txt.style.fontSize = (it.size || 18) + 'px'; }
  else if (it.type === 'shape') {
    const sw = 2.5; const [tag, attrs] = shapeSvg(it.kind, it.w, it.h, sw);
    const sv = el.querySelector('.shp'); sv.setAttribute('viewBox', `0 0 ${it.w} ${it.h}`);
    sv.replaceChildren(s(tag, { ...attrs, fill: it.color, 'fill-opacity': it.solid ? 1 : 0.14, stroke: it.color, 'stroke-width': sw }));
    txt.style.color = it.solid ? '#fff' : 'var(--shape-text)'; txt.style.fontSize = (it.size || 18) + 'px';
  } else if (it.type === 'text') {
    Object.assign(txt.style, { color: it.color, fontSize: it.size + 'px', fontWeight: it.bold ? 700 : 500 });
    if (editing !== it.id) requestAnimationFrame(() => { const hh = el.offsetHeight; if (hh && Math.abs(hh - it.h) > 1) it.h = hh; });
  } else if (it.type === 'image') { const img = el.firstChild; if (img.src !== it.src) img.src = it.src; }
  else if (it.type === 'frame') { el.style.setProperty('--fc', it.color); el.firstChild.textContent = it.title || 'Sección'; }
}
function renderSvg() {
  const g = [];
  for (const it of items) {
    if (it.type === 'ink') {
      const d = inkPath(it.pts);
      g.push(s('g', { 'data-id': it.id, class: 'svit' + (sel.has(it.id) ? ' sel' : '') },
        s('path', { class: 'hitp', d, 'stroke-width': Math.max(12, it.width + 10) }),
        s('path', { d, stroke: it.color, 'stroke-width': it.width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })));
    } else if (it.type === 'line') {
      const p = linePath(it);
      const kids = [s('path', { class: 'hitp', d: p.d, 'stroke-width': Math.max(14, it.width + 12) }),
        s('path', { d: p.d, stroke: it.color, 'stroke-width': it.width, fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': it.dash ? `${it.width * 3} ${it.width * 2.5}` : null })];
      if (it.arrowEnd) kids.push(s('path', { d: arrowHead(p.b, p.tb, it.width), fill: it.color, stroke: it.color, 'stroke-width': 1, 'stroke-linejoin': 'round' }));
      if (it.arrowStart) kids.push(s('path', { d: arrowHead(p.a, [-p.ta[0], -p.ta[1]], it.width), fill: it.color, stroke: it.color, 'stroke-width': 1, 'stroke-linejoin': 'round' }));
      if (it.label) {
        const t = s('text', { x: p.mid[0], y: p.mid[1], 'text-anchor': 'middle', 'dominant-baseline': 'central', class: 'llabel' }, it.label);
        kids.push(s('rect', { class: 'lbg', x: p.mid[0] - textW(it.label, 14) / 2 - 6, y: p.mid[1] - 11, width: textW(it.label, 14) + 12, height: 22, rx: 6 }), t);
      }
      g.push(s('g', { 'data-id': it.id, class: 'svit line' + (sel.has(it.id) ? ' sel' : '') }, kids));
    }
  }
  svg.replaceChildren(...g);
}
const mctx = document.createElement('canvas').getContext('2d');
function textW(t, size, weight = 500) { mctx.font = `${weight} ${size}px ${FONT}`; return mctx.measureText(t).width; }
function renderOverlay() {
  overlay.replaceChildren();
  const list = [...sel].map(byId).filter(Boolean);
  if (!list.length) { propbar.hidden = true; return; }
  const k = 1 / view.z;
  if (list.length === 1 && list[0].type === 'line') {
    const [a, b] = lineEnds(list[0]);
    for (const [end, p] of [['a', a], ['b', b]]) overlay.append(h('div', { class: 'h-end', dataset: { end }, style: { left: p[0] + 'px', top: p[1] + 'px' } }));
  } else {
    const b = bounds(list);
    overlay.append(h('div', { class: 'selrect', style: { left: b.x - 5 * k + 'px', top: b.y - 5 * k + 'px', width: b.w + 10 * k + 'px', height: b.h + 10 * k + 'px' } }));
    if (list.length === 1 && list[0].type !== 'ink') {
      for (const c of ['nw', 'ne', 'sw', 'se']) {
        const x = c.includes('w') ? b.x : b.x + b.w; const y = c.includes('n') ? b.y : b.y + b.h;
        overlay.append(h('div', { class: 'h-rs c-' + c, dataset: { corner: c }, style: { left: x + 'px', top: y + 'px' } }));
      }
    }
  }
  renderPropbar(list);
}

/* ============================================================ Barra de propiedades */
function swatches(colors, cur, fn) {
  return h('div', { class: 'pb-sw' }, colors.map((c) => h('button', { class: 'sw' + (c === cur ? ' on' : ''), style: { background: c }, title: c, onclick: () => fn(c) })),
    h('button', { class: 'sw more', title: 'Más colores', onclick: (e) => { const custom = h('input', { type: 'color' }); custom.onchange = () => { closePopover(); fn(custom.value); };
      popover(e.currentTarget, h('div', {}, h('div', { class: 'swatches' }, PALETTE.map((c) => h('div', { class: 'swatch', style: { background: c }, onclick: () => { closePopover(); fn(c); } }))), h('div', { class: 'pop-row' }, h('label', { class: 'btn outline' }, 'Personalizado…', custom)))); } }, icon('palette')));
}
function pbBtn(ic, title, fn, on = false) { return h('button', { class: 'pbb' + (on ? ' on' : ''), title, onclick: fn }, icon(ic)); }
function setProp(list, patch) { for (const it of list) Object.assign(it, typeof patch === 'function' ? patch(it) : patch); render(); commit(); }
function renderPropbar(list) {
  const types = new Set(list.map((i) => i.type)); const one = list[0];
  const kids = [];
  if (types.size === 1 && types.has('note')) kids.push(swatches(NOTE_COLORS, one.color, (c) => { style.note.color = c; setProp(list, { color: c }); }));
  else if (types.size === 1 && types.has('shape')) kids.push(swatches(SHAPE_COLORS, one.color, (c) => { style.shape.color = c; setProp(list, { color: c }); }), pbBtn('paint-bucket', 'Relleno sólido', () => setProp(list, { solid: !one.solid }), one.solid));
  else if ([...types].every((t) => t === 'ink' || t === 'line' || t === 'text')) kids.push(swatches(INK_COLORS, one.color, (c) => setProp(list, { color: c })));
  else if (types.size === 1 && types.has('frame')) kids.push(swatches(SHAPE_COLORS, one.color, (c) => setProp(list, { color: c })));
  if ([...types].every((t) => ['note', 'shape', 'text'].includes(t))) {
    kids.push(h('div', { class: 'pbsep' }), pbBtn('a-arrow-down', 'Texto más pequeño', () => setProp(list, (it) => ({ size: clamp(Math.round((it.size || 18) / 1.15), 8, 160) }))),
      pbBtn('a-arrow-up', 'Texto más grande', () => setProp(list, (it) => ({ size: clamp(Math.round((it.size || 18) * 1.15), 8, 160) }))));
    if (types.has('text')) kids.push(pbBtn('bold', 'Negrita', () => setProp(list, { bold: !one.bold }), one.bold));
  }
  if (types.size === 1 && types.has('line')) {
    kids.push(h('div', { class: 'pbsep' }), pbBtn('spline', 'Curva', () => setProp(list, { curve: !one.curve }), one.curve),
      pbBtn('move-right', 'Flecha al final', () => setProp(list, { arrowEnd: !one.arrowEnd }), one.arrowEnd),
      pbBtn('move-left', 'Flecha al inicio', () => setProp(list, { arrowStart: !one.arrowStart }), one.arrowStart),
      pbBtn('ellipsis', 'Discontinua', () => setProp(list, { dash: !one.dash }), one.dash),
      pbBtn('tag', 'Etiqueta…', async () => { const t = await askText('Etiqueta del conector', 'Texto', one.label || '', 'tag'); if (t != null) setProp(list, { label: t.trim() }); }));
  }
  if ([...types].every((t) => t === 'line' || t === 'ink')) kids.push(h('div', { class: 'pbsep' }), pbBtn('minus', 'Más fino', () => setProp(list, (it) => ({ width: clamp(it.width - 1, 1, 24) }))), pbBtn('equal', 'Más grueso', () => setProp(list, (it) => ({ width: clamp(it.width + 1, 1, 24) }))));
  kids.push(h('div', { class: 'pbsep' }),
    pbBtn('bring-to-front', 'Traer al frente', () => reorder(true)), pbBtn('send-to-back', 'Enviar al fondo', () => reorder(false)),
    pbBtn('copy-plus', `Duplicar (${modKey()}+D)`, () => duplicate()), pbBtn('trash-2', 'Eliminar (Supr)', () => removeSel()));
  propbar.replaceChildren(...kids);
  propbar.hidden = false;
  positionPropbar();
}
function positionPropbar() {
  if (propbar.hidden) return;
  const list = [...sel].map(byId).filter(Boolean); if (!list.length) return;
  const b = bounds(list); const r = stage.getBoundingClientRect();
  const x = view.x + (b.x + b.w / 2) * view.z; let y = view.y + b.y * view.z - 58;
  if (y < 8) y = view.y + (b.y + b.h) * view.z + 16;
  propbar.style.left = clamp(x - propbar.offsetWidth / 2, 8, r.width - propbar.offsetWidth - 8) + 'px';
  propbar.style.top = clamp(y, 8, r.height - 60) + 'px';
}

/* ============================================================ Operaciones */
function add(it, select = true) { items.push(it); if (select) sel = new Set([it.id]); render(); return it; }
function removeSel() {
  if (!sel.size) return;
  const gone = new Set(sel);
  items = items.filter((it) => !gone.has(it.id));
  for (const l of items) if (l.type === 'line') {
    for (const e of ['a', 'b']) if (l[e].id && gone.has(l[e].id)) { l[e] = { x: 0, y: 0, dead: true }; }
  }
  items = items.filter((l) => !(l.type === 'line' && (l.a.dead || l.b.dead)));
  sel = new Set(); render(); commit();
}
function cloneItems(list, dx = 24, dy = 24) {
  const map = new Map(); const out = [];
  for (const it of list) { const c = structuredClone(it); c.id = uid(); map.set(it.id, c.id); out.push(c); }
  for (const c of out) {
    if (c.type === 'ink') c.pts = c.pts.map((p) => [p[0] + dx, p[1] + dy]);
    else if (c.type === 'line') { for (const e of ['a', 'b']) { if (c[e].id) { if (map.has(c[e].id)) c[e].id = map.get(c[e].id); } else { c[e].x += dx; c[e].y += dy; } } }
    else { c.x += dx; c.y += dy; }
  }
  return out;
}
function duplicate() {
  const list = items.filter((i) => sel.has(i.id)); if (!list.length) return;
  const out = cloneItems(list); items.push(...out); sel = new Set(out.map((o) => o.id)); render(); commit();
}
function reorder(front) {
  const moving = items.filter((i) => sel.has(i.id)); const rest = items.filter((i) => !sel.has(i.id));
  items = front ? [...rest, ...moving] : [...moving, ...rest]; render(); commit();
}
function moveItems(list, dx, dy) {
  for (const it of list) {
    if (it.type === 'ink') { for (const p of it.pts) { p[0] += dx; p[1] += dy; } }
    else if (it.type === 'line') { for (const e of ['a', 'b']) if (!it[e].id) { it[e].x += dx; it[e].y += dy; } }
    else { it.x += dx; it.y += dy; }
  }
}
function copySel() { const list = items.filter((i) => sel.has(i.id)); if (list.length) { clipboard = JSON.stringify(list); toast(_t('{0} elemento(s) copiados', list.length), 'ok', 'copy'); } }
function pasteInternal() {
  if (!clipboard) return false;
  const list = JSON.parse(clipboard); const b = withLookup(list, () => bounds(list)); const [cx, cy] = lastPointer || viewCenter();
  const out = cloneItems(list, cx - (b.x + b.w / 2), cy - (b.y + b.h / 2));
  items.push(...out); sel = new Set(out.map((o) => o.id)); render(); commit(); return true;
}

/* ============================================================ Creación */
function newNote(x, y, w = 200, hh = 180) { return { id: uid(), type: 'note', x, y, w, h: hh, color: style.note.color, text: '', size: 18 }; }
function newShape(kind, x, y, w = 180, hh = 110) { return { id: uid(), type: 'shape', kind, x, y, w, h: hh, color: style.shape.color, solid: style.shape.solid, text: '', size: 18 }; }
function newText(x, y) { return { id: uid(), type: 'text', x, y, w: 320, h: 40, text: '', color: style.text.color, size: style.text.size, bold: style.text.bold }; }
function newFrame(x, y, w = 560, hh = 400) { return { id: uid(), type: 'frame', x, y, w, h: hh, title: 'Sección', color: '#6366f1' }; }
async function addImage(src, at) {
  src = await downscale(src);
  const img = await loadImg(src);
  let w = img.naturalWidth; let hh = img.naturalHeight; const m = 520; if (w > m) { hh = hh * m / w; w = m; }
  const [cx, cy] = at || viewCenter();
  add({ id: uid(), type: 'image', x: cx - w / 2, y: cy - hh / 2, w, h: hh, src }); commit(); setTool('select');
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function downscale(src, max = 1800) {
  const img = await loadImg(src);
  if (img.naturalWidth <= max && img.naturalHeight <= max && /^data:image\/(png|jpeg|webp)/.test(src)) return src;
  const sc = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL(src.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png', 0.9);
}
const blobToDataURL = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
function pickImage() {
  const inp = h('input', { type: 'file', accept: 'image/*' });
  inp.onchange = async () => { const f = inp.files[0]; if (f) addImage(await blobToDataURL(f)); else setTool('select'); };
  inp.click();
}

/* ============================================================ Edición de texto */
function startEdit(it) {
  const el = els.get(it.id); if (!el) return;
  if (it.type === 'frame') { askText('Nombre de la sección', 'Título', it.title || '', 'frame').then((t) => { if (t != null) { it.title = t.trim() || 'Sección'; render(); commit(); } }); return; }
  const txt = el.querySelector('.txt'); if (!txt) return;
  editing = it.id; el.classList.add('editing');
  txt.contentEditable = 'plaintext-only'; txt.focus();
  const r = document.createRange(); r.selectNodeContents(txt); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r);
  const done = () => {
    txt.removeEventListener('blur', done); txt.contentEditable = 'false'; el.classList.remove('editing'); editing = null;
    const v = txt.innerText.replace(/\n$/, '');
    if (it.type === 'text' && !v.trim()) { items = items.filter((x) => x !== it); sel.delete(it.id); render(); commit(); return; }
    if (v !== it.text) { it.text = v; render(); commit(); } else render();
  };
  txt.addEventListener('blur', done);
  txt.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) txt.blur(); };
}

/* ============================================================ Ratón */
let lastPointer = null;
let spaceDown = false;
function setTool(t) {
  tool = t;
  for (const [id, b] of Object.entries(toolBtns)) b.classList.toggle('on', id === t);
  stage.dataset.tool = t;
  if (t === 'image') { pickImage(); }
}
function drag(e, move, up) {
  const id = e.pointerId;
  const mv = (ev) => { if (ev.pointerId === id) move(ev); };
  const end = (ev) => { if (ev.pointerId !== id) return; removeEventListener('pointermove', mv); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); up?.(ev); };
  addEventListener('pointermove', mv); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
function itemAt(target) { const el = target.closest?.('[data-id]'); return el ? byId(el.dataset.id) : null; }
function hitItem(cx, cy, skip) {
  for (const el of document.elementsFromPoint(cx, cy)) { const it = itemAt(el); if (it && it !== skip && it.type !== 'line' && it.type !== 'ink') return it; }
  return null;
}
stage.addEventListener('pointermove', (e) => { lastPointer = toWorld(e.clientX, e.clientY); });
stage.addEventListener('pointerdown', (e) => {
  if (e.target.isContentEditable) return;
  if (document.activeElement?.isContentEditable) document.activeElement.blur();
  stage.focus({ preventScroll: true });
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  // desplazar el lienzo
  if (e.button === 1 || tool === 'hand' || spaceDown) {
    e.preventDefault(); const sx = e.clientX; const sy = e.clientY; const vx = view.x; const vy = view.y;
    stage.classList.add('panning');
    drag(e, (ev) => { view.x = vx + ev.clientX - sx; view.y = vy + ev.clientY - sy; applyView(); }, () => stage.classList.remove('panning'));
    return;
  }
  if (e.button !== 0) return;
  // tiradores
  const rs = e.target.closest('.h-rs'); const he = e.target.closest('.h-end');
  if (rs) return resizeDrag(e, byId([...sel][0]), rs.dataset.corner);
  if (he) return endDrag(e, byId([...sel][0]), he.dataset.end);
  const hit = itemAt(e.target);
  if (tool === 'select') {
    if (hit) {
      if (e.shiftKey) { if (sel.has(hit.id)) sel.delete(hit.id); else sel.add(hit.id); render(); return; }
      if (!sel.has(hit.id)) sel = new Set([hit.id]);
      let list = items.filter((i) => sel.has(i.id));
      // las secciones arrastran lo que contienen
      for (const f of list.filter((i) => i.type === 'frame')) for (const it of items) { if (it === f || sel.has(it.id)) continue; const b = bbox(it); if (b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h && !list.includes(it)) list.push(it); }
      render();
      let last = [wx, wy]; let moved = false;
      drag(e, (ev) => { const p = toWorld(ev.clientX, ev.clientY); moveItems(list, p[0] - last[0], p[1] - last[1]); last = p; moved = true; render(); }, () => { if (moved) commit(); });
      return;
    }
    // selección por recuadro
    if (!e.shiftKey) sel = new Set();
    const base = new Set(sel); const r = stage.getBoundingClientRect(); const sx = e.clientX; const sy = e.clientY;
    render();
    drag(e, (ev) => {
      Object.assign(marquee.style, { left: Math.min(sx, ev.clientX) - r.left + 'px', top: Math.min(sy, ev.clientY) - r.top + 'px', width: Math.abs(ev.clientX - sx) + 'px', height: Math.abs(ev.clientY - sy) + 'px' });
      marquee.hidden = false;
      const [ax, ay] = toWorld(Math.min(sx, ev.clientX), Math.min(sy, ev.clientY)); const [bx, by] = toWorld(Math.max(sx, ev.clientX), Math.max(sy, ev.clientY));
      sel = new Set(base);
      for (const it of items) { const b = bbox(it); if (b.x >= ax && b.y >= ay && b.x + b.w <= bx && b.y + b.h <= by) sel.add(it.id); }
      render();
    }, () => { marquee.hidden = true; });
    return;
  }
  e.preventDefault();
  if (tool === 'pen') {
    const it = { id: uid(), type: 'ink', pts: [[wx, wy]], color: style.pen.color, width: style.pen.width };
    items.push(it);
    drag(e, (ev) => { const p = toWorld(ev.clientX, ev.clientY); const l = it.pts[it.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) * view.z > 2) { it.pts.push([+p[0].toFixed(1), +p[1].toFixed(1)]); renderSvg(); } },
      () => { renderSvg(); hint.hidden = true; commit(); });
    return;
  }
  if (tool === 'eraser') {
    let changed = false;
    const erase = (ev) => { for (const el of document.elementsFromPoint(ev.clientX, ev.clientY)) { const it = itemAt(el); if (it && (it.type === 'ink' || it.type === 'line')) { items = items.filter((x) => x !== it); changed = true; renderSvg(); } } };
    erase(e); drag(e, erase, () => { if (changed) { render(); commit(); } });
    return;
  }
  if (tool === 'line') {
    const from = hit && hit.type !== 'ink' && hit.type !== 'line' ? hit : null;
    const it = { id: uid(), type: 'line', a: from ? { id: from.id } : { x: wx, y: wy }, b: { x: wx, y: wy }, ...style.line, label: '' };
    items.push(it);
    let over = null;
    drag(e, (ev) => {
      const p = toWorld(ev.clientX, ev.clientY);
      over?.classList.remove('target'); const t = hitItem(ev.clientX, ev.clientY, from); over = t ? els.get(t.id) : null; over?.classList.add('target');
      it.b = t ? { id: t.id } : { x: p[0], y: p[1] }; renderSvg();
    }, () => {
      over?.classList.remove('target');
      const [a, b] = lineEnds(it);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 8 || (it.a.id && it.a.id === it.b.id)) { items = items.filter((x) => x !== it); renderSvg(); return; }
      sel = new Set([it.id]); render(); commit();
    });
    return;
  }
  // notas, formas, texto y secciones: clic = tamaño por defecto, arrastre = tamaño libre
  const make = { note: () => newNote(wx, wy), rect: () => newShape('rect', wx, wy), ellipse: () => newShape('ellipse', wx, wy), diamond: () => newShape('diamond', wx, wy), text: () => newText(wx, wy), frame: () => newFrame(wx, wy) }[tool];
  if (!make) return;
  const it = make(); const dw = it.w; const dh = it.h;
  it.w = 1; it.h = tool === 'text' ? dh : 1; add(it);
  let dragged = false;
  drag(e, (ev) => {
    const p = toWorld(ev.clientX, ev.clientY); const w = p[0] - wx; const hh = p[1] - wy;
    if (Math.abs(w) * view.z > 6 || Math.abs(hh) * view.z > 6) dragged = true;
    if (!dragged) return;
    it.x = Math.min(wx, p[0]); it.w = Math.max(20, Math.abs(w));
    if (tool !== 'text') { it.y = Math.min(wy, p[1]); it.h = Math.max(20, Math.abs(hh)); if (ev.shiftKey) it.h = it.w; }
    render();
  }, () => {
    if (!dragged) { it.w = dw; it.h = dh; it.x = wx - dw / 2; it.y = wy - (tool === 'text' ? 20 : dh / 2); }
    render(); commit(); setTool('select');
    if (it.type !== 'frame') setTimeout(() => startEdit(it), 0);
  });
});
function resizeDrag(e, it, corner) {
  e.preventDefault(); e.stopPropagation();
  const o = { x: it.x, y: it.y, w: it.w, h: it.h }; const ratio = o.h / o.w;
  const [sx, sy] = toWorld(e.clientX, e.clientY);
  drag(e, (ev) => {
    const [px, py] = toWorld(ev.clientX, ev.clientY); const dx = px - sx; const dy = py - sy;
    let x = o.x; let y = o.y; let w = o.w; let hh = o.h;
    if (corner.includes('e')) w = o.w + dx; if (corner.includes('w')) { w = o.w - dx; x = o.x + dx; }
    if (corner.includes('s')) hh = o.h + dy; if (corner.includes('n')) { hh = o.h - dy; y = o.y + dy; }
    if (it.type === 'image' || ev.shiftKey) { hh = w * ratio; if (corner.includes('n')) y = o.y + o.h - hh; }
    w = Math.max(24, w); hh = Math.max(it.type === 'text' ? 0 : 20, hh);
    if (corner.includes('w')) x = Math.min(x, o.x + o.w - 24);
    Object.assign(it, { x, y, w, h: hh }); render();
  }, () => commit());
}
function endDrag(e, it, end) {
  e.preventDefault(); e.stopPropagation();
  let over = null;
  drag(e, (ev) => {
    const p = toWorld(ev.clientX, ev.clientY);
    over?.classList.remove('target'); const other = it[end === 'a' ? 'b' : 'a'].id;
    const t = hitItem(ev.clientX, ev.clientY); const ok = t && t.id !== other; over = ok ? els.get(t.id) : null; over?.classList.add('target');
    it[end] = ok ? { id: t.id } : { x: p[0], y: p[1] }; renderSvg(); renderOverlay();
  }, () => { over?.classList.remove('target'); commit(); });
}
stage.addEventListener('dblclick', (e) => {
  const hit = itemAt(e.target);
  if (hit) { if (hit.type === 'line') { askText('Etiqueta del conector', 'Texto', hit.label || '', 'tag').then((t) => { if (t != null) { hit.label = t.trim(); render(); commit(); } }); } else if (hit.type !== 'image' && hit.type !== 'ink') startEdit(hit); return; }
  if (tool !== 'select') return;
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  const it = add(newNote(wx - 100, wy - 90)); commit(); setTimeout(() => startEdit(it), 0);
});
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomTo(view.z * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
  else { view.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; view.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY; applyView(); }
}, { passive: false });
stage.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const hit = itemAt(e.target);
  if (hit) {
    if (!sel.has(hit.id)) { sel = new Set([hit.id]); render(); }
    contextMenu(e, [
      hit.type !== 'image' && hit.type !== 'ink' ? { label: hit.type === 'line' ? 'Etiqueta…' : 'Editar texto', icon: 'pencil', onClick: () => stage.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: e.clientX, clientY: e.clientY })) } : null,
      { label: 'Duplicar', icon: 'copy-plus', kbd: `${modKey()}+D`, onClick: () => duplicate() },
      { label: 'Copiar', icon: 'copy', kbd: `${modKey()}+C`, onClick: () => copySel() },
      { label: 'Traer al frente', icon: 'bring-to-front', onClick: () => reorder(true) },
      { label: 'Enviar al fondo', icon: 'send-to-back', onClick: () => reorder(false) },
      { label: 'Exportar selección como PNG', icon: 'image', onClick: () => exportPNG(true) },
      '-', { label: 'Eliminar', icon: 'trash-2', danger: true, kbd: 'Supr', onClick: () => removeSel() },
    ].filter(Boolean));
  } else {
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    contextMenu(e, [
      { label: 'Nota aquí', icon: 'sticky-note', onClick: () => { const it = add(newNote(wx - 100, wy - 90)); commit(); setTimeout(() => startEdit(it), 0); } },
      { label: 'Texto aquí', icon: 'type', onClick: () => { const it = add(newText(wx, wy - 20)); setTimeout(() => startEdit(it), 0); } },
      clipboard ? { label: 'Pegar', icon: 'clipboard', kbd: `${modKey()}+V`, onClick: () => { lastPointer = [wx, wy]; pasteInternal(); } } : null,
      { label: 'Seleccionar todo', icon: 'box-select', kbd: `${modKey()}+A`, onClick: () => { sel = new Set(items.map((i) => i.id)); render(); } },
      { label: 'Ver todo', icon: 'scan', onClick: () => fitAll() },
    ].filter(Boolean));
  }
});

/* ============================================================ Teclado y portapapeles */
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (mod && k === 's') { e.preventDefault(); save(e.shiftKey); return; }
  if (mod && k === 'o') { e.preventDefault(); openDialog(); return; }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
  if (typing || document.querySelector('.modal-backdrop')) return;
  if (e.key === ' ') { spaceDown = true; stage.classList.add('space'); e.preventDefault(); return; }
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'a') { e.preventDefault(); sel = new Set(items.map((i) => i.id)); render(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicate(); return; }
  if (mod && k === 'c') { copySel(); return; }
  if (mod && k === 'x') { copySel(); removeSel(); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); zoomTo(view.z * 1.25); return; }
  if (mod && k === '-') { e.preventDefault(); zoomTo(view.z / 1.25); return; }
  if (mod && k === '0') { e.preventDefault(); zoomTo(1); return; }
  if (mod && e.key === ']') { reorder(true); return; }
  if (mod && e.key === '[') { reorder(false); return; }
  if (e.shiftKey && e.code === 'Digit1') { fitAll(); return; }
  if (e.shiftKey && e.code === 'Digit2' && sel.size) { fitAll(items.filter((i) => sel.has(i.id))); return; }
  if (mod) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); return; }
  if (e.key === 'Escape') { sel = new Set(); setTool('select'); render(); return; }
  if (e.key === 'Enter' && sel.size === 1) { e.preventDefault(); const it = byId([...sel][0]); if (it && it.type !== 'image' && it.type !== 'ink' && it.type !== 'line') startEdit(it); return; }
  if (e.key.startsWith('Arrow') && sel.size) {
    e.preventDefault(); const st = e.shiftKey ? 20 : 2;
    const d = { ArrowUp: [0, -st], ArrowDown: [0, st], ArrowLeft: [-st, 0], ArrowRight: [st, 0] }[e.key];
    moveItems(items.filter((i) => sel.has(i.id)), d[0], d[1]); render(); debCommit(); return;
  }
  const t = TOOLS.find((x) => x !== '-' && x[3].toLowerCase() === k);
  if (t) setTool(t[0]);
});
const debCommit = debounce(() => commit(), 400);
document.addEventListener('keyup', (e) => { if (e.key === ' ') { spaceDown = false; stage.classList.remove('space'); } });
document.addEventListener('paste', async (e) => {
  if (document.activeElement?.isContentEditable || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
  if (file) { e.preventDefault(); addImage(await blobToDataURL(file), lastPointer); return; }
  if (pasteInternal()) { e.preventDefault(); return; }
  const text = e.clipboardData?.getData('text/plain');
  if (text?.trim()) { e.preventDefault(); const [x, y] = lastPointer || viewCenter(); const it = add({ ...newNote(x - 100, y - 90), text: text.trim().slice(0, 2000) }); void it; commit(); }
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const files = [...(e.dataTransfer?.files || [])]; if (!files.length) return;
  e.preventDefault();
  const at = toWorld(e.clientX, e.clientY);
  for (const [i, f] of files.entries()) {
    if (extOf(f.name) === 'aboard') { try { openFile(await astro.file.fromDropped(f)); } catch (err) { toast(err.message, 'error'); } return; }
    if (f.type.startsWith('image/')) await addImage(await blobToDataURL(f), [at[0] + i * 30, at[1] + i * 30]);
  }
});

/* ============================================================ Archivos */
function serialize() { return JSON.stringify({ app: 'AstroBoard', version: 1, name: meta.name, view, items }); }
async function save(as = false) {
  const r = await astro.file.save({ path: as ? null : meta.path, defaultName: meta.name + '.aboard', filters: [{ name: 'Pizarra de AstroBoard', extensions: ['aboard'] }], data: serialize() });
  if (!r) return;
  meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false);
  toast('Pizarra guardada', 'ok', 'save');
}
async function openFile(f) {
  if (!f) return;
  try {
    const data = JSON.parse(typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data));
    if (!Array.isArray(data.items)) throw new Error('No es una pizarra de AstroBoard');
    if (dirty && items.length && !(await confirmDialog('Cambios sin guardar', '¿Abrir otra pizarra y descartar los cambios?', 'Descartar y abrir', true))) return;
    items = data.items.filter((it) => it && typeof it.id === 'string' && typeof it.type === 'string');
    for (const it of items) if (it.type === 'image' && !/^data:image\//.test(it.src)) it.src = '';
    meta = { name: fileBase(f.name), path: f.path || null };
    tb.setName(meta.name); sel = new Set(); history = []; hIndex = -1; commit(); setDirty(false);
    render();
    if (data.view && Number.isFinite(data.view.z)) { view = { x: +data.view.x || 0, y: +data.view.y || 0, z: clamp(+data.view.z, 0.1, 4) }; applyView(); } else fitAll();
  } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); }
}
async function openDialog() { const f = await astro.file.open({ filters: [{ name: 'Pizarra de AstroBoard', extensions: ['aboard'] }] }); if (f) openFile(f); }
async function newBoard() {
  if (dirty && items.length && !(await confirmDialog('Nueva pizarra', '¿Descartar los cambios sin guardar?', 'Descartar', true))) return;
  items = []; sel = new Set(); meta = { name: _t('Sin título'), path: null }; tb.setName(meta.name); history = []; hIndex = -1; commit(); setDirty(false);
  render(); fitAll();
}

/* ============================================================ Exportar */
function wrap(text, size, maxW, weight = 500) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      const t = line + word;
      if (textW(t, size, weight) > maxW && line.trim()) { out.push(line.trimEnd()); line = word.trimStart(); } else line = t;
    }
    out.push(line);
  }
  return out;
}
function textBlock(lines, x, y, size, fill, anchor, weight = 500, valign = 'top', boxH = 0) {
  const lh = size * 1.3; const total = lines.length * lh;
  let y0 = valign === 'middle' ? y + (boxH - total) / 2 : y;
  return `<text font-family="${esc(FONT)}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">` +
    lines.map((l) => { y0 += lh; return `<tspan x="${x}" y="${(y0 - lh * 0.28).toFixed(1)}">${esc(l) || ' '}</tspan>`; }).join('') + '</text>';
}
function toSVG(list = items, pad = 40, bg = '#ffffff') { return withLookup(list, () => toSVGInner(list, pad, bg)); }
function toSVGInner(list, pad, bg) {
  const b = bounds(list) || { x: 0, y: 0, w: 100, h: 100 };
  const X = b.x - pad; const Y = b.y - pad; const W = b.w + pad * 2; const H = b.h + pad * 2;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(W)}" height="${Math.ceil(H)}" viewBox="${X} ${Y} ${W} ${H}">`];
  if (bg) out.push(`<rect x="${X}" y="${Y}" width="${W}" height="${H}" fill="${bg}"/>`);
  const order = [...list.filter((i) => i.type === 'frame'), ...list.filter((i) => i.type !== 'frame')];
  for (const it of order) {
    if (it.type === 'frame') out.push(`<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="16" fill="${it.color}" fill-opacity="0.06" stroke="${it.color}" stroke-opacity="0.5" stroke-width="2" stroke-dasharray="8 6"/>`, textBlock([it.title || 'Sección'], it.x + 14, it.y + 8, 16, it.color, 'start', 700));
    else if (it.type === 'note') out.push(`<rect x="${it.x + 2}" y="${it.y + 6}" width="${it.w}" height="${it.h}" rx="6" fill="#000" fill-opacity="0.12"/>`, `<rect x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" rx="6" fill="${it.color}"/>`, textBlock(wrap(it.text, it.size || 18, it.w - 32), it.x + 16, it.y + 14, it.size || 18, '#1f2937', 'start'));
    else if (it.type === 'shape') {
      const [tag, attrs] = shapeSvg(it.kind, it.w, it.h, 2.5);
      out.push(`<g transform="translate(${it.x} ${it.y})"><${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')} fill="${it.color}" fill-opacity="${it.solid ? 1 : 0.14}" stroke="${it.color}" stroke-width="2.5"/></g>`);
      out.push(textBlock(wrap(it.text, it.size || 18, it.w * (it.kind === 'rect' ? 0.86 : 0.66)), it.x + it.w / 2, it.y, it.size || 18, it.solid ? '#ffffff' : '#1e1b4b', 'middle', 600, 'middle', it.h));
    } else if (it.type === 'text') out.push(textBlock(wrap(it.text, it.size, it.w), it.x, it.y, it.size, it.color, 'start', it.bold ? 700 : 500));
    else if (it.type === 'image' && it.src) out.push(`<image href="${it.src}" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" preserveAspectRatio="none"/>`);
    else if (it.type === 'ink') out.push(`<path d="${inkPath(it.pts)}" stroke="${it.color}" stroke-width="${it.width}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`);
    else if (it.type === 'line') {
      const p = linePath(it);
      out.push(`<path d="${p.d}" stroke="${it.color}" stroke-width="${it.width}" fill="none" stroke-linecap="round"${it.dash ? ` stroke-dasharray="${it.width * 3} ${it.width * 2.5}"` : ''}/>`);
      if (it.arrowEnd) out.push(`<path d="${arrowHead(p.b, p.tb, it.width)}" fill="${it.color}" stroke="${it.color}" stroke-linejoin="round"/>`);
      if (it.arrowStart) out.push(`<path d="${arrowHead(p.a, [-p.ta[0], -p.ta[1]], it.width)}" fill="${it.color}" stroke="${it.color}" stroke-linejoin="round"/>`);
      if (it.label) { const w = textW(it.label, 14) + 12; out.push(`<rect x="${p.mid[0] - w / 2}" y="${p.mid[1] - 11}" width="${w}" height="22" rx="6" fill="#ffffff" stroke="#e5e7eb"/>`, textBlock([it.label], p.mid[0], p.mid[1] - 11 + 1, 14, '#334155', 'middle', 600)); }
    }
  }
  out.push('</svg>');
  return { svg: out.join(''), W, H };
}
async function renderPNG(list, scale = 2, bg = '#ffffff') {
  const { svg: str, W, H } = toSVG(list, 40, bg);
  const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(str));
  const sc = Math.min(scale, 12000 / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.ceil(W * sc); c.height = Math.ceil(H * sc);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
const exportList = (onlySel) => (onlySel && sel.size ? items.filter((i) => sel.has(i.id)) : items);
async function exportPNG(onlySel = false, transparent = false) {
  const list = exportList(onlySel); if (!list.length) return toast('La pizarra está vacía', 'info');
  const c = await renderPNG(list, 2, transparent ? null : '#ffffff');
  const data = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
  const r = await astro.file.save({ defaultName: meta.name + '.png', filters: [{ name: 'PNG', extensions: ['png'] }], data, recent: false });
  if (r) toast('Imagen exportada', 'ok', 'image');
}
async function exportSVG(onlySel = false) {
  const list = exportList(onlySel); if (!list.length) return toast('La pizarra está vacía', 'info');
  const r = await astro.file.save({ defaultName: meta.name + '.svg', filters: [{ name: 'SVG', extensions: ['svg'] }], data: toSVG(list).svg, recent: false });
  if (r) toast('SVG exportado', 'ok', 'file-code');
}
async function exportPDF() {
  if (!items.length) return toast('La pizarra está vacía', 'info');
  const c = await renderPNG(items, 2);
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer());
  const W = c.width / 2; const H = c.height / 2;
  doc.addPage([W, H]).drawImage(png, { x: 0, y: 0, width: W, height: H });
  doc.setTitle(meta.name); doc.setCreator('AstroBoard');
  const r = await astro.file.save({ defaultName: meta.name + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], data: await doc.save(), recent: false });
  if (r) toast('PDF exportado', 'ok', 'file-down');
}
function exportMenu(anchor) {
  menuPopover(anchor, [
    { label: 'Imagen PNG', icon: 'image', onClick: () => exportPNG(false) },
    { label: 'PNG con fondo transparente', icon: 'image', onClick: () => exportPNG(false, true) },
    { label: 'Selección como PNG', icon: 'box-select', onClick: () => exportPNG(true) },
    { label: 'Vector SVG', icon: 'file-code', onClick: () => exportSVG(false) },
    { label: 'Documento PDF', icon: 'file-down', onClick: () => exportPDF() },
    '-', { label: 'Guardar como…', icon: 'save', kbd: `${modKey()}+⇧+S`, onClick: () => save(true) },
  ], { align: 'end' });
}

/* ============================================================ Plantillas */
function templatesDialog() {
  const grid = h('div', { class: 'tpl-grid' });
  modal({ title: 'Plantillas', icon: 'layout-template', wide: true, body: h('div', {}, h('p', { class: 'muted' }, 'Se añaden en el centro de la vista; puedes editarlas libremente.'), grid), actions: [] });
  for (const t of TEMPLATES) {
    const list = t.build({ uid, newNote, newShape, newText, newFrame });
    const prev = h('img', { alt: '' });
    renderPNG(list, 0.35).then((c) => { prev.src = c.toDataURL(); });
    grid.append(h('button', { class: 'tpl', onclick: () => {
      document.querySelector('.modal-backdrop')?.remove();
      const b = withLookup(list, () => bounds(list)); let [cx, cy] = viewCenter();
      const ex = bounds(); if (ex) { cx = ex.x + ex.w + 140 + b.w / 2; cy = ex.y + ex.h / 2; } // al lado de lo que ya hay
      const out = cloneItems(list, cx - (b.x + b.w / 2), cy - (b.y + b.h / 2));
      items.push(...out); sel = new Set(); render(); commit(); fitAll(out);
    } }, h('div', { class: 'tpl-prev' }, prev), h('b', {}, t.name), h('small', {}, t.desc)));
  }
}

/* ============================================================ Comandos */
function openPalette() {
  commandPalette([
    { label: 'Nueva pizarra', icon: 'file-plus', run: () => newBoard() },
    { label: 'Abrir…', icon: 'folder-open', run: () => openDialog() },
    { label: 'Guardar', icon: 'save', run: () => save() },
    { label: 'Guardar como…', icon: 'save', run: () => save(true) },
    { label: 'Plantillas…', icon: 'layout-template', run: () => templatesDialog() },
    { label: 'Exportar PNG', icon: 'image', run: () => exportPNG() },
    { label: 'Exportar SVG', icon: 'file-code', run: () => exportSVG() },
    { label: 'Exportar PDF', icon: 'file-down', run: () => exportPDF() },
    { label: 'Ver todo', icon: 'scan', run: () => fitAll() },
    { label: 'Insertar imagen…', icon: 'image-plus', run: () => setTool('image') },
    { label: 'Cambiar tema', icon: 'sun-moon', run: () => cycleTheme() },
  ]);
}

/* ============================================================ Arranque */
setTool('select');
commit(); setDirty(false);
render();
requestAnimationFrame(() => fitAll());
new ResizeObserver(() => positionPropbar()).observe(stage);
astro.onOpenFile(async (p) => { try { openFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { await openFile(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
globalThis.__astroTest = {
  items: () => items, add: (it) => { const x = add({ id: uid(), ...it }); commit(); return x.id; }, render, toSVG, renderPNG: async (sc) => (await renderPNG(items, sc)).toDataURL(),
  serialize, openData: (str) => { dirty = false; return openFile({ name: 'prueba.aboard', path: null, data: str }); }, fitAll, TEMPLATES, templatesDialog, newNote, newShape,
};
