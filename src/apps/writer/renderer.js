import { t as _t, tc as _tc } from '../../shared/i18n.js';
import './writer.css';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import mammoth from 'mammoth/mammoth.browser.js';
import {
  h, icon, Titlebar, Ribbon, Backstage, initTheme, cycleTheme, toast, modal, askText, confirmDialog, popover, closePopover,
  commandPalette, aboutDialog, recentSection, exportCard, enableFileDrop, debounce, fileBase, extOf, decodeText, escapeHTML,
  readImageFile, menuPopover, appIconURL, modKey, locale, translateDeep, translateHTML, isEN, getLang,
  startDocApp, recoveryAccess, settingsDialog
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { TEMPLATES, DOC_THEMES } from './templates.js';
import { DOC_CSS } from './docstyles.js';

/* ============================================================ Estado */
const PAGE_SIZES = { A4: { w: 794, h: 1123, label: 'A4', twip: [11906, 16838] }, Letter: { w: 816, h: 1056, label: 'Carta', twip: [12240, 15840] }, Legal: { w: 816, h: 1344, label: 'Oficio', twip: [12240, 20160] } };
const MARGINS = { normal: { px: 94, label: 'Normal (2,5 cm)' }, narrow: { px: 48, label: 'Estrecho (1,27 cm)' }, wide: { px: 144, label: 'Ancho (3,8 cm)' } };
const FONTS = ['Inter Variable', 'Montserrat Variable', 'Lora Variable', 'Merriweather Variable', 'Playfair Display Variable', 'JetBrains Mono Variable',
  'Arial', 'Calibri', 'Cambria', 'Georgia', 'Times New Roman', 'Verdana', 'Trebuchet MS', 'Courier New'];
const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
const defaultPage = () => ({ size: 'A4', orientation: 'portrait', margins: 'normal', color: '#ffffff', theme: 'moderno' });

const doc = { name: _t('Sin título'), path: null, format: 'awd', page: defaultPage() };
let dirty = false;
let zoom = 1;
let savedRange = null;
let selectedImg = null;

/* ============================================================ Layout */
document.head.append(h('style', {}, DOC_CSS));
await initTheme('writer');

const tb = Titlebar({
  appId: 'writer', docName: doc.name, onIcon: () => backstage.open('new'),
  onRename: (n) => { doc.name = n; setDirty(true); },
  quick: [
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => exec('undo') },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => exec('redo') },
  ],
  right: [
    { icon: 'search', title: `Buscar (${modKey()}+F)`, onClick: () => showFind(false) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+Shift+P)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('writer') },
  ],
});

const editor = h('div', { class: 'doc doc-editor', contenteditable: 'true', spellcheck: 'true', 'aria-label': 'Documento' });
const guides = h('div', { class: 'page-guides' });
const page = h('div', { class: 'page' }, guides, editor);
const pageWrap = h('div', { class: 'page-wrap' }, page);
const imgBar = h('div', { class: 'float-bar' });
const tableBar = h('div', { class: 'float-bar' });
const findbar = buildFindbar();
const canvas = h('div', { class: 'canvas' }, pageWrap, imgBar, tableBar);
const outline = h('div', { class: 'outline' });
const stats = { words: h('b', {}, '0'), chars: h('b', {}, '0'), pages: h('b', {}, '1'), read: h('b', {}, '0 min') };
const sidebar = h('aside', { class: 'sidebar' },
  h('div', { class: 'panel-title' }, icon('list-tree', 14), 'Esquema',
    h('button', { class: 'icon-btn', title: 'Ocultar panel', onclick: () => toggleSidebar() }, icon('panel-left-close'))),
  outline,
  h('div', { class: 'side-stats' },
    h('div', { class: 'stat' }, stats.words, h('span', {}, 'palabras')), h('div', { class: 'stat' }, stats.chars, h('span', {}, 'caracteres')),
    h('div', { class: 'stat' }, stats.pages, h('span', {}, 'páginas')), h('div', { class: 'stat' }, stats.read, h('span', {}, 'de lectura'))));

const sbWords = h('span', {}, '0 palabras');
const sbPage = h('span', {}, 'Página 1 de 1');
const zoomRange = h('input', { type: 'range', min: 30, max: 300, value: 100 });
const zoomLabel = h('span', { style: { minWidth: '38px', textAlign: 'right' } }, '100%');
zoomRange.addEventListener('input', () => setZoom(zoomRange.value / 100));
const statusbar = h('footer', { class: 'statusbar' },
  h('span', { class: 'pill' }, icon('file-text'), sbPage), h('span', { class: 'pill' }, icon('whole-word'), sbWords),
  h('span', { class: 'pill' }, icon('languages'), 'Español'),
  h('span', { class: 'pill reading-badge' }, icon('volume-2'), 'Leyendo en voz alta…'),
  h('span', { class: 'grow' }),
  h('button', { class: 'icon-btn', title: 'Panel de esquema', onclick: () => toggleSidebar() }, icon('panel-left')),
  h('button', { class: 'icon-btn', title: 'Modo enfoque', onclick: () => toggleFocus() }, icon('maximize-2')),
  h('div', { class: 'zoom-ctrl' },
    h('button', { class: 'icon-btn', onclick: () => setZoom(zoom - 0.1) }, icon('minus')), zoomRange,
    h('button', { class: 'icon-btn', onclick: () => setZoom(zoom + 0.1) }, icon('plus')), zoomLabel));

const ribbon = Ribbon({ tabs: buildTabs(), onFile: () => backstage.open('new') });
const backstage = Backstage({ sections: backstageSections(), initial: 'new' });
const app = document.getElementById('app');
app.append(tb.el, ribbon.el, h('div', { class: 'workspace' }, sidebar, canvas, findbar), statusbar,
  h('button', { class: 'btn primary focus-exit', onclick: () => toggleFocus() }, icon('minimize-2'), 'Salir del modo enfoque'));

/* ============================================================ Edición */
function editorHasSelection() {
  const s = getSelection();
  return s.rangeCount && editor.contains(s.getRangeAt(0).commonAncestorContainer);
}
document.addEventListener('selectionchange', () => {
  if (editorHasSelection()) { savedRange = getSelection().getRangeAt(0).cloneRange(); ribbon.update(); updateTableBar(); }
});
function restoreSel() {
  if (document.activeElement !== editor) editor.focus({ preventScroll: true });
  if (savedRange && !editorHasSelection()) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
}
function exec(cmd, val = null) {
  restoreSel();
  document.execCommand('styleWithCSS', false, true);
  document.execCommand(cmd, false, val);
  changed();
}
function insertHTML(html) { restoreSel(); document.execCommand('insertHTML', false, html); changed(); }
function state(cmd) { try { return document.queryCommandState(cmd); } catch { return false; } }

function currentBlock() {
  const s = getSelection();
  let n = s.rangeCount ? s.getRangeAt(0).startContainer : null;
  while (n && n.parentNode !== editor) n = n.parentNode;
  return n && n.nodeType === 1 ? n : null;
}
function selectedBlocks() {
  restoreSel();
  const r = getSelection().getRangeAt(0);
  const blocks = [...editor.children].filter((c) => r.intersectsNode(c));
  return blocks.length ? blocks : [currentBlock()].filter(Boolean);
}
function anchorEl() {
  const s = getSelection();
  if (!s.rangeCount) return editor;
  const n = s.getRangeAt(0).startContainer;
  return n.nodeType === 1 ? n : n.parentElement;
}

function setFontSize(pt) {
  restoreSel();
  document.execCommand('styleWithCSS', false, false);
  document.execCommand('fontSize', false, '7');
  const fonts = [...editor.querySelectorAll('font[size="7"]')];
  const spans = fonts.map((f) => {
    const s = h('span', { style: { fontSize: pt + 'pt' } });
    s.append(...f.childNodes);
    f.replaceWith(s);
    s.querySelectorAll('span[style*="font-size"]').forEach((x) => (x.style.fontSize = ''));
    return s;
  });
  if (spans.length) {
    const r = document.createRange();
    r.setStartBefore(spans[0]); r.setEndAfter(spans[spans.length - 1]);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }
  document.execCommand('styleWithCSS', false, true);
  changed();
}
function currentFont() {
  const v = (document.queryCommandValue('fontName') || '').split(',')[0].replace(/["']/g, '').trim();
  return FONTS.includes(v) ? v : '';
}
function currentSize() {
  const px = parseFloat(getComputedStyle(anchorEl()).fontSize) || 14.67;
  return String(Math.round(px * 0.75 * 2) / 2);
}

function applyBlockStyle(kind) {
  const map = { normal: 'p', title: 'h1', h1: 'h1', h2: 'h2', h3: 'h3', quote: 'blockquote', code: 'pre' };
  exec('formatBlock', map[kind]);
  const b = currentBlock();
  if (b) {
    b.classList.remove('title', 'subtitle');
    if (kind === 'title') b.classList.add('title');
    if (!b.className) b.removeAttribute('class');
  }
  changed();
}
function setLineHeight(v) { for (const b of selectedBlocks()) b.style.lineHeight = v; changed(); }
function toggleChecklist() {
  restoreSel();
  const li = anchorEl().closest('li');
  if (!li || !li.closest('ul')) document.execCommand('insertUnorderedList');
  const ul = anchorEl().closest('ul');
  if (ul) ul.classList.toggle('checklist');
  changed();
}

/* ------------------------------------------------- Insertar */
function tablePicker(anchor) {
  const grid = h('div', { class: 'table-grid' });
  const label = h('div', { class: 'pop-title' }, 'Insertar tabla');
  const cells = [];
  for (let r = 1; r <= 8; r++) for (let c = 1; c <= 10; c++) {
    const d = h('div', {});
    d.addEventListener('mouseenter', () => { cells.forEach(([e, rr, cc]) => e.classList.toggle('on', rr <= r && cc <= c)); label.textContent = `Tabla ${c} × ${r}`; });
    d.addEventListener('click', () => { closePopover(); insertTable(r, c); });
    cells.push([d, r, c]); grid.append(d);
  }
  popover(anchor, h('div', {}, label, grid));
}
function insertTable(rows, cols) {
  const head = '<thead><tr>' + Array.from({ length: cols }, (_, i) => `<th>Columna ${i + 1}</th>`).join('') + '</tr></thead>';
  const body = '<tbody>' + Array.from({ length: Math.max(1, rows - 1) }, () => '<tr>' + '<td><br></td>'.repeat(cols) + '</tr>').join('') + '</tbody>';
  insertHTML(`<table class="doc-table">${head}${body}</table><p><br></p>`);
}
async function insertImage() {
  const url = await readImageFile();
  if (url) insertHTML(`<img src="${url}" class="center" style="width:60%">`);
}
async function insertLink() {
  restoreSel();
  const sel = getSelection().toString();
  const text = h('input', { class: 'input', value: sel, placeholder: 'Texto a mostrar' });
  const url = h('input', { class: 'input', placeholder: 'https://…', value: anchorEl().closest('a')?.href || '' });
  const ok = await modal({ title: 'Insertar enlace', icon: 'link', body: h('div', { style: { display: 'grid', gap: '10px' } },
    h('div', { class: 'field' }, h('label', {}, 'Texto'), text), h('div', { class: 'field' }, h('label', {}, 'Dirección'), url)),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Insertar', primary: true, value: true }] });
  if (!ok || !url.value.trim()) return;
  let href = url.value.trim();
  if (!/^(https?:|mailto:|#)/i.test(href)) href = 'https://' + href;
  if (sel && text.value === sel) exec('createLink', href);
  else insertHTML(`<a href="${escapeHTML(href)}">${escapeHTML(text.value || href)}</a>&nbsp;`);
}
function symbolPicker(anchor) {
  const syms = '© ® ™ € £ ¥ ¢ § ¶ • … — – « » ¿ ¡ ° ± × ÷ ≈ ≠ ≤ ≥ ∞ √ π Σ Δ Ω µ α β γ θ λ ← → ↑ ↓ ↔ ⇒ ✓ ✗ ★ ☆ ♥ ☀ ☁ ☂ ✈ ⚑ ✉ ☎ ⌘ ✦ 🚀 🌙 ⭐ 🪐 💡 📌 📎 ✅ ❗ ❓ 👍 🎉 🔥 📈 📊 🗓️ 💬'.split(' ');
  popover(anchor, h('div', {}, h('div', { class: 'pop-title' }, 'Símbolos y emojis'),
    h('div', { class: 'symbols' }, syms.map((s) => h('button', { onmousedown: (e) => e.preventDefault(), onclick: () => { closePopover(); exec('insertText', s); } }, s)))));
}
function insertTOC() {
  const heads = [...editor.querySelectorAll('h1,h2,h3')].filter((x) => !x.closest('.toc'));
  if (!heads.length) { toast('Añade títulos (Título 1, 2 o 3) para generar el índice.', 'info', 'list-tree'); return; }
  heads.forEach((x, i) => { if (!x.id) x.id = 'sec-' + (i + 1) + '-' + Math.random().toString(36).slice(2, 6); });
  const items = heads.map((x) => `<a class="lvl${x.tagName[1]}" href="#${x.id}">${escapeHTML(x.textContent)}</a>`).join('');
  const html = `<div class="toc-title">Contenido</div>${items}`;
  const existing = editor.querySelector('.toc');
  if (existing) { existing.innerHTML = html; changed(); toast('Índice actualizado', 'ok'); }
  else insertHTML(`<nav class="toc" contenteditable="false">${html}</nav><p><br></p>`);
}

/* ------------------------------------------------- Imágenes */
editor.addEventListener('click', (e) => {
  const img = e.target.closest('img');
  selectImage(img || null);
  const li = e.target.closest('ul.checklist > li');
  if (li && e.offsetX < 20) { li.classList.toggle('checked'); changed(); }
  const a = e.target.closest('a');
  if (a && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    const href = a.getAttribute('href');
    if (href?.startsWith('#')) editor.querySelector(href)?.scrollIntoView({ behavior: 'smooth' });
    else if (href) astro.openExternal(href);
  }
});
function selectImage(img) {
  selectedImg?.classList.remove('selected');
  selectedImg = img;
  if (!img) { imgBar.classList.remove('show'); return; }
  img.classList.add('selected');
  const btn = (ic, title, fn, on) => { const b = h('button', { class: 'r-btn icon-only' + (on ? ' on' : ''), title, onclick: () => { fn(); changed(); selectImage(img); } }, icon(ic)); return b; };
  const sizeBtn = (p) => h('button', { class: 'r-btn' + (img.style.width === p + '%' ? ' on' : ''), onclick: () => { img.style.width = p + '%'; changed(); selectImage(img); } }, p + '%');
  const setAlign = (cls) => { img.classList.remove('float-left', 'float-right', 'center'); if (cls) img.classList.add(cls); };
  imgBar.replaceChildren(sizeBtn(25), sizeBtn(50), sizeBtn(75), sizeBtn(100), h('div', { class: 'sep' }),
    btn('align-left', 'Ajustar a la izquierda', () => setAlign('float-left'), img.classList.contains('float-left')),
    btn('align-center', 'Centrar', () => setAlign('center'), img.classList.contains('center')),
    btn('align-right', 'Ajustar a la derecha', () => setAlign('float-right'), img.classList.contains('float-right')),
    btn('text-cursor', 'En línea con el texto', () => setAlign(null), !img.className.replace('selected', '').trim()),
    h('div', { class: 'sep' }),
    btn('trash-2', 'Eliminar imagen', () => { img.remove(); selectImage(null); }));
  positionBar(imgBar, img);
}
function positionBar(bar, target) {
  bar.classList.add('show');
  const cr = canvas.getBoundingClientRect();
  const tr = target.getBoundingClientRect();
  bar.style.left = Math.max(8, tr.left - cr.left + canvas.scrollLeft) + 'px';
  bar.style.top = Math.max(8, tr.top - cr.top + canvas.scrollTop - 44) + 'px';
}

/* ------------------------------------------------- Tablas */
function updateTableBar() {
  const cell = anchorEl()?.closest?.('td,th');
  if (!cell || !editor.contains(cell)) { tableBar.classList.remove('show'); return; }
  const table = cell.closest('table');
  const b = (ic, title, fn) => h('button', { class: 'r-btn icon-only', title, onmousedown: (e) => e.preventDefault(), onclick: () => { fn(); changed(); updateTableBar(); } }, icon(ic));
  tableBar.replaceChildren(
    b('between-horizontal-start', 'Insertar fila arriba', () => addRow(cell, false)),
    b('between-horizontal-end', 'Insertar fila abajo', () => addRow(cell, true)),
    b('between-vertical-start', 'Insertar columna a la izquierda', () => addCol(cell, false)),
    b('between-vertical-end', 'Insertar columna a la derecha', () => addCol(cell, true)),
    h('div', { class: 'sep' }),
    b('rows-3', 'Eliminar fila', () => { const tr = cell.parentElement; if (table.rows.length > 1) tr.remove(); else table.remove(); }),
    b('columns-3', 'Eliminar columna', () => { const i = cell.cellIndex; [...table.rows].forEach((r) => r.cells[i]?.remove()); if (!table.rows[0]?.cells.length) table.remove(); }),
    b('trash-2', 'Eliminar tabla', () => { table.remove(); tableBar.classList.remove('show'); }));
  positionBar(tableBar, table);
}
function addRow(cell, after) {
  const tr = cell.parentElement;
  const nr = h('tr', {}, [...tr.cells].map(() => h('td', { html: '<br>' })));
  const target = tr.parentElement.tagName === 'THEAD' && after ? tr.closest('table').tBodies[0]?.rows[0] : null;
  if (target) target.before(nr); else after ? tr.after(nr) : tr.before(nr);
}
function addCol(cell, after) {
  const i = cell.cellIndex;
  for (const r of cell.closest('table').rows) {
    const ref = r.cells[i];
    const nc = h(ref?.tagName === 'TH' ? 'th' : 'td', { html: '<br>' });
    if (!ref) r.append(nc); else after ? ref.after(nc) : ref.before(nc);
  }
}

/* ------------------------------------------------- Pegado y arrastre */
const PURIFY = { FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'meta', 'link', 'title', 'svg', 'math'], FORBID_ATTR: ['onerror', 'onload'], ADD_ATTR: ['contenteditable'] };
const clean = (html) => DOMPurify.sanitize(html, PURIFY);
editor.addEventListener('paste', (e) => {
  const dt = e.clipboardData;
  const img = [...dt.items].find((i) => i.type.startsWith('image/'));
  if (img) {
    e.preventDefault();
    const r = new FileReader();
    r.onload = () => insertHTML(`<img src="${r.result}" class="center" style="width:60%">`);
    r.readAsDataURL(img.getAsFile());
    return;
  }
  const html = dt.getData('text/html');
  if (html) {
    e.preventDefault();
    const tmp = h('div', { html: clean(html) });
    tmp.querySelectorAll('[style]').forEach((el) => { // conserva formato útil, descarta posiciones absolutas
      const s = el.style;
      ['position', 'top', 'left', 'right', 'bottom', 'z-index', 'width', 'height'].forEach((p) => s.removeProperty(p));
    });
    tmp.querySelectorAll('[class]').forEach((el) => { if (!/^(title|subtitle|callout|checklist|checked|doc-table|muted)$/.test(el.className)) el.removeAttribute('class'); });
    insertHTML(tmp.innerHTML);
  }
});
editor.addEventListener('drop', (e) => {
  const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
  if (!f) return;
  e.preventDefault(); e.stopPropagation();
  const pos = document.caretRangeFromPoint(e.clientX, e.clientY);
  if (pos) { const s = getSelection(); s.removeAllRanges(); s.addRange(pos); savedRange = pos; }
  const r = new FileReader();
  r.onload = () => insertHTML(`<img src="${r.result}" class="center" style="width:60%">`);
  r.readAsDataURL(f);
});

editor.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    const cell = anchorEl().closest('td,th');
    if (cell) {
      e.preventDefault();
      const cells = [...cell.closest('table').querySelectorAll('td,th')];
      let next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
      if (!next && !e.shiftKey) { addRow(cell.parentElement.lastElementChild, true); next = cell.closest('table').rows[cell.parentElement.rowIndex + 1].cells[0]; changed(); }
      if (next) { const r = document.createRange(); r.selectNodeContents(next); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      return;
    }
    if (anchorEl().closest('li')) { e.preventDefault(); exec(e.shiftKey ? 'outdent' : 'indent'); return; }
    e.preventDefault(); exec('insertText', '    ');
  }
});
editor.addEventListener('input', () => changed());

/* ============================================================ Cinta */
function buildTabs() {
  const fontSel = { type: 'select', title: 'Fuente', width: 150, fontPreview: true, options: FONTS.map((f) => [f, f.replace(' Variable', '')]), value: currentFont, onChange: (v) => exec('fontName', v) };
  const sizeSel = { type: 'select', title: 'Tamaño', width: 62, options: SIZES.map(String), value: currentSize, onChange: (v) => setFontSize(v) };
  const t = (ic, title, cmd, val) => ({ icon: ic, title, onClick: () => exec(cmd, val), active: val == null ? () => state(cmd) : undefined });
  const styleChip = (kind, label, style) => ({ type: 'el', el: () => h('button', { class: 'style-chip', onmousedown: (e) => e.preventDefault(), onclick: () => applyBlockStyle(kind) },
    h('span', { style }, label), h('small', {}, { normal: 'Normal', title: 'Título', h1: 'Título 1', h2: 'Título 2', h3: 'Título 3', quote: 'Cita', code: 'Código' }[kind])) });
  const head = "'Montserrat Variable', sans-serif";
  return [
    { id: 'home', label: _tc('Inicio', 'cinta'), groups: [
      { label: 'Portapapeles', items: [
        { type: 'lg', icon: 'clipboard-paste', label: 'Pegar', onClick: async () => { restoreSel(); try { const t2 = await navigator.clipboard.readText(); exec('insertText', t2); } catch { toast(`Usa ${modKey()}+V para pegar`, 'info'); } } },
        { type: 'col', items: [{ icon: 'scissors', title: 'Cortar', onClick: () => exec('cut') }, { icon: 'copy', title: 'Copiar', onClick: () => exec('copy') }, { icon: 'paintbrush', title: 'Borrar formato', onClick: () => exec('removeFormat') }] },
      ] },
      { label: 'Fuente', items: [{ type: 'col', items: [
        { type: 'row', items: [fontSel, sizeSel,
          { icon: 'a-arrow-up', title: 'Aumentar tamaño', onClick: () => setFontSize(SIZES.find((s) => s > parseFloat(currentSize())) || 72) },
          { icon: 'a-arrow-down', title: 'Reducir tamaño', onClick: () => setFontSize([...SIZES].reverse().find((s) => s < parseFloat(currentSize())) || 8) }] },
        { type: 'row', items: [t('bold', 'Negrita (Ctrl+B)', 'bold'), t('italic', 'Cursiva (Ctrl+I)', 'italic'), t('underline', 'Subrayado (Ctrl+U)', 'underline'),
          t('strikethrough', 'Tachado', 'strikeThrough'), t('subscript', 'Subíndice', 'subscript'), t('superscript', 'Superíndice', 'superscript'),
          { type: 'color', icon: 'baseline', title: 'Color de texto', initial: '#ef4444', onPick: (c) => exec('foreColor', c || '#1d2030') },
          { type: 'color', icon: 'highlighter', title: 'Resaltar', initial: '#fde047', allowNone: true, onPick: (c) => exec('hiliteColor', c || 'transparent') }] }] }] },
      { label: 'Párrafo', items: [{ type: 'col', items: [
        { type: 'row', items: [t('list', 'Viñetas', 'insertUnorderedList'), t('list-ordered', 'Numeración', 'insertOrderedList'),
          { icon: 'list-checks', title: 'Lista de tareas', onClick: toggleChecklist }, { icon: 'indent-decrease', title: 'Disminuir sangría', onClick: () => exec('outdent') },
          { icon: 'indent-increase', title: 'Aumentar sangría', onClick: () => exec('indent') }] },
        { type: 'row', items: [t('align-left', 'Alinear a la izquierda', 'justifyLeft'), t('align-center', 'Centrar', 'justifyCenter'), t('align-right', 'Alinear a la derecha', 'justifyRight'),
          t('align-justify', 'Justificar', 'justifyFull'),
          { icon: 'arrow-up-down', title: 'Interlineado', menu: () => ['1.0', '1.15', '1.5', '2.0', '2.5'].map((v) => ({ label: 'Interlineado ' + v, onClick: () => setLineHeight(v) })) }] }] }] },
      { label: 'Estilos', items: [{ type: 'el', el: () => h('div', { class: 'style-gallery' },
        [styleChip('normal', 'Aa Bb', {}), styleChip('title', 'Título', { fontFamily: head, fontWeight: 800, fontSize: '17px' }),
          styleChip('h1', 'Título 1', { fontFamily: head, fontWeight: 700, color: 'var(--accent)', fontSize: '14px' }),
          styleChip('h2', 'Título 2', { fontFamily: head, fontWeight: 700, color: 'var(--accent)', fontSize: '12.5px' }),
          styleChip('h3', 'Título 3', { fontWeight: 700, fontSize: '12px' }),
          styleChip('quote', '«Cita»', { fontStyle: 'italic', borderLeft: '3px solid var(--accent)', paddingLeft: '6px' }),
          styleChip('code', '</>', { fontFamily: "'JetBrains Mono Variable', monospace" })].map((x) => x.el())) }] },
      { label: 'Edición', items: [{ type: 'col', items: [
        { icon: 'search', label: 'Buscar', onClick: () => showFind(false) },
        { icon: 'replace', label: 'Reemplazar', onClick: () => showFind(true) },
        { icon: 'text-select', label: 'Seleccionar todo', onClick: () => exec('selectAll') }] }] },
    ] },
    { id: 'insert', label: 'Insertar', groups: [
      { label: 'Páginas', items: [{ type: 'lg', icon: 'file-plus-2', label: 'Salto de página', onClick: () => insertHTML('<div class="page-break" contenteditable="false"></div><p><br></p>') },
        { type: 'lg', icon: 'list-tree', label: 'Índice', title: 'Insertar o actualizar la tabla de contenido', onClick: insertTOC }] },
      { label: 'Tablas', items: [{ type: 'lg', icon: 'table', label: 'Tabla', onClick: (_e, b) => tablePicker(b) }] },
      { label: 'Ilustraciones', items: [{ type: 'lg', icon: 'image', label: 'Imagen', onClick: insertImage },
        { type: 'lg', icon: 'message-square-quote', label: 'Destacado', onClick: () => insertHTML('<div class="callout">💡 <b>Nota:</b> escribe aquí un texto destacado.</div><p><br></p>') }] },
      { label: 'Vínculos', items: [{ type: 'lg', icon: 'link', label: 'Enlace', onClick: insertLink }] },
      { label: 'Texto', items: [{ type: 'col', items: [
        { icon: 'minus', label: 'Línea horizontal', onClick: () => exec('insertHorizontalRule') },
        { icon: 'calendar', label: 'Fecha y hora', onClick: () => exec('insertText', new Date().toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' })) },
        { icon: 'omega', label: 'Símbolo', onClick: (_e, b) => symbolPicker(b) }] },
      { type: 'col', items: [
        { icon: 'quote', label: 'Cita', onClick: () => applyBlockStyle('quote') },
        { icon: 'code-xml', label: 'Bloque de código', onClick: () => applyBlockStyle('code') },
        { icon: 'list-checks', label: 'Lista de tareas', onClick: toggleChecklist }] }] },
    ] },
    { id: 'design', label: 'Diseño', groups: [
      { label: 'Temas del documento', items: [{ type: 'el', el: () => h('div', { class: 'style-gallery' }, Object.entries(DOC_THEMES).map(([id, th]) =>
        h('button', { class: 'style-chip theme-chip', style: doc.page.theme === id ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--accent-soft)' } : {}, onclick: () => { doc.page.theme = id; applyPage(); setDirty(true); ribbon.setActive('design'); } },
          h('span', { style: { fontFamily: th.head, fontWeight: 700, color: th.accent, fontSize: '14px' } }, 'Aa Título'),
          h('span', { style: { fontFamily: th.body, fontSize: '11px', color: 'var(--text-2)' } }, 'Texto de ejemplo'),
          h('small', {}, th.name)))) }] },
      { label: 'Configurar página', items: [
        { type: 'lg', icon: 'square-dashed', label: 'Márgenes', onClick: (_e, b) => menuPopover(b, Object.entries(MARGINS).map(([k, m]) => ({ label: m.label + (doc.page.margins === k ? '  ✓' : ''), icon: 'square-dashed', onClick: () => { doc.page.margins = k; applyPage(); setDirty(true); } }))) },
        { type: 'lg', icon: 'rotate-ccw-square', label: 'Orientación', onClick: (_e, b) => menuPopover(b, [
          { label: _tc('Vertical', 'orientación') + (doc.page.orientation === 'portrait' ? '  ✓' : ''), icon: 'rectangle-vertical', onClick: () => { doc.page.orientation = 'portrait'; applyPage(); setDirty(true); } },
          { label: _tc('Horizontal', 'orientación') + (doc.page.orientation === 'landscape' ? '  ✓' : ''), icon: 'rectangle-horizontal', onClick: () => { doc.page.orientation = 'landscape'; applyPage(); setDirty(true); } }]) },
        { type: 'lg', icon: 'file', label: 'Tamaño', onClick: (_e, b) => menuPopover(b, Object.entries(PAGE_SIZES).map(([k, s]) => ({ label: s.label + (doc.page.size === k ? '  ✓' : ''), icon: 'file', onClick: () => { doc.page.size = k; applyPage(); setDirty(true); } }))) }] },
      { label: 'Fondo', items: [{ type: 'color', icon: 'paint-bucket', title: 'Color de página', initial: '#ffffff', onPick: (c) => { doc.page.color = c || '#ffffff'; applyPage(); setDirty(true); }, allowNone: true }] },
    ] },
    { id: 'review', label: 'Revisar', groups: [
      { label: 'Revisión', items: [
        { type: 'lg', icon: 'spell-check', label: 'Ortografía', title: 'Activar o desactivar la revisión ortográfica', active: () => editor.spellcheck, onClick: () => { editor.spellcheck = !editor.spellcheck; editor.innerHTML = editor.innerHTML; ribbon.update(); toast(editor.spellcheck ? 'Revisión ortográfica activada' : 'Revisión ortográfica desactivada', 'info', 'spell-check'); } },
        { type: 'lg', icon: 'chart-no-axes-column', label: 'Contar palabras', onClick: wordCountDialog }] },
      { label: 'Voz', items: [{ type: 'lg', icon: 'volume-2', label: 'Leer en voz alta', active: () => speechSynthesis.speaking, onClick: readAloud }] },
      { label: 'Buscar', items: [{ type: 'lg', icon: 'replace', label: 'Buscar y reemplazar', onClick: () => showFind(true) }] },
    ] },
    { id: 'view', label: 'Vista', groups: [
      { label: 'Mostrar', items: [
        { type: 'lg', icon: 'panel-left', label: 'Esquema', active: () => !sidebar.classList.contains('hidden'), onClick: () => toggleSidebar() },
        { type: 'lg', icon: 'maximize-2', label: 'Modo enfoque', onClick: () => toggleFocus() }] },
      { label: 'Zoom', items: [
        { type: 'lg', icon: 'zoom-in', label: 'Acercar', onClick: () => setZoom(zoom + 0.1) },
        { type: 'lg', icon: 'zoom-out', label: 'Alejar', onClick: () => setZoom(zoom - 0.1) },
        { type: 'lg', icon: 'scan', label: '100 %', onClick: () => setZoom(1) },
        { type: 'lg', icon: 'move-horizontal', label: 'Ancho de página', onClick: () => setZoom((canvas.clientWidth - 100) / page.offsetWidth) }] },
      { label: 'Apariencia', items: [{ type: 'lg', icon: 'sun-moon', label: 'Tema', onClick: () => cycleTheme() }] },
    ] },
  ];
}

/* ============================================================ Página */
function pageDims() {
  const s = PAGE_SIZES[doc.page.size] || PAGE_SIZES.A4;
  return doc.page.orientation === 'landscape' ? { w: s.h, h: s.w } : { w: s.w, h: s.h };
}
let printStyle = h('style', {});
document.head.append(printStyle);
function applyPage() {
  const { w, h: ph } = pageDims();
  const m = MARGINS[doc.page.margins]?.px ?? 94;
  const th = DOC_THEMES[doc.page.theme] || DOC_THEMES.moderno;
  Object.assign(page.style, { width: w + 'px', minHeight: ph + 'px', padding: m + 'px', background: doc.page.color || '#fff' });
  editor.style.minHeight = ph - 2 * m + 'px';
  editor.style.setProperty('--doc-body', th.body);
  editor.style.setProperty('--doc-head', th.head);
  editor.style.setProperty('--doc-accent', th.accent);
  const sz = (PAGE_SIZES[doc.page.size] || PAGE_SIZES.A4).label === 'A4' ? 'A4' : doc.page.size === 'Legal' ? 'legal' : 'letter';
  printStyle.textContent = `@page { size: ${sz} ${doc.page.orientation}; margin: ${m * 0.75}pt; } @media print { .page { background: ${doc.page.color || '#fff'} !important; } }`;
  updateGuides();
}
function updateGuides() {
  const { h: ph } = pageDims();
  const n = Math.max(1, Math.ceil((page.scrollHeight - 2) / ph));
  guides.replaceChildren(...Array.from({ length: n - 1 }, (_, i) => h('div', { class: 'page-guide', style: { top: (i + 1) * ph + 'px' } }, h('span', {}, 'Pág. ' + (i + 2)))));
  stats.pages.textContent = n;
  const cur = Math.min(n, Math.floor((canvas.scrollTop / zoom) / ph) + 1);
  sbPage.textContent = `Página ${cur} de ${n}`;
}
canvas.addEventListener('scroll', debounce(updateGuides, 60));
function setZoom(z) {
  zoom = Math.min(3, Math.max(0.3, Math.round(z * 100) / 100));
  pageWrap.style.zoom = zoom;
  zoomRange.value = Math.round(zoom * 100);
  zoomLabel.textContent = Math.round(zoom * 100) + '%';
}
canvas.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1)); } }, { passive: false });

/* ============================================================ Esquema y estadísticas */
const refreshSide = debounce(() => {
  const heads = [...editor.querySelectorAll('h1,h2,h3')].filter((x) => !x.closest('.toc') && x.textContent.trim());
  outline.replaceChildren(...(heads.length ? heads.map((x) => h('div', { class: 'outline-item l' + x.tagName[1], 'data-i18n-skip': '', title: x.textContent, onclick: () => x.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, x.textContent))
    : [h('div', { class: 'empty', style: { padding: '8px 10px', fontSize: '12px' } }, 'Usa estilos de título para ver aquí la estructura del documento.')]));
  const text = editor.innerText || '';
  const words = (text.match(/\S+/g) || []).length;
  stats.words.textContent = words.toLocaleString(locale());
  stats.chars.textContent = text.replace(/\n/g, '').length.toLocaleString(locale());
  stats.read.textContent = Math.max(1, Math.round(words / 220)) + ' min';
  sbWords.textContent = _t('{0} palabras', words.toLocaleString(locale()));
  updateGuides();
}, 250);
function changed() { setDirty(true); refreshSide(); ribbon.update(); }
function setDirty(d) {
  dirty = d; tb.setDirty(d); astro.setDirty(d);
  document.title = `${d ? '● ' : ''}${doc.name} — AstroWriter`;
}
function toggleSidebar() { sidebar.classList.toggle('hidden'); ribbon.update(); }
function toggleFocus() { app.classList.toggle('focus-mode'); }

function wordCountDialog() {
  const text = editor.innerText || '';
  const words = (text.match(/\S+/g) || []).length;
  const rows = [['Páginas', stats.pages.textContent], ['Palabras', words], ['Caracteres (sin espacios)', text.replace(/\s/g, '').length],
    ['Caracteres (con espacios)', text.replace(/\n/g, '').length], ['Párrafos', editor.querySelectorAll('p,li,h1,h2,h3,blockquote').length],
    ['Tiempo de lectura', Math.max(1, Math.round(words / 220)) + ' min'], ['Tiempo para leer en voz alta', Math.max(1, Math.round(words / 130)) + ' min']];
  modal({ title: 'Contar palabras', icon: 'chart-no-axes-column', body: h('table', { style: { width: '100%', borderCollapse: 'collapse' } },
    rows.map(([k, v]) => h('tr', {}, h('td', { style: { padding: '7px 0', borderBottom: '1px solid var(--border)' } }, k),
      h('td', { style: { textAlign: 'right', fontWeight: 700, color: 'var(--text)', borderBottom: '1px solid var(--border)' } }, typeof v === 'number' ? v.toLocaleString(locale()) : v)))) });
}
function readAloud() {
  if (speechSynthesis.speaking) { speechSynthesis.cancel(); app.classList.remove('speaking'); ribbon.update(); return; }
  const text = getSelection().toString() || editor.innerText;
  if (!text.trim()) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = locale();
  const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith(getLang()));
  if (v) u.voice = v;
  u.onend = () => { app.classList.remove('speaking'); ribbon.update(); };
  app.classList.add('speaking');
  speechSynthesis.speak(u);
  ribbon.update();
}

/* ============================================================ Buscar y reemplazar */
function buildFindbar() {
  const q = h('input', { class: 'input', placeholder: 'Buscar en el documento' });
  const rep = h('input', { class: 'input', placeholder: 'Reemplazar por' });
  const count = h('span', { class: 'count' }, '');
  const mc = h('input', { type: 'checkbox' });
  const repRow = h('div', { class: 'row' }, rep,
    h('button', { class: 'btn outline', onclick: () => replaceOne() }, 'Reemplazar'),
    h('button', { class: 'btn outline', onclick: () => replaceAll() }, 'Todo'));
  let ranges = []; let cur = -1;
  const run = () => {
    CSS.highlights?.clear();
    ranges = [];
    const needle = q.value;
    if (needle) {
      const flags = mc.checked ? 'g' : 'gi';
      const re = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        for (const m of n.data.matchAll(re)) { const r = new Range(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); ranges.push(r); }
      }
    }
    if (cur >= ranges.length) cur = ranges.length - 1;
    if (cur < 0 && ranges.length) cur = 0;
    paint();
  };
  const paint = () => {
    if (!window.Highlight) return;
    CSS.highlights.set('find-all', new Highlight(...ranges));
    if (ranges[cur]) {
      CSS.highlights.set('find-cur', new Highlight(ranges[cur]));
      const el = ranges[cur].startContainer.parentElement;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    count.textContent = ranges.length ? `${cur + 1} de ${ranges.length}` : q.value ? 'Sin resultados' : '';
  };
  const move = (d) => { if (!ranges.length) return; cur = (cur + d + ranges.length) % ranges.length; paint(); };
  const replaceOne = () => { const r = ranges[cur]; if (!r) return; r.deleteContents(); r.insertNode(document.createTextNode(rep.value)); editor.normalize(); changed(); run(); };
  const replaceAll = () => { const n = ranges.length; [...ranges].reverse().forEach((r) => { r.deleteContents(); r.insertNode(document.createTextNode(rep.value)); }); editor.normalize(); changed(); run(); toast(`${n} reemplazos realizados`, 'ok', 'replace'); };
  q.addEventListener('input', () => { cur = 0; run(); });
  mc.addEventListener('change', run);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') move(e.shiftKey ? -1 : 1); if (e.key === 'Escape') hide(); });
  rep.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  const hide = () => { bar.classList.remove('show'); CSS.highlights?.clear(); editor.focus(); };
  const bar = h('div', { class: 'findbar' },
    h('div', { class: 'row' }, q, count,
      h('button', { class: 'icon-btn', title: 'Anterior', onclick: () => move(-1) }, icon('chevron-up')),
      h('button', { class: 'icon-btn', title: 'Siguiente', onclick: () => move(1) }, icon('chevron-down')),
      h('button', { class: 'icon-btn', title: 'Cerrar', onclick: hide }, icon('x'))),
    repRow,
    h('label', { class: 'chk' }, mc, 'Coincidir mayúsculas y minúsculas'));
  bar._open = (withReplace) => {
    bar.classList.add('show');
    repRow.style.display = withReplace ? 'flex' : 'none';
    const s = getSelection().toString();
    if (s && s.length < 80) q.value = s;
    q.focus(); q.select(); run();
  };
  return bar;
}
function showFind(rep) { findbar._open(rep); }

/* ============================================================ Archivos */
const FILTERS = {
  awd: { name: 'Documento AstroWriter', extensions: ['awd'] },
  docx: { name: 'Documento de Word', extensions: ['docx'] },
  html: { name: 'Página web', extensions: ['html', 'htm'] },
  md: { name: 'Markdown', extensions: ['md'] },
  txt: { name: 'Texto sin formato', extensions: ['txt'] },
};
const OPEN_FILTERS = [{ name: 'Documentos compatibles', extensions: ['awd', 'docx', 'html', 'htm', 'md', 'txt'] }, ...Object.values(FILTERS)];

function setContent(html, pageCfg, name, filePath, format) {
  editor.innerHTML = clean(html || '<p><br></p>');
  doc.page = { ...defaultPage(), ...(pageCfg || {}) };
  doc.name = name || _t('Sin título');
  doc.path = filePath || null;
  doc.format = format || 'awd';
  tb.setName(doc.name);
  applyPage(); selectImage(null);
  refreshSide();
  setDirty(false);
  canvas.scrollTop = 0;
}
async function confirmDiscard() {
  if (!dirty) return true;
  return confirmDialog('Cambios sin guardar', `«${doc.name}» tiene cambios sin guardar. ¿Quieres descartarlos?`, 'Descartar cambios', true);
}
function unsupportedImage(ct) {
  const fmt = (ct.split('/')[1] || 'desconocido').replace('x-', '').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="160" viewBox="0 0 480 160"><rect width="480" height="160" rx="12" fill="#f4f5fb" stroke="#c9cde0" stroke-dasharray="6 5"/><text x="240" y="72" font-family="Arial" font-size="18" fill="#4a4f68" text-anchor="middle">Imagen en formato ${fmt}</text><text x="240" y="100" font-family="Arial" font-size="13" fill="#80859e" text-anchor="middle">No se puede mostrar aquí. Guárdala como PNG o JPG en Word.</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// Resuelve rutas relativas de imágenes (p. ej. «fotos/a.jpg» junto a un .html o .md) y las incrusta.
function resolvePath(base, rel) {
  rel = decodeURIComponent(rel.replace(/^file:\/\/\/?/i, (m) => (/^file:\/\/\/[A-Za-z]:/i.test(rel) ? '' : '/')));
  if (/^([A-Za-z]:[\\/]|\/)/.test(rel)) return rel;
  const win = /^[A-Za-z]:\\/.test(base) || base.includes('\\');
  const sep = win ? '\\' : '/';
  const parts = base.split(/[\\/]/); parts.pop();
  for (const seg of rel.split(/[\\/]/)) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
  return parts.join(sep);
}
async function embedLocalImages(html, filePath) {
  if (!filePath || astro.isWeb) return html;
  // Documento inerte: no intenta cargar las rutas relativas mientras se resuelven
  const tmp = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  await Promise.all([...tmp.querySelectorAll('img[src]')].map(async (img) => {
    const src = img.getAttribute('src');
    if (/^(data:|https?:|blob:)/i.test(src)) return;
    try {
      const r = await fetch('astromedia://media/' + encodeURIComponent(resolvePath(filePath, src.split(/[?#]/)[0])));
      if (!r.ok) return;
      const blob = await r.blob();
      img.src = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
    } catch { /* imagen no encontrada */ }
  }));
  return tmp.innerHTML;
}
async function openFile(f) {
  if (!f) return;
  const ext = extOf(f.name);
  try {
    let html; let pageCfg; let keepPath = true;
    if (ext === 'awd') {
      const j = JSON.parse(decodeText(f.data));
      if (j.format !== 'astro-writer') throw new Error('No es un documento de AstroWriter');
      html = j.html; pageCfg = j.page;
    } else if (ext === 'docx') {
      const r = await mammoth.convertToHtml({ arrayBuffer: f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) }, {
        // Imágenes incrustadas como data: (las EMF/WMF/TIFF de Word no se pueden dibujar: se muestra un aviso en su lugar)
        convertImage: mammoth.images.imgElement(async (image) => {
          const ct = (image.contentType || '').toLowerCase();
          if (/emf|wmf|tif/.test(ct)) return { src: unsupportedImage(ct), alt: 'Imagen en formato no compatible' };
          return { src: `data:${ct || 'image/png'};base64,${await image.read('base64')}` };
        }),
      });
      html = r.value;
    } else if (ext === 'html' || ext === 'htm') {
      const d = new DOMParser().parseFromString(decodeText(f.data), 'text/html');
      html = await embedLocalImages((d.querySelector('article.doc') || d.body).innerHTML, f.path);
    } else if (ext === 'md' || ext === 'markdown') {
      html = await embedLocalImages(marked.parse(decodeText(f.data)), f.path);
    } else if (ext === 'txt') {
      html = decodeText(f.data).split(/\r?\n/).map((l) => `<p>${escapeHTML(l) || '<br>'}</p>`).join('');
    } else throw new Error('Formato no compatible: .' + ext);
    setContent(html, pageCfg, fileBase(f.name), keepPath ? f.path : null, ext === 'htm' ? 'html' : ext);
    toast(`Abierto «${f.name}»`, 'ok', 'folder-open');
  } catch (e) {
    toast('No se pudo abrir el archivo: ' + e.message, 'error');
  }
}
async function openDialog() {
  if (!(await confirmDiscard())) return;
  openFile(await astro.file.open({ filters: OPEN_FILTERS }));
}
async function openPath(p) {
  backstage.close();
  if (!(await confirmDiscard())) return;
  try { openFile(await astro.file.read(p)); } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); }
}

function cleanHTML() {
  const c = editor.cloneNode(true);
  c.querySelectorAll('.selected').forEach((x) => x.classList.remove('selected'));
  c.querySelectorAll('[class=""]').forEach((x) => x.removeAttribute('class'));
  return c.innerHTML;
}
function themeVars() {
  const th = DOC_THEMES[doc.page.theme] || DOC_THEMES.moderno;
  return `:root{--doc-body:${th.body};--doc-head:${th.head};--doc-accent:${th.accent};}`;
}
function toStandaloneHTML() {
  const { w } = pageDims();
  const m = MARGINS[doc.page.margins].px;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="AstroWriter"><title>${escapeHTML(doc.name)}</title>
<style>${themeVars()}${DOC_CSS}
body{margin:0;background:#eef0f8;padding:32px 12px}
article.doc{box-sizing:border-box;max-width:${w}px;margin:0 auto;padding:${m}px;background:${doc.page.color};box-shadow:0 18px 50px -18px rgba(20,20,70,.35);border-radius:4px}
@media (max-width:700px){article.doc{padding:24px}}
@media print{body{background:#fff;padding:0}article.doc{box-shadow:none;padding:0;max-width:none}}</style></head>
<body><article class="doc">${cleanHTML()}</article></body></html>`;
}
function toMarkdown(root = editor) {
  const inline = (n) => [...n.childNodes].map((c) => {
    if (c.nodeType === 3) return c.data.replace(/ /g, ' ');
    if (c.nodeType !== 1) return '';
    const t = inline(c);
    switch (c.tagName) {
      case 'B': case 'STRONG': return t.trim() ? `**${t}**` : t;
      case 'I': case 'EM': return t.trim() ? `*${t}*` : t;
      case 'S': case 'STRIKE': case 'DEL': return `~~${t}~~`;
      case 'CODE': return '`' + t + '`';
      case 'A': return `[${t}](${c.getAttribute('href') || ''})`;
      case 'IMG': return `![${c.alt || 'imagen'}](${c.src.startsWith('data:') ? 'imagen-incrustada' : c.src})`;
      case 'BR': return '  \n';
      case 'SPAN': {
        const st = c.style;
        let r = t;
        if (st.fontWeight === 'bold' || +st.fontWeight >= 600) r = `**${r}**`;
        if (st.fontStyle === 'italic') r = `*${r}*`;
        return r;
      }
      default: return t;
    }
  }).join('');
  const block = (n, depth = 0) => {
    if (n.nodeType === 3) return n.data.trim() ? n.data.trim() + '\n\n' : '';
    if (n.nodeType !== 1) return '';
    const tag = n.tagName;
    if (/^H[1-6]$/.test(tag)) return '#'.repeat(+tag[1]) + ' ' + inline(n).trim() + '\n\n';
    if (tag === 'P' || tag === 'DIV') return n.querySelector('p,h1,h2,h3,ul,ol,table') ? [...n.childNodes].map((c) => block(c, depth)).join('') : (inline(n).trim() ? inline(n).trim() + '\n\n' : '');
    if (tag === 'BLOCKQUOTE') return inline(n).trim().split('\n').map((l) => '> ' + l).join('\n') + '\n\n';
    if (tag === 'PRE') return '```\n' + n.textContent + '\n```\n\n';
    if (tag === 'HR') return '---\n\n';
    if (tag === 'NAV') return '';
    if (tag === 'UL' || tag === 'OL') {
      const chk = n.classList.contains('checklist');
      return [...n.children].map((li, i) => {
        const sub = [...li.children].filter((c) => c.tagName === 'UL' || c.tagName === 'OL');
        const clone = li.cloneNode(true); clone.querySelectorAll('ul,ol').forEach((x) => x.remove());
        const bullet = chk ? (li.classList.contains('checked') ? '- [x]' : '- [ ]') : tag === 'OL' ? `${i + 1}.` : '-';
        return '  '.repeat(depth) + bullet + ' ' + inline(clone).trim() + '\n' + sub.map((s) => block(s, depth + 1)).join('');
      }).join('') + (depth ? '' : '\n');
    }
    if (tag === 'TABLE') {
      const rows = [...n.rows].map((r) => '| ' + [...r.cells].map((c) => inline(c).trim().replace(/\|/g, '\\|')).join(' | ') + ' |');
      if (!rows.length) return '';
      const cols = n.rows[0].cells.length;
      rows.splice(1, 0, '|' + ' --- |'.repeat(cols));
      return rows.join('\n') + '\n\n';
    }
    if (tag === 'IMG') return inline({ childNodes: [n] }) + '\n\n';
    return [...n.childNodes].map((c) => block(c, depth)).join('');
  };
  return `# ${doc.name}\n\n`.replace(/^# .*\n\n/, editor.querySelector('h1') ? '' : `# ${doc.name}\n\n`) + [...root.childNodes].map((c) => block(c)).join('').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}
async function toDocx() {
  const c = editor.cloneNode(true);
  const th = DOC_THEMES[doc.page.theme] || DOC_THEMES.moderno;
  c.querySelectorAll('.page-break').forEach((x) => x.replaceWith(h('div', { class: 'page-break', style: 'page-break-after: always' })));
  c.querySelectorAll('ul.checklist li').forEach((li) => li.prepend(li.classList.contains('checked') ? '☑ ' : '☐ '));
  c.querySelectorAll('h1,h2,h3').forEach((x) => { x.style.color = x.style.color || th.accent; });
  c.querySelectorAll('table').forEach((t) => { t.setAttribute('border', '1'); t.style.borderCollapse = 'collapse'; t.style.width = '100%'; });
  c.querySelectorAll('th').forEach((x) => { x.style.backgroundColor = '#eef0fb'; });
  c.querySelectorAll('.callout').forEach((x) => { x.style.backgroundColor = '#eef1ff'; });
  c.querySelectorAll('nav.toc').forEach((x) => { x.removeAttribute('contenteditable'); });
  const { w, h: ph } = pageDims();
  const m = Math.round(MARGINS[doc.page.margins].px * 15);
  const tw = PAGE_SIZES[doc.page.size].twip;
  const bytes = await astro.htmlToDocx(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>${escapeHTML(doc.name)}</title></head><body>${c.innerHTML}</body></html>`, {
    orientation: doc.page.orientation, title: doc.name, creator: 'AstroWriter', font: 'Calibri', fontSize: 22,
    margins: { top: m, right: m, bottom: m, left: m },
    pageSize: doc.page.orientation === 'landscape' ? { width: tw[1], height: tw[0] } : { width: tw[0], height: tw[1] },
    _px: [w, ph],
  });
  return bytes;
}
async function serialize(fmt) {
  switch (fmt) {
    case 'awd': return JSON.stringify({ format: 'astro-writer', version: 1, name: doc.name, page: doc.page, html: cleanHTML(), savedAt: new Date().toISOString() });
    case 'html': return toStandaloneHTML();
    case 'md': return toMarkdown();
    case 'txt': return editor.innerText;
    case 'docx': return toDocx();
    default: throw new Error('Formato desconocido');
  }
}
async function saveAs(fmt = 'awd', { exportOnly = false, path = null } = {}) {
  try {
    const data = await serialize(fmt);
    const r = await astro.file.save({ path, defaultName: `${doc.name}.${fmt}`, filters: [FILTERS[fmt]], data, recent: !exportOnly, mime: fmt === 'html' ? 'text/html' : undefined });
    if (!r) return false;
    if (!exportOnly) {
      doc.path = r.path; doc.format = fmt; doc.name = fileBase(r.name); tb.setName(doc.name);
      setDirty(false);
      astro.store.set('writer-recovery', null);
    }
    toast(exportOnly ? `Exportado como ${FILTERS[fmt].name}` : `Guardado «${r.name}»`, 'ok', 'save');
    return true;
  } catch (e) { toast('Error al guardar: ' + e.message, 'error'); return false; }
}
function save() {
  if (doc.path && FILTERS[doc.format]) return saveAs(doc.format, { path: doc.path });
  return saveAs('awd');
}
async function exportPDF() {
  backstage.close();
  setTimeout(async () => {
    try {
      const out = await astro.exportPDF({ defaultName: doc.name, landscape: doc.page.orientation === 'landscape', pageSize: doc.page.size === 'Letter' ? 'Letter' : doc.page.size === 'Legal' ? 'Legal' : 'A4' });
      if (out) toast('PDF exportado correctamente', 'ok', 'file-text');
    } catch (e) { toast('Error al exportar PDF: ' + e.message, 'error'); }
  }, 60);
}
async function newFromTemplate(t) {
  if (!(await confirmDiscard())) return;
  backstage.close();
  setContent(t.html(), { ...defaultPage(), theme: t.theme }, t.id === 'blank' ? _t('Sin título') : _t(t.name));
  editor.focus();
}

/* ============================================================ Backstage */
// Copia automática de los cambios sin guardar
const RECOVERY = {
  key: 'writer-recovery', recoveryKey: 'writer-recovery',
  isValid: (r) => !!r?.html && r.html.length > 20,
  restore: (r) => { backstage.close(); setContent(r.html, r.page, r.name); setDirty(true); },
};
function openSettings() { backstage.close(); settingsDialog({ appId: 'writer', ribbon }); }
function backstageSections() {
  const formats = (exportOnly) => [
    { fmt: 'awd', icon: 'file-pen-line', title: 'Documento AstroWriter (.awd)', desc: 'Conserva todo: temas, página y formato.' },
    { fmt: 'docx', icon: 'file-type', title: 'Microsoft Word (.docx)', desc: 'Compatible con Word, LibreOffice y Google Docs.', color: 'linear-gradient(135deg,#2b5797,#4f7bff)' },
    { fmt: 'html', icon: 'globe', title: 'Página web (.html)', desc: 'Un archivo listo para publicar o compartir.', color: 'linear-gradient(135deg,#f97316,#ef4444)' },
    { fmt: 'md', icon: 'hash', title: 'Markdown (.md)', desc: 'Ideal para GitHub, wikis y notas.', color: 'linear-gradient(135deg,#334155,#64748b)' },
    { fmt: 'txt', icon: 'type', title: 'Texto sin formato (.txt)', desc: 'Solo el texto, sin estilos.', color: 'linear-gradient(135deg,#0ea5a4,#10b981)' },
  ].filter((f) => !(exportOnly && f.fmt === 'awd')).map((f) => exportCard({ ...f, onClick: () => { backstage.close(); saveAs(f.fmt, { exportOnly }); } }));
  return [
    { id: 'new', label: 'Nuevo', icon: 'file-plus', render: (main) => {
      main.append(h('h1', {}, 'Nuevo documento'), h('div', { class: 'sub' }, 'Elige una plantilla para empezar con buen pie.'),
        h('div', { class: 'tpl-grid' }, TEMPLATES.map((t) => {
          const th = DOC_THEMES[t.theme];
          const mini = h('div', { class: 'doc mini', 'data-i18n-skip': '', html: t.html() }); // la plantilla ya viene traducida
          mini.style.setProperty('--doc-body', th.body); mini.style.setProperty('--doc-head', th.head); mini.style.setProperty('--doc-accent', th.accent);
          return h('div', { class: 'tpl', onclick: () => newFromTemplate(t) }, h('div', { class: 'thumb' }, mini), h('div', { class: 'name' }, t.name), h('div', { class: 'desc' }, t.desc));
        })));
    } },
    { id: 'open', label: 'Abrir', icon: 'folder-open', action: openDialog },
    { id: 'recent', label: 'Recientes', icon: 'clock', render: recentSection('writer', openPath, recoveryAccess(() => RECOVERY)) },
    { id: 'save', label: 'Guardar', icon: 'save', action: save },
    { id: 'saveas', label: 'Guardar como', icon: 'save-all', render: (main) => main.append(h('h1', {}, 'Guardar como'), h('div', { class: 'sub' }, 'Elige el formato del archivo.'), h('div', { class: 'export-grid' }, formats(false))) },
    { id: 'export', label: 'Exportar', icon: 'share', render: (main) => main.append(h('h1', {}, 'Exportar'), h('div', { class: 'sub' }, 'Crea una copia en otro formato sin cambiar el documento actual.'),
      h('div', { class: 'export-grid' }, exportCard({ icon: 'file-text', title: 'PDF', desc: 'Diseño fijo, perfecto para imprimir o enviar.', color: 'linear-gradient(135deg,#ef4444,#b91c1c)', onClick: exportPDF }), formats(true))) },
    { id: 'print', label: 'Imprimir', icon: 'printer', action: () => setTimeout(() => window.print(), 50) },
    '-',
    { id: 'options', label: 'Opciones', icon: 'settings', action: openSettings },
    { id: 'about', label: 'Acerca de', icon: 'info', action: () => aboutDialog('writer') },
  ];
}

/* ============================================================ Atajos y paleta */
function openPalette() {
  commandPalette([
    { label: 'Nuevo documento', icon: 'file-plus', kbd: 'Ctrl+N', run: () => backstage.open('new') },
    { label: 'Abrir…', icon: 'folder-open', kbd: 'Ctrl+O', run: openDialog },
    { label: 'Guardar', icon: 'save', kbd: 'Ctrl+S', run: save },
    { label: 'Guardar como…', icon: 'save-all', kbd: 'Ctrl+Shift+S', run: () => backstage.open('saveas') },
    { label: 'Exportar a PDF', icon: 'file-text', run: exportPDF },
    { label: 'Exportar a Word (.docx)', icon: 'file-type', run: () => saveAs('docx', { exportOnly: true }) },
    { label: 'Exportar a Markdown', icon: 'hash', run: () => saveAs('md', { exportOnly: true }) },
    { label: 'Exportar a HTML', icon: 'globe', run: () => saveAs('html', { exportOnly: true }) },
    { label: 'Imprimir', icon: 'printer', kbd: 'Ctrl+P', run: () => window.print() },
    { label: 'Insertar tabla 3×3', icon: 'table', run: () => insertTable(3, 3) },
    { label: 'Insertar imagen', icon: 'image', run: insertImage },
    { label: 'Insertar enlace', icon: 'link', kbd: 'Ctrl+K', run: insertLink },
    { label: 'Insertar índice', icon: 'list-tree', run: insertTOC },
    { label: 'Insertar salto de página', icon: 'file-plus-2', kbd: 'Ctrl+Enter', run: () => insertHTML('<div class="page-break" contenteditable="false"></div><p><br></p>') },
    { label: 'Buscar', icon: 'search', kbd: 'Ctrl+F', run: () => showFind(false) },
    { label: 'Buscar y reemplazar', icon: 'replace', kbd: 'Ctrl+H', run: () => showFind(true) },
    { label: 'Contar palabras', icon: 'chart-no-axes-column', run: wordCountDialog },
    { label: 'Leer en voz alta', icon: 'volume-2', run: readAloud },
    { label: 'Modo enfoque', icon: 'maximize-2', kbd: 'Ctrl+Shift+F', run: toggleFocus },
    { label: 'Mostrar/ocultar esquema', icon: 'panel-left', run: toggleSidebar },
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: cycleTheme },
    ...Object.entries(DOC_THEMES).map(([id, t]) => ({ label: `Tema del documento: ${t.name}`, icon: 'palette', keywords: 'diseño', run: () => { doc.page.theme = id; applyPage(); setDirty(true); } })),
    { label: 'Opciones', icon: 'settings', run: openSettings },
    { label: 'Acerca de AstroWriter', icon: 'info', run: () => aboutDialog('writer') },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) { if (e.key === 'Escape' && app.classList.contains('focus-mode')) toggleFocus(); return; }
  const k = e.key.toLowerCase();
  const act = {
    s: () => (e.shiftKey ? backstage.open('saveas') : save()),
    o: openDialog, n: () => backstage.open('new'), p: () => (e.shiftKey ? openPalette() : window.print()),
    f: () => (e.shiftKey ? toggleFocus() : showFind(false)), h: () => showFind(true), k: insertLink,
    e: () => exec('justifyCenter'), l: () => exec('justifyLeft'), r: () => exec('justifyRight'), j: () => exec('justifyFull'),
    '=': () => setZoom(zoom + 0.1), '+': () => setZoom(zoom + 0.1), '-': () => setZoom(zoom - 0.1), '0': () => setZoom(1),
    enter: () => insertHTML('<div class="page-break" contenteditable="false"></div><p><br></p>'),
    '1': () => e.altKey && applyBlockStyle('h1'), '2': () => e.altKey && applyBlockStyle('h2'), '3': () => e.altKey && applyBlockStyle('h3'),
  }[k];
  if (act) { e.preventDefault(); act(); }
});

/* ============================================================ Arranque */
enableFileDrop(async (f) => { if (await confirmDiscard()) openFile(f); });
astro.onOpenFile(openPath);
setInterval(() => { if (dirty) astro.store.set('writer-recovery', { html: cleanHTML(), page: doc.page, name: doc.name, time: Date.now() }); }, 15000);

setContent(TEMPLATES[0].html(), defaultPage(), _t('Sin título'));
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
// Sin diálogo de recuperación al abrir: ver startDocApp (shared/ui.js)
await startDocApp({ ribbon, backstage, isDirty: () => dirty, getName: () => doc.name, save, skipStart: !!pendingPath, ...RECOVERY });
ribbon.update();
void appIconURL;
// Ganchos para las pruebas automáticas (scripts/selftest.cjs).
globalThis.__astroTest = { serialize, openFile, markDirty: () => setDirty(true), isDirty: () => dirty, ribbonCollapsed: () => ribbon.el.classList.contains('collapsed') };
