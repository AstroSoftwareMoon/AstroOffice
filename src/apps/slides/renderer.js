import { t as _t, tc as _tc } from '../../shared/i18n.js';
import './slides.css';
import DOMPurify from 'dompurify';
import PptxGenJS from 'pptxgenjs';
import {
  h, icon, Titlebar, Ribbon, Backstage, initTheme, cycleTheme, toast, modal, askText, confirmDialog, popover, closePopover, contextMenu,
  menuPopover, colorPopover, commandPalette, aboutDialog, recentSection, exportCard, enableFileDrop, debounce, fileBase, extOf, decodeText,
  readImageFile, modKey, locale, translateDeep, translateHTML, isEN, getLang,
  startDocApp, recoveryAccess, settingsDialog
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { importPptx } from './pptx-import.js';
import { W, H, THEMES, themeCSS, themeBackgroundPNG, GRADIENTS, gradCSS, LAYOUTS, newSlide, newId, sampleDeck } from './themes.js';

/* ============================================================ Estado */
let pres = { theme: 'minimal', slides: [newSlide('title')] };
const meta = { name: _t('Sin título'), path: null };
let cur = 0;
let selId = null;
let editingId = null;
let dirty = false;
let undoStack = []; let redoStack = [];
let elClip = null;
let scale = 0.5;
const TRANSITIONS = [['none', 'Ninguna'], ['fade', 'Desvanecer'], ['slide', 'Deslizar'], ['zoom', 'Zoom'], ['up', _tc('Subir', 'transición')], ['flip', 'Girar']];
const SHAPES = {
  rect: { name: 'Rectángulo', svg: (r) => `<rect x="0" y="0" width="100" height="100" rx="${r || 0}" ry="${r || 0}"/>` },
  round: { name: 'Rectángulo redondeado', svg: (r) => `<rect x="0" y="0" width="100" height="100" rx="${r ?? 12}" ry="${r ?? 12}"/>` },
  ellipse: { name: 'Elipse', svg: () => '<ellipse cx="50" cy="50" rx="50" ry="50"/>' },
  triangle: { name: 'Triángulo', svg: () => '<polygon points="50,0 100,100 0,100"/>' },
  diamond: { name: 'Rombo', svg: () => '<polygon points="50,0 100,50 50,100 0,50"/>' },
  hexagon: { name: 'Hexágono', svg: () => '<polygon points="25,0 75,0 100,50 75,100 25,100 0,50"/>' },
  star: { name: 'Estrella', svg: () => `<polygon points="${starPts()}"/>` },
  arrow: { name: 'Flecha', svg: () => '<polygon points="0,30 62,30 62,4 100,50 62,96 62,70 0,70"/>' },
  bubble: { name: 'Bocadillo', svg: () => '<path d="M8 0h84a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H40L20 96l4-22H8a8 8 0 0 1-8-8V8a8 8 0 0 1 8-8z"/>' },
  line: { name: 'Línea', svg: () => '<line x1="0" y1="50" x2="100" y2="50"/>' },
};
function starPts() { const p = []; for (let i = 0; i < 10; i++) { const a = (Math.PI / 5) * i - Math.PI / 2; const r = i % 2 ? 21 : 50; p.push((50 + r * Math.cos(a)).toFixed(1) + ',' + (50 + r * Math.sin(a) * 1.05 + 3).toFixed(1)); } return p.join(' '); }
const slide = () => pres.slides[cur];
const theme = () => THEMES[pres.theme] || THEMES.aurora;
const getEl = (id = selId) => slide()?.els.find((e) => e.id === id);
const clean = (html) => DOMPurify.sanitize(html, { FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'img', 'svg'], FORBID_ATTR: ['onerror', 'onload'] });

/* ============================================================ Render de diapositivas */
function resolveColor(c, t = theme()) {
  if (!c) return null;
  const m = /^accent(\d)$/.exec(c);
  return m ? t.accent[+m[1] % t.accent.length] : c;
}
function slideBgCSS(s, t = theme()) {
  if (!s.bg) return themeCSS(t);
  if (s.bg.type === 'color') return s.bg.value;
  if (s.bg.type === 'gradient') return gradCSS(s.bg.value);
  if (s.bg.type === 'image') return `center / cover no-repeat url("${s.bg.value}")`;
  return themeCSS(t);
}
function renderSlide(s, { editable = false } = {}) {
  const t = theme();
  const el = h('div', { class: 'slide', 'data-i18n-skip': '', style: { background: slideBgCSS(s, t) } }); // contenido del usuario
  el.style.setProperty('--slide-accent', t.accent[0]);
  if (t.bar && !s.bg) el.append(h('div', { class: 'slide-bar', style: { background: t.bar } }));
  s.els.forEach((e, i) => el.append(renderEl(e, t, i, editable)));
  return el;
}
function textColorFor(e, t) {
  if (e.style?.color) return e.style.color;
  if (e.type === 'shape') return '#ffffff';
  return e.role === 'title' ? t.title : t.text;
}
function renderEl(e, t, z, editable) {
  const d = h('div', { class: 'el el-' + e.type, dataset: { id: e.id } });
  Object.assign(d.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '', opacity: e.opacity ?? 1, zIndex: z + 1 });
  const st = e.style || {};
  const textBox = (cls) => {
    const tb = h('div', { class: cls, html: e.text || '' });
    Object.assign(tb.style, {
      fontSize: (st.fontSize || 28) + 'px', fontFamily: st.font || (e.role === 'title' ? t.head : t.body),
      color: textColorFor(e, t), textAlign: st.align || 'left', fontWeight: st.bold ? '700' : '400', fontStyle: st.italic ? 'italic' : 'normal',
      justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[st.valign || 'top'], textDecoration: st.underline ? 'underline' : '',
      textShadow: st.shadow ? '0 4px 18px rgba(0,0,0,.35)' : '', lineHeight: st.lineHeight || '',
    });
    if (editable && e.id === editingId) tb.contentEditable = 'true';
    return tb;
  };
  if (e.type === 'text') {
    d.append(textBox('el-text'));
    if (editable && !(e.text || '').replace(/<[^>]*>/g, '').trim()) { d.classList.add('placeholder-empty'); d.firstChild.dataset.ph = _t(e.role === 'title' ? 'Haz doble clic para añadir un título' : 'Haz doble clic para añadir texto'); }
  } else if (e.type === 'shape') {
    const fill = e.fill === null ? 'none' : resolveColor(e.fill || 'accent0', t);
    const stroke = resolveColor(e.stroke, t) || (e.shape === 'line' ? resolveColor(e.fill || 'accent0', t) : 'none');
    const sw = e.shape === 'line' ? (e.strokeW || 4) : (e.strokeW || 0);
    d.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><g fill="${fill}" stroke="${stroke}" stroke-width="${sw}" vector-effect="non-scaling-stroke" style="vector-effect:non-scaling-stroke">${SHAPES[e.shape]?.svg(e.radius) || ''}</g></svg>`);
    d.querySelectorAll('svg *').forEach((n) => n.setAttribute('vector-effect', 'non-scaling-stroke'));
    if (e.shadow) d.style.filter = 'drop-shadow(0 12px 24px rgba(0,0,0,.3))';
    if (e.shape !== 'line') d.append(textBox('el-label'));
  } else if (e.type === 'image') {
    const img = h('img', { src: e.src, draggable: false });
    img.style.objectFit = e.fit || 'cover';
    img.style.borderRadius = (e.radius || 0) + 'px';
    if (e.shadow) img.style.boxShadow = '0 20px 40px -10px rgba(0,0,0,.45)';
    if (e.border) img.style.border = `6px solid ${resolveColor(e.border, t)}`;
    d.append(img);
  }
  return d;
}

/* ============================================================ Layout */
await initTheme('slides');
const tb = Titlebar({
  appId: 'slides', docName: meta.name, onIcon: () => backstage.open('new'),
  onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'play', title: 'Presentar (F5)', onClick: () => startShow(0) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+Shift+P)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('slides') },
  ],
});
const thumbs = h('div', { class: 'thumbs' });
const stage = h('div', { class: 'stage' });
const stageWrap = h('div', { class: 'stage-wrap' }, stage);
const notesTA = h('textarea', { placeholder: 'Haz clic para añadir notas del orador…' });
notesTA.addEventListener('input', () => { slide().notes = notesTA.value; setDirty(true); });
notesTA.addEventListener('focus', () => pushUndo());
const props = h('aside', { class: 'props' });
const sbInfo = h('span', {}, '');
const statusbar = h('footer', { class: 'statusbar' },
  h('span', { class: 'pill' }, icon('gallery-horizontal'), sbInfo), h('span', { class: 'pill' }, icon('palette'), h('span', { id: 'sb-theme' }, '')),
  h('span', { class: 'grow' }),
  h('button', { class: 'btn', onclick: () => startShow(cur) }, icon('play'), 'Presentar desde aquí'));
const printDeck = h('div', { class: 'print-deck' });
const ribbon = Ribbon({ tabs: buildTabs(), onFile: () => backstage.open('new') });
const backstage = Backstage({ sections: backstageSections(), initial: 'new' });
const app = document.getElementById('app');
app.append(tb.el, ribbon.el, h('div', { class: 'workspace' }, thumbs, h('div', { class: 'center' }, stageWrap, h('div', { class: 'notes' }, h('div', { class: 'panel-title' }, icon('notebook-pen', 14), 'Notas del orador'), notesTA)), props), statusbar, printDeck);

/* ============================================================ Escenario */
let slideNode = null; let frame = null;
function fitStage() {
  const pad = 48;
  scale = Math.min((stageWrap.clientWidth - pad) / W, (stageWrap.clientHeight - pad) / H);
  scale = Math.max(0.1, scale);
  stage.style.width = W * scale + 'px'; stage.style.height = H * scale + 'px';
  if (slideNode) slideNode.style.transform = `scale(${scale})`;
  drawFrame();
}
new ResizeObserver(() => fitStage()).observe(stageWrap);
function renderStage() {
  if (!slide()) return;
  slideNode = renderSlide(slide(), { editable: true });
  slideNode.style.transform = `scale(${scale})`;
  stage.replaceChildren(slideNode);
  frame = null;
  drawFrame();
  if (editingId) {
    const tbx = slideNode.querySelector(`[data-id="${editingId}"] [contenteditable]`);
    if (tbx) { tbx.addEventListener('input', onEditInput); tbx.addEventListener('blur', () => setTimeout(() => { if (editingId && !slideNode.contains(document.activeElement) && !document.querySelector('.popover')) stopEditing(); }, 150)); }
  }
}
function onEditInput(e) {
  const el = getEl(editingId);
  if (!el) return;
  el.text = e.target.innerHTML;
  setDirty(true); refreshThumb(cur);
}
function drawFrame() {
  slideNode?.querySelectorAll('.sel-frame, .guide').forEach((x) => x.remove());
  const e = getEl();
  if (!e || !slideNode) { renderProps(); ribbon.update(); return; }
  const inv = 1 / scale;
  const hd = (x, y, cur2, dir) => h('div', { class: 'hd', dataset: { dir }, style: { left: x, top: y, cursor: cur2, transform: `scale(${inv})` } });
  frame = h('div', { class: 'sel-frame', style: { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '', borderWidth: 2 * inv + 'px' } });
  if (!editingId) {
    frame.append(h('div', { class: 'rot-line', style: { transform: `scaleX(${inv})`, top: -34 * inv + 'px', height: 28 * inv + 'px' } }),
      hd('50%', -34 * inv + 'px', 'grab', 'rot'),
      hd('0', '0', 'nwse-resize', 'nw'), hd('50%', '0', 'ns-resize', 'n'), hd('100%', '0', 'nesw-resize', 'ne'), hd('100%', '50%', 'ew-resize', 'e'),
      hd('100%', '100%', 'nwse-resize', 'se'), hd('50%', '100%', 'ns-resize', 's'), hd('0', '100%', 'nesw-resize', 'sw'), hd('0', '50%', 'ew-resize', 'w'));
    frame.querySelector('[data-dir="rot"]').classList.add('rot');
  }
  slideNode.append(frame);
  renderProps();
  ribbon.update();
}
function select(id) {
  if (editingId && editingId !== id) stopEditing();
  selId = id;
  drawFrame();
}
function startEditing(id) {
  const e = getEl(id);
  if (!e || e.type === 'image' || (e.type === 'shape' && e.shape === 'line')) return;
  pushUndo();
  selId = id; editingId = id;
  renderStage();
  const tbx = slideNode.querySelector(`[data-id="${id}"] [contenteditable]`);
  slideNode.querySelector(`[data-id="${id}"]`).classList.add('editing');
  if (tbx) {
    tbx.focus();
    const r = document.createRange(); r.selectNodeContents(tbx); r.collapse(false);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }
}
function stopEditing() {
  if (!editingId) return;
  const e = getEl(editingId);
  if (e) e.text = clean(e.text || '');
  editingId = null;
  renderStage(); refreshThumb(cur);
}

/* ------------------------------------------- Interacción con ratón */
stage.addEventListener('mousedown', (ev) => {
  if (ev.button !== 0) return;
  const hdEl = ev.target.closest('.hd');
  const elNode = ev.target.closest('.el');
  if (editingId && elNode?.dataset.id === editingId) return; // edición de texto
  if (hdEl) { ev.preventDefault(); startTransform(ev, hdEl.dataset.dir); return; }
  if (!elNode) { if (editingId) stopEditing(); select(null); return; }
  ev.preventDefault();
  if (editingId) stopEditing();
  select(elNode.dataset.id);
  startTransform(ev, 'move');
});
stage.addEventListener('dblclick', (ev) => {
  const elNode = ev.target.closest('.el');
  if (elNode && elNode.dataset.id !== editingId) startEditing(elNode.dataset.id);
});
stage.addEventListener('contextmenu', (ev) => {
  const elNode = ev.target.closest('.el');
  if (elNode) select(elNode.dataset.id);
  const e = getEl();
  contextMenu(ev, e ? [
    { label: 'Editar texto', icon: 'type', onClick: () => startEditing(e.id) },
    { label: 'Duplicar', icon: 'copy-plus', kbd: 'Ctrl+D', onClick: duplicateEl },
    { label: 'Copiar', icon: 'copy', kbd: 'Ctrl+C', onClick: copyEl },
    { label: 'Traer al frente', icon: 'bring-to-front', onClick: () => order('front') },
    { label: 'Enviar al fondo', icon: 'send-to-back', onClick: () => order('back') },
    '-', { label: 'Eliminar', icon: 'trash-2', kbd: 'Supr', danger: true, onClick: deleteEl },
  ] : [
    { label: 'Pegar', icon: 'clipboard-paste', kbd: 'Ctrl+V', onClick: pasteEl },
    { label: 'Insertar cuadro de texto', icon: 'type', onClick: () => addText() },
    { label: 'Fondo de la diapositiva…', icon: 'paint-bucket', onClick: () => select(null) },
  ]);
});
function startTransform(ev, mode) {
  const e = getEl(); if (!e) return;
  const o = { x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot || 0 };
  const sx = ev.clientX; const sy = ev.clientY;
  let moved = false;
  const others = slide().els.filter((x) => x.id !== e.id);
  const mm = (m) => {
    const dx = (m.clientX - sx) / scale; const dy = (m.clientY - sy) / scale;
    if (!moved && Math.hypot(dx, dy) < 2) return;
    if (!moved) { pushUndo(); moved = true; }
    slideNode.querySelectorAll('.guide').forEach((g) => g.remove());
    if (mode === 'move') {
      let nx = o.x + dx; let ny = o.y + dy;
      if (!m.altKey) {
        const snapTo = (val2, size, targets) => { for (const t2 of targets) { for (const [off, k] of [[0, 's'], [size / 2, 'c'], [size, 'e']]) if (Math.abs(val2 + off - t2) < 7 / scale) return [t2 - off, t2, k]; } return null; };
        const xs = [0, W / 2, W, ...others.flatMap((x) => [x.x, x.x + x.w / 2, x.x + x.w])];
        const ys = [0, H / 2, H, ...others.flatMap((x) => [x.y, x.y + x.h / 2, x.y + x.h])];
        const sxr = snapTo(nx, o.w, xs); const syr = snapTo(ny, o.h, ys);
        if (sxr) { nx = sxr[0]; slideNode.append(h('div', { class: 'guide v', style: { left: sxr[1] + 'px', width: 1 / scale + 'px' } })); }
        if (syr) { ny = syr[0]; slideNode.append(h('div', { class: 'guide h', style: { top: syr[1] + 'px', height: 1 / scale + 'px' } })); }
      }
      e.x = Math.round(nx); e.y = Math.round(ny);
    } else if (mode === 'rot') {
      const r = frame.getBoundingClientRect();
      const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
      let ang = (Math.atan2(m.clientY - cy, m.clientX - cx) * 180) / Math.PI + 90;
      if (m.shiftKey || Math.abs(ang % 45) < 4) ang = Math.round(ang / 15) * 15;
      e.rot = Math.round(((ang % 360) + 360) % 360);
    } else {
      let { x, y, w, h: hh } = o;
      if (mode.includes('e')) w = Math.max(20, o.w + dx);
      if (mode.includes('s')) hh = Math.max(10, o.h + dy);
      if (mode.includes('w')) { w = Math.max(20, o.w - dx); x = o.x + (o.w - w); }
      if (mode.includes('n')) { hh = Math.max(10, o.h - dy); y = o.y + (o.h - hh); }
      if (m.shiftKey && e.type === 'image' && mode.length === 2) { const ar = o.w / o.h; if (w / hh > ar) w = hh * ar; else hh = w / ar; if (mode.includes('w')) x = o.x + o.w - w; if (mode.includes('n')) y = o.y + o.h - hh; }
      Object.assign(e, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) });
    }
    const node = slideNode.querySelector(`.el[data-id="${e.id}"]`);
    Object.assign(node.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
    Object.assign(frame.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
  };
  const mu = () => {
    window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
    slideNode.querySelectorAll('.guide').forEach((g) => g.remove());
    if (moved) { setDirty(true); refreshThumb(cur); renderProps(); }
  };
  window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
}

/* ============================================================ Miniaturas */
let dragFrom = null;
function renderThumbs() {
  thumbs.replaceChildren(...pres.slides.map((s, i) => {
    const box = h('div', { class: 'thumb-box' }, renderSlide(s));
    const item = h('div', { class: 'thumb-item' + (i === cur ? ' active' : ''), draggable: 'true', dataset: { i } }, h('span', { class: 'thumb-num' }, i + 1), box);
    item.addEventListener('click', () => goTo(i));
    item.addEventListener('dragstart', () => { dragFrom = i; });
    item.addEventListener('dragover', (e) => { e.preventDefault(); item.classList.add('drag-over'); });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', (e) => { e.preventDefault(); item.classList.remove('drag-over'); if (dragFrom == null || dragFrom === i) return; pushUndo(); const [m] = pres.slides.splice(dragFrom, 1); pres.slides.splice(i, 0, m); cur = i; dragFrom = null; refreshAll(); setDirty(true); });
    item.addEventListener('contextmenu', (e) => { goTo(i); contextMenu(e, [
      { label: 'Nueva diapositiva', icon: 'plus', onClick: () => addSlide('content') },
      { label: 'Duplicar diapositiva', icon: 'copy-plus', onClick: duplicateSlide },
      { label: 'Ocultar en la presentación', icon: s.hidden ? 'eye' : 'eye-off', onClick: () => { pushUndo(); s.hidden = !s.hidden; refreshAll(); setDirty(true); } },
      '-', { label: 'Eliminar diapositiva', icon: 'trash-2', danger: true, onClick: deleteSlide }]); });
    if (s.hidden) box.style.opacity = '.4';
    return item;
  }), h('button', { class: 'add-slide', onclick: (e) => layoutPicker(e.currentTarget) }, icon('plus'), 'Nueva diapositiva'));
  sbInfo.textContent = `Diapositiva ${cur + 1} de ${pres.slides.length}`;
  document.getElementById('sb-theme').textContent = 'Tema: ' + theme().name;
}
const refreshThumb = debounce((i) => {
  const item = thumbs.children[i];
  if (item && pres.slides[i]) item.querySelector('.thumb-box').replaceChildren(renderSlide(pres.slides[i]));
}, 120);
function refreshAll() { renderThumbs(); renderStage(); notesTA.value = slide()?.notes || ''; }
function goTo(i) {
  if (editingId) stopEditing();
  cur = Math.max(0, Math.min(pres.slides.length - 1, i));
  selId = null;
  thumbs.querySelectorAll('.thumb-item').forEach((x, j) => x.classList.toggle('active', j === cur));
  thumbs.children[cur]?.scrollIntoView({ block: 'nearest' });
  renderStage();
  notesTA.value = slide().notes || '';
  sbInfo.textContent = `Diapositiva ${cur + 1} de ${pres.slides.length}`;
}

/* ============================================================ Acciones */
function snapshot() { return JSON.stringify({ pres, cur }); }
function pushUndo() { undoStack.push(snapshot()); if (undoStack.length > 80) undoStack.shift(); redoStack = []; }
function restore(sn) { const o = JSON.parse(sn); pres = o.pres; cur = Math.min(o.cur, pres.slides.length - 1); selId = null; editingId = null; refreshAll(); setDirty(true); }
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); }
function mutate(fn, { thumbsAll = false } = {}) { pushUndo(); fn(); setDirty(true); if (thumbsAll) renderThumbs(); else refreshThumb(cur); renderStage(); }

function addSlide(layout) { pushUndo(); pres.slides.splice(cur + 1, 0, newSlide(layout)); cur++; refreshAll(); setDirty(true); }
function duplicateSlide() { pushUndo(); const c = JSON.parse(JSON.stringify(slide())); c.id = newId(); c.els.forEach((e) => (e.id = newId())); pres.slides.splice(cur + 1, 0, c); cur++; refreshAll(); setDirty(true); }
function deleteSlide() {
  if (pres.slides.length === 1) { toast('La presentación necesita al menos una diapositiva', 'error'); return; }
  pushUndo(); pres.slides.splice(cur, 1); cur = Math.min(cur, pres.slides.length - 1); refreshAll(); setDirty(true);
}
function addEl(e) { pushUndo(); slide().els.push(e); selId = e.id; setDirty(true); refreshThumb(cur); renderStage(); return e; }
function addText(text = 'Escribe tu texto aquí', style = { fontSize: 32 }) {
  const e = addEl({ id: newId(), type: 'text', role: 'body', x: 340, y: 300, w: 600, h: 120, rot: 0, text, style: { valign: 'middle', align: 'center', ...style } });
  startEditing(e.id);
  const tbx = slideNode.querySelector(`[data-id="${e.id}"] [contenteditable]`);
  if (tbx) { const r = document.createRange(); r.selectNodeContents(tbx); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}
function addShape(shape) {
  const line = shape === 'line';
  addEl({ id: newId(), type: 'shape', shape, x: 460, y: line ? 350 : 220, w: line ? 360 : 360, h: line ? 20 : 280, rot: 0, fill: line ? 'accent0' : 'accent' + (slide().els.filter((x) => x.type === 'shape').length % 4), stroke: null, strokeW: line ? 4 : 0, text: '', style: { align: 'center', valign: 'middle', fontSize: 28 } });
}
async function addImage() {
  const url = await readImageFile();
  if (!url) return;
  const img = new Image();
  img.onload = () => {
    const maxW = 760; const maxH = 520;
    const k = Math.min(maxW / img.width, maxH / img.height, 1);
    const w = Math.round(img.width * k); const hh = Math.round(img.height * k);
    addEl({ id: newId(), type: 'image', src: url, x: Math.round((W - w) / 2), y: Math.round((H - hh) / 2), w, h: hh, rot: 0, fit: 'cover', radius: 12, shadow: true });
  };
  img.src = url;
}
function addTable() {
  const rows = 4; const cols = 3;
  const html = '<table style="width:100%;border-collapse:collapse">' + Array.from({ length: rows }, (_, r) => '<tr>' + Array.from({ length: cols }, (_c, c) => `<td style="border-bottom:2px solid rgba(127,127,127,.35);padding:10px 8px;${r === 0 ? 'font-weight:700' : ''}">${r === 0 ? 'Columna ' + (c + 1) : '—'}</td>`).join('') + '</tr>').join('') + '</table>';
  addEl({ id: newId(), type: 'text', role: 'body', x: 140, y: 200, w: 1000, h: 380, rot: 0, text: html, style: { fontSize: 26, valign: 'top' } });
}
function deleteEl() { if (!selId) return; mutate(() => { slide().els = slide().els.filter((e) => e.id !== selId); selId = null; }); }
function duplicateEl() { const e = getEl(); if (!e) return; const c = { ...JSON.parse(JSON.stringify(e)), id: newId(), x: e.x + 24, y: e.y + 24 }; addEl(c); }
function copyEl() { const e = getEl(); if (e) { elClip = JSON.stringify(e); toast('Elemento copiado', 'info', 'copy'); } }
function pasteEl() { if (!elClip) return; const c = JSON.parse(elClip); c.id = newId(); c.x += 24; c.y += 24; elClip = JSON.stringify(c); addEl(c); }
function order(where) {
  const e = getEl(); if (!e) return;
  mutate(() => {
    const els = slide().els; const i = els.indexOf(e); els.splice(i, 1);
    if (where === 'front') els.push(e); else if (where === 'back') els.unshift(e);
    else if (where === 'forward') els.splice(Math.min(els.length, i + 1), 0, e); else els.splice(Math.max(0, i - 1), 0, e);
  });
}
function align(where) {
  const e = getEl(); if (!e) return;
  mutate(() => {
    if (where === 'left') e.x = 0; if (where === 'hcenter') e.x = Math.round((W - e.w) / 2); if (where === 'right') e.x = W - e.w;
    if (where === 'top') e.y = 0; if (where === 'vcenter') e.y = Math.round((H - e.h) / 2); if (where === 'bottom') e.y = H - e.h;
  });
}
function setStyle(patch) {
  const e = getEl();
  if (editingId && ['bold', 'italic', 'underline'].includes(Object.keys(patch)[0]) && getSelection().toString()) {
    document.execCommand({ bold: 'bold', italic: 'italic', underline: 'underline' }[Object.keys(patch)[0]]);
    return;
  }
  if (!e) return;
  mutate(() => { e.style = { ...(e.style || {}), ...patch }; for (const k of Object.keys(patch)) if (patch[k] == null) delete e.style[k]; });
}
function setTheme(id) { mutate(() => { pres.theme = id; }, { thumbsAll: true }); toast('Tema aplicado: ' + THEMES[id].name, 'ok', 'palette'); }
function setBg(bg, all = false) { mutate(() => { if (all) pres.slides.forEach((s) => (s.bg = bg)); else slide().bg = bg; }, { thumbsAll: all }); }

/* ============================================================ Panel de propiedades */
function field(label, input) { return h('label', { class: 'mini-field' }, label, input); }
function num(label, value, onChange, step = 1) {
  const i = h('input', { type: 'number', value: Math.round(value), step });
  i.addEventListener('change', () => onChange(+i.value));
  return field(label, i);
}
function colorField(label, value, onPick, allowNone = true) {
  const chip = h('button', { class: 'color-chip', style: { background: value || 'transparent' } });
  chip.addEventListener('click', () => colorPopover(chip, { allowNone, onPick }));
  return h('div', { class: 'color-row' }, chip, h('span', { style: { fontSize: '12px', color: 'var(--text-2)' } }, label));
}
function seg(options, value, onChange) {
  return h('div', { class: 'seg' }, options.map(([v, ic, title]) => h('button', { class: v === value ? 'on' : '', title, onclick: () => onChange(v) }, icon(ic, 15))));
}
function renderProps() {
  const e = getEl();
  const t = theme();
  if (!e) {
    const s = slide();
    if (!s) return;
    const trans = h('select', {}, TRANSITIONS.map(([v, l]) => h('option', { value: v, selected: s.transition === v }, l)));
    trans.addEventListener('change', () => mutate(() => { slide().transition = trans.value; }));
    props.replaceChildren(
      h('div', { class: 'panel-title' }, icon('presentation', 14), 'Diapositiva'),
      h('div', { class: 'prop-sec' },
        h('div', { class: 'mini-field' }, 'Fondo'),
        h('div', { class: 'bg-grid' },
          h('button', { title: 'Fondo del tema', style: { background: themeCSS(t) }, onclick: () => setBg(null) }),
          GRADIENTS.slice(0, 11).map((g) => h('button', { title: 'Degradado', style: { background: gradCSS(g) }, onclick: () => setBg({ type: 'gradient', value: g }) }))),
        colorField('Color sólido', s.bg?.type === 'color' ? s.bg.value : null, (c) => setBg(c ? { type: 'color', value: c } : null)),
        h('div', { class: 'prop-row' },
          h('button', { class: 'btn outline', onclick: async () => { const u = await readImageFile(); if (u) setBg({ type: 'image', value: u }); } }, icon('image'), 'Imagen'),
          h('button', { class: 'btn outline', title: 'Aplicar este fondo a todas', onclick: () => setBg(s.bg, true) }, icon('copy-check'), 'A todas'))),
      h('div', { class: 'prop-sec' }, field('Transición', trans)),
      h('div', { class: 'empty-props' }, 'Consejo: haz doble clic en un texto para editarlo. Arrastra los tiradores para redimensionar y el círculo superior para girar. Mantén Alt para desactivar las guías.'));
    return;
  }
  const st = e.style || {};
  const secs = [
    h('div', { class: 'panel-title' }, icon({ text: 'type', shape: 'shapes', image: 'image' }[e.type], 14), { text: 'Cuadro de texto', shape: 'Forma', image: 'Imagen' }[e.type],
      h('button', { class: 'icon-btn', title: 'Eliminar', onclick: deleteEl }, icon('trash-2'))),
    h('div', { class: 'prop-sec' },
      h('div', { class: 'prop-row' }, num('X', e.x, (v) => mutate(() => (e.x = v))), num('Y', e.y, (v) => mutate(() => (e.y = v)))),
      h('div', { class: 'prop-row' }, num('Ancho', e.w, (v) => mutate(() => (e.w = Math.max(10, v)))), num('Alto', e.h, (v) => mutate(() => (e.h = Math.max(5, v))))),
      h('div', { class: 'prop-row' }, num('Giro (°)', e.rot || 0, (v) => mutate(() => (e.rot = v))), (() => {
        const r = h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: e.opacity ?? 1 });
        r.addEventListener('change', () => mutate(() => (e.opacity = +r.value)));
        return field('Opacidad', r);
      })())),
  ];
  if (e.type === 'shape') {
    secs.push(h('div', { class: 'prop-sec' },
      colorField('Relleno', resolveColor(e.fill || 'accent0', t), (c) => mutate(() => (e.fill = c))),
      colorField('Contorno', resolveColor(e.stroke, t), (c) => mutate(() => { e.stroke = c; if (c && !e.strokeW) e.strokeW = 3; })),
      h('div', { class: 'prop-row' }, num('Grosor', e.strokeW || 0, (v) => mutate(() => (e.strokeW = v))), e.shape === 'round' || e.shape === 'rect' ? num('Esquinas', e.radius ?? (e.shape === 'round' ? 12 : 0), (v) => mutate(() => (e.radius = v))) : h('span')),
      h('label', { class: 'chk', style: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '12px' } }, (() => { const c = h('input', { type: 'checkbox', checked: !!e.shadow }); c.addEventListener('change', () => mutate(() => (e.shadow = c.checked))); return c; })(), 'Sombra'),
      h('div', { class: 'mini-field' }, 'Tema: ', h('div', { style: { display: 'flex', gap: '6px' } }, t.accent.map((c, i) => h('button', { class: 'color-chip', style: { background: c }, onclick: () => mutate(() => (e.fill = 'accent' + i)) }))))));
  }
  if (e.type === 'image') {
    secs.push(h('div', { class: 'prop-sec' },
      h('div', { class: 'mini-field' }, 'Ajuste', seg([['cover', 'crop', 'Recortar'], ['contain', 'scan', 'Ajustar']], e.fit || 'cover', (v) => mutate(() => (e.fit = v)))),
      num('Esquinas', e.radius || 0, (v) => mutate(() => (e.radius = v))),
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '12px' } }, (() => { const c = h('input', { type: 'checkbox', checked: !!e.shadow }); c.addEventListener('change', () => mutate(() => (e.shadow = c.checked))); return c; })(), 'Sombra'),
      colorField('Marco', resolveColor(e.border, t), (c) => mutate(() => (e.border = c))),
      h('button', { class: 'btn outline', onclick: async () => { const u = await readImageFile(); if (u) mutate(() => (e.src = u)); } }, icon('replace'), 'Cambiar imagen')));
  }
  if (e.type !== 'image' && !(e.type === 'shape' && e.shape === 'line')) {
    const sizeIn = h('input', { type: 'number', value: st.fontSize || 28, min: 8, max: 300 });
    sizeIn.addEventListener('change', () => setStyle({ fontSize: +sizeIn.value }));
    const fontSel = h('select', {}, [['', 'Del tema'], ["'Inter Variable', sans-serif", 'Inter'], ["'Montserrat Variable', sans-serif", 'Montserrat'], ["'Playfair Display Variable', serif", 'Playfair'], ["'Lora Variable', serif", 'Lora'], ["'JetBrains Mono Variable', monospace", 'JetBrains Mono']].map(([v, l]) => h('option', { value: v, selected: (st.font || '') === v }, l)));
    fontSel.addEventListener('change', () => setStyle({ font: fontSel.value || null }));
    secs.push(h('div', { class: 'prop-sec' },
      h('div', { class: 'prop-row' }, field('Fuente', fontSel), field('Tamaño', sizeIn)),
      colorField('Color del texto', textColorFor(e, t), (c) => setStyle({ color: c })),
      h('div', { class: 'mini-field' }, 'Alineación', seg([['left', 'align-left', 'Izquierda'], ['center', 'align-center', 'Centro'], ['right', 'align-right', 'Derecha'], ['justify', 'align-justify', 'Justificado']], st.align || 'left', (v) => setStyle({ align: v }))),
      h('div', { class: 'mini-field' }, 'Vertical', seg([['top', 'arrow-up-to-line', 'Arriba'], ['middle', 'fold-vertical', 'Centro'], ['bottom', 'arrow-down-to-line', 'Abajo']], st.valign || 'top', (v) => setStyle({ valign: v }))),
      h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', fontSize: '12px' } }, (() => { const c = h('input', { type: 'checkbox', checked: !!st.shadow }); c.addEventListener('change', () => setStyle({ shadow: c.checked || null })); return c; })(), 'Sombra de texto')));
  }
  secs.push(h('div', { class: 'prop-sec' }, h('div', { class: 'mini-field' }, 'Organizar'),
    h('div', { class: 'seg' }, [['front', 'bring-to-front', 'Traer al frente'], ['forward', 'arrow-up', 'Adelante'], ['backward', 'arrow-down', 'Hacia atrás'], ['back', 'send-to-back', 'Enviar al fondo']].map(([v, ic, ti]) => h('button', { title: ti, onclick: () => order(v) }, icon(ic, 15)))),
    h('div', { class: 'seg' }, [['left', 'align-start-vertical', 'Izquierda'], ['hcenter', 'align-center-vertical', 'Centrar'], ['right', 'align-end-vertical', 'Derecha'], ['top', 'align-start-horizontal', 'Arriba'], ['vcenter', 'align-center-horizontal', 'Medio'], ['bottom', 'align-end-horizontal', 'Abajo']].map(([v, ic, ti]) => h('button', { title: ti, onclick: () => align(v) }, icon(ic, 15))))));
  props.replaceChildren(...secs);
}

/* ============================================================ Menús de inserción */
function layoutPicker(anchor) {
  popover(anchor, h('div', {}, h('div', { class: 'pop-title' }, 'Elige un diseño'), h('div', { class: 'layout-menu' }, Object.entries(LAYOUTS).map(([k, l]) =>
    h('div', { class: 'layout-item', onclick: () => { closePopover(); addSlide(k); } }, h('div', { class: 'lt' }, renderSlide({ els: translateDeep(l.build()), bg: null })), l.name)))));
}
function shapePicker(anchor) {
  popover(anchor, h('div', {}, h('div', { class: 'pop-title' }, 'Formas'), h('div', { class: 'shape-menu' }, Object.entries(SHAPES).map(([k, s]) => {
    const b = h('button', { title: s.name, onclick: () => { closePopover(); addShape(k); } });
    b.innerHTML = `<svg viewBox="-4 -4 108 108"><g fill="${k === 'line' ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="${k === 'line' ? 8 : 0}">${s.svg()}</g></svg>`;
    return b;
  }))));
}
function iconPicker(anchor) {
  const emojis = '🚀 🌙 ⭐ 🪐 ☀️ 🌍 💡 🎯 📈 📊 📌 ✅ ❌ ⚠️ 🔥 💬 🧠 🎉 🏆 💰 🔒 ⚙️ 🛠️ 📱 💻 🌱 ❤️ 👍 👋 🤝'.split(' ');
  popover(anchor, h('div', {}, h('div', { class: 'pop-title' }, 'Iconos'), h('div', { class: 'shape-menu' }, emojis.map((em) =>
    h('button', { style: { fontSize: '22px', padding: 0 }, onclick: () => { closePopover(); addEl({ id: newId(), type: 'text', role: 'body', x: 580, y: 300, w: 140, h: 140, rot: 0, text: em, style: { fontSize: 96, align: 'center', valign: 'middle' } }); } }, em)))));
}

/* ============================================================ Cinta */
function buildTabs() {
  const tg = (ic, title, k) => ({ icon: ic, title, onClick: () => setStyle({ [k]: !(getEl()?.style || {})[k] || null }), active: () => !!(getEl()?.style || {})[k] });
  const themeCard = ([id, t]) => {
    const card = h('div', { class: 'theme-card' + (pres.theme === id ? ' on' : ''), title: t.name, style: { background: themeCSS(t) }, onclick: () => { setTheme(id); ribbon.setActive('design'); } },
      h('span', { class: 'tc-t', style: { color: t.title, fontFamily: t.head } }, 'Aa'), h('span', { class: 'tc-n', style: { color: t.text } }, t.name),
      h('span', { class: 'tc-dots' }, t.accent.slice(0, 3).map((c) => h('i', { style: { background: c } }))));
    return card;
  };
  return [
    { id: 'home', label: _tc('Inicio', 'cinta'), groups: [
      { label: 'Diapositivas', items: [{ type: 'lg', icon: 'square-plus', label: 'Nueva', onClick: (_e, b) => layoutPicker(b) },
        { type: 'col', items: [{ icon: 'copy-plus', label: 'Duplicar', onClick: duplicateSlide }, { icon: 'trash-2', label: 'Eliminar', onClick: deleteSlide }, { icon: 'layout-template', label: 'Diseño', onClick: (_e, b) => menuPopover(b, Object.entries(LAYOUTS).map(([k, l]) => ({ label: l.name, icon: l.icon, onClick: () => mutate(() => { slide().els = LAYOUTS[k].build(); slide().layout = k; selId = null; }) }))) }] }] },
      { label: 'Fuente', items: [{ type: 'col', items: [
        { type: 'row', items: [
          { type: 'select', title: 'Fuente', width: 130, options: [['', 'Del tema'], ["'Inter Variable', sans-serif", 'Inter'], ["'Montserrat Variable', sans-serif", 'Montserrat'], ["'Playfair Display Variable', serif", 'Playfair'], ["'Lora Variable', serif", 'Lora'], ["'JetBrains Mono Variable', monospace", 'Mono']], value: () => getEl()?.style?.font || '', onChange: (v) => setStyle({ font: v || null }) },
          { type: 'select', title: 'Tamaño', width: 62, options: ['14', '18', '20', '24', '28', '32', '40', '48', '60', '72', '96', '120'], value: () => String(getEl()?.style?.fontSize || 28), onChange: (v) => setStyle({ fontSize: +v }) },
          { icon: 'a-arrow-up', title: 'Aumentar', onClick: () => setStyle({ fontSize: Math.round((getEl()?.style?.fontSize || 28) * 1.15) }) },
          { icon: 'a-arrow-down', title: 'Reducir', onClick: () => setStyle({ fontSize: Math.max(8, Math.round((getEl()?.style?.fontSize || 28) / 1.15)) }) }] },
        { type: 'row', items: [tg('bold', 'Negrita', 'bold'), tg('italic', 'Cursiva', 'italic'), tg('underline', 'Subrayado', 'underline'), tg('sparkles', 'Sombra de texto', 'shadow'),
          { type: 'color', icon: 'baseline', title: 'Color del texto', initial: '#ffffff', onPick: (c) => (editingId && getSelection().toString() ? document.execCommand('foreColor', false, c) : setStyle({ color: c })), allowNone: true }] }] }] },
      { label: 'Párrafo', items: [{ type: 'col', items: [
        { type: 'row', items: [['left', 'align-left'], ['center', 'align-center'], ['right', 'align-right']].map(([v, ic]) => ({ icon: ic, title: 'Alinear', onClick: () => setStyle({ align: v }), active: () => (getEl()?.style?.align || 'left') === v })) },
        { type: 'row', items: [{ icon: 'list', title: 'Viñetas', onClick: () => { if (editingId) document.execCommand('insertUnorderedList'); else toast('Haz doble clic en un texto para editarlo', 'info'); } },
          { icon: 'list-ordered', title: 'Numeración', onClick: () => { if (editingId) document.execCommand('insertOrderedList'); } },
          ...[['top', 'arrow-up-to-line'], ['middle', 'fold-vertical'], ['bottom', 'arrow-down-to-line']].map(([v, ic]) => ({ icon: ic, title: 'Alineación vertical', onClick: () => setStyle({ valign: v }), active: () => (getEl()?.style?.valign || 'top') === v }))] }] }] },
      { label: 'Dibujo', items: [{ type: 'lg', icon: 'shapes', label: 'Formas', onClick: (_e, b) => shapePicker(b) }, { type: 'lg', icon: 'layers', label: 'Organizar', onClick: (_e, b) => menuPopover(b, [
        { label: 'Traer al frente', icon: 'bring-to-front', onClick: () => order('front') }, { label: 'Enviar al fondo', icon: 'send-to-back', onClick: () => order('back') },
        '-', { label: 'Centrar horizontalmente', icon: 'align-center-vertical', onClick: () => align('hcenter') }, { label: 'Centrar verticalmente', icon: 'align-center-horizontal', onClick: () => align('vcenter') }]) }] },
    ] },
    { id: 'insert', label: 'Insertar', groups: [
      { label: 'Diapositivas', items: [{ type: 'lg', icon: 'square-plus', label: 'Nueva diapositiva', onClick: (_e, b) => layoutPicker(b) }] },
      { label: 'Elementos', items: [
        { type: 'lg', icon: 'type', label: 'Cuadro de texto', onClick: () => addText() },
        { type: 'lg', icon: 'image', label: 'Imagen', onClick: addImage },
        { type: 'lg', icon: 'shapes', label: 'Forma', onClick: (_e, b) => shapePicker(b) },
        { type: 'lg', icon: 'smile', label: 'Icono', onClick: (_e, b) => iconPicker(b) },
        { type: 'lg', icon: 'table', label: 'Tabla', onClick: addTable }] },
    ] },
    { id: 'design', label: 'Diseño', groups: [
      { label: 'Temas', items: [{ type: 'el', el: () => h('div', { class: 'theme-gallery' }, Object.entries(THEMES).map(themeCard)) }] },
      { label: 'Fondo', items: [{ type: 'lg', icon: 'paint-bucket', label: 'Formato de fondo', onClick: () => { select(null); toast('Elige el fondo en el panel derecho', 'info', 'paint-bucket'); } }] },
    ] },
    { id: 'transitions', label: 'Transiciones', groups: [
      { label: 'Transición a esta diapositiva', items: TRANSITIONS.map(([v, l]) => ({ type: 'lg', icon: { none: 'circle-slash', fade: 'blend', slide: 'arrow-right-left', zoom: 'zoom-in', up: 'arrow-up-from-line', flip: 'flip-horizontal-2' }[v], label: l, active: () => (slide()?.transition || 'fade') === v, onClick: () => mutate(() => { slide().transition = v; }) })) },
      { label: 'Aplicar', items: [{ type: 'lg', icon: 'copy-check', label: 'Aplicar a todas', onClick: () => { const t = slide().transition; mutate(() => pres.slides.forEach((s) => (s.transition = t))); toast('Transición aplicada a todas las diapositivas', 'ok'); } }] },
    ] },
    { id: 'show', label: 'Presentación', groups: [
      { label: 'Iniciar', items: [{ type: 'lg', icon: 'play', label: 'Desde el principio', onClick: () => startShow(0) }, { type: 'lg', icon: 'circle-play', label: 'Desde la actual', onClick: () => startShow(cur) }, { type: 'lg', icon: 'monitor-speaker', label: 'Vista del moderador', onClick: () => startPresenter(cur) }] },
    ] },
    { id: 'view', label: 'Vista', groups: [
      { label: 'Apariencia', items: [{ type: 'lg', icon: 'sun-moon', label: 'Tema de la app', onClick: () => cycleTheme() }] },
    ] },
  ];
}

/* ============================================================ Presentación */
function visibleSlides() { return pres.slides.map((s, i) => [s, i]).filter(([s]) => !s.hidden); }
function startShow(from = 0) {
  if (editingId) stopEditing();
  const list = visibleSlides();
  let idx = Math.max(0, list.findIndex(([, i]) => i >= from));
  const vp = h('div', { class: 'viewport' });
  const counter = h('span');
  const progress = h('div', { class: 'progress' });
  const show = h('div', { class: 'show' }, vp,
    h('div', { class: 'hud' }, h('button', { title: 'Anterior', onclick: (e) => { e.stopPropagation(); go(-1); } }, icon('chevron-left')), counter,
      h('button', { title: 'Siguiente', onclick: (e) => { e.stopPropagation(); go(1); } }, icon('chevron-right')),
      h('button', { title: 'Salir (Esc)', onclick: (e) => { e.stopPropagation(); exit(); } }, icon('x'))), progress);
  let sc = 1;
  const fit = () => { sc = Math.min(innerWidth / W, innerHeight / H); vp.style.width = W * sc + 'px'; vp.style.height = H * sc + 'px'; vp.querySelectorAll('.slide').forEach((s) => (s.style.transform = `scale(${sc})`)); };
  const showIdx = (dir = 1) => {
    const [s] = list[idx];
    const node = renderSlide(s);
    node.style.transform = `scale(${sc})`;
    const t = s.transition || 'fade';
    const wrapper = h('div', { class: t === 'none' ? '' : `t-in t-${t}${dir < 0 ? ' back' : ''}` }, node);
    if (t === 'none') wrapper.style.cssText = 'position:absolute;inset:0';
    vp.append(wrapper);
    while (vp.children.length > 2) vp.firstChild.remove();
    setTimeout(() => { while (vp.children.length > 1) vp.firstChild.remove(); }, 650);
    counter.textContent = `${idx + 1} / ${list.length}`;
    progress.style.width = ((idx + 1) / list.length) * 100 + '%';
  };
  const go = (d) => { const n = idx + d; if (n < 0) return; if (n >= list.length) { exit(); return; } idx = n; showIdx(d); };
  let hideT;
  const key = (e) => {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n'].includes(e.key)) { e.preventDefault(); go(1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p'].includes(e.key)) { e.preventDefault(); go(-1); }
    else if (e.key === 'Home') { idx = 0; showIdx(-1); } else if (e.key === 'End') { idx = list.length - 1; showIdx(1); }
    else if (e.key === 'Escape') exit();
  };
  const exit = () => { document.removeEventListener('keydown', key, true); window.removeEventListener('resize', fit); show.remove(); astro.win.fullscreen(false); if (document.fullscreenElement) document.exitFullscreen?.(); goTo(list[idx][1]); };
  show.addEventListener('click', () => go(1));
  show.addEventListener('contextmenu', (e) => { e.preventDefault(); go(-1); });
  show.addEventListener('mousemove', () => { show.classList.add('cursor'); clearTimeout(hideT); hideT = setTimeout(() => show.classList.remove('cursor'), 1800); });
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', fit);
  document.body.append(show);
  astro.win.fullscreen(true);
  fit(); showIdx();
  setTimeout(fit, 400);
}
function startPresenter(from = 0) {
  if (editingId) stopEditing();
  const list = visibleSlides();
  let idx = Math.max(0, list.findIndex(([, i]) => i >= from));
  const t0 = Date.now();
  const curBox = h('div', { class: 'p-cur' }); const nextBox = h('div', { class: 'p-next' }); const notes = h('div', { class: 'p-notes' });
  const timer = h('span', { class: 'timer' }, '00:00'); const clock = h('span', { style: { opacity: 0.6 } });
  const counter = h('span', { style: { fontWeight: 700 } });
  const el = h('div', { class: 'presenter' },
    h('div', { class: 'p-head' }, icon('timer'), timer, clock, h('span', { style: { flex: 1 } }), counter,
      h('button', { class: 'btn outline', onclick: () => exit() }, icon('x'), 'Terminar')),
    curBox, h('div', { class: 'p-side' }, h('div', {}, h('div', { style: { marginBottom: '6px', opacity: 0.7 } }, 'Siguiente'), nextBox), notes),
    h('div', { class: 'p-foot' }, h('button', { class: 'btn outline', onclick: () => go(-1) }, icon('chevron-left'), 'Anterior'), h('button', { class: 'btn primary', onclick: () => go(1) }, 'Siguiente', icon('chevron-right'))));
  const put = (box, s) => {
    const r = box.getBoundingClientRect();
    const sc = Math.min(r.width / W, r.height / H) || 0.3;
    box.style.height = H * sc + 'px';
    const n = s ? renderSlide(s) : h('div', { style: { color: '#888', padding: '20px' } }, 'Fin de la presentación');
    if (s) n.style.transform = `scale(${sc})`;
    box.replaceChildren(n);
  };
  const render = () => {
    put(curBox, list[idx][0]); put(nextBox, list[idx + 1]?.[0]);
    notes.textContent = list[idx][0].notes || 'Sin notas para esta diapositiva.';
    counter.textContent = `Diapositiva ${idx + 1} de ${list.length}`;
  };
  const go = (d) => { idx = Math.max(0, Math.min(list.length - 1, idx + d)); render(); };
  const tick = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); timer.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); clock.textContent = new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }); }, 500);
  const key = (e) => { if (['ArrowRight', ' ', 'PageDown'].includes(e.key)) { e.preventDefault(); go(1); } else if (['ArrowLeft', 'PageUp'].includes(e.key)) { e.preventDefault(); go(-1); } else if (e.key === 'Escape') exit(); };
  const exit = () => { clearInterval(tick); document.removeEventListener('keydown', key, true); window.removeEventListener('resize', render); el.remove(); goTo(list[idx][1]); };
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', render);
  document.body.append(el);
  requestAnimationFrame(render);
}

/* ============================================================ Archivos */
const FILTERS = { asl: { name: 'Presentación AstroSlides', extensions: ['asl'] }, pptx: { name: 'PowerPoint', extensions: ['pptx'] } };
function htmlToRuns(html, base) {
  // Convierte el HTML de un cuadro de texto en «runs» de PptxGenJS.
  const root = h('div', { html });
  const runs = [];
  const walk = (n, fmt, bullet) => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) { if (c.data) runs.push({ text: c.data.replace(/ /g, ' '), options: { ...fmt, ...(bullet ? { bullet } : {}) } }); continue; }
      if (c.nodeType !== 1) continue;
      const tag = c.tagName;
      const f = { ...fmt };
      if (tag === 'B' || tag === 'STRONG' || +c.style?.fontWeight >= 600 || c.style?.fontWeight === 'bold') f.bold = true;
      if (tag === 'I' || tag === 'EM' || c.style?.fontStyle === 'italic') f.italic = true;
      if (tag === 'U') f.underline = { style: 'sng' };
      if (c.style?.color) { const m = c.style.color.match(/\d+/g); if (m) f.color = m.slice(0, 3).map((x) => (+x).toString(16).padStart(2, '0')).join(''); }
      if (tag === 'BR') { runs.push({ text: '', options: { ...fmt, breakLine: true } }); continue; }
      if (tag === 'UL' || tag === 'OL') { for (const li of c.children) { walk(li, f, tag === 'OL' ? { type: 'number' } : true); if (runs.length) runs[runs.length - 1].options.breakLine = true; } continue; }
      if (tag === 'TR') { walk(c, f, bullet); if (runs.length) runs[runs.length - 1].options.breakLine = true; continue; }
      if (tag === 'TD' || tag === 'TH') { walk(c, f, bullet); runs.push({ text: '\t', options: f }); continue; }
      walk(c, f, bullet);
      if ((tag === 'DIV' || tag === 'P') && runs.length) runs[runs.length - 1].options.breakLine = true;
    }
  };
  walk(root, base, null);
  if (runs.length) delete runs[runs.length - 1].options.breakLine;
  return runs.length ? runs : [{ text: '', options: base }];
}
const hex = (c) => (c || '#000000').replace('#', '').slice(0, 6).toUpperCase();
const fontName = (css) => (css || '').split(',')[0].replace(/["']/g, '').replace(' Variable', '').trim() || 'Calibri';
async function toPptx() {
  const p = new PptxGenJS();
  p.layout = 'LAYOUT_WIDE';
  p.title = meta.name; p.author = 'AstroSlides'; p.company = 'AstroOffice';
  const t = theme();
  const X = (v) => (v / W) * 13.333; const Y = (v) => (v / H) * 7.5;
  const shapeMap = { rect: p.ShapeType.rect, round: p.ShapeType.roundRect, ellipse: p.ShapeType.ellipse, triangle: p.ShapeType.triangle, diamond: p.ShapeType.diamond, hexagon: p.ShapeType.hexagon, star: p.ShapeType.star5, arrow: p.ShapeType.rightArrow, bubble: p.ShapeType.wedgeRoundRectCallout, line: p.ShapeType.line };
  for (const s of pres.slides) {
    const ps = p.addSlide();
    if (s.bg?.type === 'image') ps.background = { data: s.bg.value };
    else ps.background = { data: themeBackgroundPNG(t, s.bg) };
    if (t.bar && !s.bg) ps.addShape(p.ShapeType.rect, { x: 0, y: 0, w: 13.333, h: Y(10), fill: { color: hex(t.bar) }, line: { type: 'none' } });
    if (s.notes) ps.addNotes(s.notes);
    if (s.hidden) ps.hidden = true;
    const tr = { fade: 'fade', slide: 'push', zoom: 'zoom', up: 'cover', flip: 'flip' }[s.transition];
    if (tr) ps.transition = { type: tr };
    for (const e of s.els) {
      const box = { x: X(e.x), y: Y(e.y), w: X(e.w), h: Y(e.h), rotate: e.rot || 0 };
      const st = e.style || {};
      const textOpts = { fontFace: fontName(st.font || (e.role === 'title' ? t.head : t.body)), fontSize: Math.round((st.fontSize || 28) * 0.75), color: hex(textColorFor(e, t)), bold: !!st.bold, italic: !!st.italic, underline: st.underline ? { style: 'sng' } : undefined, align: st.align || 'left', valign: st.valign || 'top', margin: 4 };
      const transp = e.opacity != null && e.opacity < 1 ? Math.round((1 - e.opacity) * 100) : 0;
      if (e.type === 'text') ps.addText(htmlToRuns(e.text || '', {}), { ...box, ...textOpts, fit: 'shrink' });
      else if (e.type === 'image') ps.addImage({ data: e.src, ...box, sizing: { type: e.fit === 'contain' ? 'contain' : 'cover', w: box.w, h: box.h }, rounding: false, transparency: transp });
      else if (e.type === 'shape') {
        const fill = e.fill === null ? undefined : { color: hex(resolveColor(e.fill || 'accent0', t)), transparency: transp };
        const line = e.shape === 'line' ? { color: hex(resolveColor(e.fill || 'accent0', t)), width: (e.strokeW || 4) * 0.75 } : e.stroke ? { color: hex(resolveColor(e.stroke, t)), width: (e.strokeW || 2) * 0.75 } : { type: 'none' };
        const opts = { ...box, fill, line, rectRadius: e.shape === 'round' ? Math.min(0.5, ((e.radius ?? 12) / 100) * 0.5) : undefined, shadow: e.shadow ? { type: 'outer', blur: 8, offset: 4, angle: 90, opacity: 0.3 } : undefined };
        if (e.shape === 'line') { ps.addShape(shapeMap.line, { ...opts, y: Y(e.y + e.h / 2), h: 0 }); continue; }
        const txt = (e.text || '').replace(/<[^>]*>/g, '').trim();
        if (txt) ps.addText(htmlToRuns(e.text, {}), { ...opts, ...textOpts, shape: shapeMap[e.shape] || p.ShapeType.rect });
        else ps.addShape(shapeMap[e.shape] || p.ShapeType.rect, opts);
      }
    }
  }
  const buf = await p.write({ outputType: 'uint8array' });
  return buf;
}
async function openFile(f) {
  if (!f) return;
  const ext = extOf(f.name);
  try {
    if (ext === 'pptx') {
      const imported = await importPptx(f.data);
      imported.slides.forEach((s) => s.els.forEach((e) => { if (e.text) e.text = clean(e.text); }));
      // Se abre como copia: «Guardar» pedirá un nombre .asl (o se puede exportar de nuevo a .pptx)
      loadPres(imported, fileBase(f.name), null);
      toast(`PowerPoint importado: ${imported.slides.length} diapositivas`, 'ok', 'presentation');
      return;
    }
    if (ext !== 'asl') throw new Error('Formato no compatible: .' + ext);
    const j = JSON.parse(decodeText(f.data));
    if (j.format !== 'astro-slides') throw new Error('No es una presentación de AstroSlides');
    j.slides.forEach((s) => s.els.forEach((e) => { if (e.text) e.text = clean(e.text); if (e.src && !/^data:image\//.test(e.src)) e.src = ''; }));
    loadPres({ theme: j.theme, slides: j.slides }, fileBase(f.name), f.path);
    toast(`Abierto «${f.name}»`, 'ok', 'folder-open');
  } catch (e) { toast('No se pudo abrir el archivo: ' + e.message, 'error'); }
}
function loadPres(p, name, filePath) {
  pres = p; meta.name = name || _t('Sin título'); meta.path = filePath || null;
  tb.setName(meta.name); cur = 0; selId = null; editingId = null; undoStack = []; redoStack = [];
  refreshAll(); setDirty(false);
}
async function confirmDiscard() { if (!dirty) return true; return confirmDialog('Cambios sin guardar', `«${meta.name}» tiene cambios sin guardar. ¿Quieres descartarlos?`, 'Descartar cambios', true); }
async function openDialog() { if (!(await confirmDiscard())) return; openFile(await astro.file.open({ filters: [{ name: 'Presentaciones', extensions: ['asl', 'pptx'] }, FILTERS.asl, FILTERS.pptx] })); }
async function openPath(p) { backstage.close(); if (!(await confirmDiscard())) return; try { openFile(await astro.file.read(p)); } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); } }
async function saveAs(fmt = 'asl', { exportOnly = false, path = null } = {}) {
  if (editingId) stopEditing();
  try {
    const data = fmt === 'asl' ? JSON.stringify({ format: 'astro-slides', version: 1, name: meta.name, theme: pres.theme, slides: pres.slides, savedAt: new Date().toISOString() }) : await toPptx();
    const r = await astro.file.save({ path, defaultName: `${meta.name}.${fmt}`, filters: [FILTERS[fmt]], data, recent: !exportOnly });
    if (!r) return;
    if (!exportOnly) { meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false); astro.store.set('slides-recovery', null); }
    toast(exportOnly ? 'Exportado a PowerPoint' : `Guardado «${r.name}»`, 'ok', 'save');
  } catch (e) { toast('Error al guardar: ' + e.message, 'error'); }
}
function save() { return saveAs('asl', { path: meta.path }); }
async function exportPDF() {
  backstage.close();
  if (editingId) stopEditing();
  printDeck.replaceChildren(...pres.slides.filter((s) => !s.hidden).map((s) => h('div', { class: 'pslide' }, renderSlide(s))));
  try { const out = await astro.exportPDF({ defaultName: meta.name, pageSize: { width: 13.333, height: 7.5 } }); if (out) toast('PDF exportado correctamente', 'ok', 'file-text'); } catch (e) { toast('Error al exportar PDF: ' + e.message, 'error'); }
}
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); document.title = `${d ? '● ' : ''}${meta.name} — AstroSlides`; }

/* ============================================================ Backstage */
function deckCard(title, desc, themeId, kind) {
  const s = sampleDeck(kind)[0];
  const prev = pres.theme; pres.theme = themeId;
  const node = renderSlide(s); node.style.transform = 'scale(0.1406)'; node.style.transformOrigin = '0 0';
  pres.theme = prev;
  return h('div', { class: 'tpl wide', onclick: async () => { if (!(await confirmDiscard())) return; backstage.close(); loadPres({ theme: themeId, slides: kind === 'blank' ? [newSlide('title')] : sampleDeck(kind) }, kind === 'blank' ? _t('Sin título') : _t(title)); } },
    h('div', { class: 'thumb', style: { position: 'relative' } }, node), h('div', { class: 'name' }, title), h('div', { class: 'desc' }, desc));
}
// Copia automática de los cambios sin guardar
const RECOVERY = {
  key: 'slides-recovery', recoveryKey: 'slides-recovery',
  isValid: (r) => !!r?.pres?.slides,
  restore: (r) => { backstage.close(); loadPres(r.pres, r.name); setDirty(true); },
};
function openSettings() { backstage.close(); settingsDialog({ appId: 'slides', ribbon }); }
function backstageSections() {
  return [
    { id: 'new', label: 'Nuevo', icon: 'file-plus', render: (main) => {
      main.append(h('h1', {}, 'Nueva presentación'), h('div', { class: 'sub' }, 'Presentaciones de ejemplo listas para personalizar.'),
        h('div', { class: 'tpl-grid', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' } },
          deckCard('Presentación en blanco', 'Tema Minimal', 'minimal', 'blank'), deckCard('Proyecto Órbita', 'Plan de proyecto · Aurora', 'aurora', 'project'),
          deckCard('Pitch de startup', 'Inversores · Nebulosa', 'nebula', 'pitch'), deckCard('Clase de ciencias', 'Docencia · Océano', 'ocean', 'lesson'),
          deckCard('Informe ejecutivo', 'Corporativo · Grafito', 'graphite', 'project'), deckCard('Propuesta creativa', 'Agencia · Atardecer', 'sunset', 'pitch'),
          deckCard('Memoria anual', 'Institucional · Papel', 'paper', 'project'), deckCard('Taller de naturaleza', 'Formación · Bosque', 'forest', 'lesson')));
      main.querySelectorAll('.tpl .thumb').forEach((t) => (t.style.aspectRatio = '16/9'));
    } },
    { id: 'open', label: 'Abrir', icon: 'folder-open', action: openDialog },
    { id: 'recent', label: 'Recientes', icon: 'clock', render: recentSection('slides', openPath, recoveryAccess(() => RECOVERY)) },
    { id: 'save', label: 'Guardar', icon: 'save', action: save },
    { id: 'saveas', label: 'Guardar como', icon: 'save-all', action: () => saveAs('asl') },
    { id: 'export', label: 'Exportar', icon: 'share', render: (main) => main.append(h('h1', {}, 'Exportar'), h('div', { class: 'sub' }, 'Comparte tu presentación en otros formatos.'), h('div', { class: 'export-grid' },
      exportCard({ icon: 'presentation', title: 'PowerPoint (.pptx)', desc: 'Textos, formas, imágenes, notas y transiciones.', color: 'linear-gradient(135deg,#c43e1c,#ff7a45)', onClick: () => { backstage.close(); saveAs('pptx', { exportOnly: true }); } }),
      exportCard({ icon: 'file-text', title: 'PDF', desc: 'Una página por diapositiva, en alta calidad.', color: 'linear-gradient(135deg,#ef4444,#b91c1c)', onClick: exportPDF }))) },
    { id: 'present', label: 'Presentar', icon: 'play', action: () => startShow(0) },
    '-',
    { id: 'options', label: 'Opciones', icon: 'settings', action: openSettings },
    { id: 'about', label: 'Acerca de', icon: 'info', action: () => aboutDialog('slides') },
  ];
}

/* ============================================================ Atajos y paleta */
function openPalette() {
  commandPalette([
    { label: 'Nueva presentación', icon: 'file-plus', kbd: 'Ctrl+N', run: () => backstage.open('new') },
    { label: 'Abrir…', icon: 'folder-open', kbd: 'Ctrl+O', run: openDialog },
    { label: 'Guardar', icon: 'save', kbd: 'Ctrl+S', run: save },
    { label: 'Exportar a PowerPoint (.pptx)', icon: 'presentation', run: () => saveAs('pptx', { exportOnly: true }) },
    { label: 'Exportar a PDF', icon: 'file-text', run: exportPDF },
    { label: 'Presentar desde el principio', icon: 'play', kbd: 'F5', run: () => startShow(0) },
    { label: 'Presentar desde la actual', icon: 'circle-play', kbd: 'Shift+F5', run: () => startShow(cur) },
    { label: 'Vista del moderador', icon: 'monitor-speaker', run: () => startPresenter(cur) },
    ...Object.entries(LAYOUTS).map(([k, l]) => ({ label: 'Nueva diapositiva: ' + l.name, icon: l.icon, run: () => addSlide(k) })),
    { label: 'Insertar cuadro de texto', icon: 'type', run: () => addText() },
    { label: 'Insertar imagen', icon: 'image', run: addImage },
    ...Object.entries(SHAPES).map(([k, s]) => ({ label: 'Insertar forma: ' + s.name, icon: 'shapes', run: () => addShape(k) })),
    ...Object.entries(THEMES).map(([k, t]) => ({ label: 'Tema: ' + t.name, icon: 'palette', run: () => setTheme(k) })),
    { label: 'Duplicar diapositiva', icon: 'copy-plus', run: duplicateSlide },
    { label: 'Cambiar tema claro/oscuro de la app', icon: 'sun-moon', run: cycleTheme },
    { label: 'Opciones', icon: 'settings', run: openSettings },
    { label: 'Acerca de AstroSlides', icon: 'info', run: () => aboutDialog('slides') },
  ]);
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.show, .presenter, .modal-backdrop')) return;
  const mod = e.ctrlKey || e.metaKey;
  const inText = editingId || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (e.key === 'F5') { e.preventDefault(); startShow(e.shiftKey ? cur : 0); return; }
  if (mod) {
    const k = e.key.toLowerCase();
    const map = { s: save, o: openDialog, n: () => backstage.open('new'), m: () => addSlide('content'), p: () => (e.shiftKey ? openPalette() : exportPDF()) };
    if (!inText) Object.assign(map, { z: () => (e.shiftKey ? redo() : undo()), y: redo, d: () => (selId ? duplicateEl() : duplicateSlide()), c: copyEl, v: pasteEl });
    if (map[k]) { e.preventDefault(); map[k](); }
    return;
  }
  if (e.key === 'Escape' && editingId) { stopEditing(); return; }
  if (inText) return;
  const e2 = getEl();
  if ((e.key === 'Delete' || e.key === 'Backspace') && e2) { e.preventDefault(); deleteEl(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !e2 && document.activeElement === document.body) { e.preventDefault(); deleteSlide(); return; }
  if (e.key === 'Enter' && e2) { e.preventDefault(); startEditing(e2.id); return; }
  const nudge = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (nudge && e2) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; mutate(() => { e2.x += nudge[0] * k; e2.y += nudge[1] * k; }); return; }
  if (nudge && !e2) { e.preventDefault(); goTo(cur + (nudge[0] || nudge[1])); }
});
document.addEventListener('paste', (e) => {
  if (editingId || ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault();
  const r = new FileReader();
  r.onload = () => { const img = new Image(); img.onload = () => { const k = Math.min(760 / img.width, 520 / img.height, 1); const w = Math.round(img.width * k); const hh = Math.round(img.height * k); addEl({ id: newId(), type: 'image', src: r.result, x: (W - w) / 2, y: (H - hh) / 2, w, h: hh, rot: 0, fit: 'cover', radius: 12 }); }; img.src = r.result; };
  r.readAsDataURL(item.getAsFile());
});

/* ============================================================ Arranque */
enableFileDrop(async (f) => { if (await confirmDiscard()) openFile(f); });
astro.onOpenFile(openPath);
setInterval(() => { if (dirty) astro.store.set('slides-recovery', { pres, name: meta.name, time: Date.now() }); }, 20000);
// Presentación vacía (los ejemplos solo están en «Nuevo» o en el modo de demostración)
if (await astro.store.get('demo-content')) loadPres({ theme: 'aurora', slides: sampleDeck('project') }, _t('Proyecto Órbita'));
else loadPres({ theme: 'minimal', slides: [newSlide('title')] }, _t('Sin título'));
fitStage();
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
// Sin diálogo de recuperación al abrir: ver startDocApp (shared/ui.js)
await startDocApp({ ribbon, backstage, isDirty: () => dirty, getName: () => meta.name, save, skipStart: !!pendingPath, ...RECOVERY });
void askText;
// Ganchos para las pruebas automáticas (scripts/selftest.cjs).
globalThis.__astroTest = { toPptx, importPptx, openFile, serialize: () => JSON.stringify(pres), markDirty: () => setDirty(true), isDirty: () => dirty };
