import { t as _t, tc as _tc, dec as _dec } from '../../shared/i18n.js';
import './sheets.css';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { Chart, registerables } from 'chart.js';
import {
  h, icon, Titlebar, Ribbon, Backstage, initTheme, cycleTheme, toast, modal, askText, confirmDialog, contextMenu, menuPopover, popover, closePopover, colorPopover,
  commandPalette, aboutDialog, recentSection, exportCard, enableFileDrop, debounce, fileBase, extOf, decodeText, escapeHTML, modKey, locale, translateDeep, translateHTML, isEN, getLang,
  askSaveChanges, startDocApp, recoveryAccess, settingsDialog, settingRow, settingSwitch, getPrefs, setPref, markRecoveryDiscarded
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import {
  parse, evaluate, FErr, ERRORS, colName, addr, parseAddr, parseRange, rangeStr, shiftFormula, transformRefs, toExcelFormula, replaceSrefs,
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
    v = evaluate(ast, { sheet: s, r, c, get: getVal, sheetIndex, sref: srefRange });
    if (v && v.range) v = v.values[0]?.[0] ?? '';
    if (v === undefined) v = 0;
    computing.delete(k);
  } else v = literal(cell.v);
  cache.set(k, v);
  return v;
}
const val = (r, c) => getVal(wb.active, r, c);
function recalc() { cache.clear(); computing.clear(); }

/* ============================================================ Tabla de datos
   Cada hoja puede tener (opcionalmente) una tabla de datos: una fila de cabecera,
   filas de datos y, si se quiere, una fila de totales debajo. Sus columnas se pueden
   usar en fórmulas con la sintaxis de Excel: Ventas[Importe], [@Importe]. Al guardar
   en .xlsx se convierte en elementos nativos de Excel (autofiltro, validación de datos,
   columnas ocultas y nombre definido) para no perder compatibilidad.               */
const HEAD_STYLE = { b: true, bg: '#0f9d76', color: '#ffffff' };
const COL_TYPES = [['', 'Cualquiera'], ['text', 'Texto'], ['number', 'Número'], ['currency', 'Moneda'], ['percent', 'Porcentaje'], ['date', 'Fecha'], ['list', 'Lista de opciones']];
const TOTALS = [['', 'Ninguno'], ['sum', 'Suma'], ['avg', 'Promedio'], ['count', 'Recuento'], ['min', 'Mínimo'], ['max', 'Máximo']];
const TOTAL_FN = { sum: ['SUMA', 'SUM'], avg: ['PROMEDIO', 'AVERAGE'], count: ['CONTARA', 'COUNTA'], min: ['MIN', 'MIN'], max: ['MAX', 'MAX'] };
const fmtForType = (t) => ({ number: 'number', currency: isEN() ? 'usd' : 'eur', percent: 'percent', date: 'date' })[t] || null;
// Formato para una columna: si ya es moneda en € o $, se respeta la que tenga
function colFmt(t, c, type, s = sheet()) {
  const cur = s.cells[key(t.r1 + 1, c)]?.s?.fmt;
  if (type === 'currency' && (cur === 'eur' || cur === 'usd')) return cur;
  return fmtForType(type);
}
const tbl = (s = sheet()) => s.table || null;
const colMeta = (t, c) => ((t.cols ||= {})[c - t.c1] ||= {});
const colMetaGet = (t, c) => t.cols?.[c - t.c1] || {};
const isHidCol = (c, s = sheet()) => !!s.hideCols?.[c];
let hidR = new Set(); // filas ocultas por el filtro de la tabla de la hoja activa
let tblNoExtend = false;
function cellText(si, r, c) { const v = getVal(si, r, c); return v === '' ? '' : String(display(v, wb.sheets[si].cells[key(r, c)]?.s)); }
function headerName(si, t, c) { const v = getVal(si, t.r1, c); return v === '' ? '' : String(display(v)).trim(); }
function findTable(name) {
  const n = String(name).toLowerCase();
  for (let i = 0; i < wb.sheets.length; i++) { const t = wb.sheets[i].table; if (t && t.name.toLowerCase() === n) return { si: i, t }; }
  return null;
}
function tableCol(si, t, name) {
  const n = String(name).trim().toLowerCase();
  for (let c = t.c1; c <= t.c2; c++) if (headerName(si, t, c).toLowerCase() === n) return c;
  return -1;
}
// Rango de una referencia estructurada; null si la tabla o la columna no existen.
function srefRange(tname, col, row, si, r) {
  const f = tname ? findTable(tname) : (wb.sheets[si]?.table ? { si, t: wb.sheets[si].table } : null);
  if (!f) return null;
  const c = tableCol(f.si, f.t, col);
  if (c < 0) return null;
  if (row) return f.si === si && r > f.t.r1 && r <= f.t.r2 ? { sheet: f.si, r1: r, r2: r, c1: c, c2: c } : null;
  return { sheet: f.si, r1: f.t.r1 + 1, r2: Math.max(f.t.r1 + 1, f.t.r2), c1: c, c2: c };
}
const sheetPrefix = (name) => (/[^A-Za-z0-9_]/.test(name) ? `'${name}'!` : `${name}!`);
// Convierte las referencias estructuradas en referencias normales (para Excel o al quitar la tabla).
function srefsToA1(formula, si, r, only = null) {
  return replaceSrefs(formula, (tk, txt) => {
    const tn = tk.table || wb.sheets[si]?.table?.name || '';
    if (only && tn.toLowerCase() !== only.toLowerCase()) return txt;
    const g = srefRange(tk.table, tk.col, tk.row, si, r);
    if (!g) return null;
    const ref = tk.row ? addr(g.r1, g.c1) : `$${colName(g.c1)}$${g.r1 + 1}:$${colName(g.c2)}$${g.r2 + 1}`;
    return (g.sheet !== si ? sheetPrefix(wb.sheets[g.sheet].name) : '') + ref;
  });
}
const srefText = (table, row, col) => (table || '') + '[' + (row ? (/^[\wÀ-ÿ.]+$/.test(col) ? '@' + col : '@[' + col + ']') : col) + ']';
function forEachFormula(fn) {
  wb.sheets.forEach((s, si) => {
    for (const [k, cell] of Object.entries(s.cells)) {
      if (typeof cell.v === 'string' && cell.v[0] === '=') { const [r, c] = k.split(',').map(Number); fn(cell, si, r, c); }
    }
  });
}
function renameTableRefs(oldN, newN) {
  forEachFormula((cell) => { cell.v = replaceSrefs(cell.v, (tk, txt) => (tk.table && tk.table.toLowerCase() === oldN.toLowerCase() ? srefText(newN, tk.row, tk.col) : txt)); });
}
function renameColumnRefs(tname, oldC, newC) {
  forEachFormula((cell, si) => {
    cell.v = replaceSrefs(cell.v, (tk, txt) => {
      const tn = tk.table || wb.sheets[si].table?.name;
      return tn && tn.toLowerCase() === tname.toLowerCase() && tk.col.toLowerCase() === oldC.toLowerCase() ? srefText(tk.table, tk.row, newC) : txt;
    });
  });
}
function cleanTableName(base) {
  let n = String(base || '').normalize('NFC').replace(/[^\wÀ-ÿ.]+/g, '_').replace(/^_+|_+$/g, '') || _t('Tabla');
  if (/^\d/.test(n) || /^[A-Za-z]{1,3}\d+$/.test(n) || /^[RrCc]\d*$/.test(n) || /^(TRUE|FALSE|VERDADERO|FALSO)$/i.test(n)) n = _t('Tabla') + '_' + n;
  return n;
}
function uniqueTableName(base, except = null) {
  const n = cleanTableName(base);
  let out = n; let i = 2;
  while (findTable(out) && findTable(out).t !== except) out = n + '_' + i++;
  return out;
}
function filteredRows(si = wb.active) {
  const t = wb.sheets[si]?.table; const out = new Set();
  if (!t) return out;
  const fs = Object.entries(t.cols || {}).filter(([, m]) => m.filter?.length).map(([j, m]) => [t.c1 + +j, new Set(m.filter)]);
  if (!fs.length) return out;
  for (let r = t.r1 + 1; r <= t.r2; r++) if (fs.some(([c, ex]) => ex.has(cellText(si, r, c)))) out.add(r);
  return out;
}
function duplicateSets(si, t) {
  const out = new Map();
  for (const [j, m] of Object.entries(t.cols || {})) {
    if (!m.unique) continue;
    const c = t.c1 + +j; const seen = new Set(); const dup = new Set();
    for (let r = t.r1 + 1; r <= t.r2; r++) { const x = cellText(si, r, c).toLowerCase(); if (!x) continue; if (seen.has(x)) dup.add(x); seen.add(x); }
    out.set(c, dup);
  }
  return out;
}
// Motivo por el que un valor no cumple el tipo o la validación de su columna (o null).
function validationIssue(si, t, r, c, dups) {
  const m = colMetaGet(t, c);
  if (!m.type && !m.unique) return null;
  const v = getVal(si, r, c);
  if (v === '' || v instanceof FErr) return null;
  if (['number', 'currency', 'percent'].includes(m.type) && typeof v !== 'number') return 'Se esperaba un número';
  if (m.type === 'date' && !(v instanceof Date)) return 'Se esperaba una fecha';
  if (m.type === 'list' && m.list?.length) { const x = String(display(v)).toLowerCase(); if (!m.list.some((o) => o.toLowerCase() === x)) return 'El valor no está en la lista'; }
  if (m.unique && dups?.get(c)?.has(cellText(si, r, c).toLowerCase())) return 'Valor repetido';
  return null;
}
function currentRegion(r0, c0) {
  const s = sheet();
  const has = (r, c) => { const x = s.cells[key(r, c)]; return !!x && x.v !== '' && x.v != null; };
  const g = { r1: r0, c1: c0, r2: r0, c2: c0 };
  const rowHas = (r) => { for (let c = Math.max(0, g.c1 - 1); c <= g.c2 + 1; c++) if (has(r, c)) return true; return false; };
  const colHas = (c) => { for (let r = Math.max(0, g.r1 - 1); r <= g.r2 + 1; r++) if (has(r, c)) return true; return false; };
  for (let grew = true; grew;) {
    grew = false;
    if (g.r1 > 0 && rowHas(g.r1 - 1)) { g.r1--; grew = true; }
    if (rowHas(g.r2 + 1)) { g.r2++; grew = true; }
    if (g.c1 > 0 && colHas(g.c1 - 1)) { g.c1--; grew = true; }
    if (colHas(g.c2 + 1)) { g.c2++; grew = true; }
  }
  return g;
}
function uniqueHeader(t, s, base, skipC = -1) {
  const names = new Set();
  for (let c = t.c1; c <= t.c2; c++) if (c !== skipC) names.add(String(s.cells[key(t.r1, c)]?.v ?? '').trim().toLowerCase());
  let n = base; let i = 2;
  while (names.has(n.toLowerCase())) n = `${base} ${i++}`;
  return n;
}
function createTable() {
  const s = sheet();
  if (s.table) { openSide('table'); toast('Esta hoja ya tiene una tabla de datos (una por hoja)', 'info', 'table-2'); return; }
  if (editing) commitEdit();
  const g = selCells() > 1 ? { ...sel } : currentRegion(act.r, act.c);
  if (g.r2 === g.r1) g.r2 = g.r1 + 1;
  if (g.c2 - g.c1 > 200) { toast('La tabla puede tener como máximo 200 columnas', 'error'); return; }
  if (s.fixed && (g.r2 >= s.rows || g.c2 >= s.cols)) { toast('La tabla no cabe en el tamaño fijo de la hoja', 'error'); return; }
  pushUndo();
  // «Ventas» → tabla Ventas; con el nombre por defecto («Hoja 1») → Tabla1, como en Excel
  const base = /^(Hoja|Sheet)\s*\d+$/i.test(s.name) ? _t('Tabla') + (wb.sheets.filter((x) => x.table).length + 1) : s.name;
  const t = { name: uniqueTableName(base), r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2, banded: true, footer: false, cols: {} };
  const seen = new Set();
  for (let c = g.c1; c <= g.c2; c++) {
    const k = key(g.r1, c); const cell = s.cells[k] || {};
    let name = String(display(val(g.r1, c))).trim().replace(/[[\]]/g, '') || _t('Columna {0}', c - g.c1 + 1);
    const base = name; let i = 2;
    while (seen.has(name.toLowerCase())) name = `${base} ${i++}`;
    seen.add(name.toLowerCase());
    const keepFormula = typeof cell.v === 'string' && cell.v[0] === '=' && name === base && String(display(val(g.r1, c))).trim() === base;
    s.cells[k] = { ...cell, v: keepFormula ? cell.v : name, s: cell.s?.bg ? cell.s : { ...(cell.s || {}), ...HEAD_STYLE } };
  }
  // Tipo de cada columna a partir de los datos que ya tiene
  for (let c = g.c1; c <= g.c2; c++) {
    let nums = 0; let dates = 0; let other = 0; let fmt = null;
    for (let r = g.r1 + 1; r <= g.r2; r++) {
      const v = val(r, c);
      if (v === '') continue;
      if (typeof v === 'number') { nums++; fmt ||= s.cells[key(r, c)]?.s?.fmt; } else if (v instanceof Date) dates++; else other++;
    }
    let type = null;
    if (nums && !dates && !other) type = fmt === 'eur' || fmt === 'usd' ? 'currency' : fmt === 'percent' ? 'percent' : 'number';
    else if (dates && !nums && !other) type = 'date';
    if (type) t.cols[c - g.c1] = { type };
  }
  s.table = t;
  if (g.r1 === 0) s.freezeRow = true;
  recalc();
  growIfNeeded(t.r2 + 1, t.c2);
  commitChange(true);
  sideState.col = null;
  openSide('table');
  toast(_t('Tabla «{0}» creada: usa {0}[Columna] en tus fórmulas', t.name), 'ok', 'table-2');
}
async function removeTable() {
  const s = sheet(); const t = s.table;
  if (!t) return;
  if (!(await confirmDialog('Convertir en rango normal', _t('Se quitará la tabla «{0}», pero los datos se quedan. Las fórmulas que la usan pasarán a referencias normales (A1).', t.name), 'Convertir', false))) return;
  pushUndo();
  forEachFormula((cell, si, r) => { cell.v = srefsToA1(cell.v, si, r, t.name); });
  delete s.table;
  commitChange(true);
  renderSide();
}
async function renameTable(name) {
  const t = tbl();
  if (!t || !name.trim()) return;
  const n = uniqueTableName(name.trim(), t);
  if (n === t.name) return;
  pushUndo();
  renameTableRefs(t.name, n);
  t.name = n;
  commitChange();
  renderSide();
  if (n !== name.trim()) toast(_t('Nombre ajustado a «{0}» (sin espacios ni símbolos)', n), 'info');
}
// Rellena las filas nuevas de la tabla con las fórmulas y formatos de columna.
// Como en Excel, las filas nuevas heredan el formato de la fila de encima.
function fillNewRows(t, a, b, s = sheet()) {
  for (let c = t.c1; c <= t.c2; c++) {
    const m = colMetaGet(t, c);
    const above = a - 1 > t.r1 ? s.cells[key(a - 1, c)]?.s : null;
    const style = above ? { ...above } : m.type && colFmt(t, c, m.type, s) ? { fmt: colFmt(t, c, m.type, s) } : null;
    if (!m.formula && !style) continue;
    for (let r = a; r <= b; r++) {
      const k = key(r, c); const cell = s.cells[k] || { v: '' };
      if (m.formula && (cell.v === '' || cell.v == null)) cell.v = m.formula;
      if (style) cell.s = { ...style, ...(cell.s || {}) };
      s.cells[k] = cell;
    }
  }
}
function remapKeys(obj, fn) { const out = {}; for (const [k, v] of Object.entries(obj || {})) { const nk = fn(+k); if (nk != null) out[nk] = v; } return out; }
function tblInsertRows(at, n) {
  const t = tbl();
  if (!t) return;
  if (at <= t.r1) { t.r1 += n; t.r2 += n; return; }
  if (at <= t.r2 + 1 && !tblNoExtend) { t.r2 += n; fillNewRows(t, at, at + n - 1); }
}
function tblDeleteRows(a, b) {
  const s = sheet(); const t = s.table;
  if (!t) return;
  const n = b - a + 1; const fr = t.r2 + 1;
  if (a <= t.r1 && b >= t.r1) { delete s.table; toast('Se eliminó la cabecera, así que la tabla de datos se ha quitado', 'info', 'table-2'); return; }
  if (b < t.r1) { t.r1 -= n; t.r2 -= n; return; }
  if (t.footer && fr >= a && fr <= b) t.footer = false;
  if (a <= t.r2) t.r2 -= Math.min(b, t.r2) - a + 1;
}
function tblInsertCols(at, n) {
  const s = sheet();
  s.hideCols = remapKeys(s.hideCols, (c) => (c >= at ? c + n : c));
  const t = s.table;
  if (!t) return;
  if (at <= t.c1) { t.c1 += n; t.c2 += n; return; }
  if (at > t.c2) return;
  t.cols = remapKeys(t.cols, (j) => (t.c1 + j >= at ? j + n : j));
  t.c2 += n;
  for (let c = at; c < at + n; c++) s.cells[key(t.r1, c)] = { v: uniqueHeader(t, s, _t('Columna {0}', c - t.c1 + 1)), s: { ...HEAD_STYLE } };
}
function tblDeleteCols(a, b) {
  const s = sheet(); const n = b - a + 1;
  const f = (c) => (c < a ? c : c > b ? c - n : null);
  s.hideCols = remapKeys(s.hideCols, f);
  const t = s.table;
  if (!t) return;
  const keep = [];
  for (let c = t.c1; c <= t.c2; c++) if (f(c) != null) keep.push(c);
  if (!keep.length) { delete s.table; return; }
  const nc1 = f(keep[0]);
  t.cols = remapKeys(t.cols, (j) => { const x = f(t.c1 + j); return x == null ? null : x - nc1; });
  t.c1 = nc1; t.c2 = f(keep[keep.length - 1]);
}
function writeFooter(t, s = sheet(), si = wb.active) {
  if (!t.footer) return;
  const r = t.r2 + 1;
  for (let c = t.c1; c <= t.c2; c++) {
    const m = colMetaGet(t, c); const k = key(r, c);
    const st = { ...(s.cells[k]?.s || {}), b: true, bt: 1 };
    delete st.fmt;
    let v = '';
    if (m.total && TOTAL_FN[m.total]) {
      v = `=${TOTAL_FN[m.total][isEN() ? 1 : 0]}(${srefText(t.name, false, headerName(si, t, c))})`;
      // El total usa el mismo formato que los datos de la columna (p. ej. € aunque la interfaz esté en inglés)
      const first = s.cells[key(t.r1 + 1, c)]?.s;
      const f = first?.fmt || fmtForType(m.type);
      if (f && m.total !== 'count') { st.fmt = f; if (first?.dec != null) st.dec = first.dec; }
    } else if (c === t.c1) v = _t('Total');
    s.cells[k] = { v, s: st };
  }
}
function setFooter(on) {
  const s = sheet(); const t = s.table;
  if (!t || !!t.footer === on) return;
  pushUndo();
  const r = t.r2 + 1;
  if (on) {
    let busy = false;
    for (let c = t.c1; c <= t.c2; c++) if (s.cells[key(r, c)]?.v) busy = true;
    if (busy) { tblNoExtend = true; rawInsertRows(r, 1); tblNoExtend = false; }
    if (s.fixed && r >= s.rows) s.rows = r + 1;
    // Como en Excel, de entrada solo se suma la última columna numérica (el resto se elige en el panel)
    if (!Object.values(t.cols || {}).some((m) => m.total)) {
      for (let c = t.c2; c >= t.c1; c--) if (['number', 'currency'].includes(colMetaGet(t, c).type)) { colMeta(t, c).total = 'sum'; break; }
    }
    t.footer = true;
    writeFooter(t);
    growIfNeeded(r + 1, t.c2);
  } else {
    for (let c = t.c1; c <= t.c2; c++) delete s.cells[key(r, c)];
    t.footer = false;
  }
  commitChange(true);
  renderSide();
}
function addTableRow() {
  const s = sheet(); const t = s.table;
  if (!t) return;
  if (s.fixed && t.r2 + 1 + (t.footer ? 1 : 0) >= s.rows) s.rows++;
  pushUndo();
  rawInsertRows(t.r2 + 1, 1);
  commitChange(true);
  moveTo(t.r2, t.c1);
  renderSide();
}
function setColumn(c, patch, { refill = false } = {}) {
  const s = sheet(); const t = s.table;
  if (!t) return;
  pushUndo();
  const m = colMeta(t, c);
  for (const [k, v] of Object.entries(patch)) { if (v == null || v === '' || v === false) delete m[k]; else m[k] = v; }
  if ('type' in patch) {
    const fmt = colFmt(t, c, m.type, s);
    for (let r = t.r1 + 1; r <= t.r2; r++) {
      const k = key(r, c); const cell = s.cells[k];
      if (fmt) s.cells[k] = { ...(cell || { v: '' }), s: { ...(cell?.s || {}), fmt } };
      else if (cell?.s?.fmt && ['number', 'eur', 'usd', 'percent', 'date'].includes(cell.s.fmt)) { const st = { ...cell.s }; delete st.fmt; cell.s = st; }
    }
  }
  if ('hidden' in patch) { s.hideCols ||= {}; if (patch.hidden) s.hideCols[c] = 1; else delete s.hideCols[c]; delete m.hidden; }
  if (refill && m.formula) for (let r = t.r1 + 1; r <= t.r2; r++) setRaw(r, c, m.formula);
  writeFooter(t);
  commitChange(true);
  renderSide();
}
function setFilter(c, excluded) {
  const t = tbl();
  if (!t) return;
  pushUndo();
  const m = colMeta(t, c);
  if (excluded.length) m.filter = excluded; else delete m.filter;
  commitChange(true);
  renderSide();
  if (hidR.size) toast(_t('Filas ocultas por el filtro: {0}', hidR.size), 'info', 'filter');
}
function clearFilters() {
  const t = tbl();
  if (!t) return;
  pushUndo();
  for (const m of Object.values(t.cols || {})) delete m.filter;
  commitChange(true);
  renderSide();
}
function cmpVals(x, y, desc) {
  if (x === '' && y !== '') return 1; if (y === '' && x !== '') return -1;
  const nx = typeof x === 'number' || x instanceof Date; const ny = typeof y === 'number' || y instanceof Date;
  const r = nx && ny ? +x - +y : nx ? -1 : ny ? 1 : String(x).localeCompare(String(y), locale(), { numeric: true, sensitivity: 'base' });
  return desc ? -r : r;
}
function sortTable(c, desc) {
  const s = sheet(); const t = s.table;
  if (!t || t.r2 <= t.r1) return;
  if (editing) commitEdit();
  pushUndo();
  const rows = [];
  for (let r = t.r1 + 1; r <= t.r2; r++) { const cells = []; for (let x = t.c1; x <= t.c2; x++) cells.push(s.cells[key(r, x)]); rows.push({ r, cells, v: val(r, c) }); }
  rows.sort((a, b) => cmpVals(a.v, b.v, desc));
  rows.forEach((o, i) => {
    const nr = t.r1 + 1 + i;
    o.cells.forEach((cell, j) => {
      const k = key(nr, t.c1 + j);
      if (!cell) { delete s.cells[k]; return; }
      // Como en Excel, las fórmulas se mueven con su fila (las referencias relativas se ajustan)
      s.cells[k] = typeof cell.v === 'string' && cell.v[0] === '=' && nr !== o.r ? { ...cell, v: shiftFormula(cell.v, nr - o.r, 0) } : cell;
    });
  });
  commitChange(true);
  toast(desc ? 'Ordenado de Z a A' : 'Ordenado de A a Z', 'ok', desc ? 'arrow-down-z-a' : 'arrow-down-a-z');
}
function columnMenu(c, anchorEl) {
  const t = tbl();
  if (!t) return;
  const m = colMetaGet(t, c);
  const counts = new Map();
  for (let r = t.r1 + 1; r <= t.r2; r++) { const x = cellText(wb.active, r, c); counts.set(x, (counts.get(x) || 0) + 1); }
  const values = [...counts.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, locale(), { numeric: true })));
  const excluded = new Set((m.filter || []).filter((x) => counts.has(x)));
  const q = h('input', { class: 'input', placeholder: 'Buscar…' });
  const all = h('input', { type: 'checkbox' });
  const list = h('div', { class: 'flt-list', 'data-i18n-skip': '' });
  const syncAll = () => { all.checked = excluded.size === 0; all.indeterminate = excluded.size > 0 && excluded.size < values.length; };
  const renderList = () => {
    const qq = q.value.toLowerCase();
    list.replaceChildren(...values.filter((v) => !qq || v.toLowerCase().includes(qq)).slice(0, 500).map((v) => {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = !excluded.has(v);
      cb.addEventListener('change', () => { if (cb.checked) excluded.delete(v); else excluded.add(v); syncAll(); });
      return h('label', { class: 'flt-item' }, cb, h('span', {}, v === '' ? _t('(Vacías)') : v), h('small', {}, String(counts.get(v))));
    }));
    syncAll();
  };
  all.addEventListener('change', () => { if (all.checked) excluded.clear(); else values.forEach((v) => excluded.add(v)); renderList(); });
  q.addEventListener('input', renderList);
  const item = (ic, label, fn) => h('button', { class: 'col-menu-item', onclick: () => { closePopover(); fn(); } }, icon(ic, 15), h('span', {}, label));
  const content = h('div', { class: 'col-menu' },
    h('div', { class: 'col-menu-title', 'data-i18n-skip': '' }, headerName(wb.active, t, c)),
    item('arrow-down-a-z', 'Ordenar A → Z', () => sortTable(c, false)),
    item('arrow-down-z-a', 'Ordenar Z → A', () => sortTable(c, true)),
    h('div', { class: 'col-menu-sep' }),
    q, h('label', { class: 'flt-item all' }, all, h('span', {}, 'Seleccionar todo')), list,
    h('div', { class: 'col-menu-actions' },
      h('button', { class: 'btn', onclick: () => { closePopover(); setFilter(c, []); } }, 'Quitar filtro'),
      h('button', { class: 'btn primary', onclick: () => { closePopover(); setFilter(c, [...excluded]); } }, 'Aplicar')),
    h('div', { class: 'col-menu-sep' }),
    item('settings-2', 'Opciones de columna…', () => { sideState.col = c; openSide('table'); }));
  renderList();
  popover(anchorEl, content);
  setTimeout(() => q.focus(), 30);
}

function listMeta(r, c) {
  const t = tbl();
  if (!t || r <= t.r1 || r > t.r2 || c < t.c1 || c > t.c2) return null;
  const m = colMetaGet(t, c);
  return m.type === 'list' && m.list?.length ? m : null;
}
function openListMenu() {
  const m = listMeta(act.r, act.c);
  if (!m || listBtn.style.display === 'none') return;
  const { r, c } = act;
  const items = m.list.map((o) => ({ label: o, onClick: () => { pushUndo(); setRaw(r, c, o); commitChange(); wrap.focus({ preventScroll: true }); } }));
  items.push('-', { label: 'Vaciar celda', icon: 'eraser', onClick: () => { pushUndo(); setRaw(r, c, ''); commitChange(); } });
  const pop = menuPopover(listBtn, items, { align: 'end' });
  pop.setAttribute('data-i18n-skip', '');
}

/* ------------------------------------------- Tamaño fijo de la hoja */
function setGridSize(fixed, rows, cols) {
  const s = sheet();
  const u = usedRange(s);
  const minR = Math.max(u ? u.r2 + 1 : 1, s.table ? s.table.r2 + (s.table.footer ? 2 : 1) : 1);
  const minC = Math.max(u ? u.c2 + 1 : 1, s.table ? s.table.c2 + 1 : 1);
  pushUndo();
  if (fixed) {
    const R = Math.max(minR, Math.min(10000, Math.round(+rows || s.rows)));
    const C = Math.max(minC, Math.min(702, Math.round(+cols || s.cols)));
    if (R > +rows || C > +cols) toast('La hoja no puede ser más pequeña que sus datos', 'info');
    s.fixed = true; s.rows = R; s.cols = C;
  } else {
    delete s.fixed; s.rows = Math.max(s.rows, 100); s.cols = Math.max(s.cols, 26);
  }
  act = { r: Math.min(act.r, s.rows - 1), c: Math.min(act.c, s.cols - 1) }; anchor = { ...act };
  sel = { r1: act.r, c1: act.c, r2: act.r, c2: act.c };
  commitChange(true);
  renderSide();
}
const inGrid = (r, c, s = sheet()) => !s.fixed || (r < s.rows && c < s.cols);

/* ------------------------------------------- Hojas: ocultar, color, orden */
const visibleSheets = () => wb.sheets.filter((s) => !s.hidden).length;
function hideSheet(i, hide) {
  const s = wb.sheets[i];
  if (hide && visibleSheets() <= 1) { toast('Tiene que quedar al menos una hoja visible', 'error'); return; }
  pushUndo();
  if (hide) s.hidden = true; else delete s.hidden;
  if (hide && i === wb.active) { const j = wb.sheets.findIndex((x) => !x.hidden); switchSheet(j); } else renderTabs();
  setDirty(true);
}
function setSheetColor(i, color) {
  pushUndo();
  if (color) wb.sheets[i].color = color; else delete wb.sheets[i].color;
  renderTabs(); setDirty(true);
}
function moveSheetTo(from, to) {
  if (from === to || to < 0 || to >= wb.sheets.length) return;
  pushUndo();
  const activeSheet = wb.sheets[wb.active];
  const [s] = wb.sheets.splice(from, 1);
  wb.sheets.splice(to, 0, s);
  wb.active = wb.sheets.indexOf(activeSheet);
  renderTabs(); setDirty(true);
}
function duplicateSheet(i) {
  pushUndo();
  const s = wb.sheets[i];
  const c = JSON.parse(JSON.stringify(s));
  let name = s.name + _t(' (copia)'); let n = 2;
  while (wb.sheets.some((x) => x.name.toLowerCase() === name.toLowerCase())) name = s.name + _t(' (copia)') + ' ' + n++;
  c.name = name;
  delete c.hidden;
  c.charts.forEach((x) => (x.id += 'd'));
  if (c.table) c.table.name = uniqueTableName(c.table.name);
  wb.sheets.splice(i + 1, 0, c);
  switchSheet(i + 1);
  setDirty(true);
}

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
  appId: 'sheets', docName: meta.name, onIcon: () => backstage.open('new'),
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
const inner = h('div', { class: 'grid-inner' }, table, selBox, activeBox, fillHandle, fillPreview, ants, refLayer, chartLayer, listBtn, editorEl);
const wrap = h('div', { class: 'grid-wrap', tabindex: '0' }, inner);
const acBox = h('div', { class: 'autocomplete' });
const tabsBar = h('div', { class: 'sheet-tabs' });
const listBtn = h('button', { class: 'list-btn', title: 'Elegir de la lista (Alt+↓)', tabindex: '-1' }, icon('chevron-down', 14));
const side = h('aside', { class: 'side' });
const sideState = { open: false, tab: 'sheets', col: null };
listBtn.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
listBtn.addEventListener('click', (e) => { e.stopPropagation(); openListMenu(); });
const sumInfo = h('span', { class: 'sum-pill' });
const zoomRange = h('input', { type: 'range', min: 50, max: 200, value: 100 });
const zoomLabel = h('span', { style: { minWidth: '38px', textAlign: 'right' } }, '100%');
zoomRange.addEventListener('input', () => setZoom(zoomRange.value / 100));
const cellInfo = h('span', {}, 'Listo');
const sheetInfo = h('span', { class: 'sheet-name-pill', 'data-i18n-skip': '' });
const sideBtn = h('button', { class: 'icon-btn side-toggle', title: 'Panel lateral: hojas, tabla de datos y opciones de la hoja', onclick: () => toggleSide() }, icon('panel-right'));
const statusbar = h('footer', { class: 'statusbar' },
  h('span', { class: 'pill' }, icon('circle-check'), cellInfo), h('span', { class: 'pill' }, icon('sheet'), sheetInfo), h('span', { class: 'grow' }), sumInfo,
  h('div', { class: 'zoom-ctrl' }, h('button', { class: 'icon-btn', onclick: () => setZoom(zoom - 0.1) }, icon('minus')), zoomRange,
    h('button', { class: 'icon-btn', onclick: () => setZoom(zoom + 0.1) }, icon('plus')), zoomLabel), sideBtn);
const printBox = h('div', { class: 'print-sheet' });

const ribbon = Ribbon({ tabs: buildTabs(), onFile: () => backstage.open('new') });
const backstage = Backstage({ sections: backstageSections(), initial: 'new' });
const app = document.getElementById('app');
app.append(tb.el, ribbon.el, formulaBar, h('div', { class: 'sheets-body' }, h('div', { class: 'grid-col' }, wrap, tabsBar), side), statusbar, printBox);
document.body.append(acBox);

/* ============================================================ Render */
function colW(c) { return sheet().colW[c] || 100; }
function rowH(r) { return sheet().rowH[r] || 24; }
function renderStructure() {
  const s = sheet();
  hidR = filteredRows();
  table.replaceChildren();
  const vw = (c) => (isHidCol(c, s) ? 0 : colW(c));
  const cg = h('colgroup', {}, h('col', { style: { width: '48px' } }), Array.from({ length: s.cols }, (_, c) => h('col', { style: { width: vw(c) + 'px' } })));
  const head = h('tr', {}, h('th', { class: 'corner', title: 'Seleccionar todo', onmousedown: (e) => { e.preventDefault(); selectRange({ r1: 0, c1: 0, r2: s.rows - 1, c2: s.cols - 1 }, { r: 0, c: 0 }); } }));
  for (let c = 0; c < s.cols; c++) {
    const th = h('th', { dataset: { c }, class: isHidCol(c, s) ? 'hc' : c > 0 && isHidCol(c - 1, s) ? 'after-hid' : '' }, colName(c), h('div', { class: 'resizer-x', dataset: { c } }));
    head.append(th);
  }
  const body = h('tbody');
  tds = [];
  for (let r = 0; r < s.rows; r++) {
    const tr = h('tr', { style: { height: rowH(r) + 'px' }, class: hidR.has(r) ? 'hid' : '' }, h('th', { class: 'rowh' + (hidR.has(r + 1) ? ' before-hid' : ''), dataset: { r } }, r + 1, h('div', { class: 'resizer-y', dataset: { r } })));
    const row = [];
    for (let c = 0; c < s.cols; c++) { const td = h('td', { dataset: { r, c }, class: isHidCol(c, s) ? 'hc' : '' }); row.push(td); tr.append(td); }
    tds.push(row);
    body.append(tr);
  }
  table.append(cg, h('thead', {}, head), body);
  table.style.width = 48 + Array.from({ length: s.cols }, (_, c) => vw(c)).reduce((a, b) => a + b, 0) + 'px';
  wrap.classList.toggle('fixed-grid', !!s.fixed);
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
  const t = s.table; const si = wb.active;
  const dups = t ? duplicateSets(si, t) : null;
  const fr = t?.footer ? t.r2 + 1 : -1;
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
      const inT = !!t && c >= t.c1 && c <= t.c2 && r >= t.r1 && r <= (fr >= 0 ? fr : t.r2);
      const data = inT && r > t.r1 && r <= t.r2;
      const m = inT ? colMetaGet(t, c) : null;
      td.classList.toggle('tbl-h', inT && r === t.r1);
      td.classList.toggle('tbl-flt', inT && r === t.r1 && !!m.filter?.length);
      td.classList.toggle('band', data && t.banded !== false && (r - t.r1) % 2 === 0);
      td.classList.toggle('bandc', data && !!m.band);
      td.classList.toggle('tbl-f', inT && r === fr);
      td.classList.toggle('invalid', data && !!validationIssue(si, t, r, c, dups));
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
  let r1 = g.r1; let r2 = g.r2;
  while (r1 <= r2 && hidR.has(r1)) r1++;
  while (r2 >= r1 && hidR.has(r2)) r2--;
  if (r1 > r2) return null;
  const a = tds[r1]?.[g.c1]; const b = tds[r2]?.[g.c2];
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
  sheetInfo.textContent = sheet().name;
  const lm = listMeta(act.r, act.c);
  const arc = lm && !editing ? rectOf({ r1: act.r, c1: act.c, r2: act.r, c2: act.c }) : null;
  if (arc) Object.assign(listBtn.style, { display: 'flex', left: arc.left + arc.width + 1 + 'px', top: arc.top + 'px', height: arc.height + 'px' });
  else listBtn.style.display = 'none';
  if (sideState.open && sideState.tab === 'table') renderSide();
  if (!editing) fbar.value = showRaw(sheet().cells[key(act.r, act.c)]?.v ?? '');
  updateSum();
  ribbon.update();
}
function updateSum() {
  const n = []; let count = 0;
  const cellsCount = (sel.r2 - sel.r1 + 1) * (sel.c2 - sel.c1 + 1);
  if (cellsCount > 1 && cellsCount < 200000) {
    for (let r = sel.r1; r <= sel.r2; r++) for (let c = sel.c1; c <= sel.c2; c++) {
      if (hidR.has(r)) continue; // como Excel: las filas filtradas no cuentan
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
  const t = tbl();
  const issue = t && act.r > t.r1 && act.r <= t.r2 && act.c >= t.c1 && act.c <= t.c2 ? validationIssue(wb.active, t, act.r, act.c, duplicateSets(wb.active, t)) : null;
  cellInfo.textContent = issue ? _t('Valor no válido: {0}', _t(issue)) : cell?.v?.[0] === '=' ? _t('Fórmula: {0}', showRaw(cell.v)) : _t('Listo');
  cellInfo.closest('.pill')?.classList.toggle('warn', !!issue);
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
  if (s.fixed) return; // tamaño fijo: la hoja no crece sola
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
  if (s.fixed) { r = Math.min(r, s.rows - 1); c = Math.min(c, s.cols - 1); }
  // Salta las filas filtradas y las columnas ocultas
  const from = extend ? dragTip() : act;
  if (hidR.has(r)) { const d = r < from.r ? -1 : 1; let x = r; while (hidR.has(x)) x += d; r = x < 0 || (s.fixed && x >= s.rows) ? from.r : x; }
  if (isHidCol(c)) { const d = c < from.c ? -1 : 1; let x = c; while (isHidCol(x)) x += d; c = x < 0 || x > 701 || (s.fixed && x >= s.cols) ? from.c : x; }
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
function rawInsertRows(at, n = 1) {
  shiftAll((p) => (p.r >= at ? { ...p, r: p.r + n } : p), (r, c) => ({ r: r >= at ? r + n : r, c }));
  const s = sheet(); s.rows += n;
  const rh = {}; for (const [r, v] of Object.entries(s.rowH)) rh[+r >= at ? +r + n : r] = v; s.rowH = rh;
  tblInsertRows(at, n);
}
function insertRows(at, n = 1) {
  pushUndo();
  rawInsertRows(at, n);
  commitChange(true);
}
function deleteRows(r1, r2) {
  pushUndo();
  const n = r2 - r1 + 1;
  shiftAll((p) => (p.r >= r1 && p.r <= r2 ? null : p.r > r2 ? { ...p, r: p.r - n } : p), (r, c) => (r >= r1 && r <= r2 ? null : { r: r > r2 ? r - n : r, c }));
  tblDeleteRows(r1, r2);
  const s = sheet(); s.rows = Math.max(s.fixed ? 1 : 20, s.rows - n);
  commitChange(true);
  moveTo(Math.min(r1, s.rows - 1), act.c);
}
function insertCols(at, n = 1) {
  pushUndo();
  shiftAll((p) => (p.c >= at ? { ...p, c: p.c + n } : p), (r, c) => ({ r, c: c >= at ? c + n : c }));
  const s = sheet(); s.cols = Math.min(702, s.cols + n);
  const cw = {}; for (const [c, v] of Object.entries(s.colW)) cw[+c >= at ? +c + n : c] = v; s.colW = cw;
  tblInsertCols(at, n);
  commitChange(true);
}
function deleteCols(c1, c2) {
  pushUndo();
  const n = c2 - c1 + 1;
  shiftAll((p) => (p.c >= c1 && p.c <= c2 ? null : p.c > c2 ? { ...p, c: p.c - n } : p), (r, c) => (c >= c1 && c <= c2 ? null : { r, c: c > c2 ? c - n : c }));
  const s = sheet();
  const cw = {}; for (const [c, v] of Object.entries(s.colW)) { if (+c < c1) cw[c] = v; else if (+c > c2) cw[+c - n] = v; } s.colW = cw;
  tblDeleteCols(c1, c2);
  s.cols = Math.max(s.fixed ? 1 : 5, s.cols - n);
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
  if (v !== original) {
    pushUndo();
    const t = tbl();
    // Cambiar el nombre de una cabecera actualiza las fórmulas que usan esa columna
    if (t && r === t.r1 && c >= t.c1 && c <= t.c2 && String(original).trim() && v.trim() && v[0] !== '=') {
      const nv = uniqueHeader(t, sheet(), v.trim().replace(/[[\]]/g, ''), c);
      renameColumnRefs(t.name, String(original).trim(), nv);
      v = nv;
    }
    setRaw(r, c, v);
    // Escribir justo debajo de la tabla la amplía (con las fórmulas y formatos de columna)
    let grew = false;
    if (t && !t.footer && r === t.r2 + 1 && c >= t.c1 && c <= t.c2 && v !== '') { t.r2++; fillNewRows(t, r, r); grew = true; }
    commitChange(grew);
    if (t && r > t.r1 && r <= t.r2 && c >= t.c1 && c <= t.c2) {
      const issue = validationIssue(wb.active, t, r, c, duplicateSets(wb.active, t));
      if (issue) toast(_t('«{0}»: {1}', headerName(wb.active, t, c), _t(issue)), 'error', 'triangle-alert');
    }
  }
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
  // Botón de filtro de la cabecera de la tabla (zona derecha de la celda)
  const htd = e.target.closest('td.tbl-h');
  if (htd && !editing && e.clientX > htd.getBoundingClientRect().right - 20 * zoom) {
    e.preventDefault();
    anchor = p; selectRange({ r1: p.r, c1: p.c, r2: p.r, c2: p.c }, p);
    columnMenu(p.c, htd);
    return;
  }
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
    { label: 'Ocultar columnas', icon: 'eye-off', onClick: () => hideCols(sel.c1, sel.c2) },
    ...(Object.keys(sheet().hideCols || {}).length ? [{ label: 'Mostrar columnas ocultas', icon: 'eye', onClick: showAllCols }] : []),
    '-',
    tbl() ? { label: 'Opciones de la tabla…', icon: 'table-2', onClick: () => { sideState.col = act.c; openSide('table'); } } : { label: 'Convertir en tabla', icon: 'table-2', onClick: createTable },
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
  if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); if (listMeta(r, c)) openListMenu(); else { const t = tbl(); if (t && r === t.r1 && c >= t.c1 && c <= t.c2) columnMenu(c, tds[r][c]); } return; }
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
  let clipped = false;
  if (clip && text.replace(/\r/g, '') === clip.text) {
    const ph = clip.cells.length; const pw = clip.cells[0].length;
    clip.cells.forEach((row, i) => row.forEach((cell, j) => {
      const r = act.r + i; const c = act.c + j;
      if (!inGrid(r, c)) { clipped = true; return; }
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
    rows.forEach((row, i) => row.forEach((v, j) => { if (!inGrid(act.r + i, act.c + j)) { clipped = true; return; } growIfNeeded(act.r + i, act.c + j); setRaw(act.r + i, act.c + j, v); }));
    selectRange({ r1: act.r, c1: act.c, r2: act.r + rows.length - 1, c2: act.c + Math.max(...rows.map((x) => x.length)) - 1 }, act);
  }
  ants.style.display = 'none';
  if (clipped) { const g = sel; sel = { r1: g.r1, c1: g.c1, r2: Math.min(g.r2, s.rows - 1), c2: Math.min(g.c2, s.cols - 1) }; toast('Parte de lo pegado quedaba fuera del tamaño fijo de la hoja y no se ha pegado', 'info'); }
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
    h('button', { class: 'icon-btn' + (sideState.open && sideState.tab === 'sheets' ? ' on' : ''), title: 'Gestor de hojas', onclick: () => toggleSide('sheets') }, icon('layers')),
    h('button', { class: 'icon-btn', title: 'Nueva hoja', onclick: () => addSheet() }, icon('plus')),
    ...wb.sheets.map((s, i) => {
      if (s.hidden) return null;
      const b = h('button', { class: 'sheet-tab' + (i === wb.active ? ' active' : '') + (s.color ? ' colored' : ''), style: s.color ? { '--tab-color': s.color } : {}, 'data-i18n-skip': '', onclick: () => switchSheet(i) }, s.name);
      b.addEventListener('dblclick', () => renameSheet(i));
      b.addEventListener('contextmenu', (e) => contextMenu(e, [
        { label: 'Cambiar nombre', icon: 'pencil', onClick: () => renameSheet(i) },
        { label: 'Duplicar', icon: 'copy', onClick: () => duplicateSheet(i) },
        { label: 'Color de la pestaña', icon: 'palette', onClick: () => colorPopover(b, { allowNone: true, onPick: (c) => setSheetColor(i, c) }) },
        { label: 'Ocultar hoja', icon: 'eye-off', onClick: () => hideSheet(i, true) },
        { label: 'Mover a la izquierda', icon: 'arrow-left', onClick: () => moveSheet(i, -1) },
        { label: 'Mover a la derecha', icon: 'arrow-right', onClick: () => moveSheet(i, 1) },
        '-',
        { label: 'Eliminar hoja', icon: 'trash-2', danger: true, onClick: () => deleteSheet(i) },
      ]));
      return b;
    }).filter(Boolean));
  if (wb.sheets.some((s) => s.hidden)) tabsBar.append(h('button', { class: 'hidden-pill', title: 'Ver las hojas ocultas en el gestor de hojas', onclick: () => openSide('sheets') }, icon('eye-off', 13), _t('Ocultas: {0}', wb.sheets.filter((s) => s.hidden).length)));
  if (sideState.open && sideState.tab !== 'table') renderSide();
}
function switchSheet(i) { if (editing) commitEdit(); if (wb.sheets[i].hidden) { delete wb.sheets[i].hidden; setDirty(true); } if (wb.active !== i) sideState.col = null; wb.active = i; sel = { r1: 0, c1: 0, r2: 0, c2: 0 }; act = { r: 0, c: 0 }; anchor = { r: 0, c: 0 }; ants.style.display = 'none'; renderStructure(); wrap.scrollTo(0, 0); }
function addSheet() {
  pushUndo();
  let n = wb.sheets.length + 1;
  while (wb.sheets.some((s) => s.name === _t('Hoja {0}', n))) n++;
  wb.sheets.push(newSheet(_t('Hoja {0}', n)));
  switchSheet(wb.sheets.length - 1);
  setDirty(true);
}
async function renameSheet(i, preset) {
  const n = preset ?? await askText('Cambiar nombre de la hoja', 'Nombre', wb.sheets[i].name);
  if (!n || !n.trim()) return;
  if (n.trim() === wb.sheets[i].name) return;
  if (wb.sheets.some((s, j) => j !== i && s.name.toLowerCase() === n.trim().toLowerCase())) { toast('Ya existe una hoja con ese nombre', 'error'); renderSide(true); return; }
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
  if (!wb.sheets.some((s) => !s.hidden)) delete wb.sheets[0].hidden;
  let j = Math.max(0, i - 1);
  if (wb.sheets[j].hidden) j = wb.sheets.findIndex((s) => !s.hidden);
  switchSheet(j);
  setDirty(true);
}


/* ============================================================ Panel lateral
   Tres pestañas: Hojas (gestor de hojas), Tabla (tabla de datos y sus columnas)
   y Hoja (tamaño de la cuadrícula y opciones). La cinta sigue igual que siempre. */
function openSide(tab) { sideState.open = true; if (tab) sideState.tab = tab; saveSide(); renderSide(true); }
function toggleSide(tab) {
  if (sideState.open && (!tab || sideState.tab === tab)) sideState.open = false;
  else { sideState.open = true; if (tab) sideState.tab = tab; }
  saveSide(); renderSide(true);
}
function saveSide() { astro.store.set('sheets-side', { open: sideState.open, tab: sideState.tab }); ribbon.update(); }
let sidePending = false;
side.addEventListener('focusout', () => setTimeout(() => { if (sidePending && !side.contains(document.activeElement)) renderSide(); }, 0));
function renderSide(force = false) {
  side.classList.toggle('open', sideState.open);
  sideBtn.classList.toggle('on', sideState.open);
  if (!sideState.open) { side.replaceChildren(); return; }
  // No se redibuja mientras escribes en un campo del panel (se hace al salir de él)
  if (!force && side.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) { sidePending = true; return; }
  sidePending = false;
  const tabs = [['sheets', 'layers', 'Hojas'], ['table', 'table-2', 'Tabla'], ['sheet', 'settings-2', 'Hoja']];
  const body = sideState.tab === 'table' ? sideTable() : sideState.tab === 'sheet' ? sideSheet() : sideSheets();
  side.replaceChildren(
    h('div', { class: 'side-tabs' },
      ...tabs.map(([id, ic, label]) => h('button', { class: 'side-tab' + (sideState.tab === id ? ' on' : ''), onclick: () => { sideState.tab = id; saveSide(); renderSide(true); } }, icon(ic, 15), h('span', {}, label))),
      h('button', { class: 'icon-btn', title: 'Cerrar panel', onclick: () => toggleSide() }, icon('x', 16))),
    h('div', { class: 'side-body' }, body));
  side.querySelector('.side-body').scrollTop = sideState.scroll?.[sideState.tab] || 0;
  side.querySelector('.side-body').addEventListener('scroll', (e) => { (sideState.scroll ||= {})[sideState.tab] = e.target.scrollTop; });
}
const sec = (title, ...kids) => h('div', { class: 'side-sec' }, title ? h('div', { class: 'side-h' }, title) : null, ...kids);
const check = (label, checked, onChange, title) => {
  const cb = h('input', { type: 'checkbox' }); cb.checked = !!checked;
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('label', { class: 'side-check', title: title || '' }, cb, h('span', {}, label));
};
const selectEl = (options, value, onChange) => {
  const el = h('select', { class: 'select' }, options.map(([v, l]) => h('option', { value: v }, l)));
  el.value = value ?? ''; el.addEventListener('change', () => onChange(el.value));
  return el;
};
const fieldRow = (label, ctl) => h('label', { class: 'side-field' }, h('span', {}, label), ctl);

/* ---------------- Hojas */
function sideSheets() {
  const q = sideState.q || '';
  const search = h('input', { class: 'input', placeholder: 'Buscar hoja…', value: q });
  const list = h('div', { class: 'sheet-list' });
  const renderList = () => {
    const qq = search.value.trim().toLowerCase();
    list.replaceChildren(...wb.sheets.flatMap((s, i) => {
      if (qq && !s.name.toLowerCase().includes(qq)) return [];
      const n = Object.keys(s.cells).length;
      const info = [_t('Celdas: {0}', n), s.table ? _t('tabla {0}', s.table.name) : null, s.fixed ? _t('{0}×{1} fija', s.rows, s.cols) : null].filter(Boolean).join(' · ');
      const el = h('div', { class: 'sheet-item' + (i === wb.active ? ' active' : '') + (s.hidden ? ' hidden' : ''), draggable: 'true', title: s.hidden ? 'Hoja oculta: haz clic para mostrarla y abrirla' : 'Abrir hoja' },
        h('span', { class: 'grip' }, icon('grip-vertical', 14)),
        h('button', { class: 'dot', title: 'Color de la hoja', style: { background: s.color || 'var(--surface-3)' }, onclick: (e) => { e.stopPropagation(); colorPopover(e.currentTarget, { allowNone: true, onPick: (c) => setSheetColor(i, c) }); } }),
        h('div', { class: 'si-text' }, h('div', { class: 'si-name', 'data-i18n-skip': '' }, s.name), h('div', { class: 'si-info', 'data-i18n-skip': '' }, info)),
        h('button', { class: 'icon-btn', title: s.hidden ? 'Mostrar hoja' : 'Ocultar hoja', onclick: (e) => { e.stopPropagation(); hideSheet(i, !s.hidden); } }, icon(s.hidden ? 'eye-off' : 'eye', 15)),
        h('button', { class: 'icon-btn', title: 'Más acciones', onclick: (e) => { e.stopPropagation(); menuPopover(e.currentTarget, sheetMenu(i), { align: 'end' }); } }, icon('ellipsis', 15)));
      el.addEventListener('click', () => switchSheet(i));
      el.addEventListener('dblclick', () => renameSheet(i));
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-sheet', String(i)); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
      el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-sheet')) { e.preventDefault(); el.classList.add('drop'); } });
      el.addEventListener('dragleave', () => el.classList.remove('drop'));
      el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('drop'); const from = +e.dataTransfer.getData('text/x-sheet'); moveSheetTo(from, i); });
      return el;
    }));
  };
  search.addEventListener('input', () => { sideState.q = search.value; renderList(); });
  renderList();
  const hidden = wb.sheets.filter((s) => s.hidden).length;
  return [
    sec(null, h('div', { class: 'side-row' }, search, h('button', { class: 'btn primary', title: 'Nueva hoja', onclick: addSheet }, icon('plus', 15), 'Nueva'))),
    sec(_t('Hojas: {0}', wb.sheets.length) + (hidden ? ' · ' + _t('Ocultas: {0}', hidden) : ''), list),
    h('p', { class: 'side-note' }, 'Haz clic para abrir una hoja, doble clic para cambiarle el nombre y arrástrala para reordenarla. Solo se dibuja la hoja abierta; las demás esperan en memoria para que sus fórmulas sigan funcionando.'),
  ];
}
function sheetMenu(i) {
  const s = wb.sheets[i];
  return [
    { label: 'Cambiar nombre', icon: 'pencil', onClick: () => renameSheet(i) },
    { label: 'Duplicar', icon: 'copy', onClick: () => duplicateSheet(i) },
    { label: s.hidden ? 'Mostrar hoja' : 'Ocultar hoja', icon: s.hidden ? 'eye' : 'eye-off', onClick: () => hideSheet(i, !s.hidden) },
    { label: 'Mover arriba', icon: 'arrow-up', onClick: () => moveSheetTo(i, i - 1) },
    { label: 'Mover abajo', icon: 'arrow-down', onClick: () => moveSheetTo(i, i + 1) },
    '-',
    { label: 'Eliminar hoja', icon: 'trash-2', danger: true, onClick: () => deleteSheet(i) },
  ];
}

/* ---------------- Tabla de datos */
function sideTable() {
  const s = sheet(); const t = s.table;
  if (!t) {
    return [
      sec('Tabla de datos',
        h('p', { class: 'side-note' }, 'Convierte tus datos en una tabla: cabecera con filtros, tipo y validación por columna, filas alternas, fila de totales y fórmulas que usan el nombre de la columna, como =SUMA(Ventas[Importe]). Cada hoja puede tener una tabla.'),
        h('button', { class: 'btn primary wide', onclick: createTable }, icon('table-2', 15), 'Convertir en tabla'),
        h('p', { class: 'side-note' }, 'Se usa la selección o, si solo hay una celda seleccionada, el bloque de datos que la rodea. La primera fila es la cabecera.')),
    ];
  }
  const si = wb.active;
  const nameIn = h('input', { class: 'input', value: t.name, 'data-i18n-skip': '' });
  nameIn.addEventListener('change', () => renameTable(nameIn.value));
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameIn.blur(); });
  const rows = Math.max(0, t.r2 - t.r1);
  const filtered = Object.values(t.cols || {}).some((m) => m.filter?.length);
  const out = [
    sec('Tabla de datos',
      fieldRow('Nombre', nameIn),
      h('div', { class: 'side-meta', 'data-i18n-skip': '' }, `${rangeStr({ r1: t.r1, c1: t.c1, r2: t.r2, c2: t.c2 })} · ${_t('Filas: {0}', rows)}${hidR.size ? ' · ' + _t('Visibles: {0}', rows - hidR.size) : ''}`),
      h('div', { class: 'side-grid2' },
        check('Filas alternas', t.banded !== false, (on) => { pushUndo(); t.banded = on; commitChange(true); }),
        check('Fila de totales', t.footer, (on) => setFooter(on))),
      h('div', { class: 'side-row wrap' },
        h('button', { class: 'btn outline', onclick: addTableRow }, icon('plus', 15), 'Añadir fila'),
        filtered ? h('button', { class: 'btn outline', onclick: clearFilters }, icon('filter-x', 15), 'Quitar filtros') : null,
        h('button', { class: 'btn danger', onclick: removeTable }, icon('table-2', 15), 'Convertir en rango'))),
  ];
  // Columnas
  const colItems = [];
  for (let c = t.c1; c <= t.c2; c++) {
    const m = colMetaGet(t, c); const name = headerName(si, t, c) || colName(c);
    const open = sideState.col === c;
    const badges = [m.type ? COL_TYPES.find((x) => x[0] === m.type)?.[1] : null, m.filter?.length ? 'filtro' : null, isHidCol(c) ? 'oculta' : null, m.formula ? 'fx' : null].filter(Boolean);
    const headEl = h('button', { class: 'col-item' + (open ? ' open' : ''), onclick: () => { sideState.col = open ? null : c; renderSide(true); } },
      icon(open ? 'chevron-down' : 'chevron-right', 14), h('span', { class: 'ci-name', 'data-i18n-skip': '' }, name), h('span', { class: 'ci-col' }, colName(c)),
      ...badges.map((b) => h('span', { class: 'badge' }, b)));
    colItems.push(headEl);
    if (open) colItems.push(columnPanel(t, c, m));
  }
  out.push(sec(_t('Columnas ({0})', t.c2 - t.c1 + 1), ...colItems));
  // Registro: la fila activa como formulario
  if (act.r > t.r1 && act.r <= t.r2 && act.c >= t.c1 && act.c <= t.c2) out.push(recordForm(t, act.r));
  else out.push(sec('Registro', h('p', { class: 'side-note' }, 'Selecciona una celda de la tabla para ver y editar su fila como un formulario.')));
  out.push(h('p', { class: 'side-note' }, _t('En las fórmulas: {0}[Columna] es toda la columna y [@Columna] el valor de la misma fila. Al guardar en .xlsx se convierten en referencias normales y la tabla se guarda como autofiltro, validación de datos y nombre definido, para que Excel la entienda.', t.name)));
  return out;
}
function columnPanel(t, c, m) {
  const listIn = h('textarea', { class: 'input', rows: 3, placeholder: 'Una opción por línea', 'data-i18n-skip': '' }, (m.list || []).join('\n'));
  listIn.addEventListener('change', () => setColumn(c, { list: listIn.value.split(/\n|;/).map((x) => x.trim()).filter(Boolean) }));
  const fIn = h('input', { class: 'input mono', value: showRaw(m.formula || ''), placeholder: isEN() ? '=[@Units]*[@Price]' : '=[@Unidades]*[@Precio]', 'data-i18n-skip': '' });
  const applyF = () => { const v = fIn.value.trim(); if (v && v[0] !== '=') { toast('La fórmula debe empezar por «=»', 'error'); return; } setColumn(c, { formula: v || null }, { refill: !!v }); };
  fIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') applyF(); });
  return h('div', { class: 'col-panel' },
    fieldRow('Tipo', selectEl(COL_TYPES, m.type, (v) => setColumn(c, { type: v || null }))),
    m.type === 'list' ? fieldRow('Opciones', listIn) : null,
    h('div', { class: 'side-grid2' },
      check('Valores únicos', m.unique, (on) => setColumn(c, { unique: on }), 'Marca en rojo los valores repetidos'),
      check('Ocultar', isHidCol(c), (on) => setColumn(c, { hidden: on })),
      check('Resaltar columna', m.band, (on) => setColumn(c, { band: on }), 'Sombrea toda la columna, por ejemplo la de importes')),
    t.footer ? fieldRow('Total', selectEl(TOTALS, m.total, (v) => setColumn(c, { total: v || null }))) : null,
    fieldRow('Fórmula de columna', h('div', { class: 'side-row' }, fIn, h('button', { class: 'btn outline', onclick: applyF }, 'Aplicar'))),
    h('div', { class: 'side-row wrap' },
      h('button', { class: 'btn outline', onclick: () => sortTable(c, false) }, icon('arrow-down-a-z', 15), 'A → Z'),
      h('button', { class: 'btn outline', onclick: () => sortTable(c, true) }, icon('arrow-down-z-a', 15), 'Z → A'),
      h('button', { class: 'btn outline', onclick: (e) => columnMenu(c, e.currentTarget) }, icon('filter', 15), 'Filtrar…')));
}
function recordForm(t, r) {
  const si = wb.active; const s = sheet();
  const fields = [];
  for (let c = t.c1; c <= t.c2; c++) {
    if (isHidCol(c)) continue;
    const m = colMetaGet(t, c); const cell = s.cells[key(r, c)];
    const raw = cell?.v ?? '';
    const isF = typeof raw === 'string' && raw[0] === '=';
    let ctl;
    if (isF) ctl = h('div', { class: 'rec-calc', title: showRaw(raw), 'data-i18n-skip': '' }, cellText(si, r, c));
    else if (m.type === 'list' && m.list?.length) ctl = selectEl([['', '—'], ...m.list.map((o) => [o, o])], m.list.find((o) => o.toLowerCase() === String(raw).toLowerCase()) ?? '', (v) => { pushUndo(); setRaw(r, c, v); commitChange(); });
    else {
      ctl = h('input', { class: 'input', value: cell ? (typeof raw === 'number' ? String(raw) : showRaw(raw)) : '', 'data-i18n-skip': '' });
      ctl.addEventListener('change', () => { pushUndo(); setRaw(r, c, ctl.value); commitChange(); });
    }
    const issue = validationIssue(si, t, r, c, duplicateSets(si, t));
    fields.push(h('label', { class: 'side-field' + (issue ? ' bad' : '') }, h('span', { 'data-i18n-skip': '' }, headerName(si, t, c) || colName(c)), ctl, issue ? h('small', {}, _t(issue)) : null));
  }
  const go = (d) => { let nr = r + d; while (hidR.has(nr)) nr += d; if (nr > t.r1 && nr <= t.r2) moveTo(nr, act.c); };
  return sec(_t('Registro · fila {0}', r + 1),
    h('div', { class: 'side-row' },
      h('button', { class: 'btn outline', title: 'Fila anterior', onclick: () => go(-1) }, icon('chevron-up', 15)),
      h('button', { class: 'btn outline', title: 'Fila siguiente', onclick: () => go(1) }, icon('chevron-down', 15)),
      h('span', { class: 'side-meta' }, _t('{0} de {1}', r - t.r1, t.r2 - t.r1))),
    ...fields);
}

/* ---------------- Hoja */
function sideSheet() {
  const s = sheet();
  const nameIn = h('input', { class: 'input', value: s.name, 'data-i18n-skip': '' });
  nameIn.addEventListener('change', () => renameSheet(wb.active, nameIn.value));
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') nameIn.blur(); });
  const rowsIn = h('input', { class: 'input', type: 'number', min: 1, max: 10000, value: s.rows });
  const colsIn = h('input', { class: 'input', type: 'number', min: 1, max: 702, value: s.cols });
  const apply = () => setGridSize(true, rowsIn.value, colsIn.value);
  rowsIn.addEventListener('change', apply); colsIn.addEventListener('change', apply);
  let formulas = 0;
  for (const cell of Object.values(s.cells)) if (typeof cell.v === 'string' && cell.v[0] === '=') formulas++;
  const u = usedRange(s);
  return [
    sec('Hoja', fieldRow('Nombre', nameIn),
      h('div', { class: 'side-meta' }, _t('{0} celdas con datos · {1} fórmulas · {2} gráficos', Object.keys(s.cells).length, formulas, (s.charts || []).length))),
    sec('Tamaño de la cuadrícula',
      h('div', { class: 'seg' },
        h('button', { class: !s.fixed ? 'on' : '', onclick: () => s.fixed && setGridSize(false) }, 'Automático'),
        h('button', { class: s.fixed ? 'on' : '', onclick: () => !s.fixed && setGridSize(true, Math.max(u ? u.r2 + 1 : 1, 20), Math.max(u ? u.c2 + 1 : 1, 8)) }, 'Fijo')),
      s.fixed ? h('div', { class: 'side-grid2' }, fieldRow('Filas', rowsIn), fieldRow('Columnas', colsIn)) : null,
      s.fixed ? h('button', { class: 'btn outline wide', onclick: () => setGridSize(true, u ? u.r2 + 1 : 1, u ? u.c2 + 1 : 1) }, icon('shrink', 15), 'Ajustar a los datos') : null,
      h('p', { class: 'side-note' }, s.fixed
        ? 'La hoja tiene un tamaño fijo y no crece al moverte: útil para plantillas, formularios e informes. Si insertas filas o columnas, crece; si las eliminas, encoge. En .xlsx se guarda como un nombre definido (AstroGrid).'
        : 'La hoja empieza con 100 filas y 26 columnas y crece sola cuando llegas al borde.')),
    sec('Vista',
      check('Mostrar cuadrícula', s.grid !== false, (on) => { s.grid = on; renderStructure(); setDirty(true); }),
      check('Inmovilizar primera fila', s.freezeRow, (on) => { s.freezeRow = on; renderStructure(); setDirty(true); }),
      check('Inmovilizar primera columna', s.freezeCol, (on) => { s.freezeCol = on; renderStructure(); setDirty(true); }),
      Object.keys(s.hideCols || {}).length ? h('button', { class: 'btn outline wide', onclick: showAllCols }, icon('eye', 15), _t('Mostrar {0} columnas ocultas', Object.keys(s.hideCols).length)) : null),
  ];
}
function hideCols(c1, c2) {
  const s = sheet();
  let visible = 0; for (let c = 0; c < s.cols; c++) if (!isHidCol(c) && (c < c1 || c > c2)) visible++;
  if (!visible) { toast('Tiene que quedar al menos una columna visible', 'error'); return; }
  pushUndo();
  s.hideCols ||= {};
  for (let c = c1; c <= c2; c++) s.hideCols[c] = 1;
  commitChange(true); renderSide();
}
function showAllCols() { const s = sheet(); if (!Object.keys(s.hideCols || {}).length) return; pushUndo(); s.hideCols = {}; commitChange(true); renderSide(); }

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
      { label: 'Tabla', items: [{ type: 'lg', icon: 'table-2', label: 'Tabla de datos', title: 'Convierte la selección en una tabla de datos con filtros, tipos de columna y totales', onClick: createTable }] },
    ] },
    { id: 'data', label: 'Datos', groups: [
      { label: 'Ordenar', items: [{ type: 'lg', icon: 'arrow-down-a-z', label: 'A → Z', onClick: () => sortSel(false) }, { type: 'lg', icon: 'arrow-down-z-a', label: 'Z → A', onClick: () => sortSel(true) }] },
      { label: 'Herramientas', items: [{ type: 'lg', icon: 'copy-minus', label: 'Quitar duplicados', onClick: removeDuplicates },
        { type: 'lg', icon: 'arrow-down-to-line', label: 'Rellenar abajo', title: 'Rellenar hacia abajo (Ctrl+D)', onClick: () => fillDirection('down') }] },
      { label: 'Formato condicional', items: [
        { type: 'lg', icon: 'palette', label: 'Escala de color', onClick: () => addCF('scale') },
        { type: 'lg', icon: 'chart-bar-big', label: 'Barras de datos', onClick: () => addCF('bars') },
        { type: 'lg', icon: 'highlighter', label: 'Resaltar', onClick: (_e, b) => menuPopover(b, [{ label: 'Mayor que…', icon: 'chevron-right', onClick: () => addCF('gt') }, { label: 'Menor que…', icon: 'chevron-left', onClick: () => addCF('lt') }, '-', { label: 'Quitar reglas de la selección', icon: 'trash-2', onClick: clearCF }]) }] },
      { label: 'Tabla de datos', items: [
        { type: 'lg', icon: 'table-2', label: 'Tabla', title: 'Convertir en tabla / opciones de la tabla', onClick: () => (tbl() ? openSide('table') : createTable()) },
        { type: 'col', items: [
          { icon: 'sigma', label: 'Fila de totales', active: () => !!tbl()?.footer, onClick: () => (tbl() ? setFooter(!tbl().footer) : toast('Primero convierte tus datos en una tabla', 'info', 'table-2')) },
          { icon: 'filter-x', label: 'Quitar filtros', onClick: () => (tbl() ? clearFilters() : null) },
          { icon: 'plus', label: 'Añadir fila', onClick: () => (tbl() ? addTableRow() : toast('Primero convierte tus datos en una tabla', 'info', 'table-2')) }] }] },
      { label: 'Importar', items: [{ type: 'lg', icon: 'file-input', label: 'Abrir CSV / XLSX', onClick: openDialog }] },
    ] },
    { id: 'view', label: 'Vista', groups: [
      { label: 'Mostrar', items: [
        { type: 'lg', icon: 'grid-3x3', label: 'Cuadrícula', active: () => sheet().grid !== false, onClick: () => { sheet().grid = sheet().grid === false; renderStructure(); } },
        { type: 'lg', icon: 'panel-top', label: 'Inmovilizar fila', active: () => !!sheet().freezeRow, onClick: () => { sheet().freezeRow = !sheet().freezeRow; renderStructure(); setDirty(true); } },
        { type: 'lg', icon: 'panel-left', label: 'Inmovilizar columna', active: () => !!sheet().freezeCol, onClick: () => { sheet().freezeCol = !sheet().freezeCol; renderStructure(); setDirty(true); } }] },
      { label: 'Paneles', items: [
        { type: 'lg', icon: 'panel-right', label: 'Panel lateral', active: () => sideState.open, onClick: () => toggleSide() },
        { type: 'lg', icon: 'layers', label: 'Hojas', title: 'Gestor de hojas', onClick: () => openSide('sheets') },
        { type: 'lg', icon: 'ruler', label: 'Tamaño de hoja', title: 'Tamaño automático o fijo de la cuadrícula', onClick: () => openSide('sheet') }] },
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
  for (const s of wb.sheets) {
    s.charts ||= []; s.cf ||= []; s.colW ||= {}; s.rowH ||= {};
    const u = usedRange(s); const t = s.table;
    const needR = Math.max(u ? u.r2 + 1 : 1, t ? t.r2 + (t.footer ? 2 : 1) : 1); const needC = Math.max(u ? u.c2 + 1 : 1, t ? t.c2 + 1 : 1);
    if (s.fixed) { s.rows = Math.max(s.rows || 1, needR); s.cols = Math.max(s.cols || 1, needC); }
    else { s.rows = Math.max(s.rows || 100, needR + 19); s.cols = Math.max(s.cols || 26, needC + 2); }
  }
  if (!wb.sheets.some((s) => !s.hidden)) delete wb.sheets[0].hidden;
  if (wb.sheets[wb.active]?.hidden) wb.active = wb.sheets.findIndex((s) => !s.hidden);
  meta.name = name || _t('Sin título'); meta.path = filePath || null; meta.format = format || 'asx';
  tb.setName(meta.name);
  undoStack = []; redoStack = []; clip = null; ants.style.display = 'none';
  sel = { r1: 0, c1: 0, r2: 0, c2: 0 }; act = { r: 0, c: 0 }; anchor = { r: 0, c: 0 };
  recalc(); renderStructure(); setDirty(false);
  wrap.scrollTo(0, 0); wrap.focus();
}
function fromARGB(c) { return c?.argb && c.argb.length >= 6 ? '#' + c.argb.slice(-6) : null; }
function toARGB(hex) { return hex ? 'FF' + hex.replace('#', '').toUpperCase().padStart(6, '0').slice(0, 6) : undefined; }
// «'Hoja 1'!$A$1:$D$9» → { sheet, r1, c1, r2, c2 }
function parseNamedRange(ref) {
  const m = /^(?:'((?:[^']|'')+)'|([^!]+))!\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/i.exec(String(ref || ''));
  if (!m) return null;
  const g = parseRange(`${m[3]}${m[4]}:${m[5] || m[3]}${m[6] || m[4]}`);
  return g && { sheet: (m[1] || m[2]).replace(/''/g, "'"), ...g };
}
async function readXlsx(data) {
  const x = new ExcelJS.Workbook();
  await x.xlsx.load(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  const sheets = [];
  const names = [];
  try { for (const d of x.definedNames.model || []) for (const ref of d.ranges || []) { const g = parseNamedRange(ref); if (g) names.push({ name: d.name, ...g }); } } catch { /* sin nombres definidos */ }
  x.eachSheet((ws) => {
    const s = newSheet(ws.name);
    ws.columns?.forEach((col, i) => { if (col.width) s.colW[i] = Math.round(col.width * 7.2 + 5); if (col.hidden) (s.hideCols ||= {})[i] = 1; });
    if (ws.state === 'hidden' || ws.state === 'veryHidden') s.hidden = true;
    const tab = fromARGB(ws.properties?.tabColor); if (tab) s.color = tab.toLowerCase();
    const grid = names.find((n) => /^AstroGrid_\d+$/i.test(n.name) && n.sheet === ws.name);
    if (grid) { s.fixed = true; s.rows = grid.r2 + 1; s.cols = grid.c2 + 1; }
    const views = ws.views?.[0];
    if (views?.state === 'frozen') { if (views.ySplit >= 1) s.freezeRow = true; if (views.xSplit >= 1) s.freezeCol = true; }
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
    // Un autofiltro de Excel se abre como la tabla de datos de la hoja
    const af = typeof ws.autoFilter === 'string' ? ws.autoFilter : ws.autoFilter?.from ? `${typeof ws.autoFilter.from === 'string' ? ws.autoFilter.from : colName(ws.autoFilter.from.column - 1) + ws.autoFilter.from.row}:${typeof ws.autoFilter.to === 'string' ? ws.autoFilter.to : colName(ws.autoFilter.to.column - 1) + ws.autoFilter.to.row}` : null;
    const g = af ? parseRange(af.replace(/\$/g, '')) : null;
    if (g) {
      if (g.r2 === g.r1) { let r = g.r1 + 1; while ([...Array(g.c2 - g.c1 + 1)].some((_, j) => s.cells[key(r, g.c1 + j)]?.v)) r++; g.r2 = Math.max(g.r1 + 1, r - 1); }
      const named = names.find((n) => n.sheet === ws.name && n.r1 === g.r1 && n.c1 === g.c1 && n.c2 === g.c2 && !/^AstroGrid_/i.test(n.name) && !n.name.startsWith('_'));
      const t = { name: cleanTableName(named?.name || ws.name), r1: g.r1, c1: g.c1, r2: g.r2, c2: g.c2, banded: false, footer: false, cols: {} };
      for (let c = g.c1; c <= g.c2; c++) {
        let dv = null;
        try { dv = ws.getCell(g.r1 + 2, c + 1).dataValidation; } catch { /* sin validación */ }
        const m = {};
        const f0 = String(dv?.formulae?.[0] ?? '');
        if (dv?.type === 'list' && /^".*"$/.test(f0)) { m.type = 'list'; m.list = f0.slice(1, -1).split(',').map((o) => o.trim()).filter(Boolean); }
        else if (dv?.type === 'date') m.type = 'date';
        else if ((dv?.type === 'custom' && /^ISNUMBER\(/i.test(f0)) || dv?.type === 'decimal' || dv?.type === 'whole') {
          const fmt = s.cells[key(g.r1 + 1, c)]?.s?.fmt;
          m.type = fmt === 'eur' || fmt === 'usd' ? 'currency' : fmt === 'percent' ? 'percent' : 'number';
        } else if (dv?.type === 'custom' && /^COUNTIF\(.*\)\s*(=\s*1|<\s*2)$/i.test(f0)) m.unique = true;
        if (Object.keys(m).length) t.cols[c - g.c1] = m;
      }
      s.table = t;
    }
    sheets.push(s);
  });
  // Nombres de tabla únicos en el libro
  const used = new Set();
  for (const s of sheets) if (s.table) { let n = s.table.name; let i = 2; while (used.has(n.toLowerCase())) n = s.table.name + '_' + i++; s.table.name = n; used.add(n.toLowerCase()); }
  if (sheets.length && sheets.every((s) => s.hidden)) delete sheets[0].hidden;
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
      if (typeof cell.v === 'string' && cell.v[0] === '=') wc.value = { formula: toExcelFormula(srefsToA1(cell.v, si, r)), result: res };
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
    // Lo propio de AstroSheets se guarda con elementos nativos de Excel
    if (s.hidden) ws.state = 'hidden';
    if (s.color) ws.properties.tabColor = { argb: toARGB(s.color) };
    for (const c of Object.keys(s.hideCols || {})) ws.getColumn(+c + 1).hidden = true;
    const qn = `'${s.name.slice(0, 31).replace(/'/g, "''")}'!`;
    if (s.fixed) x.definedNames.add(`${qn}$A$1:$${colName(s.cols - 1)}$${s.rows}`, `AstroGrid_${si + 1}`);
    const t = s.table;
    if (t) {
      ws.autoFilter = `${addr(t.r1, t.c1)}:${addr(Math.max(t.r2, t.r1 + 1), t.c2)}`;
      x.definedNames.add(`${qn}$${colName(t.c1)}$${t.r1 + 1}:$${colName(t.c2)}$${Math.max(t.r2, t.r1 + 1) + 1}`, t.name);
      for (const r of filteredRows(si)) ws.getRow(r + 1).hidden = true;
      for (let c = t.c1; c <= t.c2; c++) {
        const m = colMetaGet(t, c);
        const first = `$${colName(c)}$${t.r1 + 2}`; const last = `$${colName(c)}$${t.r2 + 1}`;
        let dv = null;
        if (m.type === 'list' && m.list?.length) { const lst = m.list.join(',').replace(/"/g, ''); if (lst.length <= 250) dv = { type: 'list', allowBlank: true, formulae: [`"${lst}"`] }; }
        else if (['number', 'currency', 'percent'].includes(m.type)) dv = { type: 'decimal', operator: 'between', allowBlank: true, formulae: [-1e15, 1e15], showErrorMessage: true, errorTitle: 'AstroSheets', error: _t('Se esperaba un número') };
        else if (m.type === 'date') dv = { type: 'date', operator: 'greaterThan', allowBlank: true, formulae: [new Date(Date.UTC(1900, 0, 1))], showErrorMessage: true, error: _t('Se esperaba una fecha') };
        else if (m.unique) dv = { type: 'custom', allowBlank: true, formulae: [`COUNTIF(${first}:${last},${colName(c)}${t.r1 + 2})=1`], showErrorMessage: true, error: _t('Valor repetido') };
        if (!dv) continue;
        for (let r = t.r1 + 1; r <= t.r2; r++) ws.getCell(r + 1, c + 1).dataValidation = dv;
      }
    }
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
// Lee el archivo sin tocar el libro abierto: [libro, nombre, ruta, formato]
async function parseFile(f) {
  const ext = extOf(f.name);
  if (ext === 'asx') {
    const j = JSON.parse(decodeText(f.data));
    if (j.format !== 'astro-sheets') throw new Error('No es un libro de AstroSheets');
    return [{ sheets: j.sheets, active: j.active || 0 }, fileBase(f.name), f.path, 'asx'];
  }
  if (ext === 'xlsx') return [await readXlsx(f.data), fileBase(f.name), f.path, 'xlsx'];
  if (['csv', 'tsv', 'txt'].includes(ext)) {
    const s = newSheet(fileBase(f.name).slice(0, 30));
    const rows = parseDelimited(decodeText(f.data).replace(/^﻿/, ''), ext === 'tsv' ? '\t' : null);
    rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') s.cells[key(r, c)] = { v }; }));
    return [{ sheets: [s], active: 0 }, fileBase(f.name), ext === 'csv' ? f.path : null, 'csv'];
  }
  throw new Error('Formato no compatible: .' + ext);
}
async function openFile(f) {
  if (!f) return;
  // Si ya está abierto en otra pestaña, se va a esa pestaña
  const already = f.path ? docs.findIndex((d, i) => (i === curDoc ? meta.path : d.meta?.path) === f.path) : -1;
  if (already >= 0) { switchDoc(already); toast(_t('«{0}» ya estaba abierto', f.name), 'info', 'folder-open'); return; }
  let parsed;
  try { parsed = await parseFile(f); } catch (e) { toast('No se pudo abrir el archivo: ' + e.message, 'error'); return; }
  if (!(await prepareSlot())) return;
  loadWorkbook(...parsed);
  toast(`Abierto «${f.name}»`, 'ok', 'folder-open');
}
async function confirmDiscard() {
  if (!dirty) return true;
  return confirmDialog('Cambios sin guardar', `«${meta.name}» tiene cambios sin guardar. ¿Quieres descartarlos?`, 'Descartar cambios', true);
}
async function openDialog() { openFile(await astro.file.open({ filters: OPEN_FILTERS })); }
async function openPath(p) { backstage.close(); try { openFile(await astro.file.read(p)); } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); } }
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
    if (!exportOnly && fmt !== 'csv') {
      meta.path = r.path; meta.format = fmt; meta.name = fileBase(r.name); tb.setName(meta.name); setDirty(false);
      // La copia de recuperación se borra cuando no queda ningún libro con cambios
      if (!docs.some((_, i) => docDirty(i))) astro.store.set('sheets-recovery', null);
    }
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
function setDirty(d) {
  dirty = d; tb.setDirty(d);
  astro.setDirty(d || docs.some((x, i) => i !== curDoc && x.dirty));
  document.title = `${d ? '● ' : ''}${meta.name} — AstroSheets`;
  renderDocTabs();
}
async function newFromTemplate(t) {
  if (!(await prepareSlot())) return;
  backstage.close();
  loadWorkbook(t.build(), t.id === 'blank' ? _t('Sin título') : _t(t.name));
}

/* ============================================================ Varios libros en pestañas
   El libro activo vive en las variables de siempre (wb, meta, dirty, undoStack…);
   los demás guardan aquí una foto de su estado. Las pestañas se ven en la barra de
   título solo cuando hay dos libros o más.                                           */
const docs = [{}];
let curDoc = 0;
let useTabs = true; // Opciones → «Abrir archivos en pestañas»
const docDirty = (i) => (i === curDoc ? dirty : !!docs[i]?.dirty);
const docName = (i) => (i === curDoc ? meta.name : docs[i]?.meta?.name || '');
const docPath = (i) => (i === curDoc ? meta.path : docs[i]?.meta?.path);
function captureDoc() {
  if (editing) commitEdit();
  docs[curDoc] = { wb, meta: { ...meta }, dirty, undo: undoStack, redo: redoStack, sel: { ...sel }, act: { ...act }, anchor: { ...anchor }, zoom, scroll: [wrap.scrollLeft, wrap.scrollTop], col: sideState.col };
}
function restoreDoc(d) {
  if (editing) endEdit();
  wb = d.wb; Object.assign(meta, d.meta);
  undoStack = d.undo || []; redoStack = d.redo || [];
  sel = d.sel || { r1: 0, c1: 0, r2: 0, c2: 0 }; act = d.act || { r: 0, c: 0 }; anchor = d.anchor || { r: 0, c: 0 };
  clip = null; ants.style.display = 'none'; sideState.col = d.col ?? null;
  recalc(); renderStructure(); setZoom(d.zoom || 1);
  tb.setName(meta.name); setDirty(!!d.dirty);
  wrap.scrollTo(d.scroll?.[0] || 0, d.scroll?.[1] || 0);
  renderSide(true); ribbon.update();
}
function switchDoc(i) {
  if (i === curDoc || !docs[i]) return;
  captureDoc(); curDoc = i; restoreDoc(docs[i]);
  wrap.focus({ preventScroll: true });
}
// Libro recién abierto y sin tocar: se puede sustituir sin abrir otra pestaña
const isPristine = () => !dirty && !meta.path && wb.sheets.length === 1 && !Object.keys(wb.sheets[0].cells).length;
// Dónde abrir un libro: en una pestaña nueva (o en la actual si está vacía). false si el usuario cancela.
async function prepareSlot() {
  if (useTabs && !isPristine()) { captureDoc(); docs.push({}); curDoc = docs.length - 1; return true; }
  return confirmDiscard();
}
function newDoc() { if (isPristine()) return; captureDoc(); docs.push({}); curDoc = docs.length - 1; loadWorkbook(SHEET_TEMPLATES[0].build(), _t('Sin título')); }
async function closeDoc(i) {
  if (docDirty(i)) {
    switchDoc(i);
    const r = await askSaveChanges(meta.name);
    if (r === 'cancel') return false;
    if (r === 'save') { await save(); if (dirty) return false; }
  }
  if (docs.length === 1) { loadWorkbook(SHEET_TEMPLATES[0].build(), _t('Sin título')); return true; }
  docs.splice(i, 1);
  if (i === curDoc) { curDoc = Math.min(i, docs.length - 1); restoreDoc(docs[curDoc]); } else { if (i < curDoc) curDoc--; setDirty(dirty); }
  return true;
}
// Al cerrar la ventana: pregunta por cada libro con cambios
async function confirmCloseAll() {
  for (let i = 0; i < docs.length; i++) {
    if (!docDirty(i)) continue;
    switchDoc(i);
    const r = await askSaveChanges(meta.name);
    if (r === 'cancel') return false;
    if (r === 'save') { await save(); if (dirty) return false; }
  }
  await markRecoveryDiscarded('sheets-recovery');
  return true;
}
function renderDocTabs() {
  if (docs.length < 2) { tb.setTabs(null); return; }
  tb.setTabs([...docs.map((_, i) => {
    const el = h('div', { class: 'doc-tab' + (i === curDoc ? ' active' : ''), title: docPath(i) || docName(i), 'data-i18n-skip': '' },
      docDirty(i) ? h('span', { class: 'dt-dot', title: _t('Cambios sin guardar') }) : null,
      h('span', { class: 'dt-name' }, docName(i)),
      h('span', { class: 'dt-close', title: _t('Cerrar'), onclick: (e) => { e.stopPropagation(); closeDoc(i); } }, icon('x')));
    el.addEventListener('click', () => switchDoc(i));
    el.addEventListener('auxclick', (e) => { if (e.button === 1) closeDoc(i); });
    return el;
  }), h('button', { class: 'icon-btn doc-tab-add', title: _t('Nuevo libro en otra pestaña'), onclick: newDoc }, icon('plus'))]);
  tb.el.querySelector('.doc-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
// Copia automática de los cambios sin guardar (de todos los libros abiertos)
const RECOVERY = {
  key: 'sheets-recovery', recoveryKey: 'sheets-recovery',
  isValid: (r) => !!(r?.wb || r?.docs?.length),
  restore: async (r) => {
    backstage.close();
    for (const d of r.docs || [{ wb: r.wb, name: r.name }]) { if (!(await prepareSlot())) return; loadWorkbook(d.wb, d.name); setDirty(true); }
  },
};
function openSettings() {
  backstage.close();
  settingsDialog({ appId: 'sheets', ribbon, sections: [{ title: 'AstroSheets', rows: [
    settingRow('Abrir archivos en pestañas', 'Cada libro en su pestaña. Si lo desactivas, abrir un archivo sustituye al libro actual (como antes).', settingSwitch(useTabs, (v) => { useTabs = v; setPref('tabs', v); })),
    settingRow('Panel lateral', 'Hojas, tabla de datos y opciones de la hoja (también con el botón de la barra de estado).', settingSwitch(sideState.open, (v) => { if (v !== sideState.open) toggleSide(); })),
  ] }] });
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
    { id: 'recent', label: 'Recientes', icon: 'clock', render: recentSection('sheets', openPath, recoveryAccess(() => RECOVERY)) },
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
    { id: 'options', label: 'Opciones', icon: 'settings', action: openSettings },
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
    { label: 'Convertir en tabla de datos', icon: 'table-2', run: createTable },
    { label: 'Panel lateral', icon: 'panel-right', run: () => toggleSide() },
    { label: 'Gestor de hojas', icon: 'layers', run: () => openSide('sheets') },
    { label: 'Tamaño de la hoja (automático o fijo)', icon: 'ruler', run: () => openSide('sheet') },
    { label: 'Mostrar columnas ocultas', icon: 'eye', run: showAllCols },
    { label: 'Buscar y reemplazar', icon: 'search', kbd: 'Ctrl+F', run: findDialog },
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: async () => { await cycleTheme(); renderCharts(true); } },
    { label: 'Opciones', icon: 'settings', run: openSettings },
    { label: 'Nuevo libro en otra pestaña', icon: 'plus', run: newDoc },
    { label: 'Acerca de AstroSheets', icon: 'info', run: () => aboutDialog('sheets') },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) return;
  const k = e.key.toLowerCase();
  if (editing && !['s'].includes(k)) return;
  const act2 = { s: () => save(), o: openDialog, n: () => backstage.open('new'), p: () => (e.shiftKey ? openPalette() : (buildPrint(), window.print())), f: findDialog, h: findDialog,
    z: () => (e.shiftKey ? redo() : undo()), y: redo,
    w: () => closeDoc(curDoc), tab: () => docs.length > 1 && switchDoc((curDoc + (e.shiftKey ? docs.length - 1 : 1)) % docs.length), '=': () => setZoom(zoom + 0.1), '-': () => setZoom(zoom - 0.1), '0': () => setZoom(1) }[k];
  if (act2 && !(k === 'z' && document.activeElement !== wrap && document.activeElement !== document.body)) { e.preventDefault(); act2(); }
});
wrap.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1)); } }, { passive: false });
window.addEventListener('resize', debounce(() => updateSelection(), 100));

/* ============================================================ Arranque */
enableFileDrop((f) => openFile(f));
astro.onOpenFile(openPath);
setInterval(() => {
  const list = docs.map((d, i) => (i === curDoc ? { wb, name: meta.name, dirty } : { wb: d.wb, name: d.meta?.name, dirty: d.dirty })).filter((d) => d.dirty && d.wb);
  if (list.length) astro.store.set('sheets-recovery', { docs: list.map((d) => ({ wb: d.wb, name: d.name })), name: list.map((d) => d.name).join(', '), time: Date.now() });
}, 15000);
useTabs = (await getPrefs({ tabs: true })).tabs !== false;
loadWorkbook(SHEET_TEMPLATES[0].build(), _t('Sin título'));
{
  // Panel lateral: se recuerda abierto o cerrado; la primera vez se abre si la ventana es ancha
  const pref = await astro.store.get('sheets-side');
  sideState.open = pref ? !!pref.open : innerWidth >= 1280;
  if (pref?.tab) sideState.tab = pref.tab;
  renderSide(true);
  renderTabs();
}
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
// Sin diálogo de recuperación al abrir: ver startDocApp (shared/ui.js)
await startDocApp({ ribbon, backstage, isDirty: () => docs.some((_, i) => docDirty(i)), getName: () => meta.name, save, skipStart: !!pendingPath, confirmClose: confirmCloseAll, ...RECOVERY });
void escapeHTML; void FUNCTIONS;
// Ganchos para las pruebas automáticas (scripts/selftest.cjs).
globalThis.__astroTest = {
  writeXlsx, readXlsx, toCSV, loadWorkbook, seriesNext, serialize, openFile,
  wb: () => wb, val: (r, c) => display(val(r, c)), raw: (r, c) => sheet().cells[key(r, c)]?.v,
  select: (r1, c1, r2 = r1, c2 = c1) => selectRange({ r1, c1, r2, c2 }, { r: r1, c: c1 }),
  type: (r, c, v) => { act = { r, c }; startEdit(v, 'enter'); commitEdit(); },
  createTable, removeTable, setFooter, setColumn, setFilter, clearFilters, sortTable, addTableRow, renameTable,
  setGridSize, hideSheet, setSheetColor, moveSheetTo, duplicateSheet, switchSheet, addSheet, hideCols, showAllCols,
  insertRows, deleteRows, insertCols, deleteCols, openSide, toggleSide, sideState, undo, hidden: () => [...hidR],
  docs: () => docs.map((_, i) => ({ name: docName(i), dirty: docDirty(i), path: docPath(i) })), cur: () => curDoc, switchDoc, closeDoc, newDoc,
  newFromTemplate: (id) => newFromTemplate(SHEET_TEMPLATES.find((t) => t.id === id)), isDirty: () => dirty, meta: () => ({ ...meta }),
};
