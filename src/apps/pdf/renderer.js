import { t as _t } from '../../shared/i18n.js';
import './pdf.css';
import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import { PDFDocument, StandardFonts, rgb, degrees, BlendMode } from 'pdf-lib';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, popover, closePopover, popoverAt, menuPopover, contextMenu,
  commandPalette, aboutDialog, debounce, extOf, fileBase, appIconURL, modKey, enableFileDrop, readImageFile, PALETTE, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;
const ASSETS = new URL('./pdfjs/', import.meta.url).href;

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
const hexRgb = (hex) => { const n = parseInt(hex.slice(1), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Rotaciones en múltiplos de 90° (sentido horario en pantalla)
const fwd = (r, x, y) => (r === 90 ? [-y, x] : r === 180 ? [-x, -y] : r === 270 ? [y, -x] : [x, y]);
const inv = (r, x, y) => fwd((360 - r) % 360, x, y);
const FONTS = { helv: ['Helvetica', 'Arial, Helvetica, sans-serif', StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  times: ['Times', "'Times New Roman', Times, serif", StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  courier: ['Courier', "'Courier New', Courier, monospace", StandardFonts.Courier, StandardFonts.CourierBold] };

/* ============================================================ Estado */
let sources = [];            // [{ name, bytes, js }]
let pages = [];              // [{ id, src, index, w, h, view, baseRot, rot, annots: [] }]
let meta = { name: _t('Sin título'), path: null, title: '', author: '', subject: '', keywords: '' };
let zoom = 1;
let fitMode = 'width';
let tool = 'select';
let selPages = new Set();
let current = 0;
let selAnnot = null;         // { page, id }
let history = []; let hIndex = -1;
let dirty = false;
let night = false;
let query = ''; let hits = []; let hitIdx = -1;
const opts = {
  highlight: { color: '#fde047' }, text: { color: '#111827', size: 14, font: 'helv', bold: false },
  ink: { color: '#e11d48', width: 3 }, rect: { color: '#2563eb', width: 2.5 }, ellipse: { color: '#16a34a', width: 2.5 },
  arrow: { color: '#e11d48', width: 2.5 }, whiteout: { color: '#ffffff' },
};
const HL_COLORS = ['#fde047', '#86efac', '#93c5fd', '#f9a8d4', '#fdba74'];
const INK_COLORS = ['#111827', '#e11d48', '#2563eb', '#16a34a', '#f59e0b', '#9333ea', '#ffffff'];

const totalRot = (p) => (p.baseRot + p.rot) % 360;
const dispSize = (p) => (totalRot(p) % 180 ? [p.h, p.w] : [p.w, p.h]);
const offsetFor = (r, W, H) => (r === 90 ? [H, 0] : r === 180 ? [W, H] : r === 270 ? [0, W] : [0, 0]);
const rawToDisp = (p, x, y) => { const r = totalRot(p); const [a, b] = fwd(r, x, y); const [ox, oy] = offsetFor(r, p.w, p.h); return [a + ox, b + oy]; };
const dispToRaw = (p, x, y) => { const r = totalRot(p); const [ox, oy] = offsetFor(r, p.w, p.h); return inv(r, x - ox, y - oy); };
const groupMatrix = (p) => { const r = totalRot(p); const W = p.w; const H = p.h;
  return r === 90 ? `matrix(0 1 -1 0 ${H} 0)` : r === 180 ? `matrix(-1 0 0 -1 ${W} ${H})` : r === 270 ? `matrix(0 -1 1 0 0 ${W})` : ''; };

function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); }
function snapshot() { return structuredClone(pages); }
function commit() {
  history = history.slice(0, hIndex + 1);
  history.push(snapshot());
  if (history.length > 80) history.shift();
  hIndex = history.length - 1;
  setDirty(true);
  afterChange();
}
const afterChange = debounce(() => { if (sideTab === 'pages') refreshThumb(pages[current]); else if (sideTab === 'annots') renderAnnotList(); updateStatus(); }, 300);
function undo() { if (hIndex <= 0) return; hIndex--; pages = structuredClone(history[hIndex]); selAnnot = null; rebuild(); setDirty(true); }
function redo() { if (hIndex >= history.length - 1) return; hIndex++; pages = structuredClone(history[hIndex]); selAnnot = null; rebuild(); setDirty(true); }

/* ============================================================ Interfaz */
await initTheme('pdf');
const tb = Titlebar({
  appId: 'pdf', docName: _t('Sin título'), onRename: (n) => { meta.name = n; },
  quick: [
    { icon: 'folder-open', title: `Abrir (${modKey()}+O)`, onClick: () => openDialog() },
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('pdf') },
  ],
});

const TOOLS = [
  ['select', 'mouse-pointer-2', 'Seleccionar texto y anotaciones', 'V'],
  ['highlight', 'highlighter', 'Resaltar', 'H'],
  ['text', 'type', 'Texto', 'T'],
  ['ink', 'pen-tool', 'Dibujar', 'P'],
  ['rect', 'square', 'Rectángulo', 'R'],
  ['ellipse', 'circle', 'Elipse', 'E'],
  ['arrow', 'move-up-right', 'Flecha', 'A'],
  ['whiteout', 'eraser', 'Tapar (corrector)', 'B'],
  ['signature', 'signature', 'Firmar', 'S'],
  ['image', 'image-plus', 'Insertar imagen', 'I'],
];
const toolBtns = {};
const toolbar = h('div', { class: 'toolbar' });
const optbar = h('div', { class: 'optbar' });
const zoomLabel = h('button', { class: 'zl', title: 'Nivel de zoom', onclick: (e) => zoomMenu(e.currentTarget) });
const searchIn = h('input', { placeholder: 'Buscar en el documento…', spellcheck: false });
const searchCount = h('span', { class: 'scount' });
const pageIn = h('input', { class: 'pagein', value: '1' });
const pageTotal = h('span', { class: 'ptotal' }, '/ 0');
const nightBtn = h('button', { class: 'tbtn', title: 'Modo lectura nocturna', onclick: () => { night = !night; app.classList.toggle('night', night); nightBtn.classList.toggle('on', night); } }, icon('moon-star'));
const sideBtn = h('button', { class: 'tbtn on', title: 'Panel lateral', onclick: () => { app.classList.toggle('noside'); sideBtn.classList.toggle('on'); queueRender(); } }, icon('panel-left'));

function tbtn(ic, title, fn, extra = {}) { return h('button', { class: 'tbtn', title, onclick: fn, ...extra }, icon(ic)); }
toolbar.append(
  sideBtn, h('div', { class: 'tsep' }),
  ...TOOLS.map(([id, ic, label, k]) => (toolBtns[id] = h('button', { class: 'tbtn tool', title: `${label} (${k})`, onclick: () => setTool(id) }, icon(ic)))),
  h('div', { class: 'tsep' }),
  tbtn('rotate-ccw', 'Girar página a la izquierda', () => rotatePages(-90)),
  tbtn('rotate-cw', 'Girar página a la derecha', () => rotatePages(90)),
  tbtn('file-plus-2', 'Insertar páginas…', (e) => insertMenu(e.currentTarget)),
  tbtn('trash-2', 'Eliminar página(s)', () => deletePages()),
  h('div', { class: 'tsep' }),
  h('div', { class: 'pnav' }, tbtn('chevron-up', 'Página anterior', () => goPage(current - 1)), pageIn, pageTotal, tbtn('chevron-down', 'Página siguiente', () => goPage(current + 1))),
  h('div', { class: 'tsep' }),
  tbtn('zoom-out', 'Alejar', () => setZoom(zoom / 1.2)), zoomLabel, tbtn('zoom-in', 'Acercar', () => setZoom(zoom * 1.2)),
  h('div', { class: 'grow' }),
  h('div', { class: 'search' }, icon('search'), searchIn, searchCount,
    tbtn('chevron-up', 'Anterior', () => nextHit(-1)), tbtn('chevron-down', 'Siguiente', () => nextHit(1))),
  nightBtn,
  h('button', { class: 'btn primary exp', onclick: (e) => exportMenu(e.currentTarget) }, icon('share'), 'Exportar'),
);
pageIn.addEventListener('change', () => goPage(parseInt(pageIn.value, 10) - 1));

const sideTabs = h('div', { class: 'stabs' });
const sideBody = h('div', { class: 'sbody' });
let sideTab = 'pages';
const side = h('aside', { class: 'side' }, sideTabs, sideBody);
const pagesBox = h('div', { class: 'pages', 'data-i18n-skip': '' }); // contenido del PDF: no se traduce
const viewer = h('div', { class: 'viewer', tabindex: '-1' }, pagesBox);
const welcome = h('div', { class: 'welcome' });
const statusbar = h('div', { class: 'statusbar' });
const app = document.getElementById('app');
app.append(tb.el, toolbar, optbar, h('div', { class: 'work' }, side, h('div', { class: 'main' }, viewer, welcome)), statusbar);

/* ============================================================ Herramientas */
function setTool(t) {
  tool = t;
  for (const [id, b] of Object.entries(toolBtns)) b.classList.toggle('on', id === t);
  app.dataset.tool = t;
  if (t !== 'select') { selAnnot = null; renderAllAnnots(); }
  renderOptbar();
  if (t === 'signature' && !pendingSig) signatureMenu();
  if (t === 'image') insertImage();
}
function swatchRow(list, cur, onPick) {
  return h('div', { class: 'sw-row' }, list.map((c) => h('button', { class: 'sw' + (c === cur ? ' on' : ''), style: { background: c }, title: c, onclick: () => onPick(c) })),
    h('button', { class: 'sw more', title: 'Más colores', onclick: (e) => colorMore(e.currentTarget, onPick) }, icon('palette')));
}
function colorMore(anchor, onPick) {
  const custom = h('input', { type: 'color', value: '#6d5bff' });
  custom.addEventListener('change', () => { closePopover(); onPick(custom.value); });
  popover(anchor, h('div', {}, h('div', { class: 'swatches' }, PALETTE.map((c) => h('div', { class: 'swatch', style: { background: c }, onclick: () => { closePopover(); onPick(c); } }))),
    h('div', { class: 'pop-row' }, h('label', { class: 'btn outline' }, 'Personalizado…', custom))));
}
function slider(label, min, max, step, val, fn) {
  const out = h('span', { class: 'val' }, String(val));
  const inp = h('input', { type: 'range', min, max, step, value: val });
  inp.addEventListener('input', () => { out.textContent = inp.value; fn(+inp.value); });
  return h('label', {}, label, inp, out);
}
function applyToSelected(patch) {
  const a = getSel(); if (!a) return;
  Object.assign(a.annot, patch); renderAnnots(a.page); commit();
}
function renderOptbar() {
  const t = tool;
  const a = getSel();
  const kids = [h('span', { class: 'tname' }, icon(TOOLS.find((x) => x[0] === t)?.[1] || 'mouse-pointer-2'), TOOLS.find((x) => x[0] === t)?.[2] || '')];
  const kind = t === 'select' ? a?.annot.type : t;
  const o = opts[kind];
  if (t === 'select' && !a) kids.push(h('span', { class: 'hint' }, 'Selecciona texto para resaltarlo o copiarlo. Haz clic en una anotación para moverla; Supr la elimina.'));
  if (kind === 'highlight' || kind === 'hl') {
    const oo = opts.highlight;
    kids.push(h('label', {}, 'Color'), swatchRow(HL_COLORS, a?.annot.color || oo.color, (c) => { oo.color = c; if (a) applyToSelected({ color: c }); renderOptbar(); }));
    if (t === 'highlight') kids.push(h('span', { class: 'hint' }, 'Arrastra sobre la zona a resaltar, o selecciona texto con la herramienta Seleccionar.'));
  } else if (kind === 'text') {
    const oo = opts.text; const src = a?.annot || oo;
    const fontSel = h('select', {}, Object.entries(FONTS).map(([k, f]) => h('option', { value: k, selected: src.font === k }, f[0])));
    fontSel.onchange = () => { oo.font = fontSel.value; if (a) applyToSelected({ font: fontSel.value }); };
    const sz = h('input', { type: 'number', min: 6, max: 96, value: src.size });
    sz.onchange = () => { oo.size = clamp(+sz.value || 14, 6, 96); if (a) applyToSelected({ size: oo.size }); };
    const bold = h('button', { class: 'tbtn small' + (src.bold ? ' on' : ''), title: 'Negrita', onclick: () => { oo.bold = !src.bold; if (a) applyToSelected({ bold: oo.bold }); renderOptbar(); } }, icon('bold'));
    kids.push(h('label', {}, 'Fuente', fontSel), h('label', {}, 'Tamaño', sz), bold, swatchRow(INK_COLORS, src.color, (c) => { oo.color = c; if (a) applyToSelected({ color: c }); renderOptbar(); }));
    if (t === 'text') kids.push(h('span', { class: 'hint' }, 'Haz clic donde quieras escribir.'));
  } else if (['ink', 'rect', 'ellipse', 'arrow'].includes(kind)) {
    const src = a?.annot || o;
    kids.push(swatchRow(INK_COLORS, src.color, (c) => { o.color = c; if (a) applyToSelected({ color: c }); renderOptbar(); }),
      slider('Grosor', 1, 16, 0.5, src.width, (v) => { o.width = v; if (a) { a.annot.width = v; renderAnnots(a.page); debCommit(); } }));
    if (t !== 'select') kids.push(h('span', { class: 'hint' }, kind === 'ink' ? 'Dibuja a mano alzada sobre la página.' : 'Arrastra para dibujar. Mayús mantiene proporciones.'));
  } else if (kind === 'whiteout') {
    const src = a?.annot || o;
    kids.push(h('label', {}, 'Relleno'), swatchRow(['#ffffff', '#000000', '#f3f4f6', '#fef3c7'], src.color, (c) => { o.color = c; if (a) applyToSelected({ color: c }); renderOptbar(); }),
      h('span', { class: 'hint' }, 'Tapa contenido con un rectángulo sólido. Ojo: no borra el texto subyacente del archivo.'));
  } else if (kind === 'image' || kind === 'signature') {
    if (t === 'signature') kids.push(h('button', { class: 'btn outline small', onclick: () => signatureMenu() }, icon('signature'), 'Elegir firma'), h('span', { class: 'hint' }, 'Haz clic en la página para colocar la firma.'));
    if (a) kids.push(slider('Opacidad', 0.1, 1, 0.05, a.annot.opacity ?? 1, (v) => { a.annot.opacity = v; renderAnnots(a.page); debCommit(); }));
  }
  if (a && t === 'select') kids.push(h('div', { class: 'grow' }), h('button', { class: 'btn outline small danger-t', onclick: () => deleteSelAnnot() }, icon('trash-2'), 'Eliminar'));
  optbar.replaceChildren(...kids);
}
const debCommit = debounce(() => commit(), 350);

/* ============================================================ Carga de documentos */
async function loadPdfJs(bytes, name) {
  const task = pdfjs.getDocument({ data: bytes.slice(), cMapUrl: ASSETS + 'cmaps/', cMapPacked: true, standardFontDataUrl: ASSETS + 'standard_fonts/', wasmUrl: ASSETS + 'wasm/', isEvalSupported: false });
  task.onPassword = async (update, reason) => {
    const inp = h('input', { class: 'input', type: 'password' });
    const pw = await modal({ title: 'PDF protegido', icon: 'lock', body: h('div', { class: 'field' }, h('label', {}, reason === 2 ? 'Contraseña incorrecta. Inténtalo de nuevo:' : `«${name}» está protegido con contraseña:`), inp),
      actions: [{ label: 'Cancelar', value: null }, { label: 'Abrir', primary: true, onClick: () => inp.value }] });
    if (pw == null) task.destroy(); else update(pw);
  };
  return task.promise;
}
async function addSource(bytes, name) {
  const js = await loadPdfJs(bytes, name);
  const src = { name, bytes: new Uint8Array(bytes), js, encrypted: false };
  try { const lib = await PDFDocument.load(src.bytes, { ignoreEncryption: true, updateMetadata: false }); src.encrypted = lib.isEncrypted; src.lib = lib; } catch { src.encrypted = true; }
  sources.push(src);
  const si = sources.length - 1;
  const list = [];
  for (let i = 0; i < js.numPages; i++) {
    const pg = await js.getPage(i + 1);
    const view = pg.view;
    list.push({ id: uid(), src: si, index: i, w: view[2] - view[0], h: view[3] - view[1], view: [...view], baseRot: ((pg.rotate % 360) + 360) % 360, rot: 0, annots: [] });
  }
  return list;
}
async function imagesToPdf(files) {
  const doc = await PDFDocument.create();
  for (const f of files) {
    let bytes = f.data; let kind = extOf(f.name);
    if (!['png', 'jpg', 'jpeg'].includes(kind)) { bytes = await toPngBytes(new Blob([bytes])); kind = 'png'; }
    const img = kind === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    // A4 orientado como la imagen, imagen ajustada con margen
    const land = img.width > img.height;
    const [W, H] = land ? [841.89, 595.28] : [595.28, 841.89];
    const sc = Math.min((W - 40) / img.width, (H - 40) / img.height, 1.5);
    const pg = doc.addPage([W, H]);
    pg.drawImage(img, { x: (W - img.width * sc) / 2, y: (H - img.height * sc) / 2, width: img.width * sc, height: img.height * sc });
  }
  return doc.save();
}
async function toPngBytes(blob) {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0);
  return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
}
async function blankPdf(w = 595.28, hgt = 841.89) { const d = await PDFDocument.create(); d.addPage([w, hgt]); return d.save(); }
const isImg = (n) => ['png', 'jpg', 'jpeg', 'webp'].includes(extOf(n));

async function openFile(f) {
  if (!f) return;
  try {
    if (dirty && pages.length && !(await confirmDialog('Cambios sin guardar', 'Hay cambios sin guardar. ¿Abrir otro documento y descartarlos?', 'Descartar y abrir', true))) return;
    const bytes = isImg(f.name) ? await imagesToPdf([f]) : f.data;
    for (const s0 of sources) s0.js?.destroy();
    sources = []; pages = [];
    const list = await addSource(bytes, f.name);
    pages = list;
    meta = { name: fileBase(f.name), path: isImg(f.name) ? null : f.path, title: '', author: '', subject: '', keywords: '' };
    const lib = sources[0].lib;
    if (lib) { meta.title = lib.getTitle() || ''; meta.author = lib.getAuthor() || ''; meta.subject = lib.getSubject() || ''; meta.keywords = lib.getKeywords() || ''; }
    tb.setName(meta.name);
    selPages = new Set(); current = 0; selAnnot = null; query = ''; searchIn.value = ''; hits = []; textCache.clear();
    history = []; hIndex = -1; commit(); setDirty(false);
    fitMode = 'width'; computeFit();
    rebuild();
    viewer.scrollTop = 0;
    if (sources[0].encrypted) toast('Este PDF está cifrado: podrás verlo y anotarlo, pero puede que no se pueda guardar modificado.', 'info', 'lock');
  } catch (e) {
    if (e?.name === 'PasswordException' || /destroy/i.test(e?.message)) return;
    toast('No se pudo abrir: ' + (e.message || e), 'error');
  }
}
async function openDialog() {
  const f = await astro.file.open({ filters: [{ name: 'PDF e imágenes', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp'] }] });
  if (f) openFile(f);
}
function pickFiles(accept, multiple = true) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept, multiple });
    inp.onchange = async () => resolve(await Promise.all([...inp.files].map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()), path: null }))));
    inp.click();
  });
}
async function insertFiles(files, at = current + 1) {
  if (!files?.length) return;
  try {
    const pdfs = files.filter((f) => !isImg(f.name)); const imgs = files.filter((f) => isImg(f.name));
    let added = [];
    for (const f of pdfs) added.push(...await addSource(f.data, f.name));
    if (imgs.length) added.push(...await addSource(await imagesToPdf(imgs), 'imágenes'));
    if (!pages.length) { meta.name = fileBase(files[0].name); tb.setName(meta.name); }
    pages.splice(clamp(at, 0, pages.length), 0, ...added);
    commit(); rebuild();
    toast(`${added.length} página(s) añadidas`, 'ok', 'file-plus-2');
  } catch (e) { toast('No se pudo insertar: ' + e.message, 'error'); }
}
async function newFromFiles(kind) {
  const files = await pickFiles(kind === 'img' ? 'image/png,image/jpeg,image/webp' : '.pdf,application/pdf');
  if (!files.length) return;
  if (dirty && pages.length && !(await confirmDialog('Cambios sin guardar', '¿Descartar el documento actual?', 'Descartar', true))) return;
  for (const s0 of sources) s0.js?.destroy();
  sources = []; pages = []; meta = { name: kind === 'img' ? 'Imágenes' : 'Combinado', path: null, title: '', author: '', subject: '', keywords: '' };
  tb.setName(meta.name); history = []; hIndex = -1; textCache.clear();
  await insertFiles(files, 0);
  computeFit(); rebuild();
}
async function blankDoc() {
  for (const s0 of sources) s0.js?.destroy();
  sources = []; pages = await addSource(await blankPdf(), 'en blanco');
  meta = { name: _t('Sin título'), path: null, title: '', author: '', subject: '', keywords: '' };
  tb.setName(meta.name); history = []; hIndex = -1; commit(); setDirty(false); computeFit(); rebuild();
}

/* ============================================================ Render de páginas */
let shells = [];
let renderQueue = new Set();
const io = new IntersectionObserver((ents) => { for (const e of ents) { const sh = e.target._shell; if (!sh) continue; sh.visible = e.isIntersecting; if (e.isIntersecting) renderQueue.add(sh); } pump(); }, { root: viewer, rootMargin: '600px 0px' });
const thumbIO = new IntersectionObserver((ents) => { for (const e of ents) if (e.isIntersecting) { drawThumb(e.target); thumbIO.unobserve(e.target); } }, { rootMargin: '300px' });

function computeFit() {
  if (!pages.length) return;
  const avail = viewer.clientWidth - 64; const availH = viewer.clientHeight - 40;
  const p = pages[clamp(current, 0, pages.length - 1)];
  const [W, H] = dispSize(p);
  // ancho: que quepa la página más ancha (así las apaisadas no desplazan el resto)
  const maxW = Math.max(...pages.map((q) => dispSize(q)[0]));
  if (fitMode === 'width') zoom = clamp(avail / maxW, 0.25, 1.6);
  else if (fitMode === 'page') zoom = clamp(Math.min(avail / W, availH / H), 0.25, 4);
}
function setZoom(z, keep = true) {
  fitMode = null;
  const anchor = keep ? (viewer.scrollTop + viewer.clientHeight / 2) / Math.max(1, viewer.scrollHeight) : 0;
  zoom = clamp(z, 0.25, 5);
  layoutShells();
  if (keep) viewer.scrollTop = anchor * viewer.scrollHeight - viewer.clientHeight / 2;
}
function zoomMenu(anchor) {
  menuPopover(anchor, [
    { label: 'Ajustar al ancho', icon: 'move-horizontal', onClick: () => { fitMode = 'width'; computeFit(); layoutShells(); } },
    { label: 'Página completa', icon: 'fullscreen', onClick: () => { fitMode = 'page'; computeFit(); layoutShells(); goPage(current); } },
    '-', ...[0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((z) => ({ label: Math.round(z * 100) + ' %', onClick: () => setZoom(z) })),
  ]);
}

function rebuild() {
  io.disconnect();
  for (const sh of shells) sh.canvas.width = 0;
  shells = pages.map((p, i) => makeShell(p, i));
  pagesBox.replaceChildren(...shells.map((s0) => s0.el));
  layoutShells();
  renderSide();
  updateStatus();
  welcome.hidden = pages.length > 0; viewer.hidden = !pages.length;
  app.classList.toggle('empty', !pages.length);
}
function makeShell(p, i) {
  const canvas = h('canvas');
  const text = h('div', { class: 'textLayer' });
  const svg = s('svg', { class: 'annots' });
  const hitsLayer = h('div', { class: 'hits' });
  const el = h('div', { class: 'pg' }, canvas, hitsLayer, text, svg, h('div', { class: 'pnum' }, String(i + 1)));
  const sh = { el, canvas, text, svg, hitsLayer, page: p, i, rendered: null, visible: false };
  el._shell = sh;
  io.observe(el);
  svg.addEventListener('pointerdown', (e) => onPagePointer(e, sh));
  text.addEventListener('pointerdown', (e) => {
    if (tool === 'select') { if (selAnnot && e.button === 0) selectAnnot(sh, null); return; }
    if (tool === 'highlight' && e.target.tagName === 'SPAN') return; // deja seleccionar texto para resaltarlo
    onPagePointer(e, sh);
  });
  el.addEventListener('contextmenu', (e) => pageContext(e, sh));
  el.addEventListener('dblclick', (e) => { const g = e.target.closest?.('[data-id]'); if (g && tool === 'select') { const a = p.annots.find((x) => x.id === g.dataset.id); if (a?.type === 'text') editText(sh, a); } });
  return sh;
}
function layoutShells() {
  for (const sh of shells) {
    const [W, H] = dispSize(sh.page);
    sh.el.style.width = Math.floor(W * zoom) + 'px';
    sh.el.style.height = Math.floor(H * zoom) + 'px';
    sh.el.style.setProperty('--scale-factor', zoom);
    sh.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    renderAnnots(sh);
    if (sh.visible) renderQueue.add(sh);
  }
  zoomLabel.textContent = Math.round(zoom * 100) + ' %';
  pump();
}
const queueRender = debounce(() => { if (fitMode) computeFit(); layoutShells(); }, 120);
new ResizeObserver(queueRender).observe(viewer);

let pumping = false;
async function pump() {
  if (pumping) return; pumping = true;
  try {
    while (renderQueue.size) {
      const vis = [...renderQueue].filter((x) => x.visible);
      renderQueue.clear();
      for (const sh of vis) await renderPage(sh);
    }
  } finally { pumping = false; }
}
async function renderPage(sh) {
  const p = sh.page; const r = totalRot(p);
  const key = `${zoom}|${r}`;
  if (sh.rendered === key || !shells.includes(sh)) return;
  const src = sources[p.src]; if (!src) return;
  const pg = await src.js.getPage(p.index + 1);
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const vp = pg.getViewport({ scale: zoom, rotation: r });
  const c = document.createElement('canvas');
  c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
  try {
    sh.task?.cancel();
    sh.task = pg.render({ canvas: c, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null });
    await sh.task.promise;
  } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; }
  c.className = sh.canvas.className;
  sh.canvas.replaceWith(c); sh.canvas = c; sh.rendered = key;
  // capa de texto seleccionable
  try {
    sh.text.replaceChildren();
    const tl = new pdfjs.TextLayer({ textContentSource: pg.streamTextContent(), container: sh.text, viewport: vp });
    await tl.render();
    sh.textLayer = tl;
    paintHits(sh);
  } catch { /* sin texto */ }
}

/* ============================================================ Anotaciones (SVG) */
function renderAllAnnots() { for (const sh of shells) renderAnnots(sh); }
function renderAnnots(sh) {
  const p = sh.page;
  const g = s('g', { transform: groupMatrix(p) || null });
  for (const a of p.annots) g.append(annotEl(a, sh));
  const sel = selAnnot && selAnnot.page === p.id ? p.annots.find((a) => a.id === selAnnot.id) : null;
  sh.svg.replaceChildren(g);
  if (sel) drawSelection(sh, sel);
}
function annotEl(a, sh) {
  const common = { 'data-id': a.id, class: 'an an-' + a.type };
  switch (a.type) {
    case 'hl': return s('g', { ...common, style: `mix-blend-mode:multiply` }, a.rects.map((r) => s('rect', { x: r.x, y: r.y, width: r.w, height: r.h, fill: a.color, 'fill-opacity': 0.45 })));
    case 'mark': return s('g', common, s('path', { d: a.segs.map((l) => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`).join(''), stroke: a.color, 'stroke-width': a.width, fill: 'none' }));
    case 'ink': return s('path', { ...common, d: inkPath(a.pts), stroke: a.color, 'stroke-width': a.width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    case 'rect': return s('rect', { ...common, x: a.x, y: a.y, width: a.w, height: a.h, stroke: a.color, 'stroke-width': a.width, fill: 'none' });
    case 'whiteout': return s('rect', { ...common, x: a.x, y: a.y, width: a.w, height: a.h, fill: a.color });
    case 'ellipse': return s('ellipse', { ...common, cx: a.x + a.w / 2, cy: a.y + a.h / 2, rx: Math.abs(a.w / 2), ry: Math.abs(a.h / 2), stroke: a.color, 'stroke-width': a.width, fill: 'none' });
    case 'arrow': return s('g', common, s('path', { d: arrowPath(a), stroke: a.color, 'stroke-width': a.width, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    case 'text': {
      const f = FONTS[a.font] || FONTS.helv;
      const t = s('text', { 'font-family': f[1], 'font-size': a.size, 'font-weight': a.bold ? 700 : 400, fill: a.color });
      a.text.split('\n').forEach((line, i) => t.append(s('tspan', { x: 0, y: a.size * 0.82 + i * a.size * 1.2 }, line || ' ')));
      return s('g', { ...common, transform: `translate(${a.x} ${a.y}) rotate(${-a.rot})` }, s('rect', { class: 'hitbox', x: -2, y: -2, width: textWidth(a) + 4, height: a.text.split('\n').length * a.size * 1.2 + 4, fill: 'transparent' }), t);
    }
    case 'image': case 'signature':
      return s('g', { ...common, transform: `translate(${a.x} ${a.y}) rotate(${-a.rot})` }, s('image', { href: a.src, width: a.w, height: a.h, opacity: a.opacity ?? 1, preserveAspectRatio: 'none' }));
  }
  return s('g');
}
const inkPath = (pts) => { if (!pts.length) return ''; let d = `M${pts[0][0]} ${pts[0][1]}`; for (let i = 1; i < pts.length; i++) d += `L${pts[i][0]} ${pts[i][1]}`; return pts.length === 1 ? d + 'l0.01 0' : d; };
function arrowPath(a) {
  const [x1, y1, x2, y2] = [a.x1, a.y1, a.x2, a.y2];
  const ang = Math.atan2(y2 - y1, x2 - x1); const L = 8 + a.width * 3;
  const p1 = [x2 - L * Math.cos(ang - 0.45), y2 - L * Math.sin(ang - 0.45)]; const p2 = [x2 - L * Math.cos(ang + 0.45), y2 - L * Math.sin(ang + 0.45)];
  return `M${x1} ${y1}L${x2} ${y2}M${p1[0]} ${p1[1]}L${x2} ${y2}L${p2[0]} ${p2[1]}`;
}
const measureCtx = document.createElement('canvas').getContext('2d');
function textWidth(a) {
  const f = FONTS[a.font] || FONTS.helv;
  measureCtx.font = `${a.bold ? 700 : 400} ${a.size}px ${f[1]}`;
  return Math.max(10, ...a.text.split('\n').map((l) => measureCtx.measureText(l).width));
}
// Caja envolvente en coordenadas "crudas" de la página
function bboxRaw(a) {
  const ext = (xs, ys) => ({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
  switch (a.type) {
    case 'hl': return ext(a.rects.flatMap((r) => [r.x, r.x + r.w]), a.rects.flatMap((r) => [r.y, r.y + r.h]));
    case 'mark': return ext(a.segs.flatMap((l) => [l[0], l[2]]), a.segs.flatMap((l) => [l[1], l[3]]));
    case 'ink': return ext(a.pts.map((q) => q[0]), a.pts.map((q) => q[1]));
    case 'arrow': return ext([a.x1, a.x2], [a.y1, a.y2]);
    case 'rect': case 'whiteout': case 'ellipse': return { x: a.x, y: a.y, w: a.w, h: a.h };
    default: { // elementos con marco local (texto, imagen, firma)
      const w = a.type === 'text' ? textWidth(a) : a.w; const hh = a.type === 'text' ? a.text.split('\n').length * a.size * 1.2 : a.h;
      const corners = [[0, 0], [w, 0], [0, hh], [w, hh]].map(([x, y]) => { const [dx, dy] = inv(a.rot, x, y); return [a.x + dx, a.y + dy]; });
      return ext(corners.map((c) => c[0]), corners.map((c) => c[1]));
    }
  }
}
function drawSelection(sh, a) {
  const p = sh.page; const b = bboxRaw(a);
  const pts = [[b.x, b.y], [b.x + b.w, b.y + b.h]].map(([x, y]) => rawToDisp(p, x, y));
  const x = Math.min(pts[0][0], pts[1][0]) - 4; const y = Math.min(pts[0][1], pts[1][1]) - 4;
  const w = Math.abs(pts[0][0] - pts[1][0]) + 8; const hh = Math.abs(pts[0][1] - pts[1][1]) + 8;
  const k = 1 / zoom;
  sh.svg.append(s('rect', { class: 'selbox', x, y, width: w, height: hh, 'stroke-width': 1.5 * k, 'stroke-dasharray': `${5 * k} ${4 * k}` }));
  if (['image', 'signature', 'rect', 'whiteout', 'ellipse'].includes(a.type)) {
    sh.svg.append(s('rect', { class: 'handle', 'data-handle': '1', x: x + w - 6 * k, y: y + hh - 6 * k, width: 12 * k, height: 12 * k, rx: 3 * k, 'stroke-width': 1.5 * k }));
  }
}
const getSel = () => { if (!selAnnot) return null; const p = pages.find((x) => x.id === selAnnot.page); const annot = p?.annots.find((x) => x.id === selAnnot.id); const sh = shells.find((x) => x.page === p); return annot && sh ? { page: sh, p, annot } : null; };
function selectAnnot(sh, a) { selAnnot = a ? { page: sh.page.id, id: a.id } : null; renderAllAnnots(); renderOptbar(); }
function deleteSelAnnot() { const a = getSel(); if (!a) return; a.p.annots = a.p.annots.filter((x) => x !== a.annot); selAnnot = null; renderAnnots(a.page); renderOptbar(); commit(); }
function moveAnnot(a, dx, dy) {
  switch (a.type) {
    case 'hl': for (const r of a.rects) { r.x += dx; r.y += dy; } break;
    case 'mark': for (const l of a.segs) { l[0] += dx; l[1] += dy; l[2] += dx; l[3] += dy; } break;
    case 'ink': for (const q of a.pts) { q[0] += dx; q[1] += dy; } break;
    case 'arrow': a.x1 += dx; a.y1 += dy; a.x2 += dx; a.y2 += dy; break;
    default: a.x += dx; a.y += dy;
  }
}

/* ============================================================ Interacción con el ratón */
function localPoint(e, sh) {
  const r = sh.el.getBoundingClientRect();
  const dx = (e.clientX - r.left) / zoom; const dy = (e.clientY - r.top) / zoom;
  return { disp: [dx, dy], raw: dispToRaw(sh.page, dx, dy) };
}
function onPagePointer(e, sh) {
  if (e.button !== 0) return;
  const p = sh.page;
  setCurrent(sh.i);
  const start = localPoint(e, sh);
  const target = e.target.closest?.('[data-id]');
  const handle = e.target.closest?.('[data-handle]');
  if (tool === 'select') {
    if (handle && getSel()) return dragResize(e, sh, getSel().annot, start);
    if (!target) { if (selAnnot) selectAnnot(sh, null); return; }
    const a = p.annots.find((x) => x.id === target.dataset.id);
    selectAnnot(sh, a);
    e.preventDefault();
    let last = start.raw; let moved = false;
    drag(e, (ev) => {
      const pt = localPoint(ev, sh).raw;
      moveAnnot(a, pt[0] - last[0], pt[1] - last[1]); last = pt; moved = true;
      renderAnnots(sh);
    }, () => { if (moved) commit(); });
    return;
  }
  e.preventDefault();
  const o = opts[tool];
  if (tool === 'text') return placeText(sh, start);
  if (tool === 'signature') { if (pendingSig) placeImage(sh, start.disp, pendingSig, 'signature'); else signatureMenu(); return; }
  if (tool === 'image') { insertImage(); return; }
  if (tool === 'ink') {
    const a = { id: uid(), type: 'ink', pts: [start.raw.map((v) => +v.toFixed(2))], color: o.color, width: o.width };
    p.annots.push(a);
    drag(e, (ev) => { const q = localPoint(ev, sh).raw; const l = a.pts[a.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) * zoom > 1.5) { a.pts.push(q.map((v) => +v.toFixed(2))); renderAnnots(sh); } },
      () => { a.pts = simplify(a.pts, 0.6); renderAnnots(sh); commit(); });
    return;
  }
  // herramientas de arrastre rectangular
  const kind = tool === 'highlight' ? 'hl' : tool;
  const a = { id: uid(), type: kind, color: (o || opts.highlight).color };
  if (kind === 'arrow') Object.assign(a, { x1: start.raw[0], y1: start.raw[1], x2: start.raw[0], y2: start.raw[1], width: o.width });
  else if (kind === 'hl') Object.assign(a, { rects: [{ x: start.raw[0], y: start.raw[1], w: 0, h: 0 }] });
  else Object.assign(a, { x: start.raw[0], y: start.raw[1], w: 0, h: 0, width: o?.width });
  p.annots.push(a);
  drag(e, (ev) => {
    let q = localPoint(ev, sh).raw;
    if (kind === 'arrow') { a.x2 = q[0]; a.y2 = q[1]; if (ev.shiftKey) { const ang = Math.round(Math.atan2(q[1] - a.y1, q[0] - a.x1) / (Math.PI / 4)) * Math.PI / 4; const d = Math.hypot(q[0] - a.x1, q[1] - a.y1); a.x2 = a.x1 + d * Math.cos(ang); a.y2 = a.y1 + d * Math.sin(ang); } }
    else {
      let w = q[0] - start.raw[0]; let hh = q[1] - start.raw[1];
      if (ev.shiftKey) { const m = Math.max(Math.abs(w), Math.abs(hh)); w = Math.sign(w || 1) * m; hh = Math.sign(hh || 1) * m; }
      const r = { x: Math.min(start.raw[0], start.raw[0] + w), y: Math.min(start.raw[1], start.raw[1] + hh), w: Math.abs(w), h: Math.abs(hh) };
      if (kind === 'hl') a.rects = [r]; else Object.assign(a, r);
    }
    renderAnnots(sh);
  }, () => {
    const b = bboxRaw(a);
    if (Math.max(b.w, b.h) * zoom < 4) { p.annots = p.annots.filter((x) => x !== a); renderAnnots(sh); return; }
    commit();
  });
}
function dragResize(e, sh, a, start) {
  e.preventDefault(); e.stopPropagation();
  const orig = structuredClone(a);
  drag(e, (ev) => {
    const q = localPoint(ev, sh).raw; const dx = q[0] - start.raw[0]; const dy = q[1] - start.raw[1];
    if (a.type === 'image' || a.type === 'signature') {
      const [lx] = fwd(a.rot, dx, dy);
      const ratio = orig.h / orig.w;
      a.w = Math.max(12, orig.w + lx); a.h = a.w * ratio;
    } else {
      const x2 = orig.x + orig.w + dx; const y2 = orig.y + orig.h + dy;
      a.x = Math.min(orig.x, x2); a.y = Math.min(orig.y, y2); a.w = Math.abs(x2 - orig.x); a.h = Math.abs(y2 - orig.y);
    }
    renderAnnots(sh);
  }, () => commit());
}
function drag(e, move, up) {
  const id = e.pointerId; const el = e.target;
  try { el.setPointerCapture(id); } catch { /* */ }
  const mv = (ev) => { if (ev.pointerId === id) move(ev); };
  const end = (ev) => { if (ev.pointerId !== id) return; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); up?.(ev); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const keep = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const l = keep[keep.length - 1]; if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) > eps) keep.push(pts[i]); }
  keep.push(pts[pts.length - 1]);
  return keep;
}

/* ---------- Texto */
function placeText(sh, start) {
  const a = { id: uid(), type: 'text', x: start.raw[0], y: start.raw[1] - opts.text.size * 0.6, rot: totalRot(sh.page), text: '', size: opts.text.size, color: opts.text.color, font: opts.text.font, bold: opts.text.bold };
  sh.page.annots.push(a);
  editText(sh, a, true);
}
function editText(sh, a, isNew = false) {
  const [dx, dy] = rawToDisp(sh.page, a.x, a.y);
  const f = FONTS[a.font] || FONTS.helv;
  const ta = h('textarea', { class: 'text-edit', spellcheck: false, value: a.text, placeholder: 'Escribe…' });
  Object.assign(ta.style, { left: dx * zoom + 'px', top: dy * zoom + 'px', font: `${a.bold ? 700 : 400} ${a.size * zoom}px/${1.2} ${f[1]}`, color: a.color });
  const fit = () => { ta.style.height = '0'; ta.style.height = ta.scrollHeight + 'px'; measureCtx.font = `${a.bold ? 700 : 400} ${a.size * zoom}px ${f[1]}`; ta.style.width = Math.max(60, ...ta.value.split('\n').map((l) => measureCtx.measureText(l).width + 24)) + 'px'; };
  const prev = a.text; a.text = ''; renderAnnots(sh); a.text = prev;
  sh.el.append(ta); fit();
  setTimeout(() => ta.focus(), 0);
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) ta.blur(); });
  ta.addEventListener('pointerdown', (e) => e.stopPropagation());
  ta.addEventListener('blur', () => {
    a.text = ta.value.replace(/\s+$/, '');
    ta.remove();
    if (!a.text) sh.page.annots = sh.page.annots.filter((x) => x !== a);
    renderAnnots(sh);
    if (a.text || !isNew) commit();
    if (isNew && a.text) { setTool('select'); selectAnnot(sh, a); }
  });
}

/* ---------- Imágenes y firmas */
let pendingSig = null;
async function normalizeImage(dataURL) {
  if (/^data:image\/(png|jpe?g);/.test(dataURL)) return dataURL;
  const img = await loadImg(dataURL);
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0);
  return c.toDataURL('image/png');
}
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
async function insertImage() {
  if (!pages.length) return setTool('select');
  const url = await readImageFile();
  setTool('select');
  if (!url) return;
  const sh = shells[current]; const [W, H] = dispSize(sh.page);
  const vr = viewer.getBoundingClientRect(); const pr = sh.el.getBoundingClientRect();
  const cy = clamp(((vr.top + vr.bottom) / 2 - pr.top) / zoom, 60, H - 60);
  placeImage(sh, [W / 2, cy], await normalizeImage(url), 'image', true);
}
async function placeImage(sh, dispCenter, src, type, center = true) {
  const img = await loadImg(src);
  const [W] = dispSize(sh.page);
  const maxW = type === 'signature' ? 180 : W * 0.5;
  const w = Math.min(maxW, img.naturalWidth); const hh = w * img.naturalHeight / img.naturalWidth;
  const tl = center ? [dispCenter[0] - w / 2, dispCenter[1] - hh / 2] : dispCenter;
  const raw = dispToRaw(sh.page, tl[0], tl[1]);
  const a = { id: uid(), type, x: raw[0], y: raw[1], w, h: hh, rot: totalRot(sh.page), src, opacity: 1 };
  sh.page.annots.push(a);
  commit(); setTool('select'); selectAnnot(sh, a);
}
async function signatureMenu() {
  const saved = (await astro.store.get('pdf-signatures')) || [];
  const closeM = () => document.querySelector('.modal.sigm')?.closest('.modal-backdrop')?.remove();
  const pick = (src) => {
    closeM(); pendingSig = src;
    if (tool !== 'signature') setTool('signature'); else renderOptbar();
    toast('Haz clic en la página para colocar la firma', 'info', 'signature');
  };
  const grid = h('div', { class: 'sig-grid' });
  for (const [i, src] of saved.entries()) {
    grid.append(h('div', { class: 'sig-item', title: 'Usar esta firma', onclick: () => pick(src) }, h('img', { src }),
      h('button', { class: 'icon-btn', title: 'Borrar firma', onclick: async (e) => { e.stopPropagation(); saved.splice(i, 1); await astro.store.set('pdf-signatures', saved); closeM(); signatureMenu(); } }, icon('x'))));
  }
  grid.append(h('div', { class: 'sig-item new', onclick: async () => { closeM(); const src = await createSignature(); if (src) { saved.unshift(src); await astro.store.set('pdf-signatures', saved.slice(0, 8)); pick(src); } } }, icon('plus'), 'Nueva firma'));
  modal({ title: 'Elige una firma', icon: 'signature', cls: 'sigm', body: grid, actions: [] });
}
async function createSignature() {
  const c = h('canvas', { width: 900, height: 300, class: 'sig-pad' });
  const g = c.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
  let color = '#111827'; let mode = 'draw'; let strokes = 0;
  const typed = h('input', { class: 'input', placeholder: 'Escribe tu nombre', style: { display: 'none' } });
  const drawTyped = () => { g.clearRect(0, 0, c.width, c.height); g.fillStyle = color; g.font = "600 110px 'Dancing Script', cursive"; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(typed.value, c.width / 2, c.height / 2, c.width - 40); };
  typed.addEventListener('input', drawTyped);
  c.addEventListener('pointerdown', (e) => {
    if (mode !== 'draw') return;
    const r = c.getBoundingClientRect(); const k = c.width / r.width;
    let last = [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; let lw = 6; strokes++;
    g.strokeStyle = color;
    drag(e, (ev) => {
      const q = [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k];
      const sp = Math.hypot(q[0] - last[0], q[1] - last[1]);
      lw = lw * 0.7 + clamp(9 - sp * 0.12, 3, 9) * 0.3;
      g.lineWidth = lw; g.beginPath(); g.moveTo(...last); g.lineTo(...q); g.stroke(); last = q;
    });
  });
  const seg = h('div', { class: 'seg' });
  const setMode = (m) => { mode = m; typed.style.display = m === 'type' ? '' : 'none'; g.clearRect(0, 0, c.width, c.height); strokes = 0; if (m === 'type') { drawTyped(); typed.focus(); } [...seg.children].forEach((b) => b.classList.toggle('on', b.dataset.m === m)); };
  seg.append(h('button', { class: 'on', dataset: { m: 'draw' }, onclick: () => setMode('draw') }, icon('pen-tool'), 'Dibujar'), h('button', { dataset: { m: 'type' }, onclick: () => setMode('type') }, icon('type'), 'Escribir'));
  const colors = h('div', { class: 'sw-row' }, ['#111827', '#1d4ed8', '#be123c'].map((col) => h('button', { class: 'sw' + (col === color ? ' on' : ''), style: { background: col }, onclick: (e) => { color = col; [...colors.children].forEach((b) => b.classList.toggle('on', b === e.currentTarget)); if (mode === 'type') drawTyped(); } })));
  const ok = await modal({ title: 'Nueva firma', icon: 'signature', wide: true,
    body: h('div', { class: 'sig-make' }, h('div', { class: 'sig-tools' }, seg, colors, h('button', { class: 'btn outline small', onclick: () => setMode(mode) }, icon('eraser'), 'Borrar')), typed, c,
      h('p', { class: 'muted' }, 'Tu firma se guarda solo en este equipo.')),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Usar firma', primary: true, value: true }] });
  if (!ok || (mode === 'draw' && !strokes) || (mode === 'type' && !typed.value.trim())) return null;
  // recorta el área usada
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width; let y0 = c.height; let x1 = 0; let y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return null;
  const pad = 8; const o = document.createElement('canvas'); o.width = x1 - x0 + pad * 2; o.height = y1 - y0 + pad * 2;
  o.getContext('2d').drawImage(c, x0 - pad, y0 - pad, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}

/* ---------- Selección de texto → resaltar / subrayar / tachar / copiar */
document.addEventListener('pointerup', (e) => {
  if (tool !== 'select' && tool !== 'highlight') return;
  setTimeout(() => {
    const selc = window.getSelection();
    if (!selc || selc.isCollapsed || !selc.rangeCount) return;
    const range = selc.getRangeAt(0);
    const pg = range.commonAncestorContainer.parentElement?.closest?.('.pg') || (range.startContainer.parentElement?.closest?.('.pg'));
    if (!pg || !pg._shell) return;
    if (tool === 'highlight') { markSelection(pg._shell, range, 'hl'); selc.removeAllRanges(); return; }
    const b = range.getBoundingClientRect();
    const bar = h('div', { class: 'selbar' },
      h('button', { title: 'Resaltar', onclick: () => { markSelection(pg._shell, range, 'hl'); closePopover(); selc.removeAllRanges(); } }, icon('highlighter')),
      h('button', { title: 'Subrayar', onclick: () => { markSelection(pg._shell, range, 'under'); closePopover(); selc.removeAllRanges(); } }, icon('underline')),
      h('button', { title: 'Tachar', onclick: () => { markSelection(pg._shell, range, 'strike'); closePopover(); selc.removeAllRanges(); } }, icon('strikethrough')),
      h('button', { title: 'Copiar', onclick: () => { navigator.clipboard.writeText(selc.toString()); closePopover(); toast('Texto copiado', 'ok', 'copy'); } }, icon('copy')));
    popoverAt(b.left + b.width / 2 - 70, b.bottom + 4, bar, 'selpop');
  }, 0);
});
function markSelection(sh, range, mode) {
  const pr = sh.el.getBoundingClientRect();
  const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1)
    .map((r) => ({ x: (r.left - pr.left) / zoom, y: (r.top - pr.top) / zoom, w: r.width / zoom, h: r.height / zoom }))
    .filter((r) => r.x > -2 && r.y > -2);
  // fusiona rectángulos de la misma línea
  const lines = [];
  for (const r of rects.sort((a, b) => a.y - b.y || a.x - b.x)) {
    const l = lines.find((q) => Math.abs(q.y - r.y) < r.h * 0.5 && Math.abs(q.h - r.h) < r.h * 0.6 && r.x <= q.x + q.w + 4);
    if (l) { const x2 = Math.max(l.x + l.w, r.x + r.w); l.x = Math.min(l.x, r.x); l.w = x2 - l.x; l.h = Math.max(l.h, r.h); } else lines.push({ ...r });
  }
  if (!lines.length) return;
  const p = sh.page;
  const toRawRect = (r) => { const a = dispToRaw(p, r.x, r.y); const b = dispToRaw(p, r.x + r.w, r.y + r.h); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; };
  let a;
  if (mode === 'hl') a = { id: uid(), type: 'hl', color: opts.highlight.color, rects: lines.map(toRawRect) };
  else {
    const segs = lines.map((r) => { const yy = mode === 'under' ? r.y + r.h * 0.94 : r.y + r.h * 0.55; return [...dispToRaw(p, r.x, yy), ...dispToRaw(p, r.x + r.w, yy)]; });
    a = { id: uid(), type: 'mark', color: mode === 'under' ? '#2563eb' : '#e11d48', width: Math.max(1, lines[0].h * 0.08), segs };
  }
  p.annots.push(a); renderAnnots(sh); commit();
}

/* ============================================================ Páginas: panel lateral */
function renderSide() {
  sideTabs.replaceChildren(...[['pages', 'layout-grid', 'Páginas'], ['outline', 'list-tree', 'Índice'], ['search', 'search', 'Buscar'], ['annots', 'message-square-text', 'Notas']].map(([id, ic, label]) =>
    h('button', { class: sideTab === id ? 'on' : '', title: label, onclick: () => { sideTab = id; renderSide(); } }, icon(ic), h('span', {}, label))));
  if (sideTab === 'pages') renderThumbs();
  else if (sideTab === 'outline') renderOutline();
  else if (sideTab === 'search') renderSearchList();
  else renderAnnotList();
}
let dragFrom = null;
function renderThumbs() {
  const box = h('div', { class: 'thumbs' });
  pages.forEach((p, i) => {
    const c = h('canvas', { class: 'tc' });
    c._page = p;
    const [W, H] = dispSize(p); const tw = 132; c.style.width = tw + 'px'; c.style.height = Math.round(tw * H / W) + 'px';
    const t = h('div', { class: 'thumb' + (i === current ? ' cur' : '') + (selPages.has(p.id) ? ' sel' : ''), draggable: true }, c,
      h('div', { class: 'tn' }, String(i + 1), p.annots.length ? h('span', { class: 'dot', title: 'Tiene anotaciones' }) : null));
    t.addEventListener('click', (e) => {
      if (e.shiftKey && selPages.size) { const ids = pages.map((x) => x.id); const last = ids.indexOf([...selPages].pop()); const [a, b] = [Math.min(last, i), Math.max(last, i)]; for (let k = a; k <= b; k++) selPages.add(ids[k]); }
      else if (e.ctrlKey || e.metaKey) { if (selPages.has(p.id)) selPages.delete(p.id); else selPages.add(p.id); }
      else { selPages = new Set([p.id]); goPage(i); }
      renderThumbsSel();
    });
    t.addEventListener('contextmenu', (e) => { if (!selPages.has(p.id)) { selPages = new Set([p.id]); renderThumbsSel(); } pageMenu(e); });
    t.addEventListener('dragstart', (e) => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; t.classList.add('dragging'); });
    t.addEventListener('dragend', () => t.classList.remove('dragging'));
    t.addEventListener('dragover', (e) => { if (dragFrom == null) return; e.preventDefault(); const r = t.getBoundingClientRect(); t.classList.toggle('drop-before', e.clientY < r.top + r.height / 2); t.classList.toggle('drop-after', e.clientY >= r.top + r.height / 2); });
    t.addEventListener('dragleave', () => t.classList.remove('drop-before', 'drop-after'));
    t.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation(); t.classList.remove('drop-before', 'drop-after');
      if (dragFrom == null) return;
      const r = t.getBoundingClientRect(); let to = e.clientY < r.top + r.height / 2 ? i : i + 1;
      const moving = selPages.has(pages[dragFrom].id) && selPages.size > 1 ? pages.filter((x) => selPages.has(x.id)) : [pages[dragFrom]];
      const before = pages.slice(0, to).filter((x) => !moving.includes(x)).length;
      const rest = pages.filter((x) => !moving.includes(x));
      rest.splice(before, 0, ...moving);
      pages = rest; dragFrom = null; commit(); rebuild();
    });
    box.append(t);
    thumbIO.observe(c);
  });
  box.append(h('button', { class: 'add-page', onclick: (e) => insertMenu(e.currentTarget, pages.length) }, icon('plus'), 'Añadir páginas'));
  sideBody.replaceChildren(box);
}
function renderThumbsSel() {
  sideBody.querySelectorAll('.thumb').forEach((t, i) => { t.classList.toggle('cur', i === current); t.classList.toggle('sel', selPages.has(pages[i]?.id)); });
}
async function drawThumb(c) {
  const p = c._page; const src = sources[p.src]; if (!src) return;
  try {
    const pg = await src.js.getPage(p.index + 1);
    const vp0 = pg.getViewport({ scale: 1, rotation: totalRot(p) });
    const sc = (132 * 2) / vp0.width;
    const vp = pg.getViewport({ scale: sc, rotation: totalRot(p) });
    c.width = vp.width; c.height = vp.height;
    await pg.render({ canvas: c, viewport: vp }).promise;
    // anotaciones encima
    if (p.annots.length) { const img = await annotsImage(p, sc); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); }
  } catch { /* */ }
}
function refreshThumb(p) { const c = [...sideBody.querySelectorAll('canvas.tc')].find((x) => x._page === p); if (c) drawThumb(c); }
function pageMenu(e) {
  contextMenu(e, [
    { label: 'Girar a la derecha', icon: 'rotate-cw', onClick: () => rotatePages(90) },
    { label: 'Girar a la izquierda', icon: 'rotate-ccw', onClick: () => rotatePages(-90) },
    { label: 'Duplicar', icon: 'copy', onClick: () => duplicatePages() },
    { label: 'Insertar página en blanco después', icon: 'file-plus', onClick: () => insertBlank(current + 1) },
    { label: 'Extraer en un PDF nuevo…', icon: 'file-output', onClick: () => extractPages([...selPages]) },
    '-',
    { label: 'Eliminar', icon: 'trash-2', danger: true, kbd: 'Supr', onClick: () => deletePages() },
  ]);
}
function pageContext(e, sh) {
  if (tool !== 'select') return e.preventDefault();
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) { contextMenu(e, [{ label: 'Copiar', icon: 'copy', kbd: `${modKey()}+C`, onClick: () => navigator.clipboard.writeText(sel.toString()) }]); return; }
  if (!selPages.has(sh.page.id)) { selPages = new Set([sh.page.id]); renderThumbsSel(); }
  pageMenu(e);
}
const targetPages = () => (selPages.size ? pages.filter((p) => selPages.has(p.id)) : pages[current] ? [pages[current]] : []);
function rotatePages(d) {
  const list = targetPages(); if (!list.length) return;
  for (const p of list) p.rot = (p.rot + d + 360) % 360;
  commit(); rebuild();
}
async function deletePages() {
  const list = targetPages(); if (!list.length) return;
  if (list.length >= pages.length) return toast('Un PDF necesita al menos una página.', 'error');
  if (list.length > 1 && !(await confirmDialog('Eliminar páginas', `¿Eliminar ${list.length} páginas?`, 'Eliminar', true))) return;
  pages = pages.filter((p) => !list.includes(p)); selPages = new Set(); current = clamp(current, 0, pages.length - 1);
  commit(); rebuild();
}
function duplicatePages() {
  const list = targetPages(); if (!list.length) return;
  const at = pages.indexOf(list[list.length - 1]) + 1;
  pages.splice(at, 0, ...list.map((p) => ({ ...structuredClone(p), id: uid(), annots: p.annots.map((a) => ({ ...structuredClone(a), id: uid() })) })));
  commit(); rebuild();
}
async function insertBlank(at) {
  const ref = pages[current]; const [W, H] = ref ? [ref.w, ref.h] : [595.28, 841.89];
  const list = await addSource(await blankPdf(W, H), 'en blanco');
  pages.splice(clamp(at, 0, pages.length), 0, ...list); commit(); rebuild(); goPage(at);
}
function insertMenu(anchor, at = current + 1) {
  menuPopover(anchor, [
    { label: 'Página en blanco', icon: 'file', onClick: () => insertBlank(at) },
    { label: 'Desde otro PDF (combinar)…', icon: 'files', onClick: async () => insertFiles(await pickFiles('.pdf,application/pdf'), at) },
    { label: 'Desde imágenes…', icon: 'image', onClick: async () => insertFiles(await pickFiles('image/png,image/jpeg,image/webp'), at) },
  ]);
}

/* ---------- Índice (marcadores) */
async function renderOutline() {
  const box = h('div', { class: 'outline' });
  sideBody.replaceChildren(box);
  const src = sources[0];
  const outline = src ? await src.js.getOutline().catch(() => null) : null;
  if (!outline?.length) { box.append(h('div', { class: 'empty' }, icon('list-tree'), 'Este documento no tiene índice.')); return; }
  const walk = (items, depth) => { for (const it of items) {
    box.append(h('div', { class: 'ol-item', style: { paddingLeft: 10 + depth * 14 + 'px' }, title: it.title, onclick: async () => {
      try {
        const dest = typeof it.dest === 'string' ? await src.js.getDestination(it.dest) : it.dest;
        if (!dest) return;
        const idx = typeof dest[0] === 'object' ? await src.js.getPageIndex(dest[0]) : dest[0];
        const pi = pages.findIndex((p) => p.src === 0 && p.index === idx);
        if (pi >= 0) goPage(pi); else toast('Esa página ya no está en el documento', 'info');
      } catch { /* */ }
    } }, it.title));
    if (it.items?.length) walk(it.items, depth + 1);
  } };
  walk(outline, 0);
}

/* ---------- Lista de anotaciones */
const ANAME = { hl: 'Resaltado', mark: 'Subrayado/tachado', ink: 'Dibujo', rect: 'Rectángulo', ellipse: 'Elipse', arrow: 'Flecha', whiteout: 'Corrector', text: 'Texto', image: 'Imagen', signature: 'Firma' };
const AICON = { hl: 'highlighter', mark: 'underline', ink: 'pen-tool', rect: 'square', ellipse: 'circle', arrow: 'move-up-right', whiteout: 'eraser', text: 'type', image: 'image', signature: 'signature' };
function renderAnnotList() {
  const box = h('div', { class: 'alist' });
  let n = 0;
  pages.forEach((p, i) => { for (const a of p.annots) { n++;
    box.append(h('div', { class: 'a-item', onclick: () => { goPage(i); setTool('select'); selectAnnot(shells[i], a); } },
      h('span', { class: 'a-ico', style: { color: a.color || 'var(--accent)' } }, icon(AICON[a.type] || 'circle')),
      h('div', {}, h('b', a.type === 'text' ? { 'data-i18n-skip': '' } : {}, a.type === 'text' ? a.text.slice(0, 40) : ANAME[a.type]), h('small', {}, `Página ${i + 1}`))));
  } });
  if (!n) box.append(h('div', { class: 'empty' }, icon('message-square-text'), 'Aún no hay anotaciones. Usa las herramientas de la barra superior.'));
  sideBody.replaceChildren(box);
}

/* ============================================================ Búsqueda */
const textCache = new Map();
async function pageText(p) {
  const key = p.src + ':' + p.index;
  if (!textCache.has(key)) {
    const pg = await sources[p.src].js.getPage(p.index + 1);
    const tc = await pg.getTextContent();
    textCache.set(key, tc.items.filter((it) => 'str' in it).map((it) => it.str));
  }
  return textCache.get(key);
}
let searchToken = 0;
async function runSearch() {
  const q = norm(searchIn.value.trim()); query = q;
  const tok = ++searchToken;
  hits = []; hitIdx = -1;
  if (!q) { searchCount.textContent = ''; for (const sh of shells) paintHits(sh); if (sideTab === 'search') renderSearchList(); return; }
  searchCount.textContent = '…';
  for (let i = 0; i < pages.length; i++) {
    const items = await pageText(pages[i]);
    if (tok !== searchToken) return;
    let k = 0;
    items.forEach((str) => { const t = norm(str); let at = t.indexOf(q); while (at >= 0) { hits.push({ page: i, k: k++, snippet: str.slice(Math.max(0, at - 30), at + q.length + 40), at: Math.max(0, Math.min(at, 30)) }); at = t.indexOf(q, at + q.length); } });
  }
  searchCount.textContent = hits.length ? `0/${hits.length}` : 'Sin resultados';
  for (const sh of shells) paintHits(sh);
  if (hits.length) { sideTab = 'search'; renderSide(); nextHit(1); } else if (sideTab === 'search') renderSearchList();
}
function nextHit(d) {
  if (!hits.length) return;
  hitIdx = (hitIdx + d + hits.length) % hits.length;
  searchCount.textContent = `${hitIdx + 1}/${hits.length}`;
  const hgt = hits[hitIdx];
  goPage(hgt.page, false);
  for (const sh of shells) paintHits(sh);
  setTimeout(() => shells[hgt.page]?.hitsLayer.querySelector('.cur')?.scrollIntoView({ block: 'center' }), 60);
  sideBody.querySelectorAll('.s-item').forEach((el, i) => el.classList.toggle('on', i === hitIdx));
}
function paintHits(sh) {
  sh.hitsLayer.replaceChildren();
  if (!query || !sh.textLayer) return;
  const divs = sh.textLayer.textDivs; const pr = sh.el.getBoundingClientRect();
  let k = 0;
  const cur = hits[hitIdx];
  for (const d of divs) {
    const node = d.firstChild; if (!node || node.nodeType !== 3) continue;
    const t = norm(node.textContent); let at = t.indexOf(query);
    while (at >= 0) {
      try {
        const r = document.createRange(); r.setStart(node, at); r.setEnd(node, Math.min(node.length, at + query.length));
        for (const b of r.getClientRects()) sh.hitsLayer.append(h('div', { class: 'hit' + (cur && cur.page === sh.i && cur.k === k ? ' cur' : ''), style: { left: b.left - pr.left + 'px', top: b.top - pr.top + 'px', width: b.width + 'px', height: b.height + 'px' } }));
      } catch { /* */ }
      k++; at = t.indexOf(query, at + query.length);
    }
  }
}
function renderSearchList() {
  const box = h('div', { class: 'slist' });
  if (!query) box.append(h('div', { class: 'empty' }, icon('search'), 'Escribe arriba para buscar en el documento.'));
  else if (!hits.length) box.append(h('div', { class: 'empty' }, icon('search-x'), 'No hay coincidencias.'));
  else {
    box.append(h('div', { class: 'scnt' }, `${hits.length} coincidencia(s)`));
    hits.slice(0, 500).forEach((x, i) => {
      const sn = x.snippet; const ql = searchIn.value.trim().length;
      box.append(h('div', { class: 's-item' + (i === hitIdx ? ' on' : ''), onclick: () => { hitIdx = i - 1; nextHit(1); } },
        h('small', {}, `Página ${x.page + 1}`), h('div', { 'data-i18n-skip': '' }, sn.slice(0, x.at), h('mark', {}, sn.slice(x.at, x.at + ql)), sn.slice(x.at + ql))));
    });
  }
  sideBody.replaceChildren(box);
}
searchIn.addEventListener('input', debounce(runSearch, 250));
searchIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nextHit(e.shiftKey ? -1 : 1); } if (e.key === 'Escape') { searchIn.value = ''; runSearch(); searchIn.blur(); } });

/* ============================================================ Navegación */
function setCurrent(i) {
  if (i === current || !pages[i]) return;
  current = i; pageIn.value = String(i + 1); renderThumbsSel();
  sideBody.querySelector('.thumb.cur')?.scrollIntoView({ block: 'nearest' });
  updateStatus();
}
function goPage(i, smooth = true) {
  i = clamp(i, 0, pages.length - 1);
  const sh = shells[i]; if (!sh) return;
  viewer.scrollTo({ top: sh.el.offsetTop - 16, behavior: smooth ? 'smooth' : 'auto' });
  setCurrent(i);
}
viewer.addEventListener('scroll', debounce(() => {
  const mid = viewer.scrollTop + viewer.clientHeight * 0.35;
  let best = 0;
  for (const sh of shells) { if (sh.el.offsetTop <= mid) best = sh.i; else break; }
  setCurrent(best);
}, 60));
viewer.addEventListener('wheel', (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
}, { passive: false });
function updateStatus() {
  pageTotal.textContent = '/ ' + pages.length; pageIn.value = String(current + 1);
  const p = pages[current];
  const mm = (pt) => Math.round(pt / 72 * 25.4);
  statusbar.replaceChildren(
    h('span', {}, icon('file-text'), `${pages.length} página${pages.length === 1 ? '' : 's'}`),
    p ? h('span', {}, icon('ruler'), `${mm(dispSize(p)[0])} × ${mm(dispSize(p)[1])} mm`) : null,
    h('span', { class: 'grow' }),
    h('span', {}, `${pages.reduce((n, x) => n + x.annots.length, 0)} anotaciones`));
}

/* ============================================================ Guardar / exportar */
function pdfPoint(p, x, y) { return [p.view[0] + x, p.view[3] - y]; }
function safeText(font, str) {
  const set = new Set(font.getCharacterSet());
  return [...str].map((ch) => (set.has(ch.codePointAt(0)) ? ch : ch === '\t' ? ' ' : '?')).join('');
}
async function buildPdf(list = pages) {
  const out = await PDFDocument.create();
  // copia agrupada por documento de origen (comparte recursos)
  const bySrc = new Map();
  list.forEach((p, i) => { if (!bySrc.has(p.src)) bySrc.set(p.src, []); bySrc.get(p.src).push(i); });
  const copied = new Array(list.length);
  for (const [si, idxs] of bySrc) {
    const src = sources[si];
    if (src.encrypted) throw new Error(`«${src.name}» está cifrado y no se puede modificar.`);
    const lib = src.lib || (src.lib = await PDFDocument.load(src.bytes, { ignoreEncryption: true, updateMetadata: false }));
    const cp = await out.copyPages(lib, idxs.map((i) => list[i].index));
    idxs.forEach((li, k) => { copied[li] = cp[k]; });
  }
  const fonts = {};
  const getFont = async (k, bold) => { const key = k + bold; if (!fonts[key]) fonts[key] = await out.embedFont(FONTS[k][bold ? 3 : 2]); return fonts[key]; };
  const imgs = new Map();
  const getImg = async (src) => { if (!imgs.has(src)) { const bytes = Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0)); imgs.set(src, src.startsWith('data:image/png') ? await out.embedPng(bytes) : await out.embedJpg(bytes)); } return imgs.get(src); };
  for (let i = 0; i < list.length; i++) {
    const p = list[i]; const pg = copied[i];
    out.addPage(pg);
    pg.setRotation(degrees(totalRot(p)));
    const vx = p.view[0]; const vy = p.view[3];
    const svgOpt = (o) => ({ x: vx, y: vy, ...o });
    for (const a of p.annots) {
      const col = a.color ? hexRgb(a.color) : undefined;
      if (a.type === 'hl') for (const r of a.rects) pg.drawRectangle({ x: vx + r.x, y: vy - r.y - r.h, width: r.w, height: r.h, color: col, opacity: 0.45, blendMode: BlendMode.Multiply });
      else if (a.type === 'whiteout') pg.drawRectangle({ x: vx + a.x, y: vy - a.y - a.h, width: a.w, height: a.h, color: col });
      else if (a.type === 'rect') pg.drawRectangle({ x: vx + a.x, y: vy - a.y - a.h, width: a.w, height: a.h, borderColor: col, borderWidth: a.width });
      else if (a.type === 'ellipse') pg.drawEllipse({ x: vx + a.x + a.w / 2, y: vy - a.y - a.h / 2, xScale: a.w / 2, yScale: a.h / 2, borderColor: col, borderWidth: a.width });
      else if (a.type === 'ink') pg.drawSvgPath(inkPath(a.pts), svgOpt({ borderColor: col, borderWidth: a.width, borderLineCap: 1 }));
      else if (a.type === 'arrow') pg.drawSvgPath(arrowPath(a), svgOpt({ borderColor: col, borderWidth: a.width, borderLineCap: 1 }));
      else if (a.type === 'mark') for (const l of a.segs) pg.drawLine({ start: { x: vx + l[0], y: vy - l[1] }, end: { x: vx + l[2], y: vy - l[3] }, thickness: a.width, color: col });
      else if (a.type === 'text') {
        const font = await getFont(a.font in FONTS ? a.font : 'helv', a.bold);
        a.text.split('\n').forEach((line, li) => {
          const [bx, by] = inv(a.rot, 0, a.size * 0.82 + li * a.size * 1.2);
          const [px, py] = pdfPoint(p, a.x + bx, a.y + by);
          pg.drawText(safeText(font, line), { x: px, y: py, size: a.size, font, color: col, rotate: degrees(a.rot) });
        });
      } else if (a.type === 'image' || a.type === 'signature') {
        const img = await getImg(a.src);
        const [bx, by] = inv(a.rot, 0, a.h);
        const [px, py] = pdfPoint(p, a.x + bx, a.y + by);
        pg.drawImage(img, { x: px, y: py, width: a.w, height: a.h, rotate: degrees(a.rot), opacity: a.opacity ?? 1 });
      }
    }
  }
  if (meta.title) out.setTitle(meta.title);
  if (meta.author) out.setAuthor(meta.author);
  if (meta.subject) out.setSubject(meta.subject);
  if (meta.keywords) out.setKeywords([meta.keywords]);
  out.setCreator('AstroPDF'); out.setProducer('AstroOffice · AstroPDF');
  return out.save();
}
async function save(as = false) {
  if (!pages.length) return;
  try {
    const bytes = await buildPdf();
    const r = await astro.file.save({ path: as ? null : meta.path, defaultName: meta.name + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], data: bytes });
    if (!r) return;
    meta.path = r.path; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false);
    toast('PDF guardado', 'ok', 'save');
  } catch (e) { toast('No se pudo guardar: ' + e.message, 'error'); }
}
function parseRange(str, max) {
  const out = [];
  for (const part of str.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+)?)?$/); if (!m) return null;
    const a = +m[1]; const b = m[2] ? +m[2] : part.includes('-') ? max : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (i >= 1 && i <= max) out.push(i - 1);
  }
  return out;
}
async function extractPages(ids) {
  const def = ids?.length ? ids.map((id) => pages.findIndex((p) => p.id === id) + 1).sort((a, b) => a - b).join(',') : String(current + 1);
  const inp = h('input', { class: 'input', value: def });
  const r = await modal({ title: 'Extraer páginas', icon: 'file-output', body: h('div', { class: 'field' }, h('label', {}, `Páginas a extraer (p. ej. 1-3, 5, 8-) de ${pages.length}:`), inp),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Extraer…', primary: true, onClick: () => inp.value }] });
  if (r == null) return;
  const idx = parseRange(r, pages.length);
  if (!idx?.length) return toast('Rango de páginas no válido', 'error');
  try {
    const bytes = await buildPdf(idx.map((i) => pages[i]));
    const s0 = await astro.file.save({ defaultName: `${meta.name} (págs. ${r.replace(/\s+/g, '')}).pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }], data: bytes, recent: false });
    if (s0) toast('Páginas extraídas', 'ok', 'file-output');
  } catch (e) { toast(e.message, 'error'); }
}
async function splitDialog() {
  const every = h('input', { class: 'input', type: 'number', min: 1, max: pages.length, value: 1 });
  const ranges = h('input', { class: 'input', placeholder: 'p. ej. 1-3, 4-6, 7-' });
  let mode = 'every';
  const seg = h('div', { class: 'seg wide' });
  const fEvery = h('div', { class: 'field' }, h('label', {}, 'Crear un archivo cada N páginas'), every);
  const fRanges = h('div', { class: 'field', style: { display: 'none' } }, h('label', {}, 'Un archivo por cada rango (separados por comas)'), ranges);
  const setM = (m) => { mode = m; fEvery.style.display = m === 'every' ? '' : 'none'; fRanges.style.display = m === 'ranges' ? '' : 'none'; [...seg.children].forEach((b) => b.classList.toggle('on', b.dataset.m === m)); };
  seg.append(h('button', { class: 'on', dataset: { m: 'every' }, onclick: () => setM('every') }, 'Cada N páginas'), h('button', { dataset: { m: 'ranges' }, onclick: () => setM('ranges') }, 'Por rangos'));
  const ok = await modal({ title: 'Dividir PDF', icon: 'scissors', body: h('div', { class: 'col' }, seg, fEvery, fRanges, h('p', { class: 'muted' }, 'Se te pedirá una carpeta donde guardar los archivos.')),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Dividir…', primary: true, value: true }] });
  if (!ok) return;
  let groups = [];
  if (mode === 'every') { const n = clamp(+every.value || 1, 1, pages.length); for (let i = 0; i < pages.length; i += n) groups.push([...Array(Math.min(n, pages.length - i)).keys()].map((k) => i + k)); }
  else for (const part of ranges.value.split(',').map((x) => x.trim()).filter(Boolean)) { const g = parseRange(part, pages.length); if (!g?.length) return toast(`Rango no válido: ${part}`, 'error'); groups.push(g); }
  if (!groups.length) return;
  try {
    const files = [];
    for (const [i, g] of groups.entries()) files.push({ name: `${meta.name} - parte ${String(i + 1).padStart(String(groups.length).length, '0')}.pdf`, data: await buildPdf(g.map((k) => pages[k])) });
    const r = await astro.file.saveMany(files);
    if (r) toast(`${files.length} archivos guardados en ${r.dir}`, 'ok', 'scissors');
  } catch (e) { toast(e.message, 'error'); }
}
async function annotsImage(p, scale) {
  const [W, H] = dispSize(p);
  const svg = s('svg', { xmlns: SVGNS, width: W * scale, height: H * scale, viewBox: `0 0 ${W} ${H}` });
  const g = s('g', { transform: groupMatrix(p) || null });
  for (const a of p.annots) g.append(annotEl(a));
  svg.append(g);
  return loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg)));
}
async function pageToCanvas(p, scale) {
  const pg = await sources[p.src].js.getPage(p.index + 1);
  const vp = pg.getViewport({ scale, rotation: totalRot(p) });
  const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvas: c, viewport: vp }).promise;
  if (p.annots.length) g.drawImage(await annotsImage(p, scale), 0, 0, c.width, c.height);
  return c;
}
async function exportImages(all) {
  const dpi = 150; const sc = dpi / 72;
  const list = all ? pages : [pages[current]];
  try {
    const files = [];
    for (const [i, p] of list.entries()) {
      const c = await pageToCanvas(p, sc);
      files.push({ name: `${meta.name} - página ${all ? i + 1 : current + 1}.png`, data: new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/png'))).arrayBuffer()) });
    }
    if (files.length === 1) { const r = await astro.file.save({ defaultName: files[0].name, filters: [{ name: 'PNG', extensions: ['png'] }], data: files[0].data, recent: false }); if (r) toast('Imagen exportada', 'ok', 'image'); }
    else { const r = await astro.file.saveMany(files); if (r) toast(`${files.length} imágenes guardadas`, 'ok', 'images'); }
  } catch (e) { toast(e.message, 'error'); }
}
async function exportText() {
  let out = '';
  for (const [i, p] of pages.entries()) out += `--- ${_t('Página {0}', i + 1)} ---\n` + (await pageText(p)).join(' ').replace(/\s+\n/g, '\n') + '\n\n';
  const r = await astro.file.save({ defaultName: meta.name + '.txt', filters: [{ name: 'Texto', extensions: ['txt'] }], data: out, recent: false });
  if (r) toast('Texto exportado', 'ok', 'file-text');
}
async function printDoc() {
  const box = h('div', { class: 'print-area' });
  toast('Preparando la impresión…', 'info', 'printer');
  for (const p of pages) { const c = await pageToCanvas(p, 2); box.append(h('img', { src: c.toDataURL('image/jpeg', 0.92) })); }
  document.body.append(box);
  await new Promise((r) => setTimeout(r, 100));
  window.print();
  box.remove();
}
async function compressDoc() {
  // Re-guarda con flujos de objetos (reduce tamaño sin perder calidad)
  try {
    const before = sources.reduce((n, x) => n + x.bytes.length, 0);
    const bytes = await buildPdf();
    const doc = await PDFDocument.load(bytes);
    const small = await doc.save({ useObjectStreams: true });
    const r = await astro.file.save({ defaultName: meta.name + ' (optimizado).pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }], data: small, recent: false });
    if (r) toast(`Guardado: ${(small.length / 1024).toFixed(0)} KB (antes ${(before / 1024).toFixed(0)} KB)`, 'ok', 'package');
  } catch (e) { toast(e.message, 'error'); }
}
async function propsDialog() {
  const f = (label, key) => { const inp = h('input', { class: 'input', value: meta[key] || '' }); inp.oninput = () => { meta[key] = inp.value; }; return h('div', { class: 'field' }, h('label', {}, label), inp); };
  const size = sources.reduce((n, x) => n + x.bytes.length, 0);
  const old = { ...meta };
  const ok = await modal({ title: 'Propiedades del documento', icon: 'file-cog', body: h('div', { class: 'col' },
    f('Título', 'title'), f('Autor', 'author'), f('Asunto', 'subject'), f('Palabras clave', 'keywords'),
    h('p', { class: 'muted' }, `${pages.length} páginas · ${(size / 1024 / 1024).toFixed(2)} MB${meta.path ? ' · ' + meta.path : ''}`)),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar', primary: true, value: true }] });
  if (!ok) Object.assign(meta, old); else setDirty(true);
}
function exportMenu(anchor) {
  if (!pages.length) return;
  menuPopover(anchor, [
    { label: 'Guardar como PDF…', icon: 'file-down', kbd: `${modKey()}+⇧+S`, onClick: () => save(true) },
    { label: 'Extraer páginas…', icon: 'file-output', onClick: () => extractPages([...selPages]) },
    { label: 'Dividir en varios PDF…', icon: 'scissors', onClick: () => splitDialog() },
    { label: 'Optimizar tamaño…', icon: 'package', onClick: () => compressDoc() },
    '-',
    { label: 'Página actual como PNG', icon: 'image', onClick: () => exportImages(false) },
    { label: 'Todas las páginas como PNG…', icon: 'images', onClick: () => exportImages(true) },
    { label: 'Texto plano (.txt)', icon: 'file-text', onClick: () => exportText() },
    '-',
    { label: 'Imprimir…', icon: 'printer', kbd: `${modKey()}+P`, onClick: () => printDoc() },
    { label: 'Propiedades…', icon: 'file-cog', onClick: () => propsDialog() },
  ]);
}

/* ============================================================ Bienvenida */
async function renderWelcome() {
  const recent = ((await astro.recent.list()) || []).filter((r) => /\.pdf$/i.test(r.name)).slice(0, 6);
  const card = (ic, title, desc, fn, cls = '') => h('button', { class: 'w-card ' + cls, onclick: fn }, h('span', { class: 'wc-ico' }, icon(ic)), h('b', {}, title), h('small', {}, desc));
  welcome.replaceChildren(h('div', { class: 'w-inner' },
    h('img', { class: 'w-logo', src: appIconURL('pdf'), alt: '' }),
    h('h1', {}, 'AstroPDF'),
    h('p', { class: 'w-sub' }, 'Lee, anota, firma y organiza tus PDF. Arrastra un archivo aquí para empezar.'),
    h('div', { class: 'w-cards' },
      card('folder-open', 'Abrir PDF', 'Ver, buscar y anotar', () => openDialog(), 'primary'),
      card('files', 'Combinar PDF', 'Une varios archivos en uno', () => newFromFiles('pdf')),
      card('images', 'Imágenes a PDF', 'Crea un PDF con tus fotos', () => newFromFiles('img')),
      card('file-plus', 'Documento en blanco', 'Empieza desde cero', () => blankDoc())),
    recent.length ? h('div', { class: 'w-recent' }, h('h3', {}, 'Recientes'), recent.map((r) => h('div', { class: 'wr-item', onclick: async () => { try { openFile(await astro.file.read(r.path)); } catch (e) { toast(e.message, 'error'); } } },
      icon('file-text'), h('span', {}, r.name), h('small', {}, new Date(r.time).toLocaleDateString())))) : null));
}

/* ============================================================ Atajos y comandos */
function openPalette() {
  commandPalette([
    { label: 'Abrir PDF…', icon: 'folder-open', run: () => openDialog() },
    { label: 'Guardar', icon: 'save', run: () => save() },
    { label: 'Guardar como…', icon: 'file-down', run: () => save(true) },
    { label: 'Combinar con otro PDF…', icon: 'files', run: async () => insertFiles(await pickFiles('.pdf,application/pdf'), pages.length) },
    { label: 'Imágenes a PDF…', icon: 'images', run: () => newFromFiles('img') },
    { label: 'Extraer páginas…', icon: 'file-output', run: () => extractPages([...selPages]) },
    { label: 'Dividir PDF…', icon: 'scissors', run: () => splitDialog() },
    { label: 'Girar página a la derecha', icon: 'rotate-cw', run: () => rotatePages(90) },
    { label: 'Insertar página en blanco', icon: 'file-plus', run: () => insertBlank(current + 1) },
    { label: 'Firmar', icon: 'signature', run: () => setTool('signature') },
    { label: 'Exportar página como PNG', icon: 'image', run: () => exportImages(false) },
    { label: 'Imprimir…', icon: 'printer', run: () => printDoc() },
    { label: 'Propiedades del documento', icon: 'file-cog', run: () => propsDialog() },
    { label: 'Modo lectura nocturna', icon: 'moon-star', run: () => nightBtn.click() },
    { label: 'Cambiar tema', icon: 'sun-moon', run: () => cycleTheme() },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (mod && k === 'o') { e.preventDefault(); openDialog(); return; }
  if (mod && k === 's') { e.preventDefault(); save(e.shiftKey); return; }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && k === 'f') { e.preventDefault(); searchIn.focus(); searchIn.select(); return; }
  if (mod && k === 'p' && e.shiftKey) { e.preventDefault(); openPalette(); return; } // Ctrl+Mayús+P: paleta, como en las demás apps
  if (mod && k === 'p') { e.preventDefault(); printDoc(); return; }
  if (typing) return;
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && (k === '=' || k === '+')) { e.preventDefault(); setZoom(zoom * 1.2); return; }
  if (mod && k === '-') { e.preventDefault(); setZoom(zoom / 1.2); return; }
  if (mod && k === '0') { e.preventDefault(); fitMode = 'width'; computeFit(); layoutShells(); return; }
  if (mod) return;
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); if (selAnnot) deleteSelAnnot(); else if (selPages.size) deletePages(); return; }
  if (e.key === 'Escape') { if (selAnnot) selectAnnot(null, null); else setTool('select'); return; }
  if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !selAnnot)) { e.preventDefault(); goPage(current + 1); return; }
  if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !selAnnot)) { e.preventDefault(); goPage(current - 1); return; }
  if (selAnnot && e.key.startsWith('Arrow')) {
    const a = getSel(); if (!a) return; e.preventDefault();
    const st = e.shiftKey ? 10 : 1; const d = { ArrowUp: [0, -st], ArrowDown: [0, st], ArrowLeft: [-st, 0], ArrowRight: [st, 0] }[e.key];
    const [rx, ry] = inv(totalRot(a.p), d[0], d[1]); moveAnnot(a.annot, rx, ry); renderAnnots(a.page); debCommit(); return;
  }
  const t = TOOLS.find((x) => x[3].toLowerCase() === k);
  if (t && pages.length) setTool(t[0]);
});

/* ============================================================ Arrastrar archivos */
enableFileDrop(async (f) => {
  if (!f) return;
  if (pages.length) insertFiles([f], pages.length); else openFile(f);
});

/* ============================================================ Arranque */
setTool('select');
rebuild();
renderWelcome();
astro.onOpenFile(async (p) => { try { openFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { await openFile(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
window.addEventListener('beforeunload', () => { for (const s0 of sources) s0.js?.destroy(); });
void popover;
globalThis.__astroTest = {
  state: () => ({ pages, sources: sources.length, zoom, tool, hits: hits.length }),
  openBytes: (bytes, name = 'test.pdf') => { dirty = false; return openFile({ name, path: null, data: bytes }); },
  buildPdf, setTool, rotatePages, insertBlank, duplicatePages, runSearch: async (q) => { searchIn.value = q; await runSearch(); return hits.length; },
  addAnnot: (i, a) => { pages[i].annots.push({ id: uid(), ...a }); renderAnnots(shells[i]); commit(); },
  imagesToPdf, PDFDocument, lib: { PDFDocument, StandardFonts, rgb },
};
