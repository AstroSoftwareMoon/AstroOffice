import { locale, isEN, t } from '../../shared/i18n.js';
// Motor de fórmulas de AstroSheets: tokenizador, analizador (Pratt) y evaluador.
// Admite nombres de función en inglés y en español (SUM / SUMA, IF / SI…),
// separadores «,» y «;», referencias absolutas ($A$1), rangos y otras hojas (Hoja2!A1).
// También entiende referencias estructuradas a la tabla de datos de una hoja, con la
// misma sintaxis que las tablas de Excel: Ventas[Importe], Ventas[@Importe] y [@Importe].

/* ------------------------------------------------------------ Direcciones */
export function colName(c) {
  let s = '';
  for (c += 1; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s;
  return s;
}
export function colIndex(name) {
  let n = 0;
  for (const ch of name.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
export const addr = (r, c) => colName(c) + (r + 1);
export function parseAddr(a) {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(a.trim());
  return m ? { r: +m[2] - 1, c: colIndex(m[1]) } : null;
}
export function parseRange(s) {
  const [a, b] = s.split(':');
  const p = parseAddr(a); const q = b ? parseAddr(b) : p;
  if (!p || !q) return null;
  return { r1: Math.min(p.r, q.r), c1: Math.min(p.c, q.c), r2: Math.max(p.r, q.r), c2: Math.max(p.c, q.c) };
}
export const rangeStr = (g) => (g.r1 === g.r2 && g.c1 === g.c2 ? addr(g.r1, g.c1) : `${addr(g.r1, g.c1)}:${addr(g.r2, g.c2)}`);

/* ------------------------------------------------------------- Errores */
export class FErr { constructor(code) { this.code = code; } toString() { return this.code; } }
const E = { div0: new FErr('#DIV/0!'), value: new FErr('#VALUE!'), ref: new FErr('#REF!'), name: new FErr('#NAME?'), na: new FErr('#N/A'), num: new FErr('#NUM!'), circ: new FErr('#CIRC!') };
export const ERRORS = E;
const isErr = (v) => v instanceof FErr;

/* ------------------------------------------------------------ Tokenizer */
// Tabla[Columna] · Tabla[@Columna] · [@Columna] · [@[Columna con espacios]]
const SREF_RE = /^([A-Za-zÀ-ÿ_][\wÀ-ÿ.]*)?\[(?:@\[([^[\]]+)\]|(@?)([^[\]]+))\]/;
const REF_RE = /^(?:(?:'([^']+)'|([A-Za-z_][\wÀ-ÿ.]*))!)?(\$?[A-Za-z]{1,3}\$?\d+)(?::(\$?[A-Za-z]{1,3}\$?\d+))?/;
export function tokenize(src) {
  const t = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    const rest = src.slice(i);
    let m;
    if ((m = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(rest)) || (m = /^\.\d+/.exec(rest))) { t.push({ t: 'num', v: parseFloat(m[0]), s: i, e: i + m[0].length }); i += m[0].length; continue; }
    if (ch === '"') {
      let j = i + 1; let s = '';
      while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; }
      t.push({ t: 'str', v: s, s: i, e: j + 1 }); i = j + 1; continue;
    }
    if ((m = /^#(?:REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)/i.exec(rest))) { t.push({ t: 'errlit', v: m[0].toUpperCase(), s: i, e: i + m[0].length }); i += m[0].length; continue; }
    if ((m = SREF_RE.exec(rest))) {
      t.push({ t: 'sref', table: m[1] || null, row: !!(m[2] || m[3]), col: (m[2] || m[4]).trim(), s: i, e: i + m[0].length }); i += m[0].length; continue;
    }
    if ((m = REF_RE.exec(rest)) && !/^[(\w]/.test(rest.slice(m[0].length))) {
      t.push({ t: 'ref', sheet: m[1] || m[2] || null, a: m[3], b: m[4] || null, s: i, e: i + m[0].length }); i += m[0].length; continue;
    }
    if ((m = /^[A-Za-zÀ-ÿ_][\wÀ-ÿ.]*/.exec(rest))) {
      const word = m[0];
      const after = rest.slice(word.length).trimStart();
      if (after[0] === '(') t.push({ t: 'fn', v: word.toUpperCase(), s: i, e: i + word.length });
      else t.push({ t: 'name', v: word.toUpperCase(), s: i, e: i + word.length });
      i += word.length; continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '<>'].includes(two)) { t.push({ t: 'op', v: two, s: i, e: i + 2 }); i += 2; continue; }
    if ('+-*/^&=<>%'.includes(ch)) { t.push({ t: 'op', v: ch, s: i, e: i + 1 }); i++; continue; }
    if (ch === '(' || ch === ')') { t.push({ t: ch, s: i, e: i + 1 }); i++; continue; }
    if (ch === ',' || ch === ';') { t.push({ t: 'sep', s: i, e: i + 1 }); i++; continue; }
    throw new FErr('#ERROR!');
  }
  return t;
}

/* --------------------------------------------------------------- Parser */
const BP = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
// Coma decimal al estilo del Excel en español: si la fórmula usa «;» para separar
// argumentos, o no llama a funciones, «2,5» se interpreta como 2.5.
export function normalizeDecimals(src) {
  // Fuera de paréntesis una coma entre cifras siempre es decimal; dentro, solo si se usa «;» como separador.
  const semi = src.includes(';');
  let out = ''; let inStr = false; let depth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '"') inStr = !inStr;
    if (!inStr) { if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1); }
    if (!inStr && ch === ',' && (depth === 0 || semi) && /\d/.test(src[i - 1] || '') && /\d/.test(src[i + 1] || '')) {
      const word = src.slice(0, i).match(/[A-Za-z$]*\$?\d*$/)[0];
      if (!/[A-Za-z]/.test(word)) { out += '.'; continue; } // no tocar «A1,2» (referencia seguida de argumento)
    }
    out += ch;
  }
  return out;
}
export function parse(src) {
  src = normalizeDecimals(src);
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  function expr(rbp = 0) {
    let left = prefix(next());
    for (;;) {
      const tk = peek();
      if (!tk) break;
      if (tk.t === 'op' && tk.v === '%') { p++; left = { k: 'pct', x: left }; continue; }
      if (tk.t !== 'op' || !(tk.v in BP)) break;
      const bp = BP[tk.v];
      if (bp <= rbp) break;
      p++;
      left = { k: 'bin', op: tk.v, a: left, b: expr(tk.v === '^' ? bp - 1 : bp) };
    }
    return left;
  }
  function prefix(tk) {
    if (!tk) throw new FErr('#ERROR!');
    switch (tk.t) {
      case 'num': return { k: 'num', v: tk.v };
      case 'str': return { k: 'str', v: tk.v };
      case 'errlit': return { k: 'err', v: Object.values(E).find((x) => x.code === tk.v) || new FErr(tk.v) };
      case 'sref': return { k: 'sref', table: tk.table, row: tk.row, col: tk.col };
      case 'ref': return tk.b ? { k: 'range', sheet: tk.sheet, a: tk.a, b: tk.b } : { k: 'ref', sheet: tk.sheet, a: tk.a };
      case 'name': {
        if (['TRUE', 'VERDADERO'].includes(tk.v)) return { k: 'bool', v: true };
        if (['FALSE', 'FALSO'].includes(tk.v)) return { k: 'bool', v: false };
        return { k: 'err', v: E.name };
      }
      case 'fn': {
        if (next()?.t !== '(') throw new FErr('#ERROR!');
        const args = [];
        if (peek()?.t !== ')') {
          for (;;) {
            if (peek()?.t === 'sep') { args.push({ k: 'empty' }); p++; continue; }
            args.push(expr());
            if (peek()?.t === 'sep') { p++; if (peek()?.t === ')') args.push({ k: 'empty' }); continue; }
            break;
          }
        }
        if (next()?.t !== ')') throw new FErr('#ERROR!');
        return { k: 'fn', name: tk.v, args };
      }
      case 'op':
        if (tk.v === '-') return { k: 'neg', x: expr(5) };
        if (tk.v === '+') return expr(5);
        break;
      case '(': { const e = expr(); if (next()?.t !== ')') throw new FErr('#ERROR!'); return e; }
      default: break;
    }
    throw new FErr('#ERROR!');
  }
  const ast = expr();
  if (p < toks.length) throw new FErr('#ERROR!');
  return ast;
}

/* ------------------------------------------------------------ Coerción */
const EPOCH = Date.UTC(1899, 11, 30);
export const dateToSerial = (d) => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()) - EPOCH) / 86400000;
export const serialToDate = (n) => { const d = new Date(EPOCH + n * 86400000); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()); };
function num(v) {
  if (isErr(v)) throw v;
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return dateToSerial(v);
  const s = String(v).trim().replace(',', '.');
  if (s !== '' && !isNaN(+s)) return +s;
  throw E.value;
}
function str(v) {
  if (isErr(v)) throw v;
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'VERDADERO' : 'FALSO';
  if (v instanceof Date) return v.toLocaleDateString(locale());
  if (typeof v === 'number') return String(+v.toPrecision(15));
  return String(v);
}
function bool(v) {
  if (isErr(v)) throw v;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (v == null || v === '') return false;
  const s = String(v).toUpperCase();
  if (s === 'TRUE' || s === 'VERDADERO') return true;
  if (s === 'FALSE' || s === 'FALSO') return false;
  throw E.value;
}
const isRange = (v) => v && v.range === true;
function flat(args) {
  const out = [];
  for (const a of args) {
    if (isRange(a)) for (const row of a.values) for (const x of row) out.push(x);
    else out.push(a);
  }
  return out;
}
const nums = (args) => {
  const out = [];
  for (const a of args) {
    if (isRange(a)) { for (const row of a.values) for (const x of row) { if (isErr(x)) throw x; if (typeof x === 'number') out.push(x); else if (x instanceof Date) out.push(dateToSerial(x)); } }
    else out.push(num(a));
  }
  return out;
};

function criteria(c) {
  if (typeof c === 'number') return (v) => typeof v === 'number' && v === c;
  const s = str(c);
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(s);
  const op = m[1] || '=';
  const rhs = m[2];
  const rn = rhs.trim() !== '' && !isNaN(+rhs.replace(',', '.')) ? +rhs.replace(',', '.') : null;
  const wild = op === '=' && /[*?]/.test(rhs) ? new RegExp('^' + rhs.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null;
  return (v) => {
    if (wild) return wild.test(str(v));
    if (rn != null && (typeof v === 'number' || v instanceof Date)) {
      const x = typeof v === 'number' ? v : dateToSerial(v);
      return { '=': x === rn, '<>': x !== rn, '<': x < rn, '>': x > rn, '<=': x <= rn, '>=': x >= rn }[op];
    }
    const a = str(v).toLowerCase(); const b = rhs.toLowerCase();
    if (op === '=') return a === b;
    if (op === '<>') return a !== b;
    if (rn != null) return false;
    return { '<': a < b, '>': a > b, '<=': a <= b, '>=': a >= b }[op];
  };
}
const grid = (v) => (isRange(v) ? v.values : [[v]]);
const round = (x, d) => { const f = 10 ** d; return Math.round((x + Number.EPSILON * Math.sign(x)) * f) / f; };

/* ------------------------------------------------------------ Funciones
   Cada entrada: [nombre canónico (inglés), alias en español, descripción, firma, implementación] */
const DEFS = [
  ['SUM', 'SUMA', 'Suma de valores', 'SUMA(número1; [número2]; …)', (a) => nums(a).reduce((s, x) => s + x, 0)],
  ['AVERAGE', 'PROMEDIO', 'Media aritmética', 'PROMEDIO(número1; …)', (a) => { const n = nums(a); if (!n.length) throw E.div0; return n.reduce((s, x) => s + x, 0) / n.length; }],
  ['MIN', 'MIN', 'Valor mínimo', 'MIN(número1; …)', (a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; }],
  ['MAX', 'MAX', 'Valor máximo', 'MAX(número1; …)', (a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; }],
  ['COUNT', 'CONTAR', 'Cuenta celdas con números', 'CONTAR(valor1; …)', (a) => flat(a).filter((x) => typeof x === 'number' || x instanceof Date).length],
  ['COUNTA', 'CONTARA', 'Cuenta celdas no vacías', 'CONTARA(valor1; …)', (a) => flat(a).filter((x) => x !== '' && x != null).length],
  ['COUNTBLANK', 'CONTAR.BLANCO', 'Cuenta celdas vacías', 'CONTAR.BLANCO(rango)', (a) => flat(a).filter((x) => x === '' || x == null).length],
  ['PRODUCT', 'PRODUCTO', 'Multiplica valores', 'PRODUCTO(número1; …)', (a) => nums(a).reduce((s, x) => s * x, 1)],
  ['MEDIAN', 'MEDIANA', 'Mediana', 'MEDIANA(número1; …)', (a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw E.num; const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; }],
  ['MODE', 'MODA', 'Valor más frecuente', 'MODA(número1; …)', (a) => { const c = new Map(); let best = null; let bc = 1; for (const x of nums(a)) { const k = (c.get(x) || 0) + 1; c.set(x, k); if (k > bc) { bc = k; best = x; } } if (best == null) throw E.na; return best; }],
  ['STDEV', 'DESVEST', 'Desviación estándar (muestra)', 'DESVEST(número1; …)', (a) => { const n = nums(a); if (n.length < 2) throw E.div0; const m = n.reduce((s, x) => s + x, 0) / n.length; return Math.sqrt(n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1)); }],
  ['VAR', 'VAR', 'Varianza (muestra)', 'VAR(número1; …)', (a) => { const n = nums(a); if (n.length < 2) throw E.div0; const m = n.reduce((s, x) => s + x, 0) / n.length; return n.reduce((s, x) => s + (x - m) ** 2, 0) / (n.length - 1); }],
  ['LARGE', 'K.ESIMO.MAYOR', 'k-ésimo valor mayor', 'K.ESIMO.MAYOR(rango; k)', ([r, k]) => { const n = nums([r]).sort((x, y) => y - x); const v = n[num(k) - 1]; if (v == null) throw E.num; return v; }],
  ['SMALL', 'K.ESIMO.MENOR', 'k-ésimo valor menor', 'K.ESIMO.MENOR(rango; k)', ([r, k]) => { const n = nums([r]).sort((x, y) => x - y); const v = n[num(k) - 1]; if (v == null) throw E.num; return v; }],
  ['RANK', 'JERARQUIA', 'Posición de un número en una lista', 'JERARQUIA(número; rango; [orden])', ([x, r, o]) => { const n = nums([r]).sort((p, q) => (o && num(o) ? p - q : q - p)); const i = n.indexOf(num(x)); if (i < 0) throw E.na; return i + 1; }],
  ['SUMIF', 'SUMAR.SI', 'Suma si se cumple un criterio', 'SUMAR.SI(rango; criterio; [rango_suma])', ([r, c, s]) => { const f = criteria(c); const g = grid(r); const sg = s ? grid(s) : g; let t = 0; g.forEach((row, i) => row.forEach((v, j) => { if (f(v)) { const x = sg[i]?.[j]; if (typeof x === 'number') t += x; } })); return t; }],
  ['COUNTIF', 'CONTAR.SI', 'Cuenta si se cumple un criterio', 'CONTAR.SI(rango; criterio)', ([r, c]) => { const f = criteria(c); return flat([r]).filter(f).length; }],
  ['AVERAGEIF', 'PROMEDIO.SI', 'Promedio si se cumple un criterio', 'PROMEDIO.SI(rango; criterio; [rango_promedio])', ([r, c, s]) => { const f = criteria(c); const g = grid(r); const sg = s ? grid(s) : g; let t = 0; let n = 0; g.forEach((row, i) => row.forEach((v, j) => { if (f(v)) { const x = sg[i]?.[j]; if (typeof x === 'number') { t += x; n++; } } })); if (!n) throw E.div0; return t / n; }],
  ['SUMIFS', 'SUMAR.SI.CONJUNTO', 'Suma con varios criterios', 'SUMAR.SI.CONJUNTO(rango_suma; rango1; criterio1; …)', ([s, ...rest]) => { const sg = grid(s); let t = 0; sg.forEach((row, i) => row.forEach((x, j) => { for (let k = 0; k < rest.length; k += 2) if (!criteria(rest[k + 1])(grid(rest[k])[i]?.[j])) return; if (typeof x === 'number') t += x; })); return t; }],
  ['COUNTIFS', 'CONTAR.SI.CONJUNTO', 'Cuenta con varios criterios', 'CONTAR.SI.CONJUNTO(rango1; criterio1; …)', (rest) => { const g0 = grid(rest[0]); let n = 0; g0.forEach((row, i) => row.forEach((_x, j) => { for (let k = 0; k < rest.length; k += 2) if (!criteria(rest[k + 1])(grid(rest[k])[i]?.[j])) return; n++; })); return n; }],
  ['IF', 'SI', 'Devuelve un valor u otro según una condición', 'SI(prueba; si_verdadero; [si_falso])', null],
  ['IFERROR', 'SI.ERROR', 'Valor alternativo si hay error', 'SI.ERROR(valor; si_error)', null],
  ['IFS', 'SI.CONJUNTO', 'Varias condiciones', 'SI.CONJUNTO(prueba1; valor1; …)', null],
  ['AND', 'Y', 'Verdadero si todos lo son', 'Y(lógico1; …)', (a) => flat(a).every((x) => bool(x))],
  ['OR', 'O', 'Verdadero si alguno lo es', 'O(lógico1; …)', (a) => flat(a).some((x) => bool(x))],
  ['NOT', 'NO', 'Invierte un valor lógico', 'NO(lógico)', ([x]) => !bool(x)],
  ['XOR', 'XO', 'O exclusivo', 'XO(lógico1; …)', (a) => flat(a).filter((x) => bool(x)).length % 2 === 1],
  ['ABS', 'ABS', 'Valor absoluto', 'ABS(número)', ([x]) => Math.abs(num(x))],
  ['ROUND', 'REDONDEAR', 'Redondea a n decimales', 'REDONDEAR(número; decimales)', ([x, d]) => round(num(x), d == null ? 0 : num(d))],
  ['ROUNDUP', 'REDONDEAR.MAS', 'Redondea hacia arriba', 'REDONDEAR.MAS(número; decimales)', ([x, d]) => { const f = 10 ** (d == null ? 0 : num(d)); const v = num(x); return Math.sign(v) * Math.ceil(Math.abs(v) * f - 1e-9) / f; }],
  ['ROUNDDOWN', 'REDONDEAR.MENOS', 'Redondea hacia abajo', 'REDONDEAR.MENOS(número; decimales)', ([x, d]) => { const f = 10 ** (d == null ? 0 : num(d)); const v = num(x); return Math.sign(v) * Math.floor(Math.abs(v) * f + 1e-9) / f; }],
  ['INT', 'ENTERO', 'Parte entera', 'ENTERO(número)', ([x]) => Math.floor(num(x))],
  ['TRUNC', 'TRUNCAR', 'Trunca decimales', 'TRUNCAR(número; [decimales])', ([x, d]) => { const f = 10 ** (d == null ? 0 : num(d)); return Math.trunc(num(x) * f) / f; }],
  ['CEILING', 'MULTIPLO.SUPERIOR', 'Redondea al múltiplo superior', 'MULTIPLO.SUPERIOR(número; múltiplo)', ([x, m]) => { const k = m == null ? 1 : num(m); return k ? Math.ceil(num(x) / k) * k : 0; }],
  ['FLOOR', 'MULTIPLO.INFERIOR', 'Redondea al múltiplo inferior', 'MULTIPLO.INFERIOR(número; múltiplo)', ([x, m]) => { const k = m == null ? 1 : num(m); return k ? Math.floor(num(x) / k) * k : 0; }],
  ['MOD', 'RESIDUO', 'Resto de la división', 'RESIDUO(número; divisor)', ([x, y]) => { const d = num(y); if (!d) throw E.div0; const n = num(x); return n - d * Math.floor(n / d); }],
  ['POWER', 'POTENCIA', 'Potencia', 'POTENCIA(número; potencia)', ([x, y]) => num(x) ** num(y)],
  ['SQRT', 'RAIZ', 'Raíz cuadrada', 'RAIZ(número)', ([x]) => { const n = num(x); if (n < 0) throw E.num; return Math.sqrt(n); }],
  ['EXP', 'EXP', 'e elevado a un número', 'EXP(número)', ([x]) => Math.exp(num(x))],
  ['LN', 'LN', 'Logaritmo natural', 'LN(número)', ([x]) => { const n = num(x); if (n <= 0) throw E.num; return Math.log(n); }],
  ['LOG10', 'LOG10', 'Logaritmo en base 10', 'LOG10(número)', ([x]) => Math.log10(num(x))],
  ['PI', 'PI', 'Número π', 'PI()', () => Math.PI],
  ['RAND', 'ALEATORIO', 'Número aleatorio entre 0 y 1', 'ALEATORIO()', () => Math.random()],
  ['RANDBETWEEN', 'ALEATORIO.ENTRE', 'Entero aleatorio entre dos valores', 'ALEATORIO.ENTRE(inferior; superior)', ([a, b]) => { const lo = Math.ceil(num(a)); const hi = Math.floor(num(b)); return lo + Math.floor(Math.random() * (hi - lo + 1)); }],
  ['SIGN', 'SIGNO', 'Signo de un número', 'SIGNO(número)', ([x]) => Math.sign(num(x))],
  ['SUMPRODUCT', 'SUMAPRODUCTO', 'Suma de productos de rangos', 'SUMAPRODUCTO(rango1; rango2; …)', (a) => { const gs = a.map(grid); let t = 0; gs[0].forEach((row, i) => row.forEach((_x, j) => { let p = 1; for (const g of gs) { const v = g[i]?.[j]; p *= typeof v === 'number' ? v : 0; } t += p; })); return t; }],
  ['CONCAT', 'CONCAT', 'Une textos', 'CONCAT(texto1; …)', (a) => flat(a).map(str).join('')],
  ['CONCATENATE', 'CONCATENAR', 'Une textos', 'CONCATENAR(texto1; …)', (a) => flat(a).map(str).join('')],
  ['TEXTJOIN', 'UNIRCADENAS', 'Une textos con un delimitador', 'UNIRCADENAS(delimitador; ignorar_vacías; texto1; …)', ([d, ig, ...r]) => flat(r).filter((x) => !(bool(ig) && (x === '' || x == null))).map(str).join(str(d))],
  ['LEN', 'LARGO', 'Número de caracteres', 'LARGO(texto)', ([x]) => str(x).length],
  ['UPPER', 'MAYUSC', 'Convierte a mayúsculas', 'MAYUSC(texto)', ([x]) => str(x).toUpperCase()],
  ['LOWER', 'MINUSC', 'Convierte a minúsculas', 'MINUSC(texto)', ([x]) => str(x).toLowerCase()],
  ['PROPER', 'NOMPROPIO', 'Primera letra en mayúscula', 'NOMPROPIO(texto)', ([x]) => str(x).toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())],
  ['TRIM', 'ESPACIOS', 'Quita espacios sobrantes', 'ESPACIOS(texto)', ([x]) => str(x).trim().replace(/\s+/g, ' ')],
  ['LEFT', 'IZQUIERDA', 'Caracteres de la izquierda', 'IZQUIERDA(texto; [n])', ([x, n]) => str(x).slice(0, n == null ? 1 : num(n))],
  ['RIGHT', 'DERECHA', 'Caracteres de la derecha', 'DERECHA(texto; [n])', ([x, n]) => { const k = n == null ? 1 : num(n); return k ? str(x).slice(-k) : ''; }],
  ['MID', 'EXTRAE', 'Extrae caracteres', 'EXTRAE(texto; inicio; n)', ([x, s, n]) => str(x).substr(num(s) - 1, num(n))],
  ['FIND', 'ENCONTRAR', 'Posición de un texto (distingue mayúsculas)', 'ENCONTRAR(buscar; texto; [inicio])', ([f, x, s]) => { const i = str(x).indexOf(str(f), s ? num(s) - 1 : 0); if (i < 0) throw E.value; return i + 1; }],
  ['SEARCH', 'HALLAR', 'Posición de un texto', 'HALLAR(buscar; texto; [inicio])', ([f, x, s]) => { const i = str(x).toLowerCase().indexOf(str(f).toLowerCase(), s ? num(s) - 1 : 0); if (i < 0) throw E.value; return i + 1; }],
  ['SUBSTITUTE', 'SUSTITUIR', 'Sustituye texto', 'SUSTITUIR(texto; anterior; nuevo)', ([x, a, b]) => str(x).split(str(a)).join(str(b))],
  ['REPT', 'REPETIR', 'Repite un texto', 'REPETIR(texto; veces)', ([x, n]) => str(x).repeat(Math.max(0, num(n)))],
  ['TEXT', 'TEXTO', 'Da formato a un número', 'TEXTO(valor; formato)', ([x, f]) => formatText(x, str(f))],
  ['VALUE', 'VALOR', 'Convierte texto en número', 'VALOR(texto)', ([x]) => num(x)],
  ['ISNUMBER', 'ESNUMERO', '¿Es un número?', 'ESNUMERO(valor)', ([x]) => typeof x === 'number'],
  ['ISTEXT', 'ESTEXTO', '¿Es texto?', 'ESTEXTO(valor)', ([x]) => typeof x === 'string' && x !== ''],
  ['ISBLANK', 'ESBLANCO', '¿Está vacía?', 'ESBLANCO(valor)', ([x]) => x === '' || x == null],
  ['ISERROR', 'ESERROR', '¿Es un error?', 'ESERROR(valor)', null],
  ['TODAY', 'HOY', 'Fecha actual', 'HOY()', () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }],
  ['NOW', 'AHORA', 'Fecha y hora actuales', 'AHORA()', () => new Date()],
  ['DATE', 'FECHA', 'Crea una fecha', 'FECHA(año; mes; día)', ([y, m, d]) => new Date(num(y), num(m) - 1, num(d))],
  ['YEAR', 'AÑO', 'Año de una fecha', 'AÑO(fecha)', ([x]) => toDate(x).getFullYear()],
  ['MONTH', 'MES', 'Mes de una fecha', 'MES(fecha)', ([x]) => toDate(x).getMonth() + 1],
  ['DAY', 'DIA', 'Día de una fecha', 'DIA(fecha)', ([x]) => toDate(x).getDate()],
  ['WEEKDAY', 'DIASEM', 'Día de la semana (1 = domingo)', 'DIASEM(fecha)', ([x]) => toDate(x).getDay() + 1],
  ['DAYS', 'DIAS', 'Días entre dos fechas', 'DIAS(fecha_final; fecha_inicial)', ([a, b]) => Math.round(num(a) - num(b))],
  ['EDATE', 'FECHA.MES', 'Suma meses a una fecha', 'FECHA.MES(fecha; meses)', ([x, m]) => { const d = toDate(x); return new Date(d.getFullYear(), d.getMonth() + num(m), d.getDate()); }],
  ['VLOOKUP', 'BUSCARV', 'Busca en la primera columna', 'BUSCARV(valor; rango; columna; [aproximado])', ([v, r, c, approx]) => lookup(v, grid(r), num(c) - 1, approx == null ? true : bool(approx), false)],
  ['HLOOKUP', 'BUSCARH', 'Busca en la primera fila', 'BUSCARH(valor; rango; fila; [aproximado])', ([v, r, c, approx]) => lookup(v, grid(r), num(c) - 1, approx == null ? true : bool(approx), true)],
  ['XLOOKUP', 'BUSCARX', 'Búsqueda flexible', 'BUSCARX(valor; rango_búsqueda; rango_resultado; [si_no_encontrado])', ([v, a, b, nf]) => { const la = flat([a]); const lb = flat([b]); const i = la.findIndex((x) => eq(x, v)); if (i < 0) { if (nf !== undefined) return nf; throw E.na; } return lb[i]; }],
  ['INDEX', 'INDICE', 'Valor en una posición', 'INDICE(rango; fila; [columna])', ([r, i, j]) => { const g = grid(r); const row = g.length === 1 && j == null ? 0 : num(i) - 1; const col = g.length === 1 && j == null ? num(i) - 1 : j == null ? 0 : num(j) - 1; const v = g[row]?.[col]; if (v === undefined) throw E.ref; return v; }],
  ['MATCH', 'COINCIDIR', 'Posición de un valor', 'COINCIDIR(valor; rango; [tipo])', ([v, r, t]) => { const l = flat([r]); const type = t == null ? 1 : num(t); if (type === 0) { const i = l.findIndex((x) => eq(x, v)); if (i < 0) throw E.na; return i + 1; } let best = -1; for (let i = 0; i < l.length; i++) { const c = cmp(l[i], v); if (type > 0 ? c <= 0 : c >= 0) best = i; else break; } if (best < 0) throw E.na; return best + 1; }],
  ['CHOOSE', 'ELEGIR', 'Elige un valor de una lista', 'ELEGIR(índice; valor1; …)', ([i, ...r]) => { const v = r[num(i) - 1]; if (v === undefined) throw E.value; return v; }],
  ['ROWS', 'FILAS', 'Número de filas', 'FILAS(rango)', ([r]) => grid(r).length],
  ['COLUMNS', 'COLUMNAS', 'Número de columnas', 'COLUMNAS(rango)', ([r]) => grid(r)[0].length],
  ['PMT', 'PAGO', 'Pago de un préstamo', 'PAGO(tasa; nper; va; [vf]; [tipo])', ([r, n, pv, fv, t]) => { const rate = num(r); const np = num(n); const p = num(pv); const f = fv == null ? 0 : num(fv); const ty = t == null ? 0 : num(t); if (!rate) return -(p + f) / np; const x = (1 + rate) ** np; return -(rate * (p * x + f)) / ((1 + rate * ty) * (x - 1)); }],
  ['FV', 'VF', 'Valor futuro de una inversión', 'VF(tasa; nper; pago; [va]; [tipo])', ([r, n, pmt, pv, t]) => { const rate = num(r); const np = num(n); const p = num(pmt); const v = pv == null ? 0 : num(pv); const ty = t == null ? 0 : num(t); if (!rate) return -(v + p * np); const x = (1 + rate) ** np; return -(v * x + p * (1 + rate * ty) * (x - 1) / rate); }],
  ['NPV', 'VNA', 'Valor neto actual', 'VNA(tasa; valor1; …)', ([r, ...v]) => nums(v).reduce((s, x, i) => s + x / (1 + num(r)) ** (i + 1), 0)],
];

function toDate(x) { if (x instanceof Date) return x; const n = num(x); return serialToDate(n); }
function eq(a, b) { if (typeof a === 'string' && typeof b === 'string') return a.toLowerCase() === b.toLowerCase(); if (a instanceof Date || b instanceof Date) return num(a) === num(b); return a === b; }
function cmp(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return str(a).toLowerCase().localeCompare(str(b).toLowerCase());
}
function lookup(v, g, idx, approx, horizontal) {
  const keys = horizontal ? g[0] : g.map((r) => r[0]);
  let pos = -1;
  if (!approx) pos = keys.findIndex((k) => eq(k, v));
  else { for (let i = 0; i < keys.length; i++) { if (keys[i] === '' || keys[i] == null) continue; if (cmp(keys[i], v) <= 0) pos = i; else break; } }
  if (pos < 0) throw E.na;
  const out = horizontal ? g[idx]?.[pos] : g[pos]?.[idx];
  if (out === undefined) throw E.ref;
  return out;
}
function formatText(x, f) {
  if (/^0([.,]0+)?$/.test(f)) { const d = (f.split(/[.,]/)[1] || '').length; return num(x).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false }); }
  if (/^#[.,]##0([.,]0+)?$/.test(f)) { const d = (f.split(/[.,]/)[2] || '').length; return num(x).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'always' }); }
  if (/%$/.test(f)) { const d = (f.split(/[.,]/)[1] || '').replace('%', '').length; return (num(x) * 100).toLocaleString(locale(), { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %'; }
  if (/[dmy]/i.test(f)) {
    const d = toDate(x); const p = (n) => String(n).padStart(2, '0');
    return f.replace(/yyyy|aaaa/gi, d.getFullYear()).replace(/yy|aa/gi, String(d.getFullYear()).slice(-2)).replace(/mm/gi, p(d.getMonth() + 1)).replace(/dd/gi, p(d.getDate()));
  }
  return str(x);
}

export const FUNCTIONS = new Map();
export const FUNCTION_LIST = [];
// Nombres de los argumentos en inglés (para la ayuda de funciones en la interfaz en inglés)
const ARG_EN = { número: 'number', valor: 'value', rango: 'range', criterio: 'criterion', rango_suma: 'sum_range', rango_promedio: 'average_range', prueba: 'test', si_verdadero: 'value_if_true', si_falso: 'value_if_false', si_error: 'value_if_error', lógico: 'logical', decimales: 'digits', múltiplo: 'multiple', potencia: 'power', inferior: 'bottom', superior: 'top', texto: 'text', delimitador: 'delimiter', ignorar_vacías: 'ignore_empty', inicio: 'start', buscar: 'find_text', anterior: 'old_text', nuevo: 'new_text', veces: 'times', formato: 'format', año: 'year', mes: 'month', día: 'day', fecha: 'date', fecha_final: 'end_date', fecha_inicial: 'start_date', meses: 'months', columna: 'column', fila: 'row', aproximado: 'approximate', rango_búsqueda: 'lookup_range', rango_resultado: 'result_range', si_no_encontrado: 'if_not_found', tipo: 'type', índice: 'index', tasa: 'rate', va: 'pv', vf: 'fv', pago: 'pmt', orden: 'order' };
const sigEN = (sig, es, en) => en + sig.slice(es.length).replace(/[\p{L}_]+/gu, (w) => ARG_EN[w.replace(/\d+$/, '')] ? ARG_EN[w.replace(/\d+$/, '')] + (w.match(/\d+$/)?.[0] || '') : w).replace(/;/g, ',');
for (const [en, es, desc0, sig0, fn] of DEFS) {
  const desc = isEN() ? t(desc0) : desc0;
  const sig = isEN() ? sigEN(sig0, es, en) : sig0;
  const info = { en, es, desc, sig, fn };
  FUNCTIONS.set(en, info);
  FUNCTIONS.set(es, info);
  const noAccent = es.normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (noAccent !== es) FUNCTIONS.set(noAccent, info);
  FUNCTION_LIST.push(info);
}
FUNCTIONS.set('ANO', FUNCTIONS.get('YEAR'));

/* ------------------------------------------------------------ Evaluador
   ctx: { sheet (índice), get(sheet, r, c), sheetIndex(name) }               */
export function evaluate(ast, ctx) {
  try { return ev(ast, ctx); } catch (e) { if (e instanceof FErr) return e; if (e instanceof RangeError) return E.num; return E.value; }
}
function resolveSheet(ctx, name) {
  if (!name) return ctx.sheet;
  const i = ctx.sheetIndex(name);
  if (i < 0) throw E.ref;
  return i;
}
function ev(n, ctx) {
  switch (n.k) {
    case 'num': case 'str': case 'bool': return n.v;
    case 'err': throw n.v;
    case 'empty': return undefined;
    case 'ref': {
      const s = resolveSheet(ctx, n.sheet); const p = parseAddr(n.a);
      if (!p) throw E.ref;
      const v = ctx.get(s, p.r, p.c);
      if (isErr(v)) throw v;
      return v ?? '';
    }
    case 'range': {
      const s = resolveSheet(ctx, n.sheet); const g = parseRange(n.a + ':' + n.b);
      if (!g) throw E.ref;
      if ((g.r2 - g.r1 + 1) * (g.c2 - g.c1 + 1) > 2e6) throw E.ref;
      const values = [];
      for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(ctx.get(s, r, c) ?? ''); values.push(row); }
      return { range: true, values };
    }
    case 'sref': {
      // ctx.sref devuelve { sheet, r1, c1, r2, c2 } o null si la tabla o la columna no existen
      const g = ctx.sref ? ctx.sref(n.table, n.col, n.row, ctx.sheet, ctx.r) : null;
      if (!g) throw E.ref;
      if (n.row) { const v = ctx.get(g.sheet, g.r1, g.c1); if (isErr(v)) throw v; return v ?? ''; }
      const values = [];
      for (let r = g.r1; r <= g.r2; r++) { const row = []; for (let c = g.c1; c <= g.c2; c++) row.push(ctx.get(g.sheet, r, c) ?? ''); values.push(row); }
      return { range: true, values };
    }
    case 'neg': return -num(scalar(ev(n.x, ctx)));
    case 'pct': return num(scalar(ev(n.x, ctx))) / 100;
    case 'bin': {
      const a = scalar(ev(n.a, ctx)); const b = scalar(ev(n.b, ctx));
      switch (n.op) {
        case '+': return dateArith(a, b, num(a) + num(b));
        case '-': return a instanceof Date && b instanceof Date ? num(a) - num(b) : dateArith(a, b, num(a) - num(b));
        case '*': return num(a) * num(b);
        case '/': { const d = num(b); if (d === 0) throw E.div0; return num(a) / d; }
        case '^': return num(a) ** num(b);
        case '&': return str(a) + str(b);
        default: {
          if (isErr(a)) throw a; if (isErr(b)) throw b;
          const c = (typeof a === 'number' || a instanceof Date) && (typeof b === 'number' || b instanceof Date) ? num(a) - num(b)
            : typeof a === 'boolean' && typeof b === 'boolean' ? (+a) - (+b) : str(a).toLowerCase().localeCompare(str(b).toLowerCase());
          return { '=': c === 0, '<>': c !== 0, '<': c < 0, '>': c > 0, '<=': c <= 0, '>=': c >= 0 }[n.op];
        }
      }
    }
    case 'fn': {
      const info = FUNCTIONS.get(n.name);
      if (!info) throw E.name;
      if (info.en === 'IF') { const c = bool(scalar(ev(n.args[0], ctx))); const br = c ? n.args[1] : n.args[2]; return br ? ev(br, ctx) ?? 0 : c; }
      if (info.en === 'IFS') { for (let i = 0; i < n.args.length; i += 2) if (bool(scalar(ev(n.args[i], ctx)))) return ev(n.args[i + 1], ctx); throw E.na; }
      if (info.en === 'IFERROR') { try { const v = ev(n.args[0], ctx); if (isErr(v)) throw v; return v; } catch (e) { if (e instanceof FErr) return ev(n.args[1], ctx); throw e; } }
      if (info.en === 'ISERROR') { try { const v = ev(n.args[0], ctx); return isErr(v); } catch (e) { return e instanceof FErr; } }
      const args = n.args.map((a) => ev(a, ctx));
      return info.fn(args);
    }
    default: throw E.value;
  }
}
function scalar(v) { return isRange(v) ? (v.values[0]?.[0] ?? '') : v; }
function dateArith(a, b, res) { return (a instanceof Date) !== (b instanceof Date) ? serialToDate(res) : res; }

/* ------------------------------------------ Reescritura de referencias
   fn recibe {r, c, absR, absC} y devuelve la nueva o null (=> #REF!).     */
export function transformRefs(formula, fn) {
  if (!formula.startsWith('=')) return formula;
  let toks;
  try { toks = tokenize(formula.slice(1)); } catch { return formula; }
  let out = ''; let last = 0;
  const src = formula.slice(1);
  const one = (a, sheet) => {
    const m = /^(\$?)([A-Za-z]{1,3})(\$?)(\d+)$/.exec(a);
    const res = fn({ c: colIndex(m[2]), r: +m[4] - 1, absC: !!m[1], absR: !!m[3], sheet });
    if (!res || res.r < 0 || res.c < 0) return null;
    return (res.absC ? '$' : '') + colName(res.c) + (res.absR ? '$' : '') + (res.r + 1);
  };
  for (const t of toks) {
    if (t.t !== 'ref') continue;
    const prefix = t.sheet ? (/[^\w]/.test(t.sheet) ? `'${t.sheet}'!` : `${t.sheet}!`) : '';
    const a = one(t.a, t.sheet); const b = t.b ? one(t.b, t.sheet) : null;
    const rep = !a || (t.b && !b) ? '#REF!' : prefix + a + (t.b ? ':' + b : '');
    out += src.slice(last, t.s) + rep;
    last = t.e;
  }
  return '=' + out + src.slice(last);
}
// Sustituye las referencias estructuradas: fn(token, texto) devuelve el texto nuevo o null (=> #REF!).
export function replaceSrefs(formula, fn) {
  if (typeof formula !== 'string' || formula[0] !== '=' || !formula.includes('[')) return formula;
  let toks;
  const src = formula.slice(1);
  try { toks = tokenize(src); } catch { return formula; }
  let out = ''; let last = 0;
  for (const t of toks) {
    if (t.t !== 'sref') continue;
    const rep = fn(t, src.slice(t.s, t.e));
    out += src.slice(last, t.s) + (rep == null ? '#REF!' : rep);
    last = t.e;
  }
  return '=' + out + src.slice(last);
}
export const shiftFormula = (f, dr, dc) => transformRefs(f, (p) => ({ ...p, r: p.absR ? p.r : p.r + dr, c: p.absC ? p.c : p.c + dc }));

// Traduce una fórmula a nombres de función en inglés y separadores «,» (formato de Excel).
export function toExcelFormula(formula) {
  let toks;
  const src = normalizeDecimals(formula.slice(1));
  try { toks = tokenize(src); } catch { return src; }
  let out = ''; let last = 0;
  for (const t of toks) {
    let rep = null;
    if (t.t === 'fn') { const info = FUNCTIONS.get(t.v); if (info) rep = info.en; }
    if (t.t === 'sep') rep = ',';
    if (t.t === 'name' && (t.v === 'VERDADERO' || t.v === 'FALSO')) rep = t.v === 'VERDADERO' ? 'TRUE' : 'FALSE';
    if (rep != null) { out += src.slice(last, t.s) + rep; last = t.e; }
  }
  return out + src.slice(last);
}
