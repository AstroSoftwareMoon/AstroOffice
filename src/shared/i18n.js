// Idiomas de AstroOffice: español (original) e inglés.
// La interfaz está escrita en español; en inglés se traduce con el diccionario
// i18n-en.json (texto exacto o con huecos {0}, {1}…). Se usa en dos sitios:
//  · t('texto', …valores): textos que no pasan por el DOM (lienzos, diálogos nativos…).
//  · startDOMTranslation(): traduce la interfaz que se va creando en la página.
// El contenido del usuario (editores, celdas, notas, correos…) nunca se traduce:
// las zonas editables y las marcadas con data-i18n-skip se saltan.
import EN from './i18n-en.json' with { type: 'json' };

let lang = 'es';
export const getLang = () => lang;
export const isEN = () => lang === 'en';
export function setLang(l) { lang = l === 'en' ? 'en' : 'es'; cache.clear(); }
/** Configuración regional para fechas y números. */
export const locale = () => (lang === 'en' ? 'en-US' : 'es-ES');
/** Separador decimal del idioma: «2,5» en español, «2.5» en inglés. */
export const dec = (v) => (lang === 'en' ? String(v) : String(v).replace('.', ','));

const LETTER = /[a-záéíóúüñ]/i;
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exact = new Map();
const pats = [];
for (const [k, v] of Object.entries(EN)) {
  if (!v) continue;
  exact.set(k, v); // también las plantillas con huecos, para t('{0} de {1}', …)
  if (!/\{\d+\}/.test(k)) continue;
  const lit = k.replace(/\{\d+\}/g, '');
  if ((lit.match(/[a-záéíóúüñ]/gi) || []).length < 3) continue; // demasiado genérico
  const order = [];
  const src = k.split(/(\{\d+\})/).map((p) => { const m = /^\{(\d+)\}$/.exec(p); if (m) { order.push(+m[1]); return '([\\s\\S]+?)'; } return escapeRe(p); }).join('');
  const chunks = k.split(/\{\d+\}/).filter(Boolean).sort((a, b) => b.length - a.length);
  pats.push({ re: new RegExp('^' + src + '$'), order, v, hint: chunks[0], weight: lit.length });
}
pats.sort((a, b) => b.weight - a.weight);

const fill = (s, args) => (args.length ? s.replace(/\{(\d+)\}/g, (m, i) => (args[i] != null ? String(args[i]) : m)) : s);
const cache = new Map();

// Nombres de teclas en los atajos: «Mayús+Supr» → «Shift+Del».
const KEYS = { Supr: 'Del', 'Mayús': 'Shift', Intro: 'Enter', Inicio: 'Home', Fin: 'End', Espacio: 'Space', Retroceso: 'Backspace', 'RePág': 'PgUp', 'AvPág': 'PgDn', Flechas: 'Arrows' };
const keysEN = (k) => k.replace(/[A-Za-zÁÉÍÓÚáéíóúñÑ]+/g, (w) => KEYS[w] || w);

function lookup(core) {
  const key = core.replace(/\s+/g, ' ');
  const hit = exact.get(key);
  if (hit != null) return hit;
  for (const p of pats) {
    if (!key.includes(p.hint)) continue;
    const m = p.re.exec(key);
    if (!m) continue;
    const vals = [];
    p.order.forEach((idx, gi) => { const g = m[gi + 1]; vals[idx] = exact.get(g.trim()) ?? g; });
    return fill(p.v, vals);
  }
  // «Etiqueta (atajo)», p. ej. «Rectángulo (R)» o «Eliminar (Supr)»
  const sc = /^(.+?) \(([^()]{1,24})\)$/.exec(key);
  if (sc) {
    const base = lookup(sc[1]);
    if (base != null) return `${base} (${exact.get(sc[2]) ?? keysEN(sc[2])})`;
  }
  return null;
}

/** Traduce un texto de la interfaz (si el idioma es inglés). Admite huecos {0}, {1}… */
export function t(s, ...args) {
  if (s == null) return s;
  s = String(s);
  if (lang !== 'en') return fill(s, args);
  return fill(tr(s), args);
}

/** Traduce un texto ya compuesto (conserva espacios iniciales y finales). */
export function tr(s) {
  if (lang !== 'en' || !s || !LETTER.test(s)) return s;
  if (s.includes('\n')) { const whole = exact.get(s.trim()); return whole != null ? whole : s.split('\n').map(tr).join('\n'); }
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  const core = m[2];
  if (!core) return s;
  let r = cache.get(core);
  if (r === undefined) { r = lookup(core); if (cache.size > 5000) cache.clear(); cache.set(core, r); }
  return r == null ? s : m[1] + r + m[3];
}

/** Traduce en profundidad los textos de un objeto (p. ej. una plantilla) sin tocar claves ni ids. */
const SKIP_KEYS = new Set(['id', 'type', 'font', 'icon', 'shape', 'color', 'fill', 'stroke', 'kind', 'align', 'src', 'url', 'layout', 'theme', 'fmt', 'format', 'formula', 'f',
  'cal', 'cat', 'notebook', 'account', 'toAccount', 'freq', 'role', 'anim', 'blend', 'start', 'end', 'date', 'path']);
export function translateDeep(obj) {
  if (lang !== 'en' || obj == null) return obj;
  if (typeof obj === 'string') {
    if (obj.startsWith('=')) return obj.replace(/"([^"]*)"/g, (m, x) => '"' + tr(x) + '"'); // fórmulas: solo sus textos
    return /<\w/.test(obj) ? translateHTML(obj) : tr(obj);
  }
  if (Array.isArray(obj)) return obj.map(translateDeep);
  if (typeof obj === 'object' && Object.getPrototypeOf(obj) === Object.prototype) {
    for (const k of Object.keys(obj)) {
      const v = obj[k];
      if (typeof v === 'string' && SKIP_KEYS.has(k)) continue;
      obj[k] = translateDeep(v);
    }
  }
  return obj;
}
/** Traduce los textos de un fragmento HTML (plantillas de documentos). */
export function translateHTML(html) {
  if (lang !== 'en' || typeof document === 'undefined' || !html) return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const w = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) { const r = tr(n.data); if (r !== n.data) n.data = r; }
  tpl.content.querySelectorAll('[title],[placeholder],[alt]').forEach((el) => { for (const a of ['title', 'placeholder', 'alt']) if (el.hasAttribute(a)) el.setAttribute(a, tr(el.getAttribute(a))); });
  return tpl.innerHTML;
}

/* ------------------------------------------------------- Traducción del DOM */
const ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip', 'label', 'data-placeholder'];
const SKIP_SEL = '[data-i18n-skip], script, style, textarea, code, pre, [contenteditable]:not([contenteditable="false"])';
const skipped = (el) => !el || !!el.closest(SKIP_SEL);
// Los atributos (title, placeholder…) de un campo editable sí se traducen; su contenido no.
const attrsSkipped = (el) => !el || !!el.closest('[data-i18n-skip]') || !!el.parentElement?.closest('[contenteditable]:not([contenteditable="false"])');
function trText(node) {
  if (skipped(node.parentElement)) return;
  const v = node.data;
  const r = tr(v);
  if (r !== v) node.data = r;
}
function trAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v) { const r = tr(v); if (r !== v) el.setAttribute(a, r); }
  }
  if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) { const r = tr(el.value); if (r !== el.value) el.value = r; }
}
const REJECT = /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/;
function trTree(root) {
  if (root.nodeType === 3) return trText(root);
  if (root.nodeType !== 1) return;
  if (skipped(root)) { if (!attrsSkipped(root)) trAttrs(root); return; }
  trAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => {
      if (n.nodeType !== 1) return NodeFilter.FILTER_ACCEPT;
      if (n.hasAttribute('data-i18n-skip')) return NodeFilter.FILTER_REJECT;
      if (REJECT.test(n.tagName) || (n.hasAttribute('contenteditable') && n.getAttribute('contenteditable') !== 'false')) { trAttrs(n); return NodeFilter.FILTER_REJECT; }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (n.nodeType === 3) { const r = tr(n.data); if (r !== n.data) n.data = r; } else trAttrs(n);
  }
}
let observing = false;
export function startDOMTranslation() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  if (lang !== 'en' || observing) return;
  observing = true;
  trTree(document.documentElement);
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'childList') m.addedNodes.forEach(trTree);
      else if (m.type === 'characterData') trText(m.target);
      else if (m.type === 'attributes' && !attrsSkipped(m.target)) trAttrs(m.target);
    }
  }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/* --------------------------------------------- Idioma inicial en el navegador */
if (typeof window !== 'undefined') {
  const g = globalThis;
  const l = g.astro?.lang?.lang || g.installer?.lang?.lang || (typeof navigator !== 'undefined' && !g.astro && !g.installer ? (/^es\b/i.test(navigator.language) ? 'es' : 'en') : 'es');
  setLang(l);
}
