import { t as _t } from '../../shared/i18n.js';
import './draw.css';
import { PDFDocument } from 'pdf-lib';
import { icons as LUCIDE, createElement as lucideEl } from 'lucide';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu, commandPalette,
  aboutDialog, colorPopover, fileBase, extOf, modKey, recentSection, PALETTE, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { TEMPLATES } from './templates.js';

/* ============================================================ Constantes */
const FONTS = [
  ['Inter Variable', 'Inter'], ['Montserrat Variable', 'Montserrat'], ['Space Grotesk Variable', 'Space Grotesk'], ['Oswald Variable', 'Oswald'],
  ['Bebas Neue', 'Bebas Neue'], ['Anton', 'Anton'], ['Playfair Display Variable', 'Playfair Display'], ['Lora Variable', 'Lora'],
  ['Merriweather Variable', 'Merriweather'], ['Pacifico', 'Pacifico'], ['Dancing Script', 'Dancing Script'], ['Caveat Variable', 'Caveat'], ['JetBrains Mono Variable', 'JetBrains Mono'],
];
const SIZES = [
  ['Publicación de Instagram', 1080, 1080, 'image'], ['Historia de Instagram', 1080, 1920, 'smartphone'], ['Póster vertical', 1080, 1350, 'rectangle-vertical'],
  ['Miniatura de YouTube', 1280, 720, 'monitor-play'], ['Presentación', 1920, 1080, 'presentation'], ['Portada de Facebook', 1640, 624, 'panel-top'],
  ['Banner web', 1500, 500, 'rectangle-horizontal'], ['Tarjeta de visita', 1050, 600, 'id-card'], ['Póster A4', 2480, 3508, 'file'], ['Logotipo', 1000, 1000, 'hexagon'],
];
const GRADIENTS = [['#6366f1', '#ec4899'], ['#0ea5e9', '#6d28d9'], ['#f97316', '#f43f5e'], ['#10b981', '#06b6d4'], ['#fde047', '#f97316'], ['#1e1b4b', '#db2777'],
  ['#0f172a', '#334155'], ['#fdf2f8', '#e0e7ff'], ['#ecfccb', '#a7f3d0'], ['#fef3c7', '#fecaca'], ['#a855f7', '#22d3ee'], ['#111827', '#4f46e5']];
const SHAPES = [['rect', 'square', 'Rectángulo'], ['round', 'squircle', 'Redondeado'], ['ellipse', 'circle', 'Círculo'], ['triangle', 'triangle', 'Triángulo'], ['star', 'star', 'Estrella'],
  ['heart', 'heart', 'Corazón'], ['hexagon', 'hexagon', 'Hexágono'], ['arrow', 'move-right', 'Flecha'], ['line', 'minus', 'Línea'], ['blob', 'cloud', 'Burbuja']];
const POPULAR_ICONS = ['star', 'heart', 'sparkles', 'sun', 'moon', 'cloud', 'zap', 'flame', 'leaf', 'flower-2', 'music', 'camera', 'gift', 'cake', 'party-popper', 'crown',
  'trophy', 'rocket', 'plane', 'map-pin', 'house', 'phone', 'mail', 'globe', 'at-sign', 'hash', 'send', 'share-2', 'shopping-bag', 'tag', 'percent', 'badge-check',
  'check', 'x', 'arrow-right', 'play', 'quote', 'smile', 'thumbs-up', 'coffee', 'pizza', 'dumbbell', 'graduation-cap', 'briefcase', 'calendar', 'clock', 'lightbulb', 'paw-print'];
const FILTERS = { none: [1, 1, 1, 0, 0, 0], bw: [1, 1.1, 0, 0, 0, 0], sepia: [1.05, 1, 0.9, 0, 0, 0.75], vivid: [1.05, 1.15, 1.5, 0, 0, 0], warm: [1.05, 1, 1.2, 0, -12, 0.25], cold: [1, 1.05, 0.9, 0, 18, 0], fade: [1.1, 0.8, 0.7, 0, 0, 0.1] };
const FILTER_NAMES = { none: 'Original', bw: 'B/N', sepia: 'Sepia', vivid: 'Vívido', warm: 'Cálido', cold: 'Frío', fade: 'Suave' };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = (d) => (d * Math.PI) / 180;
const pascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const cssProp = (el, k, v) => { el.style.setProperty(k, v); return el; };

/* ============================================================ Estado */
let doc = null;                // { w, h, bg, els, assets }
let meta = { name: _t('Sin título'), path: null };
let sel = [];                  // ids seleccionados
let zoom = 1; let fitMode = true;
let editing = null;            // id del texto que se edita
let leftTab = 'templates';
let dirty = false;
let clipboard = null;
let hist = []; let hi = -1;

const byId = (id) => doc.els.find((e) => e.id === id);
const selected = () => sel.map(byId).filter(Boolean);
const snap = () => JSON.stringify({ w: doc.w, h: doc.h, bg: doc.bg, els: doc.els });
function commit() {
  hist = hist.slice(0, hi + 1); hist.push(snap()); if (hist.length > 100) hist.shift(); hi = hist.length - 1;
  setDirty(true); renderAll();
}
function restore(i) { hi = i; const s = JSON.parse(hist[i]); Object.assign(doc, s); sel = sel.filter((id) => byId(id)); setDirty(true); renderAll(); }
const undo = () => { if (hi > 0) restore(hi - 1); };
const redo = () => { if (hi < hist.length - 1) restore(hi + 1); };
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); }

/* ============================================================ Recursos: imágenes, iconos y fuentes */
const imgCache = new Map();
function getImg(src) {
  if (!src) return null;
  let im = imgCache.get(src);
  if (!im) { im = new Image(); im.onload = () => scheduleRender(); im.src = src; imgCache.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
function iconSrc(e) {
  const node = LUCIDE[pascal(e.name)] || LUCIDE.Circle;
  const svg = lucideEl(node);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', 240); svg.setAttribute('height', 240);
  svg.setAttribute('stroke', e.color); svg.setAttribute('stroke-width', e.sw || 2);
  if (e.fillIcon) svg.setAttribute('fill', e.color);
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
}
const assetSrc = (a) => (a && doc.assets[a]) || null;
async function loadFonts() {
  await Promise.all(FONTS.flatMap(([f]) => [400, 700, 900].flatMap((w) => [document.fonts.load(`${w} 40px "${f}"`), document.fonts.load(`italic ${w} 40px "${f}"`)])).map((p) => p.catch(() => {})));
}

/* ============================================================ Dibujo */
function fontOf(e, s = 1) { return `${e.italic ? 'italic ' : ''}${e.weight || 400} ${e.size * s}px "${e.font}"`; }
function layoutText(ctx, e) {
  ctx.font = fontOf(e); ctx.letterSpacing = (e.ls || 0) + 'px';
  const maxW = Math.max(10, e.w - 2 * (e.pad || 0));
  const lines = [];
  const txt = e.upper ? (e.text || '').toUpperCase() : (e.text || '');
  for (const para of txt.split('\n')) {
    const words = para.split(/(\s+)/); let line = '';
    for (const w of words) {
      const test = line + w;
      if (ctx.measureText(test.trimEnd()).width > maxW && line.trim()) { lines.push(line.trimEnd()); line = w.trimStart(); }
      else line = test;
      // palabra más larga que la caja: se corta por caracteres
      while (ctx.measureText(line).width > maxW && line.length > 1) {
        let k = line.length - 1; while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxW) k--;
        lines.push(line.slice(0, k)); line = line.slice(k);
      }
    }
    lines.push(line.trimEnd());
  }
  return lines;
}
const measureCtx = document.createElement('canvas').getContext('2d');
function fitText(e) { // la altura de un texto depende de su contenido
  const lines = layoutText(measureCtx, e);
  e.h = Math.max(e.size * e.lh, lines.length * e.size * e.lh) + 2 * (e.pad || 0);
}
function shapePath(ctx, e) {
  const { w, h: hh } = e; ctx.beginPath();
  switch (e.shape) {
    case 'ellipse': ctx.ellipse(w / 2, hh / 2, w / 2, hh / 2, 0, 0, Math.PI * 2); break;
    case 'triangle': ctx.moveTo(w / 2, 0); ctx.lineTo(w, hh); ctx.lineTo(0, hh); ctx.closePath(); break;
    case 'star': {
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.42 : 1; const a = -Math.PI / 2 + (i * Math.PI) / 5; ctx[i ? 'lineTo' : 'moveTo'](w / 2 + Math.cos(a) * (w / 2) * r, hh / 2 + Math.sin(a) * (hh / 2) * r * 1.05 + hh * 0.03); }
      ctx.closePath(); break;
    }
    case 'heart':
      ctx.moveTo(w / 2, hh * 0.92);
      ctx.bezierCurveTo(w * -0.15, hh * 0.45, w * 0.18, hh * -0.12, w / 2, hh * 0.22);
      ctx.bezierCurveTo(w * 0.82, hh * -0.12, w * 1.15, hh * 0.45, w / 2, hh * 0.92); ctx.closePath(); break;
    case 'hexagon': for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx[i ? 'lineTo' : 'moveTo'](w / 2 + Math.cos(a) * w / 2, hh / 2 + Math.sin(a) * hh / 2); } ctx.closePath(); break;
    case 'arrow': { const t = hh * 0.32; const head = Math.min(w * 0.45, hh * 0.9); ctx.moveTo(0, hh / 2 - t / 2); ctx.lineTo(w - head, hh / 2 - t / 2); ctx.lineTo(w - head, 0); ctx.lineTo(w, hh / 2); ctx.lineTo(w - head, hh); ctx.lineTo(w - head, hh / 2 + t / 2); ctx.lineTo(0, hh / 2 + t / 2); ctx.closePath(); break; }
    case 'blob':
      ctx.moveTo(w * 0.5, 0); ctx.bezierCurveTo(w * 0.85, 0, w, hh * 0.25, w * 0.95, hh * 0.5); ctx.bezierCurveTo(w * 0.9, hh * 0.85, w * 0.7, hh, w * 0.45, hh * 0.97);
      ctx.bezierCurveTo(w * 0.15, hh * 0.94, 0, hh * 0.7, w * 0.04, hh * 0.42); ctx.bezierCurveTo(w * 0.08, hh * 0.15, w * 0.25, 0, w * 0.5, 0); ctx.closePath(); break;
    case 'line': ctx.moveTo(0, hh / 2); ctx.lineTo(w, hh / 2); break;
    default: ctx.roundRect(0, 0, w, hh, Math.min(e.radius || 0, w / 2, hh / 2));
  }
}
function paintFill(ctx, w, hh, c1, c2, angle = 135) {
  if (!c2) return c1;
  const a = rad(angle - 90); const r = Math.abs(w / 2 * Math.cos(a)) + Math.abs(hh / 2 * Math.sin(a));
  const g = ctx.createLinearGradient(w / 2 - Math.cos(a) * r, hh / 2 - Math.sin(a) * r, w / 2 + Math.cos(a) * r, hh / 2 + Math.sin(a) * r);
  g.addColorStop(0, c1); g.addColorStop(1, c2); return g;
}
function setShadow(ctx, e, k) { if (e.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = k * 0.12; ctx.shadowOffsetY = k * 0.05; } }
function drawEl(ctx, e) {
  if (e.hidden) return;
  ctx.save();
  ctx.globalAlpha = e.opacity ?? 1;
  ctx.translate(e.x + e.w / 2, e.y + e.h / 2); ctx.rotate(rad(e.rot || 0));
  if (e.flipX) ctx.scale(-1, 1);
  ctx.translate(-e.w / 2, -e.h / 2);
  if (e.type === 'shape') {
    shapePath(ctx, e);
    if (e.shape === 'line') { ctx.strokeStyle = e.stroke || e.fill || '#111'; ctx.lineWidth = e.sw || 4; ctx.lineCap = 'round'; if (e.dash) ctx.setLineDash([e.sw * 2.5, e.sw * 2]); setShadow(ctx, e, 30); ctx.stroke(); }
    else {
      setShadow(ctx, e, Math.min(e.w, e.h));
      if (e.fill) { ctx.fillStyle = paintFill(ctx, e.w, e.h, e.fill, e.fill2, e.gAngle); ctx.fill(); }
      ctx.shadowColor = 'transparent';
      if (e.stroke && e.sw) { ctx.strokeStyle = e.stroke; ctx.lineWidth = e.sw; ctx.lineJoin = 'round'; if (e.dash) ctx.setLineDash([e.sw * 2.5, e.sw * 2]); ctx.stroke(); }
    }
  } else if (e.type === 'text') {
    const lines = layoutText(ctx, e);
    const pad = e.pad || 0;
    if (e.bg) { ctx.save(); setShadow(ctx, e, e.size); ctx.fillStyle = e.bg; ctx.beginPath(); ctx.roundRect(0, 0, e.w, e.h, e.radius ?? e.size * 0.25); ctx.fill(); ctx.restore(); }
    ctx.textBaseline = 'middle'; ctx.textAlign = e.align === 'right' ? 'right' : e.align === 'center' ? 'center' : 'left';
    const x = e.align === 'right' ? e.w - pad : e.align === 'center' ? e.w / 2 : pad;
    lines.forEach((ln, i) => {
      const y = pad + (i + 0.5) * e.size * e.lh;
      // con letterSpacing, el espaciado se añade también tras la última letra: se compensa al centrar
      const dx = e.ls && e.align !== 'left' ? (e.align === 'center' ? e.ls / 2 : e.ls) : 0;
      if (e.strokeW) { ctx.save(); ctx.strokeStyle = e.strokeC || '#000'; ctx.lineWidth = e.strokeW * 2; ctx.lineJoin = 'round'; if (!e.bg) setShadow(ctx, e, e.size); ctx.strokeText(ln, x + dx, y); ctx.restore(); }
      ctx.save(); if (!e.bg && !e.strokeW) setShadow(ctx, e, e.size);
      ctx.fillStyle = e.color2 ? paintFill(ctx, e.w, e.h, e.color, e.color2, 90) : e.color; ctx.fillText(ln, x + dx, y); ctx.restore();
    });
  } else if (e.type === 'image') {
    const im = getImg(assetSrc(e.asset));
    ctx.save(); setShadow(ctx, e, Math.min(e.w, e.h));
    ctx.beginPath(); if (e.circle) ctx.ellipse(e.w / 2, e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2); else ctx.roundRect(0, 0, e.w, e.h, Math.min(e.radius || 0, e.w / 2, e.h / 2));
    if (e.shadow) { ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent'; }
    ctx.clip();
    if (im) {
      const f = e.f || FILTERS.none;
      ctx.filter = `brightness(${f[0]}) contrast(${f[1]}) saturate(${f[2]}) blur(${f[3] * Math.min(e.w, e.h) / 300}px) hue-rotate(${f[4]}deg) sepia(${f[5]})`;
      const s = Math.max(e.w / im.naturalWidth, e.h / im.naturalHeight); const iw = im.naturalWidth * s; const ih = im.naturalHeight * s;
      ctx.drawImage(im, (e.w - iw) / 2 + (e.ox || 0) * (iw - e.w) / 2, (e.h - ih) / 2 + (e.oy || 0) * (ih - e.h) / 2, iw, ih);
    } else { ctx.fillStyle = '#e5e7eb'; ctx.fillRect(0, 0, e.w, e.h); }
    ctx.restore();
    if (e.stroke && e.sw) { ctx.beginPath(); if (e.circle) ctx.ellipse(e.w / 2, e.h / 2, e.w / 2, e.h / 2, 0, 0, Math.PI * 2); else ctx.roundRect(0, 0, e.w, e.h, Math.min(e.radius || 0, e.w / 2, e.h / 2)); ctx.strokeStyle = e.stroke; ctx.lineWidth = e.sw; ctx.stroke(); }
  } else if (e.type === 'icon') {
    const im = getImg(iconSrc(e));
    if (im) { setShadow(ctx, e, Math.min(e.w, e.h)); ctx.drawImage(im, 0, 0, e.w, e.h); }
  }
  ctx.restore();
}
function drawBg(ctx, d, transparent) {
  const bg = d.bg || { type: 'color', color: '#ffffff' };
  if (transparent) return;
  if (bg.type === 'gradient') { ctx.fillStyle = paintFill(ctx, d.w, d.h, bg.c1, bg.c2, bg.angle ?? 135); ctx.fillRect(0, 0, d.w, d.h); }
  else if (bg.type === 'image') {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, d.w, d.h);
    const im = getImg(d.assets?.[bg.asset] || assetSrc(bg.asset));
    if (im) { const s = Math.max(d.w / im.naturalWidth, d.h / im.naturalHeight); ctx.drawImage(im, (d.w - im.naturalWidth * s) / 2, (d.h - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s); }
    if (bg.dim) { ctx.fillStyle = `rgba(0,0,0,${bg.dim})`; ctx.fillRect(0, 0, d.w, d.h); }
  } else { ctx.fillStyle = bg.color || '#ffffff'; ctx.fillRect(0, 0, d.w, d.h); }
}
function drawDoc(ctx, d, scale = 1, { skip, transparent } = {}) {
  ctx.save(); ctx.scale(scale, scale);
  drawBg(ctx, d, transparent);
  for (const e of d.els) if (e.id !== skip) drawEl(ctx, e);
  ctx.restore();
}
function renderToCanvas(d, scale, opts) {
  const c = document.createElement('canvas'); c.width = Math.round(d.w * scale); c.height = Math.round(d.h * scale);
  drawDoc(c.getContext('2d'), d, scale, opts); return c;
}

/* ============================================================ Interfaz */
await initTheme('draw');
const tb = Titlebar({
  appId: 'draw', docName: _t('Sin título'), onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'file-plus', title: `Nuevo diseño (${modKey()}+N)`, onClick: () => newDesign() },
    { icon: 'folder-open', title: `Abrir (${modKey()}+O)`, onClick: () => openDialog() },
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'scaling', title: 'Cambiar tamaño', onClick: () => resizeDialog() },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('draw') },
  ],
});
const exportBtn = h('button', { class: 'btn primary export-btn', onclick: () => exportDialog() }, icon('download'), 'Descargar');
tb.el.querySelector('.tb-right').prepend(exportBtn);

const rail = h('nav', { class: 'rail' });
const panel = h('aside', { class: 'lpanel' });
const props = h('aside', { class: 'rpanel' });
const canvas = h('canvas', { class: 'page' });
const overlay = h('div', { class: 'overlay' });
const pageWrap = h('div', { class: 'page-wrap' }, canvas, overlay);
const stage = h('div', { class: 'stage', tabindex: 0 }, h('div', { class: 'stage-inner' }, pageWrap));
const zoomLabel = h('button', { class: 'zl', title: 'Ajustar a la ventana', onclick: () => { fitMode = true; layout(); } }, '100 %');
const zoomBox = h('div', { class: 'zoombox' },
  h('button', { title: 'Alejar', onclick: () => setZoom(zoom / 1.2) }, icon('minus')), zoomLabel, h('button', { title: 'Acercar', onclick: () => setZoom(zoom * 1.2) }, icon('plus')));
const center = h('div', { class: 'center' }, stage, zoomBox);
const startEl = h('div', { class: 'start' });
const workspace = h('div', { class: 'workspace' }, rail, panel, center, props);
const app = document.getElementById('app');
app.append(tb.el, workspace, startEl);

/* ---------- Pantalla inicial */
function showStart() {
  app.classList.add('start-mode'); doc = null;
  const custom = { w: h('input', { class: 'input', type: 'number', value: 1200, min: 50, max: 8000 }), h: h('input', { class: 'input', type: 'number', value: 800, min: 50, max: 8000 }) };
  startEl.replaceChildren(h('div', { class: 'start-in' },
    h('div', { class: 'start-hero' }, h('h1', {}, '¿Qué quieres diseñar hoy?'), h('p', {}, 'Elige un tamaño para empezar con un lienzo en blanco, o parte de una plantilla.')),
    h('div', { class: 'size-grid' }, SIZES.map(([name, w, hh, ic]) => {
      const r = Math.min(64 / w, 64 / hh);
      return h('button', { class: 'size-card', onclick: () => createDesign(w, hh, name) },
        h('div', { class: 'size-prev' }, h('i', { style: { width: w * r + 'px', height: hh * r + 'px' } }, icon(ic))), h('b', {}, name), h('small', {}, `${w} × ${hh} px`));
    }),
    h('div', { class: 'size-card custom' }, h('div', { class: 'size-prev' }, icon('ruler')), h('b', {}, 'Tamaño personalizado'),
      h('div', { class: 'wh' }, custom.w, '×', custom.h), h('button', { class: 'btn primary small', onclick: () => createDesign(clamp(+custom.w.value || 1200, 50, 8000), clamp(+custom.h.value || 800, 50, 8000), 'Personalizado') }, 'Crear'))),
    h('h2', {}, 'Plantillas'),
    h('div', { class: 'tpl-grid' }, TEMPLATES.map((t) => templateCard(t, () => useTemplate(t)))),
    h('div', { class: 'start-foot' }, h('button', { class: 'btn outline', onclick: () => openDialog() }, icon('folder-open'), 'Abrir diseño…'), h('div', { class: 'recent-box' }))));
  recentSection('draw', openPath)(startEl.querySelector('.recent-box')).then(() => {
    const box = startEl.querySelector('.recent-box');
    if (box.querySelector('.empty')) box.replaceChildren();
  });
}
const tplCache = new Map();
function templateCard(t, onClick) {
  if (!tplCache.has(t.name)) { const d = { ...t.make(), assets: {} }; d.els.forEach((e) => e.type === 'text' && fitText(e)); const s = 260 / Math.max(d.w, d.h); tplCache.set(t.name, { d, s }); }
  const { d, s } = tplCache.get(t.name);
  const c = renderToCanvas(d, s * 2); c.className = 'tpl-canvas';
  // los iconos se cargan de forma asíncrona: se repinta al poco
  setTimeout(() => { const c2 = renderToCanvas(d, s * 2); c.getContext('2d').drawImage(c2, 0, 0); }, 300);
  return h('button', { class: 'tpl', onclick: onClick }, h('div', { class: 'tpl-prev' }, c), h('b', {}, t.name), h('small', {}, `${d.w} × ${d.h}`));
}
function createDesign(w, hh, name = _t('Sin título')) {
  doc = { w, h: hh, bg: { type: 'color', color: '#ffffff' }, els: [], assets: {} };
  meta = { name: name === 'Personalizado' ? _t('Sin título') : _t(name), path: null }; tb.setName(meta.name);
  openEditor();
}
function useTemplate(t) {
  const d = t.make();
  for (const e of d.els) { e.id = uid(); if (e.type === 'text') fitText(e); }
  doc = { ...d, assets: {} }; meta = { name: _t(t.name), path: null }; tb.setName(meta.name);
  openEditor();
}
async function applyTemplate(t) {
  if (doc.els.length && !(await confirmDialog('Usar plantilla', 'La plantilla sustituirá el diseño actual (puedes deshacerlo). ¿Continuar?', 'Usar plantilla'))) return;
  const d = t.make();
  for (const e of d.els) { e.id = uid(); if (e.type === 'text') fitText(e); }
  Object.assign(doc, { w: d.w, h: d.h, bg: d.bg, els: d.els }); sel = []; fitMode = true; commit(); layout();
}
function openEditor() {
  app.classList.remove('start-mode'); startEl.replaceChildren();
  sel = []; editing = null; hist = []; hi = -1; fitMode = true;
  commit(); setDirty(false); layout(); stage.focus();
}

/* ---------- Distribución y zoom */
function layout() {
  if (!doc) return;
  if (fitMode) { const r = stage.getBoundingClientRect(); zoom = clamp(Math.min((r.width - 80) / doc.w, (r.height - 80) / doc.h), 0.02, 4); }
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(doc.w * zoom * dpr); canvas.height = Math.round(doc.h * zoom * dpr);
  canvas.style.width = doc.w * zoom + 'px'; canvas.style.height = doc.h * zoom + 'px';
  pageWrap.style.width = doc.w * zoom + 'px'; pageWrap.style.height = doc.h * zoom + 'px';
  zoomLabel.textContent = Math.round(zoom * 100) + ' %';
  renderCanvas(); renderOverlay();
}
function setZoom(z, anchor) {
  const old = zoom; zoom = clamp(z, 0.05, 6); fitMode = false;
  const r = stage.getBoundingClientRect(); const ax = anchor ? anchor.x - r.left : r.width / 2; const ay = anchor ? anchor.y - r.top : r.height / 2;
  const sx = (stage.scrollLeft + ax) / old; const sy = (stage.scrollTop + ay) / old;
  layout(); stage.scrollLeft = sx * zoom - ax; stage.scrollTop = sy * zoom - ay;
}
new ResizeObserver(() => fitMode && layout()).observe(stage);
stage.addEventListener('wheel', (e) => { if (!doc || !(e.ctrlKey || e.metaKey)) return; e.preventDefault(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), { x: e.clientX, y: e.clientY }); }, { passive: false });

let raf = 0;
function scheduleRender() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { renderCanvas(); }); }
function renderCanvas() {
  if (!doc) return;
  const ctx = canvas.getContext('2d'); const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawDoc(ctx, doc, zoom * dpr, { skip: editing });
}
function renderAll() { if (!doc) return; renderCanvas(); renderOverlay(); renderPanel(); renderProps(); }

/* ---------- Superposición: selección, asas y guías */
let hoverId = null; let guides = [];
function boxEl(e, cls) {
  return h('div', { class: cls, style: { left: e.x * zoom + 'px', top: e.y * zoom + 'px', width: e.w * zoom + 'px', height: e.h * zoom + 'px', transform: `rotate(${e.rot || 0}deg)` } });
}
function renderOverlay() {
  overlay.replaceChildren();
  if (!doc) return;
  for (const g of guides) overlay.append(h('div', { class: 'guide ' + g.axis, style: g.axis === 'v' ? { left: g.pos * zoom + 'px' } : { top: g.pos * zoom + 'px' } }));
  const hov = hoverId && !sel.includes(hoverId) && byId(hoverId);
  if (hov && !hov.hidden) overlay.append(boxEl(hov, 'hoverbox'));
  const els = selected();
  if (els.length > 1) {
    for (const e of els) overlay.append(boxEl(e, 'selbox multi'));
    const b = bbox(els); overlay.append(boxEl({ ...b, rot: 0 }, 'groupbox'));
    return;
  }
  const e = els[0]; if (!e || e.id === editing) return;
  const box = boxEl(e, 'selbox' + (e.locked ? ' locked' : ''));
  if (!e.locked) {
    const isLine = e.type === 'shape' && e.shape === 'line'; const isText = e.type === 'text';
    const hs = isLine ? ['w', 'e'] : isText ? ['nw', 'ne', 'se', 'sw', 'w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    for (const k of hs) box.append(h('div', { class: 'hd h-' + k, dataset: { h: k } }));
    box.append(h('div', { class: 'hd-rot', dataset: { h: 'rot' }, title: 'Girar' }, icon('rotate-cw')));
  } else box.append(h('div', { class: 'lock-badge' }, icon('lock')));
  box.append(h('div', { class: 'dim-badge' }, `${Math.round(e.w)} × ${Math.round(e.h)}`));
  overlay.append(box);
}
function bbox(els) {
  let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
  for (const e of els) {
    const c = { x: e.x + e.w / 2, y: e.y + e.h / 2 }; const a = rad(e.rot || 0);
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = c.x + (dx * e.w / 2) * Math.cos(a) - (dy * e.h / 2) * Math.sin(a); const py = c.y + (dx * e.w / 2) * Math.sin(a) + (dy * e.h / 2) * Math.cos(a);
      x1 = Math.min(x1, px); y1 = Math.min(y1, py); x2 = Math.max(x2, px); y2 = Math.max(y2, py);
    }
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/* ---------- Ratón: seleccionar, mover, redimensionar, girar */
const toDoc = (ev) => { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left) / zoom, y: (ev.clientY - r.top) / zoom }; };
function hit(p) {
  for (let i = doc.els.length - 1; i >= 0; i--) {
    const e = doc.els[i]; if (e.hidden) continue;
    const a = rad(-(e.rot || 0)); const dx = p.x - (e.x + e.w / 2); const dy = p.y - (e.y + e.h / 2);
    const lx = dx * Math.cos(a) - dy * Math.sin(a); const ly = dx * Math.sin(a) + dy * Math.cos(a);
    const tol = 6 / zoom;
    if (Math.abs(lx) <= e.w / 2 + tol && Math.abs(ly) <= Math.max(e.h / 2, 8 / zoom) + tol) return e;
  }
  return null;
}
let drag = null;
stage.addEventListener('pointerdown', (ev) => {
  if (!doc || ev.button !== 0) return;
  if (editing && ev.target.closest('.text-edit')) return;
  if (editing) finishEdit();
  const p = toDoc(ev);
  const hd = ev.target.closest('[data-h]')?.dataset.h;
  const e0 = selected()[0];
  if (hd && e0) { startTransform(ev, e0, hd, p); return; }
  const target = hit(p);
  if (!target) { if (!ev.shiftKey) sel = []; renderAll(); startMarquee(ev, p); return; }
  if (ev.shiftKey) { sel = sel.includes(target.id) ? sel.filter((x) => x !== target.id) : [...sel, target.id]; renderAll(); return; }
  if (!sel.includes(target.id)) sel = [target.id];
  renderAll();
  const els = selected().filter((e) => !e.locked); if (!els.length) return;
  drag = { kind: 'move', start: p, orig: els.map((e) => ({ e, x: e.x, y: e.y })), moved: false, dup: ev.altKey };
  stage.setPointerCapture(ev.pointerId);
});
function startTransform(ev, e, hd, p) {
  drag = { kind: hd === 'rot' ? 'rot' : 'resize', hd, e, o: { ...e }, start: p, moved: false };
  stage.setPointerCapture(ev.pointerId);
}
function startMarquee(ev, p) { drag = { kind: 'marquee', start: p, base: [...sel] }; stage.setPointerCapture(ev.pointerId); }
stage.addEventListener('pointermove', (ev) => {
  if (!doc) return;
  const p = toDoc(ev);
  if (!drag) { const t = hit(p); const id = t?.id || null; if (id !== hoverId) { hoverId = id; renderOverlay(); } return; }
  const dx = p.x - drag.start.x; const dy = p.y - drag.start.y;
  if (!drag.moved && Math.hypot(dx, dy) * zoom < 3) return;
  drag.moved = true;
  if (drag.kind === 'move') {
    let mx = dx; let my = dy;
    if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) my = 0; else mx = 0; }
    const b0 = bbox(drag.orig.map((o) => ({ ...o.e, x: o.x, y: o.y })));
    const s = snapMove({ x: b0.x + mx, y: b0.y + my, w: b0.w, h: b0.h }, drag.orig.map((o) => o.e.id), ev.altKey && !drag.dup);
    mx += s.dx; my += s.dy; guides = s.guides;
    for (const o of drag.orig) { o.e.x = o.x + mx; o.e.y = o.y + my; }
  } else if (drag.kind === 'resize') resizeEl(drag, p, ev.shiftKey);
  else if (drag.kind === 'rot') {
    const e = drag.e; const c = { x: e.x + e.w / 2, y: e.y + e.h / 2 };
    let ang = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90;
    if (ev.shiftKey) ang = Math.round(ang / 15) * 15; else for (const k of [0, 90, 180, 270, 360, -90]) if (Math.abs(ang - k) < 4) ang = k;
    e.rot = ((Math.round(ang) % 360) + 360) % 360;
  } else if (drag.kind === 'marquee') {
    const r = { x: Math.min(drag.start.x, p.x), y: Math.min(drag.start.y, p.y), w: Math.abs(dx), h: Math.abs(dy) };
    sel = [...new Set([...drag.base, ...doc.els.filter((e) => !e.hidden && !e.locked && (() => { const b = bbox([e]); return b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h; })()).map((e) => e.id)])];
    renderCanvas(); renderOverlay();
    overlay.append(h('div', { class: 'marquee', style: { left: r.x * zoom + 'px', top: r.y * zoom + 'px', width: r.w * zoom + 'px', height: r.h * zoom + 'px' } }));
    return;
  }
  renderCanvas(); renderOverlay();
});
stage.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag; drag = null; guides = [];
  if (d.moved && d.kind !== 'marquee') commit(); else renderAll();
});
stage.addEventListener('dblclick', (ev) => {
  if (!doc) return;
  const t = hit(toDoc(ev));
  if (t?.type === 'text' && !t.locked) startEdit(t);
  else if (t?.type === 'image') imageCropHint();
});
stage.addEventListener('contextmenu', (ev) => {
  if (!doc) return; ev.preventDefault();
  const t = hit(toDoc(ev));
  if (t && !sel.includes(t.id)) { sel = [t.id]; renderAll(); }
  if (!sel.length) return contextMenu(ev, [{ label: 'Pegar', icon: 'clipboard-paste', kbd: `${modKey()}+V`, onClick: () => paste() }, { label: 'Fondo…', icon: 'paint-bucket', onClick: () => { leftTab = 'bg'; renderPanel(); } }]);
  contextMenu(ev, [
    { label: 'Copiar', icon: 'copy', kbd: `${modKey()}+C`, onClick: () => copy() }, { label: 'Pegar', icon: 'clipboard-paste', kbd: `${modKey()}+V`, onClick: () => paste() },
    { label: 'Duplicar', icon: 'copy-plus', kbd: `${modKey()}+D`, onClick: () => duplicate() }, '-',
    { label: 'Traer al frente', icon: 'bring-to-front', kbd: `${modKey()}+]`, onClick: () => arrange('front') }, { label: 'Enviar al fondo', icon: 'send-to-back', kbd: `${modKey()}+[`, onClick: () => arrange('back') },
    { label: selected().every((e) => e.locked) ? 'Desbloquear' : 'Bloquear', icon: 'lock', onClick: () => toggleLock() }, '-',
    { label: 'Eliminar', icon: 'trash-2', danger: true, kbd: 'Supr', onClick: () => removeSel() }]);
});
function snapMove(b, ids, off) {
  if (off) return { dx: 0, dy: 0, guides: [] };
  const th = 6 / zoom; const xs = [0, doc.w / 2, doc.w]; const ys = [0, doc.h / 2, doc.h];
  for (const e of doc.els) { if (ids.includes(e.id) || e.hidden) continue; const o = bbox([e]); xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
  const best = (vals, cands) => { let r = null; for (const v of vals) for (const c of cands) { const d = c - v; if (Math.abs(d) <= th && (!r || Math.abs(d) < Math.abs(r.d))) r = { d, c }; } return r; };
  const sx = best([b.x, b.x + b.w / 2, b.x + b.w], xs); const sy = best([b.y, b.y + b.h / 2, b.y + b.h], ys);
  const g = []; if (sx) g.push({ axis: 'v', pos: sx.c }); if (sy) g.push({ axis: 'h', pos: sy.c });
  return { dx: sx?.d || 0, dy: sy?.d || 0, guides: g };
}
function resizeEl(d, p, shift) {
  const e = d.e; const o = d.o; const a = rad(o.rot || 0);
  const c0 = { x: o.x + o.w / 2, y: o.y + o.h / 2 };
  const vx = p.x - c0.x; const vy = p.y - c0.y;
  const lx = vx * Math.cos(-a) - vy * Math.sin(-a); const ly = vx * Math.sin(-a) + vy * Math.cos(-a);
  const hx = d.hd.includes('e') ? 1 : d.hd.includes('w') ? -1 : 0; const hy = d.hd.includes('s') ? 1 : d.hd.startsWith('n') ? -1 : 0;
  let nw = hx ? Math.max(8, hx > 0 ? lx + o.w / 2 : o.w / 2 - lx) : o.w;
  let nh = hy ? Math.max(8, hy > 0 ? ly + o.h / 2 : o.h / 2 - ly) : o.h;
  const corner = hx && hy;
  const keep = corner && (e.type !== 'shape' || shift) || (e.type === 'shape' && !corner && false);
  if (keep) { const s = Math.max(nw / o.w, nh / o.h); nw = o.w * s; nh = o.h * s; }
  if (e.type === 'text') {
    if (corner) { const s = nw / o.w; e.size = Math.max(4, Math.round(o.size * s * 10) / 10); e.pad = (o.pad || 0) * s; if (o.strokeW) e.strokeW = o.strokeW * s; }
    e.w = nw; fitText(e); nh = e.h;
  } else { e.w = nw; e.h = nh; }
  const cxl = hx ? (hx > 0 ? -o.w / 2 + nw / 2 : o.w / 2 - nw / 2) : 0;
  const cyl = hy ? (hy > 0 ? -o.h / 2 + nh / 2 : o.h / 2 - nh / 2) : (e.type === 'text' ? -o.h / 2 + nh / 2 : 0);
  const cx = c0.x + cxl * Math.cos(a) - cyl * Math.sin(a); const cy = c0.y + cxl * Math.sin(a) + cyl * Math.cos(a);
  e.x = cx - e.w / 2; e.y = cy - e.h / 2;
}

/* ---------- Edición de textos sobre el lienzo */
function startEdit(e) {
  editing = e.id; sel = [e.id];
  const ta = h('textarea', { class: 'text-edit', spellcheck: false });
  ta.value = e.text;
  Object.assign(ta.style, {
    left: e.x * zoom + 'px', top: e.y * zoom + 'px', width: e.w * zoom + 'px', height: e.h * zoom + 'px', transform: `rotate(${e.rot || 0}deg)`,
    font: fontOf(e, zoom), lineHeight: e.lh, letterSpacing: (e.ls || 0) * zoom + 'px', color: e.color, textAlign: e.align, padding: (e.pad || 0) * zoom + 'px',
    textTransform: e.upper ? 'uppercase' : 'none', background: e.bg || 'transparent', borderRadius: (e.radius ?? e.size * 0.25) * zoom + 'px', opacity: e.opacity ?? 1,
  });
  ta.addEventListener('input', () => { e.text = ta.value; fitText(e); ta.style.height = e.h * zoom + 'px'; });
  ta.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); finishEdit(); } ev.stopPropagation(); });
  ta.addEventListener('blur', () => setTimeout(() => editing === e.id && finishEdit(), 0));
  renderCanvas(); renderOverlay(); overlay.append(ta);
  ta.focus(); ta.select();
}
function finishEdit() {
  const e = byId(editing); editing = null;
  if (e && !e.text.trim()) { doc.els = doc.els.filter((x) => x !== e); sel = []; }
  commit(); stage.focus();
}

/* ---------- Crear elementos */
function addEl(e, { center = true } = {}) {
  e.id = uid(); e.rot ??= 0; e.opacity ??= 1;
  if (e.type === 'text') fitText(e);
  if (center) { e.x = (doc.w - e.w) / 2; e.y = (doc.h - e.h) / 2; }
  // si ya hay algo justo ahí, se desplaza un poco para que se vea
  while (doc.els.some((o) => Math.abs(o.x - e.x) < 2 && Math.abs(o.y - e.y) < 2)) { e.x += doc.w * 0.03; e.y += doc.w * 0.03; }
  doc.els.push(e); sel = [e.id]; commit();
  return e;
}
const base = () => Math.min(doc.w, doc.h);
function addText(kind) {
  const k = base();
  const presets = {
    title: { text: 'Añade un título', size: Math.round(k * 0.1), weight: 800, font: 'Montserrat Variable', w: doc.w * 0.8 },
    subtitle: { text: 'Añade un subtítulo', size: Math.round(k * 0.06), weight: 600, font: 'Inter Variable', w: doc.w * 0.7 },
    body: { text: 'Añade un párrafo de texto', size: Math.round(k * 0.035), weight: 400, font: 'Inter Variable', w: doc.w * 0.6, lh: 1.4 },
  };
  const p = presets[kind] || presets.body;
  const e = addEl({ type: 'text', color: '#111827', align: 'center', lh: 1.2, ls: 0, upper: false, pad: 0, italic: false, ...p });
  setTimeout(() => startEdit(e), 30);
}
function addCombo(c) {
  const k = base(); const g = uid();
  const a = { type: 'text', align: 'center', lh: 1.1, ls: 0, pad: 0, italic: false, ...c[0], size: Math.round(k * c[0].size), w: doc.w * 0.8, group: g };
  const b = { type: 'text', align: 'center', lh: 1.3, ls: 0, pad: 0, italic: false, ...c[1], size: Math.round(k * c[1].size), w: doc.w * 0.8, group: g };
  fitText(a); fitText(b);
  const total = a.h + b.h + k * 0.02; const y0 = (doc.h - total) / 2;
  Object.assign(a, { id: uid(), x: doc.w * 0.1, y: y0, rot: 0, opacity: 1 }); Object.assign(b, { id: uid(), x: doc.w * 0.1, y: y0 + a.h + k * 0.02, rot: 0, opacity: 1 });
  doc.els.push(a, b); sel = [a.id, b.id]; commit();
}
function addShape(shape) {
  const k = base() * 0.32;
  const e = { type: 'shape', shape: shape === 'round' ? 'rect' : shape, radius: shape === 'round' ? k * 0.18 : 0, w: k, h: k, fill: '#6366f1', fill2: null, gAngle: 135, stroke: null, sw: 0 };
  if (shape === 'line') Object.assign(e, { w: base() * 0.4, h: 12, fill: null, stroke: '#111827', sw: Math.max(3, Math.round(base() * 0.006)) });
  if (shape === 'arrow') Object.assign(e, { w: k * 1.4, h: k * 0.6 });
  if (shape === 'triangle') e.fill = '#f59e0b'; if (shape === 'ellipse') e.fill = '#ec4899'; if (shape === 'star') e.fill = '#fbbf24'; if (shape === 'heart') e.fill = '#f43f5e'; if (shape === 'blob') e.fill = '#22d3ee';
  addEl(e);
}
function addIcon(name) { const k = base() * 0.2; addEl({ type: 'icon', name, w: k, h: k, color: '#111827', sw: 2 }); }
function readAsDataURL(bytes, type) { return new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(new Blob([bytes], { type })); }); }
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
async function addAsset(bytes, name) {
  const url = await readAsDataURL(bytes, MIME[extOf(name)] || 'image/png');
  const id = 'a' + uid(); doc.assets[id] = url;
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('No se pudo leer la imagen')); i.src = url; });
  imgCache.set(url, im);
  return { id, w: im.naturalWidth || 800, h: im.naturalHeight || 600 };
}
async function addImage(bytes, name) {
  try {
    const a = await addAsset(bytes, name);
    const s = Math.min((doc.w * 0.6) / a.w, (doc.h * 0.6) / a.h, 1);
    addEl({ type: 'image', asset: a.id, w: a.w * s, h: a.h * s, radius: 0, f: [...FILTERS.none], fname: 'none' });
    if (leftTab === 'images') renderPanel();
  } catch (err) { toast(err.message, 'error'); }
}
async function pickImage(asBg = false) {
  const f = await astro.file.open({ title: 'Elegir imagen', filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }] });
  if (!f) return;
  const bytes = typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data;
  if (asBg) { const a = await addAsset(bytes, f.name); doc.bg = { type: 'image', asset: a.id, dim: 0 }; commit(); } else addImage(bytes, f.name);
}
function imageCropHint() { toast('Usa «Encuadre» en el panel derecho para mover la imagen dentro de su marco', 'info', 'crop'); }

/* ---------- Acciones de edición */
function removeSel() { if (!sel.length) return; doc.els = doc.els.filter((e) => !sel.includes(e.id)); sel = []; commit(); }
function copy() { const els = selected(); if (!els.length) return; clipboard = JSON.stringify({ els, assets: Object.fromEntries(els.filter((e) => e.asset).map((e) => [e.asset, doc.assets[e.asset]])) }); }
function paste() {
  if (!clipboard || !doc) return;
  const c = JSON.parse(clipboard); Object.assign(doc.assets, c.assets);
  const off = base() * 0.03; sel = [];
  for (const e of c.els) { const n = { ...e, id: uid(), x: e.x + off, y: e.y + off }; doc.els.push(n); sel.push(n.id); }
  clipboard = JSON.stringify({ els: c.els.map((e) => ({ ...e, x: e.x + off, y: e.y + off })), assets: c.assets });
  commit();
}
function duplicate() { copy(); paste(); }
function arrange(where) {
  const ids = new Set(sel); const moving = doc.els.filter((e) => ids.has(e.id)); const rest = doc.els.filter((e) => !ids.has(e.id));
  if (where === 'front') doc.els = [...rest, ...moving];
  else if (where === 'back') doc.els = [...moving, ...rest];
  else {
    const arr = [...doc.els];
    const order = where === 'up' ? [...arr.keys()].reverse() : [...arr.keys()];
    for (const i of order) { if (!ids.has(arr[i].id)) continue; const j = where === 'up' ? i + 1 : i - 1; if (j < 0 || j >= arr.length || ids.has(arr[j].id)) continue; [arr[i], arr[j]] = [arr[j], arr[i]]; }
    doc.els = arr;
  }
  commit();
}
function toggleLock() { const els = selected(); const lock = !els.every((e) => e.locked); els.forEach((e) => { e.locked = lock; }); commit(); }
function alignTo(where) {
  const els = selected().filter((e) => !e.locked); if (!els.length) return;
  const ref = els.length > 1 ? bbox(els) : { x: 0, y: 0, w: doc.w, h: doc.h };
  for (const e of els) {
    const b = bbox([e]); let dx = 0; let dy = 0;
    if (where === 'left') dx = ref.x - b.x; if (where === 'hcenter') dx = ref.x + ref.w / 2 - (b.x + b.w / 2); if (where === 'right') dx = ref.x + ref.w - (b.x + b.w);
    if (where === 'top') dy = ref.y - b.y; if (where === 'vcenter') dy = ref.y + ref.h / 2 - (b.y + b.h / 2); if (where === 'bottom') dy = ref.y + ref.h - (b.y + b.h);
    e.x += dx; e.y += dy;
  }
  commit();
}
function nudge(dx, dy) { const els = selected().filter((e) => !e.locked); if (!els.length) return; els.forEach((e) => { e.x += dx; e.y += dy; }); commit(); }

/* ============================================================ Panel izquierdo */
const TABS = [['templates', 'layout-template', 'Plantillas'], ['text', 'type', 'Texto'], ['elements', 'shapes', 'Elementos'], ['images', 'image', 'Imágenes'], ['bg', 'paint-bucket', 'Fondo'], ['layers', 'layers', 'Capas']];
let iconQuery = '';
function renderPanel() {
  rail.replaceChildren(...TABS.map(([id, ic, label]) => h('button', { class: 'rail-btn' + (leftTab === id ? ' on' : ''), onclick: () => { leftTab = leftTab === id && !workspace.classList.contains('nopanel') ? id : id; workspace.classList.remove('nopanel'); renderPanel(); } }, icon(ic), h('span', {}, label))));
  if (!doc) return;
  const title = (t, extra) => h('div', { class: 'lp-head' }, h('h3', {}, t), extra || null, h('button', { class: 'icon-btn', title: 'Ocultar panel', onclick: () => { workspace.classList.add('nopanel'); fitMode && setTimeout(layout, 0); } }, icon('panel-left-close')));
  const body = [];
  if (leftTab === 'templates') {
    body.push(title('Plantillas'), h('p', { class: 'muted' }, 'Elige una plantilla y personalízala. Sustituye el diseño actual (puedes deshacer).'),
      h('div', { class: 'lp-tpls' }, TEMPLATES.map((t) => templateCard(t, () => applyTemplate(t)))));
  } else if (leftTab === 'text') {
    const combos = [
      [{ text: 'GRAN OFERTA', font: 'Anton', weight: 400, size: 0.14, color: '#111827' }, { text: 'Solo por tiempo limitado', font: 'Inter Variable', weight: 500, size: 0.04, color: '#4b5563' }],
      [{ text: 'Feliz día', font: 'Pacifico', weight: 400, size: 0.11, color: '#db2777' }, { text: 'CON CARIÑO', font: 'Montserrat Variable', weight: 700, size: 0.035, color: '#111827', ls: 6 }],
      [{ text: 'Elegancia', font: 'Playfair Display Variable', weight: 600, italic: true, size: 0.1, color: '#1f2937' }, { text: 'colección de otoño', font: 'Lora Variable', weight: 400, size: 0.04, color: '#6b7280' }],
      [{ text: 'NOVEDAD', font: 'Bebas Neue', weight: 400, size: 0.15, color: '#4f46e5', ls: 4 }, { text: 'Descubre todo lo nuevo', font: 'Space Grotesk Variable', weight: 600, size: 0.04, color: '#111827' }],
    ];
    body.push(title('Texto'),
      h('button', { class: 'add-txt t1', onclick: () => addText('title') }, 'Añadir un título'),
      h('button', { class: 'add-txt t2', onclick: () => addText('subtitle') }, 'Añadir un subtítulo'),
      h('button', { class: 'add-txt t3', onclick: () => addText('body') }, 'Añadir un párrafo de texto'),
      h('h4', {}, 'Combinaciones de fuentes'),
      h('div', { class: 'combos' }, combos.map((c) => h('button', { class: 'combo', onclick: () => addCombo(c) },
        h('span', { style: { fontFamily: `"${c[0].font}"`, fontWeight: c[0].weight, fontStyle: c[0].italic ? 'italic' : 'normal', color: c[0].color, fontSize: '26px', letterSpacing: (c[0].ls || 0) / 3 + 'px' } }, c[0].text),
        h('small', { style: { fontFamily: `"${c[1].font}"`, fontWeight: c[1].weight, color: c[1].color, letterSpacing: (c[1].ls || 0) / 3 + 'px' } }, c[1].text)))));
  } else if (leftTab === 'elements') {
    const q = h('input', { class: 'input', placeholder: 'Buscar iconos (en inglés: heart, star, car…)', value: iconQuery });
    const grid = h('div', { class: 'icon-grid' });
    const fill = () => {
      const t = iconQuery.trim().toLowerCase().replace(/\s+/g, '-');
      const names = t ? Object.keys(LUCIDE).map((k) => k.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()).filter((n) => n.includes(t)).slice(0, 96) : POPULAR_ICONS;
      grid.replaceChildren(...(names.length ? names.map((n) => h('button', { class: 'ic', title: n, onclick: () => addIcon(n) }, icon(n))) : [h('p', { class: 'muted' }, 'Sin resultados.')]));
    };
    q.addEventListener('input', () => { iconQuery = q.value; fill(); }); fill();
    body.push(title('Elementos'), h('h4', {}, 'Formas'),
      h('div', { class: 'shape-grid' }, SHAPES.map(([s, ic, label]) => h('button', { class: 'shp', title: label, onclick: () => addShape(s) }, icon(ic)))),
      h('h4', {}, 'Iconos'), q, grid);
  } else if (leftTab === 'images') {
    const used = Object.entries(doc.assets);
    body.push(title('Imágenes'),
      h('button', { class: 'btn primary wide', onclick: () => pickImage() }, icon('upload'), 'Subir imagen'),
      h('p', { class: 'muted' }, 'También puedes arrastrar imágenes al lienzo o pegarlas con ' + modKey() + '+V.'),
      used.length ? h('h4', {}, 'En este diseño') : null,
      h('div', { class: 'img-grid' }, used.map(([id, src]) => h('button', { class: 'img-th', title: 'Añadir de nuevo', onclick: () => { const im = getImg(src); const w = im?.naturalWidth || 400; const hh = im?.naturalHeight || 300; const s = Math.min((doc.w * 0.5) / w, (doc.h * 0.5) / hh, 1); addEl({ type: 'image', asset: id, w: w * s, h: hh * s, radius: 0, f: [...FILTERS.none], fname: 'none' }); } }, h('img', { src })))));
  } else if (leftTab === 'bg') {
    const bg = doc.bg;
    body.push(title('Fondo'), h('h4', {}, 'Color'),
      h('div', { class: 'sw-grid' }, ['#ffffff', '#f8fafc', '#f1f5f9', '#fef3c7', '#fce7f3', '#e0e7ff', '#dcfce7', '#cffafe', '#111827', '#0f172a', '#1e1b4b', '#4f46e5', '#db2777', '#f97316', '#fde047', '#10b981'].map((c) =>
        h('button', { class: 'sw' + (bg.type === 'color' && bg.color === c ? ' on' : ''), style: { background: c }, onclick: () => { doc.bg = { type: 'color', color: c }; commit(); } })),
      h('button', { class: 'sw more', title: 'Más colores', onclick: (e) => colorPopover(e.currentTarget, { onPick: (c) => { doc.bg = { type: 'color', color: c }; commit(); } }) }, icon('plus'))),
      h('h4', {}, 'Degradados'),
      h('div', { class: 'grad-grid' }, GRADIENTS.map(([a, b]) => h('button', { class: 'grad' + (bg.type === 'gradient' && bg.c1 === a && bg.c2 === b ? ' on' : ''), style: { background: `linear-gradient(135deg, ${a}, ${b})` }, onclick: () => { doc.bg = { type: 'gradient', c1: a, c2: b, angle: 135 }; commit(); } }))),
      bg.type === 'gradient' ? h('div', { class: 'prop-row' }, h('label', {}, 'Ángulo'), range(0, 360, 1, bg.angle ?? 135, (v) => { bg.angle = v; renderCanvas(); }, commit)) : null,
      h('h4', {}, 'Imagen'),
      h('button', { class: 'btn outline wide', onclick: () => pickImage(true) }, icon('image-plus'), bg.type === 'image' ? 'Cambiar imagen de fondo' : 'Usar una imagen de fondo'),
      bg.type === 'image' ? h('div', { class: 'prop-row' }, h('label', {}, 'Oscurecer'), range(0, 0.8, 0.05, bg.dim || 0, (v) => { bg.dim = v; renderCanvas(); }, commit)) : null);
  } else if (leftTab === 'layers') {
    body.push(title('Capas'), doc.els.length ? h('div', { class: 'layers' }, [...doc.els].reverse().map((e) => layerRow(e))) : h('p', { class: 'muted' }, 'Aún no hay elementos.'));
  }
  panel.replaceChildren(...body.filter(Boolean));
}
function layerName(e) {
  if (e.type === 'text') return (e.text || '').split('\n')[0].slice(0, 40) || _t('Texto');
  if (e.type === 'shape') return SHAPES.find((s) => s[0] === e.shape || (s[0] === 'round' && e.shape === 'rect' && e.radius))?.[2] || 'Forma';
  if (e.type === 'icon') return _t('Icono') + ' · ' + e.name;
  return 'Imagen';
}
function layerRow(e) {
  const ic = { text: 'type', shape: 'shapes', icon: 'smile', image: 'image' }[e.type];
  const row = h('div', { class: 'layer' + (sel.includes(e.id) ? ' on' : '') + (e.hidden ? ' hidden' : ''), draggable: true, onclick: (ev) => { sel = ev.shiftKey ? [...new Set([...sel, e.id])] : [e.id]; renderAll(); } },
    h('span', { class: 'l-ico' }, icon(ic)), h('span', { class: 'l-name', ...(e.type === 'text' ? { 'data-i18n-skip': '' } : {}) }, layerName(e)),
    h('button', { class: 'l-btn', title: e.locked ? 'Desbloquear' : 'Bloquear', onclick: (ev) => { ev.stopPropagation(); e.locked = !e.locked; commit(); } }, icon(e.locked ? 'lock' : 'lock-open')),
    h('button', { class: 'l-btn', title: e.hidden ? 'Mostrar' : 'Ocultar', onclick: (ev) => { ev.stopPropagation(); e.hidden = !e.hidden; commit(); } }, icon(e.hidden ? 'eye-off' : 'eye')));
  row.addEventListener('dragstart', (ev) => { ev.dataTransfer.setData('text/x-layer', e.id); });
  row.addEventListener('dragover', (ev) => { if (ev.dataTransfer.types.includes('text/x-layer')) { ev.preventDefault(); row.classList.add('drop'); } });
  row.addEventListener('dragleave', () => row.classList.remove('drop'));
  row.addEventListener('drop', (ev) => {
    ev.preventDefault(); const src = byId(ev.dataTransfer.getData('text/x-layer')); if (!src || src === e) return;
    doc.els = doc.els.filter((x) => x !== src); const i = doc.els.indexOf(e); doc.els.splice(i + 1, 0, src); commit();
  });
  return row;
}

/* ============================================================ Panel derecho (propiedades) */
function range(min, max, step, val, onInput, onChange) {
  const r = h('input', { type: 'range', min, max, step, value: val });
  r.addEventListener('input', () => onInput(+r.value)); r.addEventListener('change', () => onChange(+r.value));
  return r;
}
function num(val, onChange, { min = -99999, max = 99999, step = 1, suffix } = {}) {
  const i = h('input', { class: 'input num', type: 'number', value: Math.round(val * 10) / 10, min, max, step });
  i.addEventListener('change', () => { const v = parseFloat(i.value); if (Number.isFinite(v)) onChange(clamp(v, min, max)); });
  return suffix ? h('div', { class: 'num-wrap' }, i, h('span', {}, suffix)) : i;
}
function colorBtn(val, onPick, { allowNone, title = 'Color' } = {}) {
  return h('button', { class: 'cbtn' + (val ? '' : ' none'), title, style: { background: val || 'transparent' }, onclick: (e) => colorPopover(e.currentTarget, { onPick, allowNone }) });
}
const toggle = (on, ic, title, fn) => h('button', { class: 'tg' + (on ? ' on' : ''), title, onclick: fn }, icon(ic));
const section = (t, ...c) => h('div', { class: 'psec' }, h('h4', {}, t), ...c);
const row = (label, ...c) => h('div', { class: 'prop-row' }, h('label', {}, label), ...c);
function set(e, patch, refit = e.type === 'text') { Object.assign(e, patch); if (refit) fitText(e); commit(); }
function renderProps() {
  if (!doc) return;
  const els = selected();
  const out = [];
  if (!els.length) {
    out.push(h('div', { class: 'rp-head' }, h('b', {}, 'Diseño')),
      section('Tamaño', h('div', { class: 'xy' }, num(doc.w, (v) => resizeDoc(v, doc.h), { min: 50, max: 8000, suffix: 'An' }), num(doc.h, (v) => resizeDoc(doc.w, v), { min: 50, max: 8000, suffix: 'Al' })),
        h('button', { class: 'btn outline wide', onclick: () => resizeDialog() }, icon('scaling'), 'Cambiar tamaño…')),
      section('Fondo', h('button', { class: 'btn outline wide', onclick: () => { leftTab = 'bg'; workspace.classList.remove('nopanel'); renderPanel(); } }, icon('paint-bucket'), 'Editar fondo')),
      section('Consejos', h('ul', { class: 'tips' },
        h('li', {}, 'Doble clic en un texto para editarlo.'), h('li', {}, 'Mayús + arrastrar: mover en línea recta. Alt: sin imanes.'),
        h('li', {}, `${modKey()} + rueda: zoom. Flechas: mover (Mayús ×10).`), h('li', {}, 'Arrastra en vacío para seleccionar varios.'))));
    props.replaceChildren(...out); return;
  }
  const e = els[0]; const multi = els.length > 1;
  const typeName = multi ? `${els.length} elementos` : { text: 'Texto', shape: 'Forma', image: 'Imagen', icon: 'Icono' }[e.type];
  out.push(h('div', { class: 'rp-head' }, h('b', {}, typeName),
    h('div', { class: 'rp-acts' },
      h('button', { class: 'icon-btn', title: 'Duplicar', onclick: duplicate }, icon('copy-plus')),
      h('button', { class: 'icon-btn', title: e.locked ? 'Desbloquear' : 'Bloquear', onclick: toggleLock }, icon(e.locked ? 'lock' : 'lock-open')),
      h('button', { class: 'icon-btn danger', title: 'Eliminar', onclick: removeSel }, icon('trash-2')))));
  if (!multi && e.type === 'text') {
    const font = h('select', { class: 'select font-sel' }, FONTS.map(([f, label]) => h('option', { value: f, selected: e.font === f, style: { fontFamily: `"${f}"` } }, label)));
    font.style.fontFamily = `"${e.font}"`;
    font.onchange = () => set(e, { font: font.value });
    out.push(section('Texto', font,
      h('div', { class: 'tools' }, num(e.size, (v) => set(e, { size: v }), { min: 4, max: 2000, suffix: 'px' }),
        colorBtn(e.color, (c) => set(e, { color: c, color2: null }, false), { title: 'Color del texto' }),
        toggle(e.weight >= 700, 'bold', 'Negrita', () => set(e, { weight: e.weight >= 700 ? 400 : 800 })),
        toggle(e.italic, 'italic', 'Cursiva', () => set(e, { italic: !e.italic })),
        toggle(e.upper, 'case-upper', 'Mayúsculas', () => set(e, { upper: !e.upper }))),
      h('div', { class: 'tools' }, ...['left', 'center', 'right'].map((a) => toggle(e.align === a, 'align-' + (a === 'center' ? 'center' : a), { left: 'Izquierda', center: 'Centro', right: 'Derecha' }[a], () => set(e, { align: a }, false))),
        h('select', { class: 'select small', title: 'Grosor', onchange: (ev) => set(e, { weight: +ev.target.value }) }, [[300, 'Fina'], [400, 'Normal'], [500, 'Media'], [600, 'Seminegrita'], [700, 'Negrita'], [800, 'Extra'], [900, 'Black']].map(([v, l]) => h('option', { value: v, selected: e.weight === v }, l)))),
      row('Interlineado', range(0.8, 2.5, 0.05, e.lh, (v) => { e.lh = v; fitText(e); renderCanvas(); renderOverlay(); }, commit)),
      row('Espaciado', range(-5, Math.max(40, e.size * 0.3), 0.5, e.ls || 0, (v) => { e.ls = v; fitText(e); renderCanvas(); renderOverlay(); }, commit))),
    section('Efectos',
      row('Sombra', toggle(e.shadow, 'sun-dim', 'Sombra', () => set(e, { shadow: !e.shadow }, false))),
      row('Contorno', toggle(!!e.strokeW, 'pen-line', 'Contorno', () => set(e, { strokeW: e.strokeW ? 0 : Math.max(1, Math.round(e.size * 0.04)), strokeC: e.strokeC || '#000000' }, false)),
        e.strokeW ? colorBtn(e.strokeC, (c) => set(e, { strokeC: c }, false)) : null, e.strokeW ? num(e.strokeW, (v) => set(e, { strokeW: v }, false), { min: 0, max: 200 }) : null),
      row('Fondo', toggle(!!e.bg, 'highlighter', 'Fondo resaltado', () => set(e, { bg: e.bg ? null : '#fde047', pad: e.bg ? 0 : Math.round(e.size * 0.35) })),
        e.bg ? colorBtn(e.bg, (c) => set(e, { bg: c }, false)) : null),
      row('Degradado', toggle(!!e.color2, 'blend', 'Texto con degradado', () => set(e, { color2: e.color2 ? null : '#ec4899' }, false)), e.color2 ? colorBtn(e.color2, (c) => set(e, { color2: c }, false)) : null)));
  }
  if (!multi && e.type === 'shape') {
    const isLine = e.shape === 'line';
    out.push(section(isLine ? 'Línea' : 'Relleno',
      isLine ? null : h('div', { class: 'tools' }, colorBtn(e.fill, (c) => set(e, { fill: c }), { allowNone: true, title: 'Relleno' }),
        toggle(!!e.fill2, 'blend', 'Degradado', () => set(e, { fill2: e.fill2 ? null : '#ec4899', fill: e.fill || '#6366f1' })),
        e.fill2 ? colorBtn(e.fill2, (c) => set(e, { fill2: c })) : null),
      !isLine && e.fill2 ? row('Ángulo', range(0, 360, 1, e.gAngle ?? 135, (v) => { e.gAngle = v; renderCanvas(); }, commit)) : null,
      h('div', { class: 'tools' }, colorBtn(e.stroke, (c) => set(e, { stroke: c, sw: e.sw || 4 }), { allowNone: !isLine, title: 'Borde' }), num(e.sw || 0, (v) => set(e, { sw: v }), { min: 0, max: 300, suffix: 'px' }),
        toggle(e.dash, 'ellipsis', 'Discontinuo', () => set(e, { dash: !e.dash }))),
      e.shape === 'rect' ? row('Esquinas', range(0, Math.min(e.w, e.h) / 2, 1, e.radius || 0, (v) => { e.radius = v; renderCanvas(); }, commit)) : null,
      isLine ? null : row('Sombra', toggle(e.shadow, 'sun-dim', 'Sombra', () => set(e, { shadow: !e.shadow })))));
  }
  if (!multi && e.type === 'image') {
    const f = e.f || FILTERS.none;
    const sl = (i, label, min, max, step) => row(label, range(min, max, step, f[i], (v) => { e.f = [...f]; e.f[i] = v; f[i] = v; e.fname = null; renderCanvas(); }, commit));
    out.push(section('Filtros', h('div', { class: 'filters' }, Object.entries(FILTER_NAMES).map(([k, l]) => h('button', { class: 'flt' + (e.fname === k ? ' on' : ''), onclick: () => set(e, { f: [...FILTERS[k]], fname: k }) }, filterThumb(e, k), h('span', {}, l)))),
      sl(0, 'Brillo', 0.3, 2, 0.02), sl(1, 'Contraste', 0.3, 2, 0.02), sl(2, 'Saturación', 0, 2.5, 0.05), sl(3, 'Desenfoque', 0, 20, 0.5)),
    section('Marco', row('Esquinas', range(0, Math.min(e.w, e.h) / 2, 1, e.radius || 0, (v) => { e.radius = v; renderCanvas(); }, commit)),
      h('div', { class: 'tools' }, toggle(e.circle, 'circle', 'Recortar en círculo / elipse', () => set(e, { circle: !e.circle })), toggle(e.shadow, 'sun-dim', 'Sombra', () => set(e, { shadow: !e.shadow })),
        toggle(e.flipX, 'flip-horizontal-2', 'Voltear', () => set(e, { flipX: !e.flipX })), colorBtn(e.stroke, (c) => set(e, { stroke: c, sw: e.sw || Math.round(base() * 0.01) }), { allowNone: true, title: 'Borde' })),
      row('Encuadre H', range(-1, 1, 0.02, e.ox || 0, (v) => { e.ox = v; renderCanvas(); }, commit)), row('Encuadre V', range(-1, 1, 0.02, e.oy || 0, (v) => { e.oy = v; renderCanvas(); }, commit)),
      h('div', { class: 'tools' }, h('button', { class: 'btn outline small', onclick: () => fitImage(e, 'page') }, icon('maximize'), 'Llenar página'), h('button', { class: 'btn outline small', onclick: () => { doc.bg = { type: 'image', asset: e.asset, dim: 0 }; doc.els = doc.els.filter((x) => x !== e); sel = []; commit(); } }, icon('wallpaper'), 'Usar de fondo'))));
  }
  if (!multi && e.type === 'icon') {
    out.push(section('Icono', h('div', { class: 'tools' }, colorBtn(e.color, (c) => set(e, { color: c })), toggle(e.fillIcon, 'paint-bucket', 'Relleno', () => set(e, { fillIcon: !e.fillIcon })), toggle(e.shadow, 'sun-dim', 'Sombra', () => set(e, { shadow: !e.shadow }))),
      row('Grosor', range(0.5, 4, 0.1, e.sw || 2, (v) => { e.sw = v; renderCanvas(); }, commit))));
  }
  if (!multi) {
    out.push(section('Posición',
      h('div', { class: 'xy' }, num(e.x, (v) => set(e, { x: v }, false), { suffix: 'X' }), num(e.y, (v) => set(e, { y: v }, false), { suffix: 'Y' })),
      h('div', { class: 'xy' }, num(e.w, (v) => set(e, { w: Math.max(4, v) }), { suffix: 'An' }), e.type === 'text' ? num(e.h, () => {}, { suffix: 'Al' }) : num(e.h, (v) => set(e, { h: Math.max(4, v) }, false), { suffix: 'Al' })),
      h('div', { class: 'xy' }, num(e.rot || 0, (v) => set(e, { rot: ((v % 360) + 360) % 360 }, false), { suffix: '°' }), h('div')),
      row('Opacidad', range(0, 1, 0.01, e.opacity ?? 1, (v) => { e.opacity = v; renderCanvas(); }, commit))));
  }
  out.push(section(multi ? 'Alinear entre sí' : 'Alinear en la página',
    h('div', { class: 'tools' }, [['left', 'align-start-vertical'], ['hcenter', 'align-center-vertical'], ['right', 'align-end-vertical'], ['top', 'align-start-horizontal'], ['vcenter', 'align-center-horizontal'], ['bottom', 'align-end-horizontal']].map(([k, ic]) =>
      h('button', { class: 'tg', title: { left: 'Izquierda', hcenter: 'Centro', right: 'Derecha', top: 'Arriba', vcenter: 'Medio', bottom: 'Abajo' }[k], onclick: () => alignTo(k) }, icon(ic))))),
  section('Orden', h('div', { class: 'tools' },
    h('button', { class: 'tg', title: 'Traer al frente', onclick: () => arrange('front') }, icon('bring-to-front')), h('button', { class: 'tg', title: 'Subir', onclick: () => arrange('up') }, icon('arrow-up')),
    h('button', { class: 'tg', title: 'Bajar', onclick: () => arrange('down') }, icon('arrow-down')), h('button', { class: 'tg', title: 'Enviar al fondo', onclick: () => arrange('back') }, icon('send-to-back')))));
  props.replaceChildren(...out.filter(Boolean));
}
function filterThumb(e, k) {
  const c = h('canvas', { width: 56, height: 40 }); const im = getImg(assetSrc(e.asset));
  if (im) { const ctx = c.getContext('2d'); const f = FILTERS[k]; ctx.filter = `brightness(${f[0]}) contrast(${f[1]}) saturate(${f[2]}) hue-rotate(${f[4]}deg) sepia(${f[5]})`; const s = Math.max(56 / im.naturalWidth, 40 / im.naturalHeight); ctx.drawImage(im, (56 - im.naturalWidth * s) / 2, (40 - im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s); }
  return c;
}
function fitImage(e) { e.rot = 0; e.x = 0; e.y = 0; e.w = doc.w; e.h = doc.h; e.radius = 0; e.circle = false; commit(); }

/* ============================================================ Tamaño, archivo y exportación */
function resizeDoc(w, hh, scaleContent = false) {
  const sx = w / doc.w; const sy = hh / doc.h;
  if (scaleContent) {
    const s = Math.min(sx, sy); const ox = (w - doc.w * s) / 2; const oy = (hh - doc.h * s) / 2;
    for (const e of doc.els) { e.x = e.x * s + ox; e.y = e.y * s + oy; e.w *= s; e.h *= s; if (e.type === 'text') { e.size *= s; e.pad = (e.pad || 0) * s; if (e.strokeW) e.strokeW *= s; e.ls = (e.ls || 0) * s; fitText(e); } if (e.sw && e.type !== 'icon') e.sw *= s; if (e.radius) e.radius *= s; }
  }
  doc.w = Math.round(w); doc.h = Math.round(hh); fitMode = true; commit(); layout();
}
async function resizeDialog() {
  if (!doc) return;
  let pick = null;
  const w = h('input', { class: 'input', type: 'number', value: doc.w, min: 50, max: 8000 }); const hh = h('input', { class: 'input', type: 'number', value: doc.h, min: 50, max: 8000 });
  const scale = h('input', { type: 'checkbox', checked: true });
  const list = h('div', { class: 'rs-list' }, SIZES.map(([name, sw, sh, ic]) => h('button', { class: 'rs-item', onclick: (ev) => { pick = name; w.value = sw; hh.value = sh; list.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); ev.currentTarget.classList.add('on'); } }, icon(ic), h('span', {}, name), h('small', {}, `${sw} × ${sh}`))));
  const r = await modal({ title: 'Cambiar tamaño', icon: 'scaling', body: h('div', { class: 'col' }, list, h('div', { class: 'xy' }, h('div', { class: 'field' }, h('label', {}, 'Ancho (px)'), w), h('div', { class: 'field' }, h('label', {}, 'Alto (px)'), hh)),
    h('label', { class: 'chk' }, scale, 'Adaptar el contenido al nuevo tamaño')),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  if (!r) return;
  resizeDoc(clamp(+w.value || doc.w, 50, 8000), clamp(+hh.value || doc.h, 50, 8000), scale.checked);
  void pick;
}
function serialize() {
  const used = new Set(doc.els.map((e) => e.asset).filter(Boolean)); if (doc.bg?.asset) used.add(doc.bg.asset);
  return JSON.stringify({ app: 'AstroDraw', version: 1, name: meta.name, w: doc.w, h: doc.h, bg: doc.bg, els: doc.els, assets: Object.fromEntries([...used].map((a) => [a, doc.assets[a]])) });
}
async function save(as = false) {
  if (!doc) return;
  if (editing) finishEdit();
  const r = await astro.file.save({ path: as ? null : meta.path, defaultName: `${meta.name}.adraw`, filters: [{ name: 'Diseño de AstroDraw', extensions: ['adraw'] }], data: serialize() });
  if (!r) return;
  meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false);
  toast('Diseño guardado', 'ok', 'save');
}
async function openFile(f) {
  const ext = extOf(f.name);
  if (ext !== 'adraw') {
    const bytes = typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data;
    if (!doc) { const im = await addAssetTemp(bytes, f.name); createDesign(im.w, im.h, fileBase(f.name)); const a = await addAsset(bytes, f.name); doc.bg = { type: 'image', asset: a.id, dim: 0 }; commit(); setDirty(false); return; }
    return addImage(bytes, f.name);
  }
  if (doc && dirty && doc.els.length && !(await confirmDialog('Cambios sin guardar', '¿Abrir otro diseño y descartar los cambios?', 'Descartar y abrir', true))) return;
  try {
    const d = JSON.parse(typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data));
    if (!Array.isArray(d.els) || !d.w || !d.h) throw new Error('No es un diseño de AstroDraw');
    doc = { w: d.w, h: d.h, bg: d.bg || { type: 'color', color: '#ffffff' }, els: d.els, assets: d.assets || {} };
    meta = { name: fileBase(f.name), path: f.path || null }; tb.setName(meta.name);
    openEditor();
  } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); }
}
async function addAssetTemp(bytes, name) {
  const url = await readAsDataURL(bytes, MIME[extOf(name)] || 'image/png');
  return new Promise((res) => { const i = new Image(); i.onload = () => res({ w: clamp(i.naturalWidth, 50, 8000), h: clamp(i.naturalHeight, 50, 8000) }); i.onerror = () => res({ w: 1080, h: 1080 }); i.src = url; });
}
async function openDialog() {
  const f = await astro.file.open({ title: 'Abrir diseño', filters: [{ name: 'Diseños e imágenes', extensions: ['adraw', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }] });
  if (f) openFile(f);
}
async function openPath(p) { try { openFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } }
async function newDesign() {
  if (doc && dirty && doc.els.length && !(await confirmDialog('Nuevo diseño', '¿Descartar los cambios sin guardar?', 'Descartar', true))) return;
  setDirty(false); meta = { name: _t('Sin título'), path: null }; tb.setName(meta.name); showStart();
}
const toBytes = (c, type, q) => new Promise((res) => c.toBlob(async (b) => res(new Uint8Array(await b.arrayBuffer())), type, q));
async function exportDialog() {
  if (!doc) return;
  if (editing) finishEdit();
  let fmt = 'png'; let scale = 1;
  const maxScale = 8000 / Math.max(doc.w, doc.h);
  const fmtSeg = h('div', { class: 'seg' }); const scaleSeg = h('div', { class: 'seg' });
  const transp = h('input', { type: 'checkbox' }); const tRow = h('label', { class: 'chk' }, transp, 'Fondo transparente');
  const info = h('small', { class: 'muted' });
  const paint = () => {
    fmtSeg.replaceChildren(...[['png', 'PNG', 'Máxima calidad'], ['jpg', 'JPG', 'Archivo ligero'], ['pdf', 'PDF', 'Para imprimir']].map(([k, l, d]) => h('button', { class: fmt === k ? 'on' : '', onclick: () => { fmt = k; paint(); } }, h('b', {}, l), h('small', {}, d))));
    scaleSeg.replaceChildren(...[0.5, 1, 2, 3].filter((s) => s <= maxScale || s === 0.5).map((s) => h('button', { class: scale === s ? 'on' : '', onclick: () => { scale = s; paint(); } }, h('b', {}, s + '×'))));
    tRow.style.display = fmt === 'png' ? '' : 'none';
    info.textContent = `${Math.round(doc.w * scale)} × ${Math.round(doc.h * scale)} px`;
  };
  paint();
  const prev = renderToCanvas(doc, Math.min(1, 420 / Math.max(doc.w, doc.h)) * 2); prev.className = 'exp-prev';
  const ok = await modal({ title: 'Descargar diseño', icon: 'download', body: h('div', { class: 'col export' }, prev, h('div', { class: 'field' }, h('label', {}, 'Formato'), fmtSeg), h('div', { class: 'field' }, h('label', {}, 'Tamaño'), scaleSeg, info), tRow),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Descargar', primary: true, value: true }] });
  if (!ok) return;
  const name = meta.name || 'Diseño';
  if (fmt === 'pdf') {
    const pdf = await PDFDocument.create();
    const s = Math.min(Math.max(scale, 2), maxScale);
    const png = await pdf.embedPng(await toBytes(renderToCanvas(doc, s), 'image/png'));
    const W = doc.w * 0.75; const H = doc.h * 0.75; const page = pdf.addPage([W, H]);
    page.drawImage(png, { x: 0, y: 0, width: W, height: H }); pdf.setTitle(name); pdf.setCreator('AstroDraw');
    const r = await astro.file.save({ defaultName: name + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], data: await pdf.save(), recent: false });
    if (r) toast('PDF guardado', 'ok', 'file-down');
    return;
  }
  const c = renderToCanvas(doc, scale, { transparent: fmt === 'png' && transp.checked });
  let out = c;
  if (fmt === 'jpg') { out = document.createElement('canvas'); out.width = c.width; out.height = c.height; const x = out.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(c, 0, 0); }
  const data = await toBytes(out, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.92);
  const r = await astro.file.save({ defaultName: `${name}.${fmt}`, filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }], data, recent: false });
  if (r) toast('Imagen guardada', 'ok', 'image-down');
}

/* ============================================================ Teclado, portapapeles y arrastrar */
function openPalette() {
  if (!doc) return;
  commandPalette([
    { label: 'Añadir título', icon: 'heading', run: () => addText('title') }, { label: 'Añadir texto', icon: 'type', run: () => addText('body') },
    { label: 'Añadir rectángulo', icon: 'square', run: () => addShape('rect') }, { label: 'Añadir círculo', icon: 'circle', run: () => addShape('ellipse') },
    { label: 'Subir imagen', icon: 'image-plus', run: () => pickImage() }, { label: 'Cambiar tamaño', icon: 'scaling', run: () => resizeDialog() },
    { label: 'Descargar', icon: 'download', kbd: `${modKey()}+E`, run: () => exportDialog() }, { label: 'Guardar', icon: 'save', kbd: `${modKey()}+S`, run: () => save() },
    { label: 'Guardar como…', icon: 'save-all', run: () => save(true) }, { label: 'Nuevo diseño', icon: 'file-plus', run: () => newDesign() },
    { label: 'Ajustar a la ventana', icon: 'maximize', run: () => { fitMode = true; layout(); } }, { label: 'Cambiar tema', icon: 'sun-moon', run: () => cycleTheme() },
  ]);
}
document.addEventListener('keydown', (ev) => {
  const mod = ev.ctrlKey || ev.metaKey; const k = ev.key.toLowerCase();
  if (document.querySelector('.modal-backdrop, .palette')) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if (mod && k === 'n') { ev.preventDefault(); newDesign(); return; }
  if (mod && k === 'o') { ev.preventDefault(); openDialog(); return; }
  if (!doc) return;
  if (mod && k === 's') { ev.preventDefault(); save(ev.shiftKey); return; }
  if (mod && k === 'e') { ev.preventDefault(); exportDialog(); return; }
  if (mod && k === 'k') { ev.preventDefault(); openPalette(); return; }
  if (typing) return;
  if (mod && k === 'z') { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); }
  else if (mod && k === 'y') { ev.preventDefault(); redo(); }
  else if (mod && k === 'c') { copy(); }
  else if (mod && k === 'x') { copy(); removeSel(); }
  else if (mod && k === 'd') { ev.preventDefault(); duplicate(); }
  else if (mod && k === 'a') { ev.preventDefault(); sel = doc.els.filter((e) => !e.hidden && !e.locked).map((e) => e.id); renderAll(); }
  else if (mod && (k === ']' || k === '}')) { ev.preventDefault(); arrange(ev.shiftKey ? 'front' : 'up'); }
  else if (mod && (k === '[' || k === '{')) { ev.preventDefault(); arrange(ev.shiftKey ? 'back' : 'down'); }
  else if (mod && (k === '+' || k === '=')) { ev.preventDefault(); setZoom(zoom * 1.2); }
  else if (mod && k === '-') { ev.preventDefault(); setZoom(zoom / 1.2); }
  else if (mod && k === '0') { ev.preventDefault(); fitMode = true; layout(); }
  else if (k === 'delete' || k === 'backspace') { ev.preventDefault(); removeSel(); }
  else if (k === 'escape') { sel = []; renderAll(); }
  else if (k === 'enter' && sel.length === 1 && byId(sel[0])?.type === 'text') { ev.preventDefault(); startEdit(byId(sel[0])); }
  else if (k.startsWith('arrow')) { ev.preventDefault(); const st = ev.shiftKey ? 10 : 1; nudge(k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0); }
  else if (!mod && k === 't') addText('body');
  else if (!mod && k === 'r') addShape('rect');
  else if (!mod && k === 'o') addShape('ellipse');
});
document.addEventListener('paste', async (ev) => {
  if (!doc || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  const file = [...(ev.clipboardData?.files || [])].find((f) => f.type.startsWith('image/'));
  if (file) { ev.preventDefault(); addImage(new Uint8Array(await file.arrayBuffer()), file.name || 'pegado.png'); return; }
  if (clipboard) { ev.preventDefault(); paste(); return; }
  const txt = ev.clipboardData?.getData('text/plain');
  if (txt) { ev.preventDefault(); const k = base(); addEl({ type: 'text', text: txt.slice(0, 2000), font: 'Inter Variable', weight: 500, size: Math.round(k * 0.04), color: '#111827', align: 'left', lh: 1.35, ls: 0, pad: 0, w: doc.w * 0.6 }); }
});
window.addEventListener('dragover', (ev) => { if (ev.dataTransfer?.types?.includes('Files')) { ev.preventDefault(); app.classList.add('dropping'); } });
window.addEventListener('dragleave', (ev) => { if (!ev.relatedTarget) app.classList.remove('dropping'); });
window.addEventListener('drop', async (ev) => {
  app.classList.remove('dropping');
  const files = [...(ev.dataTransfer?.files || [])]; if (!files.length) return; ev.preventDefault();
  for (const f of files) {
    const data = new Uint8Array(await f.arrayBuffer());
    await openFile({ name: f.name, data, path: null });
    if (doc && extOf(f.name) !== 'adraw') { const e = byId(sel[0]); if (e && ev.target.closest('.stage')) { const p = toDoc(ev); e.x = p.x - e.w / 2; e.y = p.y - e.h / 2; commit(); } }
  }
});
window.addEventListener('beforeunload', () => {});
void menuPopover; void PALETTE; void cssProp;

/* ============================================================ Arranque */
await loadFonts();
renderPanel();
showStart();
astro.onOpenFile((p) => openPath(p));
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
globalThis.__astroTest = {
  doc: () => doc, sel: () => sel, createDesign, useTemplate: (i) => useTemplate(TEMPLATES[i]), TEMPLATES, addText, addShape, addIcon, addImage, serialize,
  openData: (str) => { dirty = false; return openFile({ name: 'prueba.adraw', data: str }); }, renderToCanvas, select: (ids) => { sel = ids; renderAll(); }, commit, undo, redo, setLeftTab: (t) => { leftTab = t; renderPanel(); }, exportDialog, layout,
};
