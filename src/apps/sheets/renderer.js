import { t as _t, tc as _tc, dec as _dec } from '../../shared/i18n.js';
import './sheets.css';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { Chart, registerables } from 'chart.js';
import {
  h, icon, Titlebar, Ribbon, Backstage, initTheme, cycleTheme, toast, modal, askText, confirmDialog, contextMenu, menuPopover,
  commandPalette, aboutDialog, recentSection, exportCard, enableFileDrop, debounce, fileBase, extOf, decodeText, escapeHTML, modKey, locale, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import {
  parse, evaluate, FErr, ERRORS, colName, addr, parseAddr, parseRange, rangeStr, shiftFormula, transformRefs, toExcelFormula,
  tokenize, FUNCTION_LIST, FUNCTIONS, dateToSerial, serialToDate,
} from './formula.js';
import { SHEET_TEMPLATES, newSheet } from './templates.js';

Chart.register(...registerables);
// En inglés las fórmulas se muestran como en Excel (=SUM(A1:A3,1.5)); el motor entiende las dos formas,
// así que lo que escriba el usuario se guarda tal cual.
const showRaw = (v) => (isEN() && typeof v === 'string' && v[0] === '=' ? '=' + toExcelFormula(v) : v);

/* ============================================================ Estado */
let wb = SHEET_TEMPLATES[0].build();
const meta = { name: _t('Sin título'), path: null, format: 'asx' };
let dirty = false;
let sel = { r1: 0, c1: 0, r2: 0, c2: 0 };
let act = { r: 0, c: 0 };
let anchor = { r: 0, c: 0 };
let editing = null; // { r, c, mode: 'enter'|'edit', original }
let undoStack = []; let redoStack = [];
let clip = null; // { cells, h, w, src, text }
let zoom = 1;
let tds = [];
const charts = new Map();
const cache = new Map();
const computing = new Set();
const astCache = new Map();
const CHART_TYPES = [['bar', 'Columnas', 'chart-column'], ['barh', 'Barras horizontales', 'chart-bar'], ['line', 'Líneas', 'chart-line'], ['pie', 'Circular', 'chart-pie'], ['doughnut', 'Anillo', 'circle-dashed'], ['radar', 'Radar', 'radar'], ['polarArea', 'Área polar', 'target']];
const sheet = () => wb.sheets[wb.active];
const key = (r, c) => r + ',' + c;

/* ============================================================ Cálculo */
const sheetIndex = (name) => wb.sheets.findIndex((s) => s.name.toLowerCase() === String(name).toLowerCase());
function literal(raw) {
  if (raw == null || raw === '') return '';
  const s = String(raw);
  if (s.startsWith("'")) return s.slice(1);
  const t = s.trim();
  if (isEN() && /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return parseFloat(t.replace(/,/g, '')); // «1,000.5» en inglés
  if (/^[-+]?(\d+([.,]\d+)?|[.,]\d+)([eE][-+]?\d+)?$/.test(t)) return parseFloat(t.replace(',', '.'));
  if (/^[-+]?\d+([.,]\d+)?\s?%$/.test(t)) return parseFloat(t.replace(',', '.')) / 100;
  if (/^(verdadero|true)$/i.test(t)) return true;
  if (/^(falso|false)$/i.test(t)) return false;
  let m;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) return new Date(+m[1], +m[2] - 1, +m[3]);
  if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t))) return new Date(+m[3], +m[2] - 1, +m[1]);
  return s;
}
function getVal(s, r, c) {
  const k = s + '|' + r + '|' + c;
  if (cache.has(k)) return cache.get(k);
  const cell = wb.sheets[s]?.cells[key(r, c)];
  if (!cell || cell.v === '' || cell.v == null) return '';
  let v;
  if (typeof cell.v === 'string' && cell.v[0] === '=' && cell.v.length > 1) {
    if (computing.has(k)) return ERRORS.circ;
    computing.add(k);
    let ast = astCache.get(cell.v);
    if (!ast) {
      try { ast = parse(cell.v.slice(1)); } catch (e) { ast = { k: 'err', v: e instanceof FErr ? e : new FErr('#ERROR!') }; }
      astCache.set(cell.v, ast);
    }
    v = evaluate(ast, { sheet: s, get: getVal, sheetIndex });
    if (v && v.range) v = v.values[0]?.[0] ?? '';
    if (v === undefined) v = 0;
    computing.delete(k);
  } else v = literal(cell.v);
  cache.set(k, v);
  return v;
}
const val = (r, c) => getVal(wb.active, r, c);
function recalc() { cache.clear(); computing.clear(); }

/* ============================================================ Formato */
const NF = (d, grouping = true) => new Intl.NumberFormat(locale(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: grouping ? 'always' : false });
function display(v, st = {}) {
  if (v instanceof FErr) return v.code;
  if (v === '' || v == null) return '';
  const fmt = st.fmt || 'general';
  if (fmt === 'text') return String(v);
  if (v instanceof Date) return fmt === 'general' || fmt === 'date' ? (v.getHours() || v.getMinutes() ? v.toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) : v.toLocaleDateString(locale())) : display(dateToSerial(v), st);
  if (typeof v === 'boolean') return v ? 'VERDADERO' : 'FALSO';
  if (typeof v === 'number') {
    if (!isFinite(v)) return '#NUM!';
    const d = st.dec;
    switch (fmt) {
      case 'number': return NF(d ?? 2).format(v);
      case 'usd': return (v < 0 ? '-$' : '$') + NF(d ?? 2).format(Math.abs(v));
      case 'eur': return NF(d ?? 2).format(v) + ' €';
      case 'percent': return NF(d ?? 0).format(v * 100) + ' %';
      case 'date': return serialToDate(v).toLocaleDateString(locale());
      case 'sci': return _dec(v.toExponential(d ?? 2));
      default: {
        if (d != null) return NF(d, false).format(v);
        const abs = Math.abs(v);
        if (abs !== 0 && (abs >= 1e11 || abs < 1e-6)) return _dec(v.toExponential(4));
        return new Intl.NumberFormat(locale(), { maximumFractionDigits: 10, useGrouping: false }).format(+v.toPrecision(12));
      }
    }
  }
  return String(v);
}

/* ============================================================ Layout */
await initTheme('sheets');
const tb = Titlebar({
  appId: 'sheets', docName: meta.name,
  onRename: (n) => { meta.name = n; setDirty(true); },
  quick: [
    { icon: 'save', title: `Guardar (${modKey()}+S)`, onClick: () => save() },
    { icon: 'undo-2', title: `Deshacer (${modKey()}+Z)`, onClick: () => undo() },
    { icon: 'redo-2', title: `Rehacer (${modKey()}+Y)`, onClick: () => redo() },
  ],
  right: [
    { icon: 'search', title: `Buscar (${modKey()}+F)`, onClick: () => findDialog() },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+Shift+P)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('sheets') },
  ],
});
const namebox = h('input', { class: 'namebox', value: 'A1', spellcheck: false, title: 'Cuadro de nombres: escribe una celda o rango y pulsa Intro' });
const fbar = h('input', { class: 'fbar-input', spellcheck: false, placeholder: 'Escribe un valor o una fórmula, p. ej. =SUMA(A1:A10)' });
const formulaBar = h('div', { class: 'formula-bar' }, namebox, h('button', { class: 'fx-btn', title: 'Insertar función', onclick: () => functionDialog() }, 'fx'), fbar);
const table = h('table', { class: 'grid', 'data-i18n-skip': '' });
const selBox = h('div', { class: 'sel-box' });
const activeBox = h('div', { class: 'active-box' });
const fillHandle = h('div', { class: 'fill-handle', title: 'Arrastra para rellenar' });
const fillPreview = h('div', { class: 'fill-preview' });
const ants = h('div', { class: 'copy-ants' });
const refLayer = h('div', {});
const chartLayer = h('div', {});
const editorEl = h('textarea', { class: 'cell-editor', spellcheck: false, rows: 1 });
const inner = h('div', { class: 'grid-inner' }, table, selBox, activeBox, fillHandle, fillPreview, ants, refLayer, chartLayer, editorEl);
const wrap = h('div', { class: 'grid-wrap', tabindex: '0' }, inner);
const acBox = h('div', { class: 'autocomplete' });
const tabsBar = h('div', { class: 'sheet-tabs' });
const sumInfo = h('span', { class: 'sum-pill' });
const zoomRange = h('input', { type: 'range', min: 50, max: 200, value: 100 });
const zoomLabel = h('span', { style: { minWidth: '38px', textAlign: 'right' } }, '100%');
zoomRange.addEventListener('input', () => setZoom(zoomRange.value / 100));
const cellInfo = h('span', {}, 'Listo');
const statusbar = h('footer', { class: 'statusbar' },
  h('span', { class: 'pill' }, icon('circle-check'), cellInfo), h('span', { class: 'grow' }), sumInfo,
  h('div', { class: 'zoom-ctrl' }, h('button', { class: 'icon-btn', onclick: () => setZoom(zoom - 0.1) }, icon('minus')), zoomRange,
    h('button', { class: 'icon-btn', onclick: () => setZoom(zoom + 0.1) }, icon('plus')), zoomLabel));
const printBox = h('div', { class: 'print-sheet' });

const ribbon = Ribbon({ tabs: buildTabs(), onFile: () => backstage.open('new') });
const backstage = Backstage({ sections: backstageSections(), initial: 'new' });
const app = document.getElementById('app');
app.append(tb.el, ribbon.el, formulaBar, wrap, tabsBar, statusbar, printBox);
document.body.append(acBox);

/* ============================================================ Render */
function colW(c) { return sheet().colW[c] || 100; }
function rowH(r) { return sheet().rowH[r] || 24; }
function renderStructure() {
  const s = sheet();
  table.replaceChildren();
  const cg = h('colgroup', {}, h('col', { style: { width: '48px' } }), Array.from({ length: s.cols }, (_, c) => h('col', { style: { width: colW(c) + 'px' } })));
  const head = h('tr', {}, h('th', { class: 'corner', title: 'Seleccionar todo', onmousedown: (e) => { e.preventDefault(); selectRange({ r1: 0, c1: 0, r2: s.rows - 1, c2: s.cols - 1 }, { r: 0, c: 0 }); } }));
  for (let c = 0; c < s.cols; c++) {
    const th = h('th', { dataset: { c } }, colName(c), h('div', { class: 'resizer-x', dataset: { c } }));
    head.append(th);
  }
  const body = h('tbody');
  tds = [];
  for (let r = 0; r < s.rows; r++) {
    const tr = h('tr', { style: { height: rowH(r) + 'px' } }, h('th', { class: 'rowh', dataset: { r } }, r + 1, h('div', { class: 'resizer-y', dataset: { r } })));
    const row = [];
    for (let c = 0; c < s.cols; c++) { const td = h('td', { dataset: { r, c } }); row.push(td); tr.append(td); }
    tds.push(row);
    body.append(tr);
  }
  table.append(cg, h('thead', {}, head), body);
  table.style.width = 48 + Array.from({ length: s.cols }, (_, c) => colW(c)).reduce((a, b) => a + b, 0) + 'px';
  table.classList.toggle('freeze-row', !!s.freezeRow);
  table.classList.toggle('freeze-col', !!s.freezeCol);
  table.classList.toggle('nogrid', s.grid === false);
  renderTabs();
  renderCells();
  renderCharts(true);
}
function cellStyle(td, st, v) {
  const css = td.style;
  css.fontWeight = st.b ? '700' : '';
  css.fontStyle = st.i ? 'italic' : '';
  css.textDecoration = [st.u && 'underline', st.st && 'line-through'].filter(Boolean).join(' ');
  css.color = st.color || '';
  css.backgroundColor = st.bg || '';
  css.backgroundImage = '';
  css.fontSize = st.fs ? st.fs + 'px' : '';
  css.fontFamily = st.ff || '';
  const num = typeof v === 'number' || v instanceof Date;
  css.textAlign = st.align || (num ? 'right' : typeof v === 'boolean' || v instanceof FErr ? 'center' : '');
  const bc = 'var(--text)';
  css.borderTop = st.bt ? `2px solid ${bc}` : '';
  css.borderBottom = st.bb ? `2px solid ${bc}` : '';
  css.borderLeft = st.bl ? `2px solid ${bc}` : '';
  css.borderRight = st.br ? `2px solid ${bc}` : '';
  td.classList.toggle('wrap', !!st.wrap);
}
function renderCells() {
  const s = sheet();
  for (let r = 0; r < s.rows; r++) {
    for (let c = 0; c < s.cols; c++) {
      const td = tds[r][c];
      const cell = s.cells[key(r, c)];
      const v = cell ? val(r, c) : '';
      const txt = display(v, cell?.s);
      if (td.textContent !== txt) td.textContent = txt;
      cellStyle(td, cell?.s || {}, v);
      td.classList.toggle('err', v instanceof FErr);
      const next = s.cells[key(r, c + 1)];
      td.classList.toggle('ovf', !!txt && typeof v === 'string' && !cell?.s?.wrap && (!next || next.v === '' || next.v == null));
    }
  }
  applyCF();
  renderCharts(false);
  updateSelection();
}
function applyCF() {
  for (const rule of sheet().cf || []) {
    const g = parseRange(rule.range);
    if (!g) continue;
    const cells = [];
    for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) { const v = val(r, c); if (typeof v === 'number' && tds[r]?.[c]) cells.push([tds[r][c], v]); }
    if (!cells.length) continue;
    const min = Math.min(...cells.map((x) => x[1])); const max = Math.max(...cells.map((x) => x[1]));
    for (const [td, v] of cells) {
      const t = max === min ? 1 : (v - min) / (max - min);
      if (rule.type === 'scale') {
        const hue = Math.round(t * 120); // rojo → verde
        td.style.backgroundColor = `hsl(${hue} 75% 82%)`; td.style.color = '#1d2030';
      } else if (rule.type === 'bars') {
        const p = Math.max(4, Math.round(t * 100));
        td.style.backgroundImage = `linear-gradient(90deg, color-mix(in srgb, var(--accent) 55%, transparent) ${p}%, transparent ${p}%)`;
      } else if (rule.type === 'gt' && v > rule.value) {
        td.style.backgroundColor = '#fde2e4'; td.style.color = '#b4233c';
      } else if (rule.type === 'lt' && v < rule.value) {
        td.style.backgroundColor = '#dbeafe'; td.style.color = '#1e40af';
      }
    }
  }
}
function rectOf(g) {
  const a = tds[g.r1]?.[g.c1]; const b = tds[g.r2]?.[g.c2];
  if (!a || !b) return null;
  return { left: a.offsetLeft, top: a.offsetTop, width: b.offsetLeft + b.offsetWidth - a.offsetLeft, height: b.offsetTop + b.offsetHeight - a.offsetTop };
}
function place(el, rc, pad = 0) {
  if (!rc) { el.style.display = 'none'; return; }
  Object.assign(el.style, { display: 'block', left: rc.left - 1 - pad + 'px', top: rc.top - 1 - pad + 'px', width: rc.width + 1 + 2 * pad + 'px', height: rc.height + 1 + 2 * pad + 'px' });
}
function updateSelection() {
  const single = sel.r1 === sel.r2 && sel.c1 === sel.c2;
  place(selBox, single ? null : rectOf(sel));
  place(activeBox, rectOf({ r1: act.r, c1: act.c, r2: act.r, c2: act.c }));
  const rc = rectOf(sel);
  if (rc && !editing) Object.assign(fillHandle.style, { display: 'block', left: rc.left + rc.width - 5 + 'px', top: rc.top + rc.height - 5 + 'px' });
  else fillHandle.style.display = 'none';
  table.querySelectorAll('th.hl').forEach((x) => x.classList.remove('hl'));
  const heads = table.tHead?.rows[0]?.cells;
  for (let c = sel.c1; c <= sel.c2; c++) heads?.[c + 1]?.classList.add('hl');
  for (let r = sel.r1; r <= sel.r2; r++) table.tBodies[0]?.rows[r]?.cells[0]?.classList.add('hl');
  namebox.value = rangeStr(sel);
  if (!editing) fbar.value = showRaw(sheet().cells[key(act.r, act.c)]?.v ?? '');
  updateSum();
  ribbon.update();
}
function updateSum() {
  const n = []; let count = 0;
  const cellsCount = (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1);
  if (cellsCount > 1 && cellsCount < 200000) {
    for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) {
      const v = val(r, c);
      if (v !== '') count++;
      if (typeof v === 'number') n.push(v);
    }
  }
  if (cellsCount > 1 && count) {
    const sum = n.reduce((a, b) => a + b, 0);
    const f = (x) => display(+x.toPrecision(12), {});
    sumInfo.replaceChildren(...(n.length ? [h('span', {}, 'Promedio: ', h('b', {}, f(sum / n.length))), h('span', {}, ' · Recuento: ', h('b', {}, count)), h('span', {}, ' · Suma: ', h('b', {}, f(sum)))]
      : [h('span', {}, 'Recuento: ', h('b', {}, count))]));
  } else sumInfo.replaceChildren();
  const cell = sheet().cells[key(act.r, act.c)];
  cellInfo.textContent = cell?.v?.[0] === '=' ? _t('Fórmula: {0}', showRaw(cell.v)) : 'Listo';
}
function ensureVisible(r, c) {
  const td = tds[r]?.[c];
  if (!td) return;
  const z = zoom;
  const L = td.offsetLeft * z; const T = td.offsetTop * z; const W = td.offsetWidth * z; const H = td.offsetHeight * z;
  const left0 = 48 * z; const top0 = 26 * z;
  if (L - left0 < wrap.scrollLeft) wrap.scrollLeft = L - left0;
  else if (L + W > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = L + W - wrap.clientWidth;
  if (T - top0 < wrap.scrollTop) wrap.scrollTop = T - top0;
  else if (T + H > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = T + H - wrap.clientHeight;
}
function growIfNeeded(r, c) {
  const s = sheet();
  let changedStruct = false;
  if (r >= s.rows - 2) { s.rows = Math.max(s.rows + 50, r + 10); changedStruct = true; }
  if (c >= s.cols - 1) { s.cols = Math.min(702, Math.max(s.cols + 10, c + 3)); changedStruct = true; }
  if (changedStruct) renderStructure();
}
function selectRange(g, a = { r: g.r1, c: g.c1 }) {
  sel = { r1: Math.min(g.r1, g.r2), c1: Math.min(g.c1, g.c2), r2: Math.max(g.r1, g.r2), c2: Math.max(g.c1, g.c2) };
  act = { ...a };
  updateSelection();
}
function moveTo(r, c, extend = false) {
  const s = sheet();
  r = Math.max(0, r); c = Math.max(0, Math.min(701, c));
  growIfNeeded(r, c);
  if (extend) {
    sel = { r1: Math.min(anchor.r, r), c1: Math.min(anchor.c, c), r2: Math.max(anchor.r, r), c2: Math.max(anchor.c, c) };
    act = { ...anchor };
    updateSelection(); ensureVisible(r, c);
    return;
  }
  anchor = { r, c };
  selectRange({ r1: r, c1: c, r2: r, c2: c }, { r, c });
  ensureVisible(r, c);
  void s;
}
function setZoom(z) {
  zoom = Math.min(2, Math.max(0.5, Math.round(z * 100) / 100));
  inner.style.zoom = zoom;
  zoomRange.value = Math.round(zoom * 100);
  zoomLabel.textContent = Math.round(zoom * 100) + '%';
}

/* ============================================================ Mutaciones */
function snapshot() { return JSON.stringify(wb); }
function pushUndo() { undoStack.push(snapshot()); if (undoStack.length > 80) undoStack.shift(); redoStack = []; }
function undo() { if (!undoStack.length) return; redoStack.push(snapshot()); wb = JSON.parse(undoStack.pop()); afterRestore(); }
function redo() { if (!redoStack.length) return; undoStack.push(snapshot()); wb = JSON.parse(redoStack.pop()); afterRestore(); }
function afterRestore() { if (wb.active >= wb.sheets.length) wb.active = 0; recalc(); renderStructure(); setDirty(true); }
function commitChange(structural = false) { recalc(); if (structural) renderStructure(); else renderCells(); setDirty(true); }

function setRaw(r, c, raw, s = sheet()) {
  const k = key(r, c);
  const cell = s.cells[k];
  if ((raw === '' || raw == null) && (!cell || !cell.s || !Object.keys(cell.s).length)) { delete s.cells[k]; return; }
  s.cells[k] = { ...(cell || {}), v: raw };
  const t = String(raw).trim();
  if (/^[-+]?\d+([.,]\d+)?\s?%$/.test(t) && !cell?.s?.fmt) s.cells[k].s = { ...(cell?.s || {}), fmt: 'percent' };
  if (/^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{4})$/.test(t) && !cell?.s?.fmt) s.cells[k].s = { ...(cell?.s || {}), fmt: 'date' };
}
function forSel(fn) { for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) fn(r, c); }
function selCells() { const g = sel; return (g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1); }
function applyStyle(patch, toggleKey) {
  pushUndo();
  const s = sheet();
  let on = true;
  if (toggleKey) on = !(s.cells[key(act.r, act.c)]?.s?.[toggleKey]);
  if (selCells() > 100000) { toast('La selección es demasiado grande', 'error'); return; }
  forSel((r, c) => {
    const k = key(r, c);
    const cell = s.cells[k] || (s.cells[k] = { v: '' });
    const st = { ...(cell.s || {}) };
    for (const [kk, vv] of Object.entries(toggleKey ? { [toggleKey]: on } : patch)) { if (vv == null || vv === false) delete st[kk]; else st[kk] = vv; }
    cell.s = st;
  });
  commitChange();
}
function curStyle() { return sheet().cells[key(act.r, act.c)]?.s || {}; }
function clearSel(what = 'content') {
  pushUndo();
  const s = sheet();
  forSel((r, c) => {
    const k = key(r, c); const cell = s.cells[k];
    if (!cell) return;
    if (what === 'all') delete s.cells[k];
    else if (what === 'format') { delete cell.s; if (cell.v === '' || cell.v == null) delete s.cells[k]; }
    else { cell.v = ''; if (!cell.s) delete s.cells[k]; }
  });
  commitChange();
}
function borders(kind) {
  pushUndo();
  const s = sheet();
  forSel((r, c) => {
    const cell = s.cells[key(r, c)] || (s.cells[key(r, c)] = { v: '' });
    const st = { ...(cell.s || {}) };
    if (kind === 'none') { delete st.bt; delete st.bb; delete st.bl; delete st.br; }
    if (kind === 'all') Object.assign(st, { bt: 1, bb: 1, bl: 1, br: 1 });
    if (kind === 'outer') { if (r === sel.r1) st.bt = 1; if (r === sel.r2) st.bb = 1; if (c === sel.c1) st.bl = 1; if (c === sel.c2) st.br = 1; }
    if (kind === 'bottom' && r === sel.r2) st.bb = 1;
    if (kind === 'top' && r === sel.r1) st.bt = 1;
    cell.s = st;
  });
  commitChange();
}
function changeDecimals(d) {
  const cur = curStyle();
  const v = val(act.r, act.c);
  let base = cur.dec;
  if (base == null) {
    if (typeof v === 'number') { const s = String(+v.toPrecision(12)); base = s.includes('.') ? s.split('.')[1].length : 0; }
    else base = 0;
    if (['number', 'usd', 'eur'].includes(cur.fmt)) base = 2;
  }
  applyStyle({ dec: Math.max(0, Math.min(10, base + d)) });
}

/* ------------------------------------------- Filas y columnas */
function shiftAll(transform, moveCell) {
  // transform(p) para referencias; moveCell(r,c) => nueva {r,c} o null
  for (const [si, s] of wb.sheets.entries()) {
    const out = {};
    for (const [k, cell] of Object.entries(s.cells)) {
      const [r, c] = k.split(',').map(Number);
      if (typeof cell.v === 'string' && cell.v[0] === '=') {
        cell.v = transformRefs(cell.v, (p) => ((p.sheet ? sheetIndex(p.sheet) : si) === wb.active ? transform(p) : p));
      }
      if (si === wb.active) { const np = moveCell(r, c); if (np) out[key(np.r, np.c)] = cell; } else out[k] = cell;
    }
    s.cells = out;
  }
}
function insertRows(at, n = 1) {
  pushUndo();
  shiftAll((p) => (p.r >= at ? { ...p, r: p.r + n } : p), (r, c) => ({ r: r >= at ? r + n : r, c }));
  const s = sheet(); s.rows += n;
  const rh = {}; for (const [r, v] of Object.entries(s.rowH)) rh[+r >= at ? +r + n : r] = v; s.rowH = rh;
  commitChange(true);
}
function deleteRows(r1, r2) {
  pushUndo();
  const n = r2 - r1 + 1;
  shiftAll((p) => (p.r >= r1 && p.r <= r2 ? null : p.r > r2 ? { ...p, r: p.r - n } : p), (r, c) => (r >= r1 && r <= r2 ? null : { r: r > r2 ? r - n : r, c }));
  const s = sheet(); s.rows = Math.max(20, s.rows - n);
  commitChange(true);
  moveTo(Math.min(r1, s.rows - 1), act.c);
}
function insertCols(at, n = 1) {
  pushUndo();
  shiftAll((p) => (p.c >= at ? { ...p, c: p.c + n } : p), (r, c) => ({ r, c: c >= at ? c + n : c }));
  const s = sheet(); s.cols = Math.min(702, s.cols + n);
  const cw = {}; for (const [c, v] of Object.entries(s.colW)) cw[+c >= at ? +c + n : c] = v; s.colW = cw;
  commitChange(true);
}
function deleteCols(c1, c2) {
  pushUndo();
  const n = c2 - c1 + 1;
  shiftAll((p) => (p.c >= c1 && p.c <= c2 ? null : p.c > c2 ? { ...p, c: p.c - n } : p), (r, c) => (c >= c1 && c <= c2 ? null : { r, c: c > c2 ? c - n : c }));
  const s = sheet();
  const cw = {}; for (const [c, v] of Object.entries(s.colW)) { if (+c < c1) cw[c] = v; else if (+c > c2) cw[+c - n] = v; } s.colW = cw;
  s.cols = Math.max(5, s.cols - n);
  commitChange(true);
  moveTo(act.r, Math.min(c1, s.cols - 1));
}

/* ------------------------------------------- Datos */
function usedRange(s = sheet()) {
  let r2 = -1; let c2 = -1;
  for (const k of Object.keys(s.cells)) { const [r, c] = k.split(',').map(Number); if (s.cells[k].v !== '' && s.cells[k].v != null) { r2 = Math.max(r2, r); c2 = Math.max(c2, c); } }
  return r2 < 0 ? null : { r1: 0, c1: 0, r2, c2 };
}
async function sortSel(desc) {
  let g = { ...sel };
  let header = false;
  if (g.r1 === g.r2) {
    const u = usedRange();
    if (!u) return;
    g = { r1: 0, c1: 0, r2: u.r2, c2: u.c2 };
    header = typeof val(0, act.c) === 'string' && val(0, act.c) !== '';
  }
  pushUndo();
  const s = sheet();
  const start = header ? g.r1 + 1 : g.r1;
  const rows = [];
  for (let r = start; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(s.cells[key(r, c)]); rows.push({ row, v: val(r, act.c) }); }
  const cmp = (a, b) => {
    const x = a.v; const y = b.v;
    if (x === '' && y !== '') return 1; if (y === '' && x !== '') return -1;
    const nx = typeof x === 'number'; const ny = typeof y === 'number';
    const r = nx && ny ? x - y : nx ? -1 : ny ? 1 : String(x).localeCompare(String(y), 'es', { numeric: true, sensitivity: 'base' });
    return desc ? -r : r;
  };
  rows.sort(cmp);
  rows.forEach((o, i) => o.row.forEach((cell, j) => {
    const k = key(start + i, g.c1 + j);
    if (cell) s.cells[k] = { ...cell, v: typeof cell.v === 'string' && cell.v[0] === '=' ? cell.v : cell.v }; else delete s.cells[k];
  }));
  commitChange();
  toast(desc ? 'Ordenado de Z a A' : 'Ordenado de A a Z', 'ok', desc ? 'arrow-down-z-a' : 'arrow-down-a-z');
}
function removeDuplicates() {
  const g = sel.r1 === sel.r2 ? usedRange() : { ...sel };
  if (!g) return;
  pushUndo();
  const s = sheet();
  const seen = new Set(); const keep = [];
  for (let r = g.r1; r <= g.r2; r++) {
    const sig = Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => String(display(val(r, g.c1 + j)))).join('\u0001');
    if (seen.has(sig)) continue;
    seen.add(sig);
    keep.push(Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => s.cells[key(r, g.c1 + j)]));
  }
  const removed = g.r2 - g.r1 + 1 - keep.length;
  for (let r = g.r1; r <= g.r2; r++) for (let c = g.c1; c <= g.c2; c++) delete s.cells[key(r, c)];
  keep.forEach((row, i) => row.forEach((cell, j) => { if (cell) s.cells[key(g.r1 + i, g.c1 + j)] = cell; }));
  commitChange();
  toast(removed ? `Se quitaron ${removed} filas duplicadas` : 'No se encontraron duplicados', 'ok', 'copy-minus');
}
async function addCF(type) {
  const rule = { range: rangeStr(sel), type };
  if (type === 'gt' || type === 'lt') {
    const v = await askText(type === 'gt' ? 'Resaltar valores mayores que…' : 'Resaltar valores menores que…', 'Valor', '0', 'highlighter');
    if (v == null || isNaN(+v.replace(',', '.'))) return;
    rule.value = +v.replace(',', '.');
  }
  pushUndo();
  sheet().cf = [...(sheet().cf || []), rule];
  commitChange();
}
function clearCF() {
  pushUndo();
  const g = sel;
  sheet().cf = (sheet().cf || []).filter((r) => { const x = parseRange(r.range); return !(x && x.r1 <= g.r2 && x.r2 >= g.r1 && x.c1 <= g.c2 && x.c2 >= g.c1); });
  commitChange();
}

/* ------------------------------------------- Relleno inteligente */
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS_EN = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
function seriesNext(values, step) {
  // values: crudos de la fila/columna origen; devuelve una función i => valor
  const nums = values.map((v) => literal(v));
  if (values.every((v, i) => typeof nums[i] === 'number' && !String(v).startsWith('='))) {
    const n = nums.length;
    const d = n > 1 ? (nums[n - 1] - nums[0]) / (n - 1) : 1;
    if (n === 1 && !step) return null;
    return (i) => String(+(nums[n - 1] + d * (i + 1)).toPrecision(12));
  }
  const full = [MONTHS, DAYS, MONTHS_EN, DAYS_EN];
  const lists = [...full, ...full.map((l) => l.map((w) => w.slice(0, 3)))];
  for (const list of lists) {
    const idx = values.map((v) => list.indexOf(String(v).toLowerCase()));
    if (idx.every((x) => x >= 0)) {
      const cap = /^[A-ZÁÉÍÓÚ]/.test(values[0]);
      return (i) => { const w = list[(idx[idx.length - 1] + i + 1) % list.length]; return cap ? w[0].toUpperCase() + w.slice(1) : w; };
    }
  }
  const m = values.length && /^(.*?)(\d+)$/.exec(values[values.length - 1]);
  if (m && values.every((v) => new RegExp('^' + m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\d+$').test(v))) {
    return (i) => m[1] + (+m[2] + i + 1);
  }
  return null;
}
function doFill(target) {
  // target: rango extendido que incluye la selección
  pushUndo();
  const s = sheet();
  const src = { ...sel };
  const vertical = target.r1 !== src.r1 || target.r2 !== src.r2;
  if (vertical) {
    const down = target.r2 > src.r2;
    for (let c = src.c1; c <= src.c2; c++) {
      const vals = []; for (let r = src.r1; r <= src.r2; r++) vals.push(s.cells[key(r, c)]?.v ?? '');
      const ser = down ? seriesNext(vals, vals.length > 1) : null;
      const n = down ? target.r2 - src.r2 : src.r1 - target.r1;
      for (let i = 0; i < n; i++) {
        const r = down ? src.r2 + 1 + i : src.r1 - 1 - i;
        const srcR = down ? src.r1 + (i % (src.r2 - src.r1 + 1)) : src.r2 - (i % (src.r2 - src.r1 + 1));
        const sc = s.cells[key(srcR, c)];
        let v = sc?.v ?? '';
        if (ser) v = ser(i);
        else if (typeof v === 'string' && v[0] === '=') v = shiftFormula(v, r - srcR, 0);
        s.cells[key(r, c)] = { v, ...(sc?.s ? { s: { ...sc.s } } : {}) };
      }
    }
  } else {
    const right = target.c2 > src.c2;
    for (let r = src.r1; r <= src.r2; r++) {
      const vals = []; for (let c = src.c1; c <= src.c2; c++) vals.push(s.cells[key(r, c)]?.v ?? '');
      const ser = right ? seriesNext(vals, vals.length > 1) : null;
      const n = right ? target.c2 - src.c2 : src.c1 - target.c1;
      for (let i = 0; i < n; i++) {
        const c = right ? src.c2 + 1 + i : src.c1 - 1 - i;
        const srcC = right ? src.c1 + (i % (src.c2 - src.c1 + 1)) : src.c2 - (i % (src.c2 - src.c1 + 1));
        const sc = s.cells[key(r, srcC)];
        let v = sc?.v ?? '';
        if (ser) v = ser(i);
        else if (typeof v === 'string' && v[0] === '=') v = shiftFormula(v, 0, c - srcC);
        s.cells[key(r, c)] = { v, ...(sc?.s ? { s: { ...sc.s } } : {}) };
      }
    }
  }
  sel = { ...target };
  commitChange();
}
function fillDirection(dir) {
  if (dir === 'down') {
    if (sel.r2 > sel.r1) { const t = { ...sel }; sel = { ...sel, r2: sel.r1 }; doFill(t); }
    else if (sel.r1 > 0) { const t = { ...sel, r1: sel.r1 - 1 }; sel = { ...sel, r1: sel.r1 - 1, r2: sel.r1 - 1 }; doFill(t); }
  } else if (sel.c2 > sel.c1) { const t = { ...sel }; sel = { ...sel, c2: sel.c1 }; doFill(t); }
  else if (sel.c1 > 0) { const t = { ...sel, c1: sel.c1 - 1 }; sel = { ...sel, c1: sel.c1 - 1, c2: sel.c1 - 1 }; doFill(t); }
}

/* ============================================================ Edición de celdas */
function startEdit(initial, mode = 'edit') {
  const { r, c } = act;
  const td = tds[r][c];
  const raw = showRaw(sheet().cells[key(r, c)]?.v ?? '');
  editing = { r, c, mode, original: raw };
  editorEl.value = initial != null ? initial : raw;
  const st = sheet().cells[key(r, c)]?.s || {};
  Object.assign(editorEl.style, {
    display: 'block', left: td.offsetLeft - 1 + 'px', top: td.offsetTop - 1 + 'px', minWidth: td.offsetWidth + 2 + 'px', width: Math.max(td.offsetWidth + 2, 60) + 'px',
    height: td.offsetHeight + 2 + 'px', fontWeight: st.b ? '700' : '400', fontStyle: st.i ? 'italic' : 'normal', textAlign: 'left',
  });
  fillHandle.style.display = 'none';
  autosizeEditor();
  editorEl.focus();
  editorEl.setSelectionRange(editorEl.value.length, editorEl.value.length);
  fbar.value = editorEl.value;
  highlightRefs();
}
function autosizeEditor() {
  const meas = editorEl.value.split('\n').reduce((m, l) => Math.max(m, l.length), 0) * 7.6 + 16;
  editorEl.style.width = Math.max(parseFloat(editorEl.style.minWidth) || 60, Math.min(600, meas)) + 'px';
  editorEl.style.height = 'auto';
  editorEl.style.height = Math.max(26, editorEl.scrollHeight) + 'px';
}
function commitEdit(move) {
  if (!editing) return;
  const { r, c, original } = editing;
  let v = editorEl.value;
  if (v[0] === '=') { // autocierra paréntesis
    const open = (v.match(/\(/g) || []).length - (v.match(/\)/g) || []).length;
    if (open > 0) v += ')'.repeat(open);
  }
  endEdit();
  if (v !== original) { pushUndo(); setRaw(r, c, v); commitChange(); }
  if (move) { const [dr, dc] = move; moveTo(r + dr, c + dc); }
  wrap.focus({ preventScroll: true });
}
function cancelEdit() { endEdit(); updateSelection(); wrap.focus({ preventScroll: true }); }
function endEdit() { editing = null; editorEl.style.display = 'none'; acHide(); refLayer.replaceChildren(); }

const REF_COLORS = ['#3b82f6', '#ef4444', '#a855f7', '#10b981', '#f59e0b', '#ec4899', '#06b6d4'];
function highlightRefs() {
  refLayer.replaceChildren();
  const v = editing ? editorEl.value : '';
  if (v[0] !== '=') return;
  let toks; try { toks = tokenize(v.slice(1)); } catch { return; }
  let i = 0;
  for (const t of toks) {
    if (t.t !== 'ref' || (t.sheet && sheetIndex(t.sheet) !== wb.active)) continue;
    const g = parseRange(t.b ? t.a + ':' + t.b : t.a);
    const rc = g && rectOf({ r1: g.r1, c1: g.c1, r2: Math.min(g.r2, sheet().rows - 1), c2: Math.min(g.c2, sheet().cols - 1) });
    if (!rc) continue;
    const col = REF_COLORS[i++ % REF_COLORS.length];
    const b = h('div', { class: 'ref-box', style: { borderColor: col, background: col + '14' } });
    place(b, rc);
    refLayer.append(b);
  }
}
function canInsertRef() {
  if (!editing) return false;
  const v = editorEl.value;
  if (v[0] !== '=') return false;
  const before = v.slice(0, editorEl.selectionStart).trimEnd();
  return /[=(+\-*/^&,;<>:]$/.test(before) || refInsert != null;
}
let refInsert = null; // { start, end, anchor }
function insertRef(g) {
  const txt = rangeStr(g);
  const v = editorEl.value;
  if (!refInsert) refInsert = { start: editorEl.selectionStart, end: editorEl.selectionStart };
  editorEl.value = v.slice(0, refInsert.start) + txt + v.slice(refInsert.end);
  refInsert.end = refInsert.start + txt.length;
  editorEl.setSelectionRange(refInsert.end, refInsert.end);
  fbar.value = editorEl.value;
  autosizeEditor(); highlightRefs();
}

/* ---------------- Autocompletado de funciones */
let acItems = []; let acSel = 0; let acTarget = null;
function acUpdate(input) {
  const v = input.value; const pos = input.selectionStart;
  if (v[0] !== '=') return acHide();
  const m = /([A-Za-zÀ-ÿ][\wÀ-ÿ.]*)$/.exec(v.slice(0, pos));
  if (!m || /[A-Za-z]+\d+$/.test(m[1])) return acHide();
  const pre = v.slice(0, pos - m[1].length);
  if (!/[=(+\-*/^&,;<> ]$/.test(pre)) return acHide();
  const q = m[1].toUpperCase();
  const seen = new Set();
  acItems = [];
  for (const f of FUNCTION_LIST) {
    for (const name of isEN() ? [f.en, f.es] : [f.es, f.en]) if (name.startsWith(q) && !seen.has(name)) { seen.add(name); acItems.push({ name, f }); }
  }
  acItems = acItems.slice(0, 8);
  if (!acItems.length) return acHide();
  acTarget = { input, start: pos - m[1].length, end: pos };
  acSel = 0;
  acRender();
  const r = input.getBoundingClientRect();
  Object.assign(acBox.style, { display: 'block', left: r.left + 'px', top: r.bottom + 4 + 'px' });
}
function acRender() {
  acBox.replaceChildren(...acItems.map((it, i) => h('div', { class: 'ac-item' + (i === acSel ? ' sel' : ''), onmousedown: (e) => { e.preventDefault(); acSel = i; acAccept(); } },
    h('b', {}, it.name), h('small', {}, it.f.desc + ' — ' + it.f.sig))));
}
const fnName = (f) => (isEN() ? f.en : f.es);
function acHide() { acBox.style.display = 'none'; acItems = []; acTarget = null; }
function acAccept() {
  const it = acItems[acSel]; if (!it || !acTarget) return;
  const { input, start, end } = acTarget;
  input.value = input.value.slice(0, start) + it.name + '(' + input.value.slice(end);
  const p = start + it.name.length + 1;
  input.setSelectionRange(p, p);
  acHide();
  input.dispatchEvent(new Event('input'));
}
function acKey(e) {
  if (!acItems.length) return false;
  if (e.key === 'ArrowDown') { acSel = (acSel + 1) % acItems.length; acRender(); return true; }
  if (e.key === 'ArrowUp') { acSel = (acSel - 1 + acItems.length) % acItems.length; acRender(); return true; }
  if (e.key === 'Tab' || e.key === 'Enter') { acAccept(); return true; }
  if (e.key === 'Escape') { acHide(); return true; }
  return false;
}

editorEl.addEventListener('input', () => { refInsert = null; fbar.value = editorEl.value; autosizeEditor(); highlightRefs(); acUpdate(editorEl); });
editorEl.addEventListener('keydown', (e) => {
  if (acKey(e)) { e.preventDefault(); return; }
  if (e.key === 'Enter' && !e.altKey) { e.preventDefault(); commitEdit(e.shiftKey ? [-1, 0] : [1, 0]); }
  else if (e.key === 'Enter' && e.altKey) { e.preventDefault(); const p = editorEl.selectionStart; editorEl.value = editorEl.value.slice(0, p) + '\n' + editorEl.value.slice(p); editorEl.setSelectionRange(p + 1, p + 1); autosizeEditor(); }
  else if (e.key === 'Tab') { e.preventDefault(); commitEdit(e.shiftKey ? [0, -1] : [0, 1]); }
  else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
  else if (editing?.mode === 'enter' && e.key.startsWith('Arrow') && !canInsertRef()) {
    e.preventDefault();
    commitEdit({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key]);
  }
});
editorEl.addEventListener('blur', () => setTimeout(() => { if (editing && document.activeElement !== editorEl && document.activeElement !== fbar && !refDragging) commitEdit(); }, 120));

fbar.addEventListener('focus', () => { if (!editing) { startEdit(null, 'edit'); fbar.focus(); } });
fbar.addEventListener('input', () => { if (!editing) startEdit(fbar.value, 'edit'); editorEl.value = fbar.value; autosizeEditor(); highlightRefs(); acUpdate(fbar); });
fbar.addEventListener('keydown', (e) => {
  if (acKey(e)) { e.preventDefault(); return; }
  if (e.key === 'Enter') { e.preventDefault(); editorEl.value = fbar.value; commitEdit([1, 0]); }
  if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
});
namebox.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const g = parseRange(namebox.value.toUpperCase());
  if (!g) { toast('Referencia no válida', 'error'); return; }
  growIfNeeded(g.r2, g.c2);
  anchor = { r: g.r1, c: g.c1 };
  selectRange(g, { r: g.r1, c: g.c1 });
  ensureVisible(g.r1, g.c1);
  wrap.focus();
});

/* ============================================================ Ratón */
let dragMode = null; let refDragging = false;
function cellFromEvent(e) {
  const td = e.target.closest?.('td');
  if (td && td.dataset.r != null) return { r: +td.dataset.r, c: +td.dataset.c };
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('td');
  return el && el.dataset.r != null ? { r: +el.dataset.r, c: +el.dataset.c } : null;
}
wrap.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  if (e.target === editorEl || e.target.closest('.chart-card')) return;
  const rz = e.target.closest('.resizer-x, .resizer-y');
  if (rz) { startResize(e, rz); return; }
  if (e.target === fillHandle) { e.preventDefault(); dragMode = { type: 'fill' }; return; }
  const th = e.target.closest('th');
  if (th && th.dataset.c != null) { e.preventDefault(); if (editing) commitEdit(); const c = +th.dataset.c; anchor = { r: 0, c }; dragMode = { type: 'col', c0: e.shiftKey ? act.c : c }; selectRange({ r1: 0, c1: dragMode.c0, r2: sheet().rows - 1, c2: c }, { r: 0, c: dragMode.c0 }); return; }
  if (th && th.dataset.r != null) { e.preventDefault(); if (editing) commitEdit(); const r = +th.dataset.r; dragMode = { type: 'row', r0: e.shiftKey ? act.r : r }; selectRange({ r1: dragMode.r0, c1: 0, r2: r, c2: sheet().cols - 1 }, { r: dragMode.r0, c: 0 }); return; }
  const p = cellFromEvent(e);
  if (!p) return;
  if (editing && canInsertRef()) {
    e.preventDefault();
    refDragging = true;
    insertRef({ r1: p.r, c1: p.c, r2: p.r, c2: p.c });
    dragMode = { type: 'ref', a: p };
    return;
  }
  e.preventDefault();
  if (editing) commitEdit();
  wrap.focus({ preventScroll: true });
  if (e.shiftKey) { moveTo(p.r, p.c, true); }
  else { anchor = p; selectRange({ r1: p.r, c1: p.c, r2: p.r, c2: p.c }, p); }
  dragMode = { type: 'sel' };
});
window.addEventListener('mousemove', (e) => {
  if (!dragMode) return;
  if (dragMode.type === 'resize') { doResize(e); return; }
  const p = cellFromEvent(e);
  if (dragMode.type === 'col') { const th = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('th'); if (th?.dataset.c != null) selectRange({ r1: 0, c1: dragMode.c0, r2: sheet().rows - 1, c2: +th.dataset.c }, { r: 0, c: dragMode.c0 }); return; }
  if (dragMode.type === 'row') { const th = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('th'); if (th?.dataset.r != null) selectRange({ r1: dragMode.r0, c1: 0, r2: +th.dataset.r, c2: sheet().cols - 1 }, { r: dragMode.r0, c: 0 }); return; }
  if (!p) return;
  if (dragMode.type === 'sel') { sel = { r1: Math.min(anchor.r, p.r), c1: Math.min(anchor.c, p.c), r2: Math.max(anchor.r, p.r), c2: Math.max(anchor.c, p.c) }; updateSelection(); }
  if (dragMode.type === 'ref') insertRef({ r1: Math.min(dragMode.a.r, p.r), c1: Math.min(dragMode.a.c, p.c), r2: Math.max(dragMode.a.r, p.r), c2: Math.max(dragMode.a.c, p.c) });
  if (dragMode.type === 'fill') {
    const dr = p.r > sel.r2 ? p.r - sel.r2 : p.r < sel.r1 ? p.r - sel.r1 : 0;
    const dc = p.c > sel.c2 ? p.c - sel.c2 : p.c < sel.c1 ? p.c - sel.c1 : 0;
    let t = { ...sel };
    if (Math.abs(dr) >= Math.abs(dc)) { if (dr > 0) t.r2 = p.r; else if (dr < 0) t.r1 = p.r; }
    else { if (dc > 0) t.c2 = p.c; else t.c1 = p.c; }
    dragMode.target = t;
    place(fillPreview, rectOf(t));
  }
});
window.addEventListener('mouseup', () => {
  if (!dragMode) return;
  if (dragMode.type === 'fill') { fillPreview.style.display = 'none'; const t = dragMode.target; if (t && (t.r1 !== sel.r1 || t.r2 !== sel.r2 || t.c1 !== sel.c1 || t.c2 !== sel.c2)) doFill(t); }
  if (dragMode.type === 'ref') { refDragging = false; refInsert = null; editorEl.focus(); }
  if (dragMode.type === 'resize') { commitChange(true); }
  dragMode = null;
});
wrap.addEventListener('dblclick', (e) => {
  const rz = e.target.closest('.resizer-x');
  if (rz) { autoFitCol(+rz.dataset.c); return; }
  const p = cellFromEvent(e);
  if (p && !e.target.closest('.chart-card')) { act = p; startEdit(null, 'edit'); }
});
function startResize(e, rz) {
  e.preventDefault(); e.stopPropagation();
  pushUndo();
  if (rz.classList.contains('resizer-x')) dragMode = { type: 'resize', axis: 'x', i: +rz.dataset.c, start: e.clientX, size: colW(+rz.dataset.c) };
  else dragMode = { type: 'resize', axis: 'y', i: +rz.dataset.r, start: e.clientY, size: rowH(+rz.dataset.r) };
}
function doResize(e) {
  const d = (dragMode.axis === 'x' ? e.clientX : e.clientY) - dragMode.start;
  const size = Math.max(dragMode.axis === 'x' ? 24 : 18, Math.round(dragMode.size + d / zoom));
  if (dragMode.axis === 'x') { sheet().colW[dragMode.i] = size; table.querySelectorAll('col')[dragMode.i + 1].style.width = size + 'px'; table.style.width = 48 + Array.from({ length: sheet().cols }, (_, c) => colW(c)).reduce((a, b) => a + b, 0) + 'px'; }
  else { sheet().rowH[dragMode.i] = size; table.tBodies[0].rows[dragMode.i].style.height = size + 'px'; }
  updateSelection();
}
function autoFitCol(c) {
  pushUndo();
  let w = 40;
  for (let r = 0; r < sheet().rows; r++) { const td = tds[r][c]; if (td.textContent) w = Math.max(w, td.textContent.length * 7.4 + 18); }
  sheet().colW[c] = Math.min(500, Math.round(w));
  commitChange(true);
}
wrap.addEventListener('contextmenu', (e) => {
  const p = cellFromEvent(e);
  if (!p || e.target.closest('.chart-card')) return;
  if (p.r < sel.r1 || p.r > sel.r2 || p.c < sel.c1 || p.c > sel.c2) { anchor = p; selectRange({ r1: p.r, c1: p.c, r2: p.r, c2: p.c }, p); }
  contextMenu(e, [
    { label: 'Cortar', icon: 'scissors', kbd: 'Ctrl+X', onClick: () => doCopy(true) },
    { label: 'Copiar', icon: 'copy', kbd: 'Ctrl+C', onClick: () => doCopy(false) },
    { label: 'Pegar', icon: 'clipboard-paste', kbd: 'Ctrl+V', onClick: () => pasteFromClipboard() },
    '-',
    { label: 'Insertar fila arriba', icon: 'between-horizontal-start', onClick: () => insertRows(sel.r1, sel.r2 - sel.r1 + 1) },
    { label: 'Insertar fila abajo', icon: 'between-horizontal-end', onClick: () => insertRows(sel.r2 + 1, sel.r2 - sel.r1 + 1) },
    { label: 'Insertar columna a la izquierda', icon: 'between-vertical-start', onClick: () => insertCols(sel.c1, sel.c2 - sel.c1 + 1) },
    { label: 'Insertar columna a la derecha', icon: 'between-vertical-end', onClick: () => insertCols(sel.c2 + 1, sel.c2 - sel.c1 + 1) },
    { label: 'Eliminar filas', icon: 'rows-3', danger: true, onClick: () => deleteRows(sel.r1, sel.r2) },
    { label: 'Eliminar columnas', icon: 'columns-3', danger: true, onClick: () => deleteCols(sel.c1, sel.c2) },
    '-',
    { label: 'Borrar contenido', icon: 'eraser', kbd: 'Supr', onClick: () => clearSel('content') },
    { label: 'Borrar formato', icon: 'paintbrush', onClick: () => clearSel('format') },
    { label: 'Insertar gráfico', icon: 'chart-column', onClick: () => insertChart('bar') },
  ]);
});

/* ============================================================ Teclado */
wrap.addEventListener('keydown', (e) => {
  if (editing || e.target !== wrap) return;
  const mod = e.ctrlKey || e.metaKey;
  const { r, c } = act;
  const arrows = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (arrows[e.key]) {
    e.preventDefault();
    const [dr, dc] = arrows[e.key];
    let base = e.shiftKey ? { r: dragTip().r, c: dragTip().c } : { r, c };
    if (mod) base = jump(base, dr, dc);
    else base = { r: base.r + dr, c: base.c + dc };
    if (e.shiftKey) moveTo(base.r, base.c, true); else moveTo(base.r, base.c);
    return;
  }
  if (e.key === 'Enter') { e.preventDefault(); moveTo(r + (e.shiftKey ? -1 : 1), c); return; }
  if (e.key === 'Tab') { e.preventDefault(); moveTo(r, c + (e.shiftKey ? -1 : 1)); return; }
  if (e.key === 'F2') { e.preventDefault(); startEdit(null, 'edit'); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); clearSel('content'); return; }
  if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); moveTo(r + (e.key === 'PageDown' ? 20 : -20), c); return; }
  if (e.key === 'Home') { e.preventDefault(); moveTo(mod ? 0 : r, 0); return; }
  if (mod) {
    const k = e.key.toLowerCase();
    const map = { b: () => applyStyle(null, 'b'), i: () => applyStyle(null, 'i'), u: () => applyStyle(null, 'u'), a: () => selectRange({ r1: 0, c1: 0, r2: sheet().rows - 1, c2: sheet().cols - 1 }, act), d: () => fillDirection('down'), r: () => fillDirection('right') };
    if (map[k]) { e.preventDefault(); map[k](); }
    return;
  }
  if (e.key.length === 1 && !e.altKey) { e.preventDefault(); startEdit(e.key, 'enter'); }
});
function dragTip() {
  // extremo móvil de la selección (el opuesto al ancla)
  return { r: sel.r1 === anchor.r ? sel.r2 : sel.r1, c: sel.c1 === anchor.c ? sel.c2 : sel.c1 };
}
function jump(p, dr, dc) {
  const has = (r, c) => val(r, c) !== '';
  let { r, c } = p;
  const s = sheet();
  const inb = (rr, cc) => rr >= 0 && cc >= 0 && rr < s.rows && cc < s.cols;
  if (!inb(r + dr, c + dc)) return p;
  if (has(r, c) && has(r + dr, c + dc)) { while (inb(r + dr, c + dc) && has(r + dr, c + dc)) { r += dr; c += dc; } return { r, c }; }
  r += dr; c += dc;
  while (inb(r, c) && !has(r, c)) { if (!inb(r + dr, c + dc)) return { r, c }; r += dr; c += dc; }
  return { r, c };
}

/* ============================================================ Portapapeles */
function selToTSV() {
  const rows = [];
  for (let r = sel.r1; r <= sel.r2; r++) { const row = []; for (let c = sel.c1; c <= sel.c2; c++) row.push(display(val(r, c), sheet().cells[key(r, c)]?.s)); rows.push(row.join('\t')); }
  return rows.join('\n');
}
function doCopy(cut, ev) {
  const s = sheet();
  const cells = [];
  for (let r = sel.r1; r <= sel.r2; r++) { const row = []; for (let c = sel.c1; c <= sel.c2; c++) row.push(s.cells[key(r, c)] ? JSON.parse(JSON.stringify(s.cells[key(r, c)])) : null); cells.push(row); }
  const text = selToTSV();
  clip = { cells, src: { ...sel }, cut, text, sheet: wb.active };
  if (ev) ev.clipboardData.setData('text/plain', text);
  else navigator.clipboard?.writeText(text).catch(() => {});
  place(ants, rectOf(sel));
  toast(cut ? 'Cortado: pega con Ctrl+V' : 'Copiado al portapapeles', 'info', cut ? 'scissors' : 'copy');
}
function pasteText(text) {
  pushUndo();
  const s = sheet();
  if (clip && text.replace(/\r/g, '') === clip.text) {
    const ph = clip.cells.length; const pw = clip.cells[0].length;
    clip.cells.forEach((row, i) => row.forEach((cell, j) => {
      const r = act.r + i; const c = act.c + j;
      growIfNeeded(r, c);
      if (!cell) { delete s.cells[key(r, c)]; return; }
      const nc = JSON.parse(JSON.stringify(cell));
      if (typeof nc.v === 'string' && nc.v[0] === '=' && !clip.cut) nc.v = shiftFormula(nc.v, r - (clip.src.r1 + i), c - (clip.src.c1 + j));
      s.cells[key(r, c)] = nc;
    }));
    if (clip.cut) {
      const src = wb.sheets[clip.sheet];
      clip.cells.forEach((row, i) => row.forEach((_c, j) => {
        const r = clip.src.r1 + i; const c = clip.src.c1 + j;
        if (clip.sheet !== wb.active || r < act.r || r >= act.r + clip.cells.length || c < act.c || c >= act.c + row.length) delete src.cells[key(r, c)];
      }));
      clip = null;
    }
    selectRange({ r1: act.r, c1: act.c, r2: act.r + ph - 1, c2: act.c + pw - 1 }, act);
  } else {
    const rows = parseDelimited(text, text.includes('\t') ? '\t' : null);
    rows.forEach((row, i) => row.forEach((v, j) => { growIfNeeded(act.r + i, act.c + j); setRaw(act.r + i, act.c + j, v); }));
    selectRange({ r1: act.r, c1: act.c, r2: act.r + rows.length - 1, c2: act.c + Math.max(...rows.map((x) => x.length)) - 1 }, act);
  }
  ants.style.display = 'none';
  commitChange();
}
async function pasteFromClipboard() {
  try { pasteText(await navigator.clipboard.readText()); } catch { toast(`Usa ${modKey()}+V para pegar`, 'info'); }
}
document.addEventListener('copy', (e) => { if (document.activeElement === wrap && !editing) { e.preventDefault(); doCopy(false, e); } });
document.addEventListener('cut', (e) => { if (document.activeElement === wrap && !editing) { e.preventDefault(); doCopy(true, e); } });
document.addEventListener('paste', (e) => { if (document.activeElement === wrap && !editing) { e.preventDefault(); pasteText(e.clipboardData.getData('text/plain')); } });

function parseDelimited(text, delim) {
  text = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  if (!delim) {
    const first = text.split('\n')[0];
    const counts = [[',', (first.match(/,/g) || []).length], [';', (first.match(/;/g) || []).length], ['\t', (first.match(/\t/g) || []).length]];
    counts.sort((a, b) => b[1] - a[1]);
    delim = counts[0][1] ? counts[0][0] : ',';
  }
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; continue; }
    if (ch === '"' && cur === '') { q = true; continue; }
    if (ch === delim) { row.push(cur); cur = ''; continue; }
    if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; continue; }
    cur += ch;
  }
  row.push(cur); rows.push(row);
  return rows;
}

/* ============================================================ Gráficos */
const CHART_COLORS = ['#10b981', '#6366f1', '#f59e0b', '#ef4444', '#06b6d4', '#a855f7', '#ec4899', '#84cc16'];
function chartData(ch) {
  const g = parseRange(ch.range);
  if (!g) return { labels: [], datasets: [] };
  const isNum = (v) => typeof v === 'number';
  if (ch.valueRange) {
    const vg = parseRange(ch.valueRange);
    const header = !isNum(val(g.r1, g.c1)) && !isNum(val(vg.r1, vg.c1));
    const start = header ? 1 : 0;
    const labels = []; const data = [];
    for (let i = start; i <= g.r2 - g.r1; i++) { labels.push(display(val(g.r1 + i, g.c1))); data.push(+val(vg.r1 + i, vg.c1) || 0); }
    return { labels, datasets: [{ label: header ? display(val(vg.r1, vg.c1)) : _t('Serie 1'), data }] };
  }
  const firstColLabels = Array.from({ length: g.r2 - g.r1 + 1 }, (_, i) => val(g.r1 + i, g.c1)).some((v) => v !== '' && !isNum(v)) && g.c2 > g.c1;
  const header = Array.from({ length: g.c2 - g.c1 + 1 }, (_, j) => val(g.r1, g.c1 + j)).slice(firstColLabels ? 1 : 0).some((v) => v !== '' && !isNum(v));
  const r0 = header ? g.r1 + 1 : g.r1;
  const c0 = firstColLabels ? g.c1 + 1 : g.c1;
  const labels = Array.from({ length: g.r2 - r0 + 1 }, (_, i) => (firstColLabels ? display(val(r0 + i, g.c1)) : String(i + 1)));
  const datasets = [];
  for (let c = c0; c <= g.c2; c++) {
    datasets.push({ label: header ? display(val(g.r1, c)) : _t('Serie {0}', c - c0 + 1), data: Array.from({ length: g.r2 - r0 + 1 }, (_, i) => { const v = val(r0 + i, c); return typeof v === 'number' ? v : v instanceof Date ? dateToSerial(v) : 0; }) });
  }
  return { labels, datasets };
}
function styleDatasets(type, data) {
  const pie = type === 'pie' || type === 'doughnut' || type === 'polarArea';
  data.datasets.forEach((d, i) => {
    const col = CHART_COLORS[i % CHART_COLORS.length];
    if (pie) { d.backgroundColor = data.labels.map((_, j) => CHART_COLORS[j % CHART_COLORS.length]); d.borderColor = getComputedStyle(document.body).backgroundColor; d.borderWidth = 2; }
    else { d.backgroundColor = type === 'line' ? col + '33' : col; d.borderColor = col; d.borderWidth = type === 'line' ? 2.5 : 0; d.borderRadius = type === 'bar' ? 6 : 0; d.tension = 0.35; d.fill = type === 'line' && data.datasets.length === 1; d.pointRadius = 3; }
  });
  return data;
}
function chartOptions(ch) {
  const dark = document.documentElement.dataset.theme === 'dark';
  const tc = dark ? '#b4b8d4' : '#4a4f68'; const gc = dark ? '#2a2e48' : '#eceef5';
  const pie = ['pie', 'doughnut', 'polarArea'].includes(ch.type);
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 400 },
    indexAxis: ch.horizontal ? 'y' : 'x',
    plugins: { legend: { position: pie ? 'right' : 'bottom', labels: { color: tc, boxWidth: 12, usePointStyle: true, font: { family: 'Inter Variable' } } }, tooltip: { cornerRadius: 8 } },
    scales: pie ? {} : { x: { ticks: { color: tc }, grid: { color: gc } }, y: { ticks: { color: tc }, grid: { color: gc }, beginAtZero: true } },
  };
}
function renderCharts(full) {
  const list = sheet().charts || [];
  if (full) { for (const [, c] of charts) c.chart.destroy(); charts.clear(); chartLayer.replaceChildren(); }
  for (const ch of list) {
    let entry = charts.get(ch.id);
    if (!entry) entry = buildChartCard(ch);
    const data = styleDatasets(ch.type, chartData(ch));
    entry.chart.data = data;
    entry.chart.options = chartOptions(ch);
    entry.chart.update('none');
  }
  for (const [id, entry] of charts) if (!list.find((c) => c.id === id)) { entry.chart.destroy(); entry.el.remove(); charts.delete(id); }
}
function buildChartCard(ch) {
  const canvas = h('canvas');
  const title = h('span', { class: 't' }, ch.title || 'Gráfico');
  const card = h('div', { class: 'chart-card', style: { left: ch.x + 'px', top: ch.y + 'px', width: ch.w + 'px', height: ch.h + 'px' } },
    h('div', { class: 'chart-head' }, icon('chart-column', 15), title,
      h('button', { class: 'icon-btn', title: 'Tipo de gráfico', onclick: (e) => menuPopover(e.currentTarget, CHART_TYPES.map(([t, l, ic]) => ({ label: l, icon: ic, onClick: () => { pushUndo(); ch.type = t === 'barh' ? 'bar' : t; ch.horizontal = t === 'barh'; const en = charts.get(ch.id); en.chart.destroy(); en.el.remove(); charts.delete(ch.id); renderCharts(false); setDirty(true); } }))) }, icon('shapes')),
      h('button', { class: 'icon-btn', title: 'Cambiar título', onclick: async () => { const t = await askText('Título del gráfico', 'Título', ch.title || ''); if (t != null) { pushUndo(); ch.title = t; title.textContent = t; setDirty(true); } } }, icon('pencil')),
      h('button', { class: 'icon-btn', title: 'Eliminar gráfico', onclick: () => { pushUndo(); sheet().charts = sheet().charts.filter((x) => x !== ch); renderCharts(false); setDirty(true); } }, icon('trash-2'))),
    h('div', { class: 'chart-body' }, canvas), h('div', { class: 'chart-resize' }));
  chartLayer.append(card);
  const chart = new Chart(canvas, { type: ch.type, data: { labels: [], datasets: [] }, options: chartOptions(ch) });
  // Mover y redimensionar
  card.addEventListener('mousedown', (e) => {
    chartLayer.querySelectorAll('.chart-card.sel').forEach((x) => x.classList.remove('sel'));
    card.classList.add('sel');
    const head = e.target.closest('.chart-head'); const rs = e.target.classList.contains('chart-resize');
    if ((!head && !rs) || e.target.closest('button')) return;
    e.preventDefault();
    pushUndo();
    const sx = e.clientX; const sy = e.clientY; const o = { ...ch };
    const mm = (ev) => {
      const dx = (ev.clientX - sx) / zoom; const dy = (ev.clientY - sy) / zoom;
      if (rs) { ch.w = Math.max(240, o.w + dx); ch.h = Math.max(170, o.h + dy); } else { ch.x = Math.max(0, o.x + dx); ch.y = Math.max(0, o.y + dy); }
      Object.assign(card.style, { left: ch.x + 'px', top: ch.y + 'px', width: ch.w + 'px', height: ch.h + 'px' });
    };
    const mu = () => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); setDirty(true); };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  });
  const entry = { el: card, chart };
  charts.set(ch.id, entry);
  return entry;
}
function insertChart(type) {
  let g = { ...sel };
  if (g.r1 === g.r2 && g.c1 === g.c2) {
    const u = usedRange();
    if (!u) { toast('Escribe algunos datos y selecciónalos para crear un gráfico.', 'info', 'chart-column'); return; }
    g = u;
  }
  pushUndo();
  const last = tds[0]?.[Math.min(g.c2 + 1, sheet().cols - 1)];
  const ch = { id: 'c' + Date.now().toString(36), type: type === 'barh' ? 'bar' : type, horizontal: type === 'barh', range: rangeStr(g), title: _t('Gráfico de {0}', rangeStr(g)),
    x: (last?.offsetLeft || 400) + 20, y: Math.max(10, wrap.scrollTop / zoom + 20), w: 460, h: 300 };
  (sheet().charts ||= []).push(ch);
  renderCharts(false);
  setDirty(true);
  toast('Gráfico insertado: arrástralo por la cabecera para moverlo', 'ok', 'chart-column');
}

/* ============================================================ Hojas */
function renderTabs() {
  tabsBar.replaceChildren(
    h('button', { class: 'icon-btn', title: 'Nueva hoja', onclick: () => addSheet() }, icon('plus')),
    ...wb.sheets.map((s, i) => {
      const b = h('button', { class: 'sheet-tab' + (i === wb.active ? ' active' : ''), 'data-i18n-skip': '', onclick: () => switchSheet(i) }, s.name);
      b.addEventListener('dblclick', () => renameSheet(i));
      b.addEventListener('contextmenu', (e) => contextMenu(e, [
        { label: 'Cambiar nombre', icon: 'pencil', onClick: () => renameSheet(i) },
        { label: 'Duplicar', icon: 'copy', onClick: () => { pushUndo(); const c = JSON.parse(JSON.stringify(s)); c.name = s.name + _t(' (copia)'); c.charts.forEach((x) => (x.id += 'd')); wb.sheets.splice(i + 1, 0, c); switchSheet(i + 1); setDirty(true); } },
        { label: 'Mover a la izquierda', icon: 'arrow-left', onClick: () => moveSheet(i, -1) },
        { label: 'Mover a la derecha', icon: 'arrow-right', onClick: () => moveSheet(i, 1) },
        '-',
        { label: 'Eliminar hoja', icon: 'trash-2', danger: true, onClick: () => deleteSheet(i) },
      ]));
      return b;
    }));
}
function switchSheet(i) { if (editing) commitEdit(); wb.active = i; sel = { r1: 0, c1: 0, r2: 0, c2: 0 }; act = { r: 0, c: 0 }; anchor = { r: 0, c: 0 }; ants.style.display = 'none'; renderStructure(); wrap.scrollTo(0, 0); }
function addSheet() {
  pushUndo();
  let n = wb.sheets.length + 1;
  while (wb.sheets.some((s) => s.name === _t('Hoja {0}', n))) n++;
  wb.sheets.push(newSheet(_t('Hoja {0}', n)));
  switchSheet(wb.sheets.length - 1);
  setDirty(true);
}
async function renameSheet(i) {
  const n = await askText('Cambiar nombre de la hoja', 'Nombre', wb.sheets[i].name);
  if (!n || !n.trim()) return;
  if (wb.sheets.some((s, j) => j !== i && s.name.toLowerCase() === n.trim().toLowerCase())) { toast('Ya existe una hoja con ese nombre', 'error'); return; }
  pushUndo();
  const old = wb.sheets[i].name;
  wb.sheets[i].name = n.trim();
  const re = new RegExp(`('${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'|\\b${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})!`, 'gi');
  const rep = /[^\w]/.test(n.trim()) ? `'${n.trim()}'!` : `${n.trim()}!`;
  for (const s of wb.sheets) for (const cell of Object.values(s.cells)) if (typeof cell.v === 'string' && cell.v[0] === '=') cell.v = cell.v.replace(re, rep);
  commitChange(true);
}
function moveSheet(i, d) {
  const j = i + d;
  if (j < 0 || j >= wb.sheets.length) return;
  pushUndo();
  [wb.sheets[i], wb.sheets[j]] = [wb.sheets[j], wb.sheets[i]];
  wb.active = j; renderTabs(); setDirty(true);
}
async function deleteSheet(i) {
  if (wb.sheets.length === 1) { toast('El libro debe tener al menos una hoja', 'error'); return; }
  if (!(await confirmDialog('Eliminar hoja', `¿Eliminar «${wb.sheets[i].name}»? Puedes deshacerlo con Ctrl+Z.`, 'Eliminar', true))) return;
  pushUndo();
  wb.sheets.splice(i, 1);
  switchSheet(Math.max(0, i - 1));
  setDirty(true);
}

/* ============================================================ Diálogos */
async function functionDialog() {
  const q = h('input', { class: 'input', placeholder: 'Buscar función (p. ej. «suma», «buscar», «fecha»)…' });
  const list = h('div', { class: 'fn-list' });
  let pick = null;
  const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const render = () => {
    const t = norm(q.value);
    const items = FUNCTION_LIST.filter((f) => !t || norm(f.es + ' ' + f.en + ' ' + f.desc).includes(t));
    list.replaceChildren(...items.map((f) => {
      const el = h('div', { class: 'fn-item', onclick: () => { list.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel')); el.classList.add('sel'); pick = f; },
        ondblclick: () => { pick = f; el.closest('.modal').querySelector('.btn.primary').click(); } },
      h('b', {}, isEN() ? f.en : f.es), f.es !== f.en ? h('span', { style: { color: 'var(--text-3)' } }, '  ·  ' + (isEN() ? f.es : f.en)) : null, h('div', {}, f.sig + ' — ' + f.desc));
      return el;
    }));
  };
  q.addEventListener('input', render);
  render();
  const ok = await modal({ title: 'Insertar función', icon: 'sigma', wide: true,
    body: h('div', { style: { display: 'grid', gap: '10px' } }, q, list, h('div', { style: { fontSize: '12px' } }, `${FUNCTION_LIST.length} funciones disponibles. Puedes escribirlas en español o en inglés y separar argumentos con «;» o «,».`)),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Insertar', primary: true, onClick: () => (pick ? true : false) }] });
  if (!ok || !pick) return;
  if (editing) {
    const p = editorEl.selectionStart;
    const ins = editorEl.value ? fnName(pick) + '(' : '=' + fnName(pick) + '(';
    editorEl.value = editorEl.value.slice(0, p) + ins + editorEl.value.slice(p);
    editorEl.setSelectionRange(p + ins.length, p + ins.length);
  } else startEdit('=' + fnName(pick) + '(', 'edit');
  editorEl.focus(); fbar.value = editorEl.value; highlightRefs();
}
async function findDialog() {
  const q = h('input', { class: 'input', placeholder: 'Texto o número a buscar' });
  const rep = h('input', { class: 'input', placeholder: 'Reemplazar por (opcional)' });
  const info = h('div', { style: { fontSize: '12px' } });
  let lastPos = { r: act.r, c: act.c };
  const findNext = () => {
    const t = q.value.toLowerCase(); if (!t) return false;
    const s = sheet();
    const keys = Object.keys(s.cells).map((k) => k.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const after = keys.filter(([r, c]) => r > lastPos.r || (r === lastPos.r && c > lastPos.c));
    const hit = [...after, ...keys].find(([r, c]) => String(display(val(r, c), s.cells[key(r, c)]?.s)).toLowerCase().includes(t) || String(s.cells[key(r, c)].v).toLowerCase().includes(t));
    if (!hit) { info.textContent = 'Sin resultados.'; return false; }
    lastPos = { r: hit[0], c: hit[1] };
    moveTo(hit[0], hit[1]);
    info.textContent = `Encontrado en ${addr(hit[0], hit[1])}`;
    return false;
  };
  const replaceAll = () => {
    const t = q.value; if (!t) return false;
    pushUndo();
    let n = 0;
    const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    for (const cell of Object.values(sheet().cells)) if (typeof cell.v === 'string' && cell.v[0] !== '=' && re.test(cell.v)) { cell.v = cell.v.replace(re, rep.value); n++; }
    commitChange();
    info.textContent = _t('{0} celdas modificadas.', n);
    return false;
  };
  await modal({ title: 'Buscar y reemplazar', icon: 'search', body: h('div', { style: { display: 'grid', gap: '10px' } }, q, rep, info),
    actions: [{ label: 'Reemplazar todo', onClick: replaceAll }, { label: 'Buscar siguiente', primary: true, onClick: findNext }] });
}

/* ============================================================ Cinta */
function buildTabs() {
  const tg = (ic, title, k) => ({ icon: ic, title, onClick: () => applyStyle(null, k), active: () => !!curStyle()[k] });
  const al = (ic, title, a) => ({ icon: ic, title, onClick: () => applyStyle({ align: curStyle().align === a ? null : a }), active: () => curStyle().align === a });
  const fmt = (f, label) => ({ label, onClick: () => applyStyle({ fmt: f === 'general' ? null : f, dec: null }) });
  return [
    { id: 'home', label: _tc('Inicio', 'cinta'), groups: [
      { label: 'Portapapeles', items: [{ type: 'lg', icon: 'clipboard-paste', label: 'Pegar', onClick: pasteFromClipboard },
        { type: 'col', items: [{ icon: 'scissors', title: 'Cortar', onClick: () => doCopy(true) }, { icon: 'copy', title: 'Copiar', onClick: () => doCopy(false) }, { icon: 'eraser', title: _tc('Borrar', 'celdas'), menu: () => [
          { label: 'Borrar contenido', icon: 'eraser', onClick: () => clearSel('content') }, { label: 'Borrar formato', icon: 'paintbrush', onClick: () => clearSel('format') }, { label: _tc('Borrar todo', 'celdas'), icon: 'trash-2', onClick: () => clearSel('all') }] }] }] },
      { label: 'Fuente', items: [{ type: 'col', items: [
        { type: 'row', items: [
          { type: 'select', title: 'Fuente', width: 130, options: [['', 'Inter'], ['Georgia, serif', 'Georgia'], ["'Times New Roman', serif", 'Times'], ['Arial, sans-serif', 'Arial'], ["'Courier New', monospace", 'Courier'], ['Verdana, sans-serif', 'Verdana']], value: () => curStyle().ff || '', onChange: (v) => applyStyle({ ff: v || null }) },
          { type: 'select', title: 'Tamaño', width: 58, options: ['10', '11', '12', '13', '14', '16', '18', '20', '24', '28', '32'], value: () => String(curStyle().fs || 13), onChange: (v) => applyStyle({ fs: +v === 13 ? null : +v }) }] },
        { type: 'row', items: [tg('bold', 'Negrita (Ctrl+B)', 'b'), tg('italic', 'Cursiva (Ctrl+I)', 'i'), tg('underline', 'Subrayado (Ctrl+U)', 'u'), tg('strikethrough', 'Tachado', 'st'),
          { icon: 'grid-2x2', title: 'Bordes', menu: () => [{ label: 'Todos los bordes', icon: 'grid-2x2', onClick: () => borders('all') }, { label: 'Borde exterior', icon: 'square', onClick: () => borders('outer') }, { label: 'Borde inferior', icon: 'panel-bottom', onClick: () => borders('bottom') }, { label: 'Borde superior', icon: 'panel-top', onClick: () => borders('top') }, { label: 'Sin bordes', icon: 'square-dashed', onClick: () => borders('none') }] },
          { type: 'color', icon: 'paint-bucket', title: 'Color de relleno', initial: '#fde68a', allowNone: true, onPick: (c) => applyStyle({ bg: c }) },
          { type: 'color', icon: 'baseline', title: 'Color de fuente', initial: '#ef4444', allowNone: true, onPick: (c) => applyStyle({ color: c }) }] }] }] },
      { label: 'Alineación', items: [{ type: 'col', items: [
        { type: 'row', items: [al('align-left', 'Izquierda', 'left'), al('align-center', 'Centro', 'center'), al('align-right', 'Derecha', 'right')] },
        { type: 'row', items: [{ icon: 'wrap-text', title: 'Ajustar texto', onClick: () => applyStyle(null, 'wrap'), active: () => !!curStyle().wrap }, { icon: 'between-horizontal-start', title: 'Insertar fila', onClick: () => insertRows(sel.r1) }, { icon: 'between-vertical-start', title: 'Insertar columna', onClick: () => insertCols(sel.c1) }] }] }] },
      { label: 'Número', items: [{ type: 'col', items: [
        { type: 'select', title: 'Formato de número', width: 150, options: [['general', 'General'], ['number', 'Número'], ['usd', 'Moneda ($)'], ['eur', 'Moneda (€)'], ['percent', 'Porcentaje'], ['date', 'Fecha'], ['sci', 'Científico'], ['text', 'Texto']], value: () => curStyle().fmt || 'general', onChange: (v) => applyStyle({ fmt: v === 'general' ? null : v }) },
        { type: 'row', items: [{ icon: 'dollar-sign', title: 'Moneda', onClick: () => applyStyle({ fmt: 'usd' }) }, { icon: 'euro', title: 'Euro', onClick: () => applyStyle({ fmt: 'eur' }) }, { icon: 'percent', title: 'Porcentaje', onClick: () => applyStyle({ fmt: 'percent' }) },
          { icon: 'decimals-arrow-right', title: 'Aumentar decimales', onClick: () => changeDecimals(1) }, { icon: 'decimals-arrow-left', title: 'Disminuir decimales', onClick: () => changeDecimals(-1) }] }] }] },
      { label: 'Edición', items: [
        { type: 'lg', icon: 'sigma', label: 'Autosuma', onClick: autoSum },
        { type: 'col', items: [{ icon: 'arrow-down-a-z', label: 'Ordenar A-Z', onClick: () => sortSel(false) }, { icon: 'arrow-down-z-a', label: 'Ordenar Z-A', onClick: () => sortSel(true) }, { icon: 'search', label: 'Buscar', onClick: findDialog }] }] },
    ] },
    { id: 'insert', label: 'Insertar', groups: [
      { label: 'Gráficos', items: CHART_TYPES.slice(0, 5).map(([t, l, ic]) => ({ type: 'lg', icon: ic, label: l, onClick: () => insertChart(t) })) },
      { label: 'Funciones', items: [{ type: 'lg', icon: 'sigma', label: 'Función', onClick: functionDialog }, { type: 'lg', icon: 'calendar', label: 'Fecha de hoy', onClick: () => { pushUndo(); const d = new Date(); setRaw(act.r, act.c, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`); commitChange(); } }] },
      { label: 'Celdas', items: [{ type: 'col', items: [
        { icon: 'between-horizontal-start', label: 'Fila arriba', onClick: () => insertRows(sel.r1, sel.r2 - sel.r1 + 1) },
        { icon: 'between-vertical-start', label: 'Columna a la izquierda', onClick: () => insertCols(sel.c1, sel.c2 - sel.c1 + 1) },
        { icon: 'sheet', label: 'Nueva hoja', onClick: addSheet }] }] },
    ] },
    { id: 'data', label: 'Datos', groups: [
      { label: 'Ordenar', items: [{ type: 'lg', icon: 'arrow-down-a-z', label: 'A → Z', onClick: () => sortSel(false) }, { type: 'lg', icon: 'arrow-down-z-a', label: 'Z → A', onClick: () => sortSel(true) }] },
      { label: 'Herramientas', items: [{ type: 'lg', icon: 'copy-minus', label: 'Quitar duplicados', onClick: removeDuplicates },
        { type: 'lg', icon: 'arrow-down-to-line', label: 'Rellenar abajo', title: 'Rellenar hacia abajo (Ctrl+D)', onClick: () => fillDirection('down') }] },
      { label: 'Formato condicional', items: [
        { type: 'lg', icon: 'palette', label: 'Escala de color', onClick: () => addCF('scale') },
        { type: 'lg', icon: 'chart-bar-big', label: 'Barras de datos', onClick: () => addCF('bars') },
        { type: 'lg', icon: 'highlighter', label: 'Resaltar', onClick: (_e, b) => menuPopover(b, [{ label: 'Mayor que…', icon: 'chevron-right', onClick: () => addCF('gt') }, { label: 'Menor que…', icon: 'chevron-left', onClick: () => addCF('lt') }, '-', { label: 'Quitar reglas de la selección', icon: 'trash-2', onClick: clearCF }]) }] },
      { label: 'Importar', items: [{ type: 'lg', icon: 'file-input', label: 'Abrir CSV / XLSX', onClick: openDialog }] },
    ] },
    { id: 'view', label: 'Vista', groups: [
      { label: 'Mostrar', items: [
        { type: 'lg', icon: 'grid-3x3', label: 'Cuadrícula', active: () => sheet().grid !== false, onClick: () => { sheet().grid = sheet().grid === false; renderStructure(); } },
        { type: 'lg', icon: 'panel-top', label: 'Inmovilizar fila', active: () => !!sheet().freezeRow, onClick: () => { sheet().freezeRow = !sheet().freezeRow; renderStructure(); setDirty(true); } },
        { type: 'lg', icon: 'panel-left', label: 'Inmovilizar columna', active: () => !!sheet().freezeCol, onClick: () => { sheet().freezeCol = !sheet().freezeCol; renderStructure(); setDirty(true); } }] },
      { label: 'Zoom', items: [{ type: 'lg', icon: 'zoom-in', label: 'Acercar', onClick: () => setZoom(zoom + 0.1) }, { type: 'lg', icon: 'zoom-out', label: 'Alejar', onClick: () => setZoom(zoom - 0.1) }, { type: 'lg', icon: 'scan', label: '100 %', onClick: () => setZoom(1) }] },
      { label: 'Apariencia', items: [{ type: 'lg', icon: 'sun-moon', label: 'Tema', onClick: async () => { await cycleTheme(); renderCharts(true); } }] },
    ] },
  ];
}
function autoSum() {
  // Suma la columna de números que hay encima de la celda activa
  let r = act.r - 1; const c = act.c;
  while (r >= 0 && typeof val(r, c) !== 'number') r--;
  const end = r;
  while (r >= 0 && typeof val(r, c) === 'number') r--;
  if (end < 0) { startEdit(isEN() ? '=SUM()' : '=SUMA()', 'edit'); editorEl.setSelectionRange(isEN() ? 5 : 6, isEN() ? 5 : 6); return; }
  pushUndo();
  setRaw(act.r, act.c, `=${isEN() ? 'SUM' : 'SUMA'}(${addr(r + 1, c)}:${addr(end, c)})`);
  commitChange();
}

/* ============================================================ Archivos */
const FILTERS = { asx: { name: 'Libro de AstroSheets', extensions: ['asx'] }, xlsx: { name: 'Libro de Excel', extensions: ['xlsx'] }, csv: { name: 'CSV (valores separados por comas)', extensions: ['csv'] } };
const OPEN_FILTERS = [{ name: 'Hojas de cálculo', extensions: ['asx', 'xlsx', 'csv', 'tsv', 'txt'] }, ...Object.values(FILTERS)];
function loadWorkbook(w, name, filePath, format) {
  if (editing) endEdit();
  wb = w; wb.active = Math.min(wb.active || 0, wb.sheets.length - 1);
  for (const s of wb.sheets) { s.charts ||= []; s.cf ||= []; s.colW ||= {}; s.rowH ||= {}; s.rows = Math.max(s.rows || 100, (usedRange(s)?.r2 || 0) + 20); s.cols = Math.max(s.cols || 26, (usedRange(s)?.c2 || 0) + 3); }
  meta.name = name || _t('Sin título'); meta.path = filePath || null; meta.format = format || 'asx';
  tb.setName(meta.name);
  undoStack = []; redoStack = []; clip = null; ants.style.display = 'none';
  sel = { r1: 0, c1: 0, r2: 0, c2: 0 }; act = { r: 0, c: 0 }; anchor = { r: 0, c: 0 };
  recalc(); renderStructure(); setDirty(false);
  wrap.scrollTo(0, 0); wrap.focus();
}
function fromARGB(c) { return c?.argb && c.argb.length >= 6 ? '#' + c.argb.slice(-6) : null; }
function toARGB(hex) { return hex ? 'FF' + hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6) : undefined; }
async function readXlsx(data) {
  const x = new ExcelJS.Workbook();
  await x.xlsx.load(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  const sheets = [];
  x.eachSheet((ws) => {
    const s = newSheet(ws.name);
    ws.columns?.forEach((col, i) => { if (col.width) s.colW[i] = Math.round(col.width * 7.2 + 5); });
    ws.eachRow({ includeEmpty: false }, (row, rn) => {
      if (row.height) s.rowH[rn - 1] = Math.round(row.height * 1.33);
      row.eachCell({ includeEmpty: false }, (cell, cn) => {
        let v = '';
        const cv = cell.value;
        if (cell.type === ExcelJS.ValueType.Formula || (cv && typeof cv === 'object' && ('formula' in cv || 'sharedFormula' in cv))) v = '=' + (cell.formula || cv.formula || '');
        else if (cv instanceof Date) v = `${cv.getUTCFullYear()}-${String(cv.getUTCMonth() + 1).padStart(2, '0')}-${String(cv.getUTCDate()).padStart(2, '0')}`;
        else if (cv && typeof cv === 'object') v = cv.richText ? cv.richText.map((t) => t.text).join('') : cv.text ?? (cv.error || '');
        else v = cv == null ? '' : String(cv);
        const st = {};
        if (cell.font?.bold) st.b = true; if (cell.font?.italic) st.i = true; if (cell.font?.underline) st.u = true; if (cell.font?.strike) st.st = true;
        const fc = fromARGB(cell.font?.color); if (fc && fc !== '#000000') st.color = fc;
        if (cell.font?.size && cell.font.size !== 11) st.fs = Math.round(cell.font.size * 1.2);
        if (cell.fill?.type === 'pattern' && cell.fill.pattern === 'solid') { const bg = fromARGB(cell.fill.fgColor); if (bg) st.bg = bg; }
        if (['left', 'center', 'right'].includes(cell.alignment?.horizontal)) st.align = cell.alignment.horizontal;
        if (cell.alignment?.wrapText) st.wrap = true;
        const nf = cell.numFmt || '';
        if (nf.includes('%')) st.fmt = 'percent'; else if (nf.includes('€')) st.fmt = 'eur'; else if (nf.includes('$')) st.fmt = 'usd';
        else if (/[dy]/i.test(nf) && /m/i.test(nf)) st.fmt = 'date'; else if (/0[.,]0/.test(nf) || nf.includes('#,##0')) st.fmt = 'number';
        const dm = /0[.,](0+)/.exec(nf); if (dm && st.fmt) st.dec = dm[1].length;
        if (cell.border?.top) st.bt = 1; if (cell.border?.bottom) st.bb = 1; if (cell.border?.left) st.bl = 1; if (cell.border?.right) st.br = 1;
        s.cells[key(rn - 1, cn - 1)] = Object.keys(st).length ? { v, s: st } : { v };
      });
    });
    sheets.push(s);
  });
  return { sheets: sheets.length ? sheets : [newSheet()], active: 0 };
}
async function writeXlsx() {
  const x = new ExcelJS.Workbook();
  x.creator = 'AstroSheets'; x.created = new Date();
  wb.sheets.forEach((s, si) => {
    const ws = x.addWorksheet(s.name.slice(0, 31));
    for (const [c, w] of Object.entries(s.colW)) ws.getColumn(+c + 1).width = Math.max(4, (w - 5) / 7.2);
    for (const [k, cell] of Object.entries(s.cells)) {
      const [r, c] = k.split(',').map(Number);
      const wc = ws.getCell(r + 1, c + 1);
      const v = getVal(si, r, c);
      const res = v instanceof FErr ? { error: v.code } : v;
      if (typeof cell.v === 'string' && cell.v[0] === '=') wc.value = { formula: toExcelFormula(cell.v), result: res };
      else wc.value = v === '' ? null : v instanceof FErr ? cell.v : v;
      const st = cell.s || {};
      const font = {};
      if (st.b) font.bold = true; if (st.i) font.italic = true; if (st.u) font.underline = true; if (st.st) font.strike = true;
      if (st.color) font.color = { argb: toARGB(st.color) }; if (st.fs) font.size = Math.round(st.fs / 1.2);
      if (Object.keys(font).length) wc.font = font;
      if (st.bg) wc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: toARGB(st.bg) } };
      if (st.align || st.wrap) wc.alignment = { horizontal: st.align, wrapText: !!st.wrap };
      const d = st.dec ?? 2; const dz = d ? '.' + '0'.repeat(d) : '';
      const nf = { number: '#,##0' + dz, usd: '"$"#,##0' + dz, eur: '#,##0' + dz + ' "€"', percent: '0' + (st.dec ? '.' + '0'.repeat(st.dec) : '') + '%', date: 'dd/mm/yyyy', sci: '0.00E+00', text: '@' }[st.fmt];
      if (nf) wc.numFmt = nf;
      const bd = {}; const line = { style: 'medium' };
      if (st.bt) bd.top = line; if (st.bb) bd.bottom = line; if (st.bl) bd.left = line; if (st.br) bd.right = line;
      if (Object.keys(bd).length) wc.border = bd;
    }
    if (s.freezeRow || s.freezeCol) ws.views = [{ state: 'frozen', xSplit: s.freezeCol ? 1 : 0, ySplit: s.freezeRow ? 1 : 0 }];
  });
  return new Uint8Array(await x.xlsx.writeBuffer());
}
function toCSV() {
  const s = sheet(); const u = usedRange(s);
  if (!u) return '';
  const rows = [];
  for (let r = 0; r <= u.r2; r++) {
    const row = [];
    for (let c = 0; c <= u.c2; c++) {
      const v = val(r, c);
      let t = typeof v === 'number' ? String(+v.toPrecision(15)) : display(v, s.cells[key(r, c)]?.s);
      if (/[",\n;]/.test(t)) t = '"' + t.replace(/"/g, '""') + '"';
      row.push(t);
    }
    rows.push(row.join(','));
  }
  return rows.join('\r\n');
}
async function openFile(f) {
  if (!f) return;
  const ext = extOf(f.name);
  try {
    if (ext === 'asx') {
      const j = JSON.parse(decodeText(f.data));
      if (j.format !== 'astro-sheets') throw new Error('No es un libro de AstroSheets');
      loadWorkbook({ sheets: j.sheets, active: j.active || 0 }, fileBase(f.name), f.path, 'asx');
    } else if (ext === 'xlsx') {
      loadWorkbook(await readXlsx(f.data), fileBase(f.name), f.path, 'xlsx');
    } else if (['csv', 'tsv', 'txt'].includes(ext)) {
      const s = newSheet(fileBase(f.name).slice(0, 30));
      const rows = parseDelimited(decodeText(f.data).replace(/^﻿/, ''), ext === 'tsv' ? '\t' : null);
      rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells[key(r, c)] = { v }; }));
      loadWorkbook({ sheets: [s], active: 0 }, fileBase(f.name), ext === 'csv' ? f.path : null, 'csv');
    } else throw new Error('Formato no compatible: .' + ext);
    toast(`Abierto «${f.name}»`, 'ok', 'folder-open');
  } catch (e) { toast('No se pudo abrir el archivo: ' + e.message, 'error'); }
}
async function confirmDiscard() {
  if (!dirty) return true;
  return confirmDialog('Cambios sin guardar', `«${meta.name}» tiene cambios sin guardar. ¿Quieres descartarlos?`, 'Descartar cambios', true);
}
async function openDialog() { if (!(await confirmDiscard())) return; openFile(await astro.file.open({ filters: OPEN_FILTERS })); }
async function openPath(p) { backstage.close(); if (!(await confirmDiscard())) return; try { openFile(await astro.file.read(p)); } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); } }
async function serialize(fmt) {
  if (editing) commitEdit();
  if (fmt === 'asx') return JSON.stringify({ format: 'astro-sheets', version: 1, name: meta.name, active: wb.active, sheets: wb.sheets, savedAt: new Date().toISOString() });
  if (fmt === 'xlsx') return writeXlsx();
  if (fmt === 'csv') return '﻿' + toCSV();
  throw new Error('Formato desconocido');
}
async function saveAs(fmt = 'asx', { exportOnly = false, path = null } = {}) {
  try {
    const data = await serialize(fmt);
    const r = await astro.file.save({ path, defaultName: `${meta.name}.${fmt}`, filters: [FILTERS[fmt]], data, recent: !exportOnly });
    if (!r) return;
    if (!exportOnly && fmt !== 'csv') { meta.path = r.path; meta.format = fmt; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false); astro.store.set('sheets-recovery', null); }
    if (fmt === 'csv' && wb.sheets.length > 1) toast('CSV guarda solo la hoja activa', 'info');
    toast(exportOnly ? `Exportado como ${FILTERS[fmt].name}` : `Guardado «${r.name}»`, 'ok', 'save');
  } catch (e) { toast('Error al guardar: ' + e.message, 'error'); }
}
function save() { if (meta.path && (meta.format === 'asx' || meta.format === 'xlsx')) return saveAs(meta.format, { path: meta.path }); return saveAs('asx'); }
function buildPrint() {
  const s = sheet(); const u = usedRange(s);
  printBox.replaceChildren(h('h2', {}, meta.name + ' — ' + s.name));
  if (!u) return;
  const t = h('table');
  for (let r = 0; r <= u.r2; r++) {
    const tr = h('tr');
    for (let c = 0; c <= u.c2; c++) { const td = h('td', {}, tds[r][c].textContent); td.style.cssText = tds[r][c].style.cssText; tr.append(td); }
    t.append(tr);
  }
  const imgs = [...charts.values()].map((e) => h('img', { src: e.chart.toBase64Image() }));
  printBox.append(t, h('div', { class: 'charts' }, imgs));
}
async function exportPDF() {
  backstage.close(); buildPrint();
  try { const out = await astro.exportPDF({ defaultName: meta.name, landscape: true }); if (out) toast('PDF exportado correctamente', 'ok', 'file-text'); } catch (e) { toast('Error al exportar PDF: ' + e.message, 'error'); }
}
function setDirty(d) { dirty = d; tb.setDirty(d); astro.setDirty(d); document.title = `${d ? '● ' : ''}${meta.name} — AstroSheets`; }
async function newFromTemplate(t) {
  if (!(await confirmDiscard())) return;
  backstage.close();
  loadWorkbook(t.build(), t.id === 'blank' ? _t('Sin título') : _t(t.name));
}

/* ============================================================ Backstage */
function templateThumb(t) {
  const w = t.build(); const s = w.sheets[0];
  // Se calculan las fórmulas de la plantilla para mostrar los resultados reales en la miniatura
  const savedWb = wb; wb = w; recalc();
  const shown = {};
  for (const k of Object.keys(s.cells)) { const [r, c] = k.split(',').map(Number); if (r < 12 && c < 5) shown[k] = display(getVal(0, r, c), s.cells[k].s); }
  wb = savedWb; recalc();
  const tbl = h('table', { class: 'mini-grid', 'data-i18n-skip': '' }); // la plantilla ya viene traducida
  for (let r = 0; r < 12; r++) {
    const tr = h('tr');
    for (let c = 0; c < 5; c++) {
      const cell = s.cells[key(r, c)];
      const td = h('td', {}, cell ? shown[key(r, c)] ?? '' : '');
      if (cell?.s) { td.style.fontWeight = cell.s.b ? '700' : ''; td.style.background = cell.s.bg || ''; td.style.color = cell.s.color || ''; }
      tr.append(td);
    }
    tbl.append(tr);
  }
  return tbl;
}
function backstageSections() {
  return [
    { id: 'new', label: 'Nuevo', icon: 'file-plus', render: (main) => main.append(h('h1', {}, 'Nuevo libro'), h('div', { class: 'sub' }, 'Plantillas listas con fórmulas, formato y gráficos.'),
      h('div', { class: 'tpl-grid' }, SHEET_TEMPLATES.map((t) => h('div', { class: 'tpl', onclick: () => newFromTemplate(t) }, h('div', { class: 'thumb sheet-thumb' }, templateThumb(t)), h('div', { class: 'name' }, t.name), h('div', { class: 'desc' }, t.desc))))) },
    { id: 'open', label: 'Abrir', icon: 'folder-open', action: openDialog },
    { id: 'recent', label: 'Recientes', icon: 'clock', render: recentSection('sheets', openPath) },
    { id: 'save', label: 'Guardar', icon: 'save', action: save },
    { id: 'saveas', label: 'Guardar como', icon: 'save-all', render: (main) => main.append(h('h1', {}, 'Guardar como'), h('div', { class: 'sub' }, 'Elige el formato del archivo.'), h('div', { class: 'export-grid' },
      exportCard({ icon: 'sheet', title: 'Libro AstroSheets (.asx)', desc: 'Conserva hojas, gráficos y formato condicional.', onClick: () => { backstage.close(); saveAs('asx'); } }),
      exportCard({ icon: 'file-spreadsheet', title: 'Excel (.xlsx)', desc: 'Compatible con Excel, LibreOffice y Google Sheets.', color: 'linear-gradient(135deg,#107c41,#21a366)', onClick: () => { backstage.close(); saveAs('xlsx'); } }))) },
    { id: 'export', label: 'Exportar', icon: 'share', render: (main) => main.append(h('h1', {}, 'Exportar'), h('div', { class: 'sub' }, 'Crea una copia en otro formato.'), h('div', { class: 'export-grid' },
      exportCard({ icon: 'file-text', title: 'PDF', desc: 'Hoja activa con sus gráficos.', color: 'linear-gradient(135deg,#ef4444,#b91c1c)', onClick: exportPDF }),
      exportCard({ icon: 'file-spreadsheet', title: 'Excel (.xlsx)', desc: 'Todas las hojas con fórmulas y estilos.', color: 'linear-gradient(135deg,#107c41,#21a366)', onClick: () => { backstage.close(); saveAs('xlsx', { exportOnly: true }); } }),
      exportCard({ icon: 'file-text', title: 'CSV', desc: 'Valores de la hoja activa.', color: 'linear-gradient(135deg,#334155,#64748b)', onClick: () => { backstage.close(); saveAs('csv', { exportOnly: true }); } }))) },
    { id: 'print', label: 'Imprimir', icon: 'printer', action: () => { buildPrint(); setTimeout(() => window.print(), 50); } },
    '-',
    { id: 'about', label: 'Acerca de', icon: 'info', action: () => aboutDialog('sheets') },
  ];
}

/* ============================================================ Atajos y paleta */
function openPalette() {
  commandPalette([
    { label: 'Nuevo libro', icon: 'file-plus', kbd: 'Ctrl+N', run: () => backstage.open('new') },
    { label: 'Abrir…', icon: 'folder-open', kbd: 'Ctrl+O', run: openDialog },
    { label: 'Guardar', icon: 'save', kbd: 'Ctrl+S', run: save },
    { label: 'Exportar a Excel (.xlsx)', icon: 'file-spreadsheet', run: () => saveAs('xlsx', { exportOnly: true }) },
    { label: 'Exportar a CSV', icon: 'file-text', run: () => saveAs('csv', { exportOnly: true }) },
    { label: 'Exportar a PDF', icon: 'file-text', run: exportPDF },
    { label: 'Insertar función', icon: 'sigma', run: functionDialog },
    { label: 'Autosuma', icon: 'sigma', run: autoSum },
    ...CHART_TYPES.map(([t, l, ic]) => ({ label: 'Insertar gráfico: ' + l, icon: ic, run: () => insertChart(t) })),
    { label: 'Ordenar A → Z', icon: 'arrow-down-a-z', run: () => sortSel(false) },
    { label: 'Ordenar Z → A', icon: 'arrow-down-z-a', run: () => sortSel(true) },
    { label: 'Quitar duplicados', icon: 'copy-minus', run: removeDuplicates },
    { label: 'Escala de color', icon: 'palette', run: () => addCF('scale') },
    { label: 'Barras de datos', icon: 'chart-bar-big', run: () => addCF('bars') },
    { label: 'Nueva hoja', icon: 'sheet', run: addSheet },
    { label: 'Buscar y reemplazar', icon: 'search', kbd: 'Ctrl+F', run: findDialog },
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: async () => { await cycleTheme(); renderCharts(true); } },
    { label: 'Acerca de AstroSheets', icon: 'info', run: () => aboutDialog('sheets') },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const k = e.key.toLowerCase();
  if (editing && !['s'].includes(k)) return;
  const act2 = { s: () => save(), o: openDialog, n: () => backstage.open('new'), p: () => (e.shiftKey ? openPalette() : (buildPrint(), window.print())), f: findDialog, h: findDialog,
    z: () => (e.shiftKey ? redo() : undo()), y: redo, '=': () => setZoom(zoom + 0.1), '-': () => setZoom(zoom - 0.1), '0': () => setZoom(1) }[k];
  if (act2 && !(k === 'z' && document.activeElement !== wrap && document.activeElement !== document.body)) { e.preventDefault(); act2(); }
});
wrap.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1)); } }, { passive: false });
window.addEventListener('resize', debounce(() => updateSelection(), 100));

/* ============================================================ Arranque */
enableFileDrop(async (f) => { if (await confirmDiscard()) openFile(f); });
astro.onOpenFile(openPath);
setInterval(() => { if (dirty) astro.store.set('sheets-recovery', { wb, name: meta.name, time: Date.now() }); }, 15000);
loadWorkbook(SHEET_TEMPLATES[0].build(), _t('Sin título'));
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
else {
  const rec = await astro.store.get('sheets-recovery');
  if (rec?.wb) {
    const ok = await modal({ title: 'Recuperar libro', icon: 'life-buoy', body: h('p', { style: { margin: 0 } }, `Encontramos una versión sin guardar de «${rec.name}» del ${new Date(rec.time).toLocaleString(locale())}. ¿Quieres recuperarla?`),
      actions: [{ label: 'Descartar', value: false }, { label: 'Recuperar', primary: true, value: true }] });
    if (ok) { loadWorkbook(rec.wb, rec.name); setDirty(true); } else astro.store.set('sheets-recovery', null);
  } else backstage.open('new');
}
void escapeHTML; void FUNCTIONS;
// Ganchos para las pruebas automáticas (scripts/selftest.cjs).
globalThis.__astroTest = { writeXlsx, readXlsx, toCSV, loadWorkbook, seriesNext };
