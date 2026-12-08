import { t as _t } from '../../shared/i18n.js';
import './notes.css';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, askText, confirmDialog, contextMenu, menuPopover, colorPopover,
  commandPalette, aboutDialog, enableFileDrop, debounce, fileBase, extOf, decodeText, escapeHTML, appIconURL, modKey, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

marked.setOptions({ gfm: true, breaks: true });

/* ============================================================ Datos */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const NB_COLORS = ['#8b5cf6', '#ec4899', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#6366f1', '#14b8a6'];
function welcomeVault() {
  const en = isEN();
  const nb1 = { id: uid(), name: 'Personal', color: '#ec4899' };
  const nb2 = { id: uid(), name: en ? 'Work' : 'Trabajo', color: '#0ea5e9' };
  const now = Date.now();
  const W = en ? {
    t1: 'Welcome to AstroNotes 🚀', b1: `Your ideas, **always at hand**. Write in *Markdown* and see the result instantly.

## What you can do
- Organize notes in **notebooks** and with #tags
- Pin 📌 and star ⭐ your important notes
- Search all your content instantly
- Export to Markdown, HTML or PDF

## Tasks
- [x] Install AstroNotes
- [ ] Create my first notebook
- [ ] Try the split view

> Tip: press **${'Ctrl'}+K** to open the command palette.

| Shortcut | Action |
| --- | --- |
| Ctrl+N | New note |
| Ctrl+F | Search |
| Ctrl+E | Switch view |

\`\`\`js
console.log('Hello, universe!');
\`\`\`

#welcome #guide`,
    t2: 'Shopping list', b2: `- [x] Coffee
- [ ] Wholemeal bread
- [ ] Seasonal fruit
- [ ] Oat milk
- [x] Dark chocolate

#home`,
    t3: 'Launch ideas', b3: `## Brainstorming
1. Social media countdown campaign
2. Demo webinar
3. Ambassador program

**Next meeting:** Thursday 10:00

#marketing #ideas`,
  } : {
    t1: 'Bienvenido a AstroNotes 🚀', b1: `Tus ideas, **siempre a mano**. Escribe en *Markdown* y mira el resultado al instante.

## Lo que puedes hacer
- Organizar notas en **cuadernos** y con #etiquetas
- Fijar 📌 y marcar como favoritas ⭐ las notas importantes
- Buscar al instante en todo tu contenido
- Exportar a Markdown, HTML o PDF

## Tareas
- [x] Instalar AstroNotes
- [ ] Crear mi primer cuaderno
- [ ] Probar la vista dividida

> Consejo: pulsa **${'Ctrl'}+K** para abrir la paleta de comandos.

| Atajo | Acción |
| --- | --- |
| Ctrl+N | Nueva nota |
| Ctrl+F | Buscar |
| Ctrl+E | Cambiar vista |

\`\`\`js
console.log('¡Hola, universo!');
\`\`\`

#bienvenida #guía`,
    t2: 'Lista de la compra', b2: `- [x] Café
- [ ] Pan integral
- [ ] Fruta de temporada
- [ ] Leche de avena
- [x] Chocolate negro

#casa`,
    t3: 'Ideas para el lanzamiento', b3: `## Brainstorming
1. Campaña en redes con cuenta atrás
2. Webinar de demostración
3. Programa de embajadores

**Próxima reunión:** jueves 10:00

#marketing #ideas`,
  };
  return {
    notebooks: [nb1, nb2],
    notes: [
      { id: uid(), notebook: nb1.id, pinned: true, fav: true, created: now, updated: now, title: W.t1, body: W.b1 },
      { id: uid(), notebook: nb1.id, pinned: false, fav: false, created: now - 3600e3, updated: now - 3600e3, title: W.t2, body: W.b2 },
      { id: uid(), notebook: nb2.id, pinned: false, fav: true, created: now - 86400e3, updated: now - 86400e3, title: W.t3, body: W.b3 },
    ],
  };
}

let vault = null;
let view = { kind: 'all', id: null, tag: null };
let currentId = null;
let query = '';
let sortBy = 'updated';
let mode = 'split';
let unsaved = false;
const persistNow = debounce(() => { astro.store.set('notes-vault', vault); unsaved = false; }, 400);
const persist = () => { unsaved = true; persistNow(); };

/* ============================================================ Layout */
await initTheme('notes');
const tb = Titlebar({
  appId: 'notes', docName: 'Mis notas',
  quick: [{ icon: 'square-pen', title: `Nueva nota (${modKey()}+N)`, onClick: () => newNote() }],
  right: [
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('notes') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const nav = h('nav', { class: 'nav' });
const listTitle = h('span', {}, 'Todas las notas');
const searchIn = h('input', { placeholder: 'Buscar en las notas…', spellcheck: false });
searchIn.addEventListener('input', () => { query = searchIn.value.trim(); renderList(); });
const noteList = h('div', { class: 'note-list' });
const listCol = h('section', { class: 'list-col' },
  h('div', { class: 'list-head' }, h('h2', {}, listTitle,
    h('button', { class: 'icon-btn', title: 'Ordenar', onclick: (e) => menuPopover(e.currentTarget, [
      { label: 'Última modificación', icon: 'clock', onClick: () => { sortBy = 'updated'; renderList(); } },
      { label: 'Fecha de creación', icon: 'calendar', onClick: () => { sortBy = 'created'; renderList(); } },
      { label: 'Título (A-Z)', icon: 'arrow-down-a-z', onClick: () => { sortBy = 'title'; renderList(); } }]) }, icon('arrow-up-down')),
    h('button', { class: 'icon-btn', title: 'Nueva nota', onclick: () => newNote() }, icon('square-pen'))),
  h('label', { class: 'search' }, icon('search'), searchIn)),
  noteList);
const editorCol = h('section', { class: 'editor-col' });
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, nav, listCol, editorCol));

/* ============================================================ Navegación */
const live = () => vault.notes.filter((n) => !n.trashed);
const tagsOf = (n) => [...new Set((n.body.match(/(^|\s)#([\p{L}\d_-]+)/gu) || []).map((t) => t.trim().slice(1).toLowerCase()))];
const tasksOf = (n) => { const all = n.body.match(/^\s*[-*] \[( |x|X)\]/gm) || []; return { total: all.length, done: all.filter((t) => /\[x\]/i.test(t)).length }; };
function renderNav() {
  const item = (kind, id, ic, label, count, color) => {
    const active = view.kind === kind && (id == null || view.id === id) && !view.tag;
    const el = h('div', { class: 'nav-item' + (active ? ' active' : ''), onclick: () => { view = { kind, id, tag: null }; currentId = null; renderAll(); } },
      color ? h('span', { class: 'dot', style: { background: color } }) : icon(ic), h('span', { style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, ...(kind === 'nb' ? { 'data-i18n-skip': '' } : {}) }, label), count != null ? h('span', { class: 'count' }, count) : null);
    if (kind === 'nb') el.addEventListener('contextmenu', (e) => contextMenu(e, [
      { label: 'Cambiar nombre', icon: 'pencil', onClick: () => renameNotebook(id) },
      { label: 'Cambiar color', icon: 'palette', onClick: () => colorPopover(el, { onPick: (c) => { if (!c) return; vault.notebooks.find((n) => n.id === id).color = c; persist(); renderAll(); } }) },
      '-', { label: 'Eliminar cuaderno', icon: 'trash-2', danger: true, onClick: () => deleteNotebook(id) }]));
    return el;
  };
  const tags = new Map();
  for (const n of live()) for (const t of tagsOf(n)) tags.set(t, (tags.get(t) || 0) + 1);
  nav.replaceChildren(
    h('button', { class: 'btn primary new-note', onclick: () => newNote() }, icon('plus'), 'Nueva nota'),
    item('all', null, 'notebook', 'Todas las notas', live().length),
    item('fav', null, 'star', 'Favoritas', live().filter((n) => n.fav).length),
    item('tasks', null, 'list-checks', 'Con tareas pendientes', live().filter((n) => { const t = tasksOf(n); return t.total > t.done; }).length),
    item('trash', null, 'trash-2', 'Papelera', vault.notes.filter((n) => n.trashed).length),
    h('div', { class: 'nav-sec' }, 'Cuadernos', h('button', { class: 'icon-btn', title: 'Nuevo cuaderno', onclick: newNotebook }, icon('plus'))),
    ...vault.notebooks.map((nb) => item('nb', nb.id, null, nb.name, live().filter((n) => n.notebook === nb.id).length, nb.color)),
    tags.size ? h('div', { class: 'nav-sec' }, 'Etiquetas') : null,
    h('div', { class: 'tag-cloud' }, [...tags.entries()].sort((a, b) => b[1] - a[1]).map(([t, c]) =>
      h('span', { class: 'tag' + (view.tag === t ? ' active' : ''), onclick: () => { view = { kind: 'all', id: null, tag: view.tag === t ? null : t }; renderAll(); } }, '#' + t, h('small', { style: { opacity: 0.6 } }, ' ' + c)))));
}
function filtered() {
  let list = view.kind === 'trash' ? vault.notes.filter((n) => n.trashed) : live();
  if (view.kind === 'fav') list = list.filter((n) => n.fav);
  if (view.kind === 'nb') list = list.filter((n) => n.notebook === view.id);
  if (view.kind === 'tasks') list = list.filter((n) => { const t = tasksOf(n); return t.total > t.done; });
  if (view.tag) list = list.filter((n) => tagsOf(n).includes(view.tag));
  if (query) { const q = norm(query); list = list.filter((n) => norm(n.title + ' ' + n.body).includes(q)); }
  const cmp = { updated: (a, b) => b.updated - a.updated, created: (a, b) => b.created - a.created, title: (a, b) => a.title.localeCompare(b.title, 'es') }[sortBy];
  return list.sort((a, b) => (b.pinned - a.pinned) || cmp(a, b));
}
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function highlight(text) {
  const safe = escapeHTML(text);
  if (!query) return safe;
  const q = escapeHTML(query).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(q, 'gi'), (m) => `<mark>${m}</mark>`);
}
function snippet(n) {
  const plain = n.body.replace(/```[\s\S]*?```/g, ' ').replace(/[#>*_`|[\]-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (query) { const i = norm(plain).indexOf(norm(query)); if (i > 40) return '…' + plain.slice(i - 30, i + 120); }
  return plain.slice(0, 150) || 'Nota vacía';
}
function relTime(t) {
  const d = (Date.now() - t) / 1000;
  if (d < 60) return 'ahora';
  if (d < 3600) return `hace ${Math.floor(d / 60)} min`;
  if (d < 86400) return `hace ${Math.floor(d / 3600)} h`;
  if (d < 604800) return `hace ${Math.floor(d / 86400)} d`;
  return new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}
function renderList() {
  const titles = { all: 'Todas las notas', fav: 'Favoritas', tasks: 'Tareas pendientes', trash: 'Papelera', nb: vault.notebooks.find((n) => n.id === view.id)?.name || 'Cuaderno' };
  listTitle.toggleAttribute('data-i18n-skip', view.kind === 'nb' && !view.tag);
  listTitle.textContent = view.tag ? '#' + view.tag : titles[view.kind];
  const list = filtered();
  noteList.replaceChildren(...(list.length ? list.map((n) => {
    const nb = vault.notebooks.find((x) => x.id === n.notebook);
    const tk = tasksOf(n);
    const card = h('div', { class: 'note-card' + (n.id === currentId ? ' active' : ''), style: { borderLeftColor: n.color || nb?.color || 'var(--border)' }, onclick: () => openNote(n.id) },
      h('div', { class: 'nc-title' }, n.pinned ? icon('pin') : null, n.fav ? icon('star') : null, h('span', { 'data-i18n-skip': '', html: highlight(n.title || _t('Sin título')) })),
      h('div', { class: 'nc-snip', 'data-i18n-skip': '', html: highlight(snippet(n)) }),
      h('div', { class: 'nc-meta' }, h('span', {}, relTime(n.updated)), nb ? h('span', { 'data-i18n-skip': '' }, '· ' + nb.name) : null,
        tk.total ? h('span', { class: 'prog', title: `${tk.done}/${tk.total} tareas` }, h('i', { style: { width: (tk.done / tk.total) * 100 + '%' } })) : null,
        ...tagsOf(n).slice(0, 2).map((t) => h('span', { class: 'tag' }, '#' + t))));
    card.addEventListener('contextmenu', (e) => contextMenu(e, noteMenu(n)));
    return card;
  }) : [h('div', { class: 'empty', style: { justifyContent: 'center', padding: '40px 10px' } }, icon(query ? 'search-x' : 'notebook'), query ? 'Sin resultados' : 'No hay notas aquí')]));
}
function noteMenu(n) {
  if (n.trashed) return [
    { label: 'Restaurar', icon: 'undo-2', onClick: () => { n.trashed = false; save(n); renderAll(); } },
    { label: 'Eliminar definitivamente', icon: 'trash-2', danger: true, onClick: async () => { if (await confirmDialog('Eliminar nota', 'Esta acción no se puede deshacer.', 'Eliminar', true)) { vault.notes = vault.notes.filter((x) => x !== n); if (currentId === n.id) currentId = null; persist(); renderAll(); } } }];
  return [
    { label: n.pinned ? 'Desfijar' : 'Fijar arriba', icon: 'pin', onClick: () => { n.pinned = !n.pinned; save(n); renderAll(); } },
    { label: n.fav ? 'Quitar de favoritas' : 'Añadir a favoritas', icon: 'star', onClick: () => { n.fav = !n.fav; save(n); renderAll(); } },
    { label: 'Duplicar', icon: 'copy-plus', onClick: () => { const c = { ...n, id: uid(), title: n.title + _t(' (copia)'), created: Date.now(), updated: Date.now(), pinned: false }; vault.notes.push(c); persist(); openNote(c.id); } },
    { label: 'Exportar a Markdown', icon: 'download', onClick: () => exportNote(n, 'md') },
    '-', { label: 'Mover a la papelera', icon: 'trash-2', danger: true, onClick: () => trashNote(n) }];
}

/* ============================================================ Editor */
let ta = null; let preview = null; let bodyBox = null; let footInfo = null;
function renderEditor() {
  const n = vault.notes.find((x) => x.id === currentId);
  if (!n) {
    editorCol.replaceChildren(h('div', { class: 'empty-state' }, h('div', {}, h('img', { src: appIconURL('notes') }), h('h3', {}, 'Selecciona o crea una nota'),
      h('p', {}, `Pulsa ${modKey()}+N para empezar a escribir.`), h('button', { class: 'btn primary', onclick: () => newNote() }, icon('plus'), 'Nueva nota'))));
    ta = null; return;
  }
  const title = h('input', { class: 'ed-title', value: n.title, placeholder: 'Título', spellcheck: true, readOnly: !!n.trashed });
  title.addEventListener('input', () => { n.title = title.value; touch(n); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ta.focus(); } });
  ta = h('textarea', { spellcheck: true, placeholder: 'Escribe en Markdown… usa # para títulos, - [ ] para tareas y #etiquetas', readOnly: !!n.trashed });
  ta.value = n.body;
  preview = h('div', { class: 'preview md', 'data-i18n-skip': '' }); // nota del usuario
  bodyBox = h('div', { class: 'ed-body mode-' + mode }, ta, preview);
  const T = (ic, title2, fn) => h('button', { class: 'r-btn icon-only', title: title2, onmousedown: (e) => e.preventDefault(), onclick: fn }, icon(ic));
  const modeBtn = (m, ic, title2) => h('button', { class: 'r-btn icon-only' + (mode === m ? ' on' : ''), title: title2, onclick: () => setMode(m) }, icon(ic));
  const nbSel = h('select', { 'data-i18n-skip': '' }, vault.notebooks.map((nb) => h('option', { value: nb.id, selected: nb.id === n.notebook }, nb.name)));
  nbSel.addEventListener('change', () => { n.notebook = nbSel.value; touch(n); renderNav(); });
  footInfo = h('span');
  editorCol.replaceChildren(
    h('div', { class: 'ed-head' }, title,
      h('button', { class: 'icon-btn', title: n.pinned ? 'Desfijar' : 'Fijar', style: n.pinned ? { color: 'var(--accent)' } : {}, onclick: () => { n.pinned = !n.pinned; save(n); renderAll(); } }, icon(n.pinned ? 'pin-off' : 'pin')),
      h('button', { class: 'icon-btn', title: 'Favorita', style: n.fav ? { color: '#f59e0b' } : {}, onclick: () => { n.fav = !n.fav; save(n); renderAll(); } }, icon('star')),
      h('button', { class: 'icon-btn', title: 'Color', onclick: (e) => colorPopover(e.currentTarget, { allowNone: true, onPick: (c) => { n.color = c; save(n); renderList(); } }) }, icon('palette')),
      h('button', { class: 'icon-btn', title: 'Más opciones', onclick: (e) => menuPopover(e.currentTarget, [
        { label: 'Exportar a Markdown (.md)', icon: 'hash', onClick: () => exportNote(n, 'md') },
        { label: 'Exportar a HTML', icon: 'globe', onClick: () => exportNote(n, 'html') },
        { label: 'Exportar a PDF', icon: 'file-text', onClick: () => exportNote(n, 'pdf') },
        { label: 'Copiar como Markdown', icon: 'copy', onClick: () => { navigator.clipboard.writeText(n.body); toast('Copiado', 'ok'); } },
        '-', ...noteMenu(n)], { align: 'end' }) }, icon('ellipsis'))),
    h('div', { class: 'ed-tools' },
      T('heading-1', 'Título', () => linePrefix('# ')), T('heading-2', 'Subtítulo', () => linePrefix('## ')),
      T('bold', 'Negrita (Ctrl+B)', () => wrapSel('**')), T('italic', 'Cursiva (Ctrl+I)', () => wrapSel('*')), T('strikethrough', 'Tachado', () => wrapSel('~~')), T('code', 'Código', () => wrapSel('`')),
      h('div', { class: 'sep' }),
      T('list', 'Lista', () => linePrefix('- ')), T('list-ordered', 'Lista numerada', () => linePrefix('1. ')), T('list-checks', 'Tarea', () => linePrefix('- [ ] ')),
      T('quote', 'Cita', () => linePrefix('> ')), T('code-xml', 'Bloque de código', () => insert('\n```\n', '\n```\n')),
      T('link', 'Enlace (Ctrl+K)', insertLink), T('table', 'Tabla', () => insert('\n| Columna 1 | Columna 2 |\n| --- | --- |\n| Dato | Dato |\n', '')), T('minus', 'Separador', () => insert('\n---\n', '')),
      T('calendar', 'Fecha', () => insert(new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), '')),
      h('div', { class: 'spacer' }),
      modeBtn('edit', 'pencil', 'Solo edición'), modeBtn('split', 'columns-2', 'Dividido'), modeBtn('preview', 'eye', 'Vista previa')),
    bodyBox,
    h('div', { class: 'ed-foot' }, icon('folder', 14), nbSel, footInfo, h('span', { class: 'grow' }), h('span', {}, 'Creada ' + new Date(n.created).toLocaleDateString(locale()))));
  ta.addEventListener('input', () => { n.body = ta.value; touch(n); renderPreview(n); });
  ta.addEventListener('keydown', (e) => editorKeys(e, n));
  preview.addEventListener('change', (e) => toggleTaskFromPreview(e, n));
  preview.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) { e.preventDefault(); const href = a.getAttribute('href'); if (/^https?:/.test(href)) astro.openExternal(href); } });
  renderPreview(n);
}
const renderPreview = debounce((n) => {
  if (!preview) return;
  preview.innerHTML = DOMPurify.sanitize(marked.parse(n.body || ''), { ADD_ATTR: ['checked', 'disabled', 'type'] });
  preview.querySelectorAll('input[type=checkbox]').forEach((c, i) => { c.disabled = !!n.trashed; c.dataset.i = i; });
  const words = (n.body.match(/\S+/g) || []).length;
  const tk = tasksOf(n);
  if (footInfo) footInfo.textContent = [_t('{0} palabras', words), _t('{0} caracteres', n.body.length), ...(tk.total ? [_t('{0}/{1} tareas', tk.done, tk.total)] : []), _t('editada {0}', tr(relTime(n.updated)))].join(' · ');
}, 80);
function toggleTaskFromPreview(e, n) {
  if (e.target.type !== 'checkbox') return;
  const idx = +e.target.dataset.i; let k = -1;
  n.body = n.body.replace(/^(\s*[-*] )\[( |x|X)\]/gm, (m, pre, st) => (++k === idx ? `${pre}[${st === ' ' ? 'x' : ' '}]` : m));
  ta.value = n.body; touch(n); renderPreview(n);
}
function setMode(m) { mode = m; astro.store.set('notes-mode', m); renderEditor(); }
function touch(n) { n.updated = Date.now(); persist(); debounceList(); }
const debounceList = debounce(() => { renderList(); renderNav(); }, 300);
function save(n) { n.updated = Date.now(); persist(); }

/* ---------------- Utilidades de edición Markdown */
function insert(before, after = '') {
  if (!ta) return;
  const s = ta.selectionStart; const e = ta.selectionEnd; const sel = ta.value.slice(s, e);
  ta.setRangeText(before + sel + after, s, e, 'end');
  if (!sel) ta.setSelectionRange(s + before.length, s + before.length);
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
function wrapSel(mark) {
  const s = ta.selectionStart; const e = ta.selectionEnd; const v = ta.value;
  if (v.slice(s - mark.length, s) === mark && v.slice(e, e + mark.length) === mark) {
    ta.setRangeText(v.slice(s, e), s - mark.length, e + mark.length, 'select');
  } else insert(mark, mark);
  ta.dispatchEvent(new Event('input'));
}
function linePrefix(prefix) {
  const v = ta.value; const s = ta.selectionStart; const e = ta.selectionEnd;
  const ls = v.lastIndexOf('\n', s - 1) + 1; const le = v.indexOf('\n', e); const end = le < 0 ? v.length : le;
  const lines = v.slice(ls, end).split('\n');
  const all = lines.every((l) => l.startsWith(prefix));
  const out = lines.map((l) => (all ? l.slice(prefix.length) : prefix + l.replace(/^(#{1,6} |[-*] \[[ x]\] |[-*] |\d+\. |> )/, ''))).join('\n');
  ta.setRangeText(out, ls, end, 'end');
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
async function insertLink() {
  const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
  const url = await askText('Insertar enlace', 'Dirección (URL)', 'https://', 'link');
  if (!url) return;
  insert(`[${sel || 'texto'}](${url})`, '');
}
function editorKeys(e, n) {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); wrapSel('**'); return; }
  if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); wrapSel('*'); return; }
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); e.stopPropagation(); insertLink(); return; }
  if (e.key === 'Tab') {
    e.preventDefault();
    const v = ta.value; const s = ta.selectionStart; const ls = v.lastIndexOf('\n', s - 1) + 1;
    if (e.shiftKey) { if (v.slice(ls, ls + 2) === '  ') { ta.setRangeText('', ls, ls + 2, 'end'); ta.setSelectionRange(s - 2, s - 2); } }
    else if (/^\s*([-*]|\d+\.) /.test(v.slice(ls))) { ta.setRangeText('  ', ls, ls, 'end'); ta.setSelectionRange(s + 2, s + 2); }
    else ta.setRangeText('  ', s, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input')); return;
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    // Continúa automáticamente listas, tareas, citas y numeraciones
    const v = ta.value; const s = ta.selectionStart; const ls = v.lastIndexOf('\n', s - 1) + 1;
    const line = v.slice(ls, s);
    const m = /^(\s*)([-*] \[[ xX]\] |[-*] |(\d+)\. |> )/.exec(line);
    if (!m) return;
    e.preventDefault();
    if (line.trim() === m[2].trim()) { ta.setRangeText('', ls, s, 'end'); ta.dispatchEvent(new Event('input')); return; }
    let next = m[2];
    if (m[3]) next = `${+m[3] + 1}. `;
    if (/\[[xX]\]/.test(next)) next = next.replace(/\[[xX]\]/, '[ ]');
    ta.setRangeText('\n' + m[1] + next, s, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  }
  void n;
}

/* ============================================================ Acciones */
function newNote(body = '', title = '') {
  const nb = view.kind === 'nb' ? view.id : vault.notebooks[0]?.id;
  const n = { id: uid(), notebook: nb, title, body: body || (view.tag ? `\n\n#${view.tag}` : ''), pinned: false, fav: view.kind === 'fav', created: Date.now(), updated: Date.now() };
  vault.notes.push(n);
  if (view.kind === 'trash' || view.kind === 'tasks') view = { kind: 'all', id: null, tag: null };
  query = ''; searchIn.value = '';
  persist(); currentId = n.id; renderAll();
  setTimeout(() => editorCol.querySelector('.ed-title')?.focus(), 30);
  return n;
}
function openNote(id) { currentId = id; renderList(); renderEditor(); }
function trashNote(n) { n.trashed = true; save(n); if (currentId === n.id) currentId = null; renderAll(); toast('Nota movida a la papelera', 'info', 'trash-2'); }
async function newNotebook() {
  const name = await askText('Nuevo cuaderno', 'Nombre', '', 'notebook');
  if (!name?.trim()) return;
  const nb = { id: uid(), name: name.trim(), color: NB_COLORS[vault.notebooks.length % NB_COLORS.length] };
  vault.notebooks.push(nb); persist(); view = { kind: 'nb', id: nb.id, tag: null }; renderAll();
}
async function renameNotebook(id) {
  const nb = vault.notebooks.find((n) => n.id === id);
  const name = await askText('Cambiar nombre', 'Nombre del cuaderno', nb.name, 'pencil');
  if (name?.trim()) { nb.name = name.trim(); persist(); renderAll(); }
}
async function deleteNotebook(id) {
  if (vault.notebooks.length === 1) { toast('Debe quedar al menos un cuaderno', 'error'); return; }
  const nb = vault.notebooks.find((n) => n.id === id);
  if (!(await confirmDialog('Eliminar cuaderno', `Las notas de «${nb.name}» se moverán a la papelera.`, 'Eliminar', true))) return;
  vault.notes.forEach((n) => { if (n.notebook === id) { n.trashed = true; n.notebook = vault.notebooks.find((x) => x.id !== id).id; } });
  vault.notebooks = vault.notebooks.filter((n) => n.id !== id);
  view = { kind: 'all', id: null, tag: null }; persist(); renderAll();
}
async function emptyTrash() {
  const n = vault.notes.filter((x) => x.trashed).length;
  if (!n) return;
  if (!(await confirmDialog('Vaciar papelera', `Se eliminarán ${n} notas para siempre.`, 'Vaciar', true))) return;
  vault.notes = vault.notes.filter((x) => !x.trashed); currentId = null; persist(); renderAll();
}
function noteHTML(n) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHTML(n.title)}</title><style>
body{font:16px/1.7 system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1d2030}
h1,h2,h3{line-height:1.25}code{background:#f0f1f7;padding:2px 6px;border-radius:6px}pre{background:#12142a;color:#e3e6ff;padding:14px;border-radius:12px;overflow:auto}pre code{background:none}
blockquote{border-left:4px solid #b15cff;margin:1em 0;padding:4px 16px;background:#f7f0ff}table{border-collapse:collapse;width:100%}td,th{border:1px solid #e3e5ef;padding:6px 10px}</style></head>
<body><h1>${escapeHTML(n.title)}</h1>${DOMPurify.sanitize(marked.parse(n.body))}</body></html>`;
}
async function exportNote(n, fmt) {
  const base = (n.title || 'nota').replace(/[\\/:*?"<>|]/g, '_');
  if (fmt === 'pdf') {
    if (currentId !== n.id) openNote(n.id);
    renderPreview(n);
    setTimeout(async () => { try { if (await astro.exportPDF({ defaultName: base })) toast('PDF exportado', 'ok', 'file-text'); } catch (e) { toast(e.message, 'error'); } }, 200);
    return;
  }
  const data = fmt === 'md' ? `# ${n.title}\n\n${n.body}\n` : noteHTML(n);
  const r = await astro.file.save({ defaultName: `${base}.${fmt}`, filters: [fmt === 'md' ? { name: 'Markdown', extensions: ['md'] } : { name: 'HTML', extensions: ['html'] }], data, recent: false });
  if (r) toast('Nota exportada', 'ok', 'download');
}
async function importFiles(f) {
  if (!f) return;
  const ext = extOf(f.name);
  try {
    if (ext === 'json') {
      const j = JSON.parse(decodeText(f.data));
      if (j.format !== 'astro-notes') throw new Error('No es una copia de seguridad de AstroNotes');
      if (!(await confirmDialog('Restaurar copia', `Se añadirán ${j.notes.length} notas y ${j.notebooks.length} cuadernos.`, 'Importar'))) return;
      const ids = new Set(vault.notebooks.map((n) => n.id));
      vault.notebooks.push(...j.notebooks.filter((n) => !ids.has(n.id)));
      const nids = new Set(vault.notes.map((n) => n.id));
      vault.notes.push(...j.notes.filter((n) => !nids.has(n.id)));
      persist(); renderAll(); toast('Copia restaurada', 'ok');
      return;
    }
    if (!['md', 'markdown', 'txt'].includes(ext)) throw new Error('Usa archivos .md, .txt o una copia .json');
    let body = decodeText(f.data);
    let title = fileBase(f.name);
    const m = /^#\s+(.+)\n+/.exec(body);
    if (m) { title = m[1].trim(); body = body.slice(m[0].length); }
    newNote(body, title);
    toast(`Importada «${f.name}»`, 'ok', 'file-down');
  } catch (e) { toast('No se pudo importar: ' + e.message, 'error'); }
}
async function backup() {
  const r = await astro.file.save({ defaultName: `AstroNotes-copia-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'Copia de AstroNotes', extensions: ['json'] }], data: JSON.stringify({ format: 'astro-notes', version: 1, ...vault }, null, 1), recent: false });
  if (r) toast('Copia de seguridad guardada', 'ok', 'hard-drive-download');
}

function renderAll() { renderNav(); renderList(); renderEditor(); }

/* ============================================================ Paleta y atajos */
function openPalette() {
  commandPalette([
    { label: 'Nueva nota', icon: 'square-pen', kbd: 'Ctrl+N', run: () => newNote() },
    { label: 'Nuevo cuaderno', icon: 'notebook', run: newNotebook },
    { label: 'Buscar', icon: 'search', kbd: 'Ctrl+F', run: () => searchIn.focus() },
    { label: 'Importar Markdown o copia…', icon: 'file-down', kbd: 'Ctrl+O', run: async () => importFiles(await astro.file.open({ filters: [{ name: 'Notas', extensions: ['md', 'txt', 'json'] }] })) },
    { label: 'Exportar copia de seguridad', icon: 'hard-drive-download', run: backup },
    { label: 'Vaciar papelera', icon: 'trash-2', run: emptyTrash },
    { label: 'Vista: solo edición', icon: 'pencil', run: () => setMode('edit') },
    { label: 'Vista: dividida', icon: 'columns-2', run: () => setMode('split') },
    { label: 'Vista: previa', icon: 'eye', run: () => setMode('preview') },
    ...vault.notebooks.map((nb) => ({ label: 'Ir al cuaderno: ' + nb.name, icon: 'folder', run: () => { view = { kind: 'nb', id: nb.id, tag: null }; renderAll(); } })),
    ...live().slice(0, 50).map((n) => ({ label: 'Abrir: ' + (n.title || _t('Sin título')), icon: 'file-text', keywords: n.body.slice(0, 200), run: () => openNote(n.id) })),
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: cycleTheme },
    { label: 'Acerca de AstroNotes', icon: 'info', run: () => aboutDialog('notes') },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (!mod) { if (e.key === 'Delete' && document.activeElement === document.body && currentId) { const n = vault.notes.find((x) => x.id === currentId); if (n && !n.trashed) trashNote(n); } return; }
  const k = e.key.toLowerCase();
  const map = { n: () => newNote(), f: () => { searchIn.focus(); searchIn.select(); }, k: openPalette, e: () => setMode({ edit: 'split', split: 'preview', preview: 'edit' }[mode]),
    o: async () => importFiles(await astro.file.open({ filters: [{ name: 'Notas', extensions: ['md', 'txt', 'json'] }] })), s: () => { persist(); toast('Todo se guarda automáticamente ✨', 'ok', 'cloud-check'); },
    p: () => (e.shiftKey ? openPalette() : null) };
  if (map[k]) { e.preventDefault(); map[k](); }
});

/* ============================================================ Arranque */
// Sin notas de ejemplo: solo se cargan en el modo de demostración (capturas y pruebas).
vault = (await astro.store.get('notes-vault')) || ((await astro.store.get('demo-content')) ? welcomeVault() : { notebooks: [{ id: uid(), name: _t('Notas'), color: NB_COLORS[0] }], notes: [] });
if (!vault.notebooks?.length) vault.notebooks = [{ id: uid(), name: 'Notas', color: NB_COLORS[0] }];
mode = (await astro.store.get('notes-mode')) || 'split';
currentId = filtered()[0]?.id || null;
renderAll();
enableFileDrop(importFiles);
astro.onOpenFile(async (p) => { try { importFiles(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { importFiles(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
window.addEventListener('beforeunload', () => { if (unsaved) astro.store.set('notes-vault', vault); });
