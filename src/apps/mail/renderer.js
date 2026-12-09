import { t as _t, dec as _dec } from '../../shared/i18n.js';
import './mail.css';
import DOMPurify from 'dompurify';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, contextMenu, menuPopover, colorPopover,
  commandPalette, aboutDialog, debounce, escapeHTML, appIconURL, modKey, extOf, decodeText, locale, t, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { demoBackend } from './demo.js';

/* ============================================================ Backend */
// Cuentas reales (IMAP/SMTP en el proceso principal) o bandeja de demostración.
const unwrap = async (p) => { const r = await p; if (!r?.ok) throw new Error(r?.error || 'Error desconocido'); return r.data; };
const realBackend = astro.mail && {
  demo: false,
  accounts: () => astro.mail.accounts(),
  presets: () => astro.mail.presets(),
  addAccount: (a) => unwrap(astro.mail.addAccount(a)),
  updateAccount: (id, p) => unwrap(astro.mail.updateAccount(id, p)),
  removeAccount: (id) => unwrap(astro.mail.removeAccount(id)),
  folders: (id) => unwrap(astro.mail.folders(id)),
  list: (q) => unwrap(astro.mail.list(q)),
  get: (q) => unwrap(astro.mail.get(q)),
  flag: (q) => unwrap(astro.mail.flag(q)),
  move: (q) => unwrap(astro.mail.move(q)),
  send: (m) => unwrap(astro.mail.send(m)),
  saveAttachment: (k, i) => unwrap(astro.mail.saveAttachment(k, i)),
  pickAttachments: () => astro.mail.pickAttachments(),
};
let be = realBackend || demoBackend();

/* ============================================================ Estado */
const S = { accounts: [], acc: null, folders: {}, folder: 'INBOX', items: [], total: 0, page: 0, query: '', filter: 'all', sel: null, msg: null, showImages: false, loading: false };
const COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#06b6d4', '#ef4444', '#6366f1'];
const colorFor = (s) => COLORS[[...(s || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
const initials = (n) => (n || '?').replace(/["']/g, '').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') || '?';
const avatar = (p, size) => h('span', { class: 'av', style: { background: `linear-gradient(135deg, ${colorFor(p?.address || p?.name)}, ${colorFor((p?.name || '') + 'x')})`, ...(size ? { width: size + 'px', height: size + 'px' } : {}) } }, initials(p?.name || p?.address));
const who = (p) => p?.name || p?.address || '(desconocido)';
const fmtAddr = (list) => (list || []).map((p) => (p.name ? `${p.name} <${p.address}>` : p.address)).join(', ');
function fmtDate(iso, long = false) {
  if (!iso) return '';
  const d = new Date(iso); const now = new Date();
  if (long) return d.toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  if (now - d < 6 * 864e5) return d.toLocaleDateString(locale(), { weekday: 'short' });
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: '2-digit' } : {}) });
}
const fmtSize = (b) => (b > 1e6 ? _dec((b / 1e6).toFixed(1)) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const FOLDER_META = {
  '\\Inbox': ['Bandeja de entrada', 'inbox', 0], '\\Flagged': ['Destacados', 'star', 1], '\\Drafts': ['Borradores', 'file-pen', 2], '\\Sent': ['Enviados', 'send', 3],
  '\\Archive': ['Archivados', 'archive', 4], '\\All': ['Todos los correos', 'mails', 5], '\\Junk': ['Spam', 'shield-alert', 6], '\\Trash': ['Papelera', 'trash-2', 7],
};

/* ============================================================ Layout */
await initTheme('mail');
const tb = Titlebar({
  appId: 'mail', docName: 'Correo',
  quick: [{ icon: 'square-pen', title: `Redactar (${modKey()}+N)`, onClick: () => compose() }, { icon: 'refresh-cw', title: 'Actualizar (F5)', onClick: () => refresh(true) }],
  right: [
    { icon: 'settings', title: 'Cuentas y ajustes', onClick: () => settingsDialog() },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('mail') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const nav = h('nav', { class: 'nav' });
const listTitle = h('h2', {}, 'Bandeja de entrada');
const searchIn = h('input', { placeholder: 'Buscar correos…', spellcheck: false });
const filters = h('div', { class: 'filters' });
const msgsEl = h('div', { class: 'msgs' });
const listCol = h('section', { class: 'list-col' }, h('div', { class: 'list-head' },
  h('div', { class: 'row' }, listTitle, h('button', { class: 'icon-btn', title: 'Actualizar', onclick: () => refresh(true) }, icon('refresh-cw'))),
  h('label', { class: 'search' }, icon('search'), searchIn), filters), msgsEl);
const reader = h('section', { class: 'reader' });
const sbInfo = h('span', {});
const statusbar = h('footer', { class: 'statusbar' }, h('span', { class: 'pill' }, icon('mail'), sbInfo), h('span', { class: 'grow' }), h('span', { class: 'pill', id: 'conn' }, ''));
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, nav, listCol, reader), statusbar);
searchIn.addEventListener('input', debounce(() => { S.query = searchIn.value.trim(); S.page = 0; loadList(); }, 400));

/* ============================================================ Navegación */
function folderLabel(f) { return FOLDER_META[f.special]?.[0] || f.name; }
function renderNav() {
  const items = [h('button', { class: 'btn primary compose-btn', onclick: () => compose() }, icon('square-pen'), 'Redactar')];
  for (const a of S.accounts) {
    items.push(h('div', { class: 'acc', title: a.email, onclick: () => selectAccount(a) }, avatar({ name: a.name, address: a.email }), h('div', { class: 'who', 'data-i18n-skip': '' }, h('b', {}, a.name), h('span', {}, a.email))));
    if (S.acc?.id !== a.id) continue;
    const fl = [...(S.folders[a.id] || [])].sort((x, y) => (FOLDER_META[x.special]?.[2] ?? 50) - (FOLDER_META[y.special]?.[2] ?? 50) || x.path.localeCompare(y.path));
    for (const f of fl) {
      const meta = FOLDER_META[f.special];
      const depth = f.delimiter ? f.path.split(f.delimiter).length - 1 : 0;
      const el = h('div', { class: 'folder' + (f.path === S.folder ? ' active' : '') + (depth && !meta ? ' sub' : ''), onclick: () => openFolder(f.path) },
        icon(meta?.[1] || 'folder', 17), h('span', { class: 'n', ...(FOLDER_META[f.special] ? {} : { 'data-i18n-skip': '' }) }, folderLabel(f)), f.unseen && f.special !== '\\Sent' && f.special !== '\\Trash' ? h('span', { class: 'badge' }, f.unseen) : null);
      el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-astro-uid')) e.preventDefault(); });
      el.addEventListener('drop', (e) => { const uid = +e.dataTransfer.getData('text/x-astro-uid'); if (uid) moveTo([uid], f.path); });
      items.push(el);
    }
  }
  if (be.demo) items.push(h('div', { class: 'hint box', style: { margin: '14px 6px 0' } }, 'Estás viendo una bandeja de demostración. ', h('a', { style: { color: 'var(--accent)', cursor: 'pointer', fontWeight: 700 }, onclick: () => addAccountDialog() }, 'Conecta tu correo')));
  else items.push(h('div', { class: 'nav-sec' }, 'Cuentas', h('button', { class: 'icon-btn', title: 'Añadir cuenta', onclick: () => addAccountDialog() }, icon('plus'))));
  nav.replaceChildren(...items);
  const inbox = (S.folders[S.acc?.id] || []).find((f) => f.special === '\\Inbox');
  document.title = `${inbox?.unseen ? `(${inbox.unseen}) ` : ''}AstroMail`;
}
async function selectAccount(a) {
  S.acc = a; S.folder = 'INBOX'; S.sel = null; S.msg = null;
  renderNav(); renderReader();
  await loadFolders();
  const inbox = (S.folders[a.id] || []).find((f) => f.special === '\\Inbox');
  openFolder(inbox?.path || 'INBOX');
}
async function loadFolders() {
  if (!S.acc) return;
  try { S.folders[S.acc.id] = await be.folders(S.acc.id); setConn(true); } catch (e) { setConn(false, e.message); }
  renderNav();
}
function openFolder(path) {
  S.folder = path; S.page = 0; S.sel = null; S.msg = null; S.query = ''; searchIn.value = '';
  const f = (S.folders[S.acc?.id] || []).find((x) => x.path === path);
  listTitle.textContent = f ? folderLabel(f) : path;
  renderNav(); renderReader(); loadList();
}
function setConn(ok, err) {
  const c = document.getElementById('conn');
  c.replaceChildren(icon(ok ? 'wifi' : 'wifi-off', 14), ok ? (be.demo ? 'Modo demostración' : 'Conectado') : 'Sin conexión');
  c.style.color = ok ? '' : 'var(--danger)';
  if (!ok && err) toast(err, 'error', 'wifi-off');
}

/* ============================================================ Lista */
function renderFilters() {
  const b = (id, label) => h('button', { class: S.filter === id ? 'on' : '', onclick: () => { S.filter = id; renderFilters(); renderList(); } }, label);
  filters.replaceChildren(b('all', 'Todos'), b('unread', 'No leídos'), b('flagged', 'Destacados'), b('attach', 'Con adjuntos'));
}
async function loadList(append = false) {
  if (!S.acc) return;
  S.loading = true;
  if (!append) msgsEl.replaceChildren(h('div', { class: 'loading' }, (() => { const i = icon('loader-circle'); i.classList.add('spin'); return i; })(), 'Cargando…'));
  try {
    const r = await be.list({ id: S.acc.id, folder: S.folder, page: S.page, size: 50, query: S.query });
    S.items = append ? [...S.items, ...r.items] : r.items;
    S.total = r.total;
    setConn(true);
  } catch (e) { setConn(false, e.message); if (!append) S.items = []; }
  S.loading = false;
  renderList();
}
function visibleItems() {
  return S.items.filter((m) => S.filter === 'all' || (S.filter === 'unread' && !m.seen) || (S.filter === 'flagged' && m.flagged) || (S.filter === 'attach' && m.attach));
}
function renderList() {
  const items = visibleItems();
  const isSent = (S.folders[S.acc?.id] || []).find((f) => f.path === S.folder)?.special === '\\Sent';
  msgsEl.replaceChildren(...(items.length ? items.map((m) => {
    const p = isSent ? m.to?.[0] : m.from;
    const el = h('div', { class: 'msg' + (m.seen ? '' : ' unread') + (S.sel === m.uid ? ' active' : ''), draggable: 'true', onclick: () => openMessage(m) },
      avatar(p), h('div', { class: 'body' },
        h('div', { class: 'top' }, h('span', { class: 'from' }, isSent ? _t('Para: ') : null, h('span', { 'data-i18n-skip': '' }, who(p))), h('span', { class: 'date' }, fmtDate(m.date))),
        h('div', { class: 'subj', 'data-i18n-skip': '' }, m.subject),
        h('div', { class: 'ic' }, m.attach ? icon('paperclip') : null, m.answered ? icon('reply') : null)),
      m.flagged ? h('span', { class: 'star' }, icon('star')) : null);
    el.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/x-astro-uid', String(m.uid)));
    el.addEventListener('contextmenu', (e) => contextMenu(e, msgMenu(m)));
    return el;
  }) : [h('div', { class: 'list-empty' }, icon(S.query ? 'search-x' : 'inbox'), S.query ? 'Sin resultados para tu búsqueda' : 'No hay correos aquí')]),
  ...(S.items.length < S.total && !S.query ? [h('button', { class: 'btn outline more', onclick: () => { S.page++; loadList(true); } }, 'Cargar más')] : []));
  const unread = S.items.filter((m) => !m.seen).length;
  const total = S.total === 1 ? _t('1 mensaje') : _t('{0} mensajes', S.total);
  sbInfo.textContent = unread ? _t('{0} · {1} sin leer', total, unread) : total;
}
function msgMenu(m) {
  return [
    { label: 'Responder', icon: 'reply', onClick: async () => { await openMessage(m); reply('reply'); } },
    { label: 'Reenviar', icon: 'forward', onClick: async () => { await openMessage(m); reply('forward'); } },
    { label: m.seen ? 'Marcar como no leído' : 'Marcar como leído', icon: m.seen ? 'mail' : 'mail-open', onClick: () => setFlag(m, '\\Seen', !m.seen) },
    { label: m.flagged ? 'Quitar destacado' : 'Destacar', icon: 'star', onClick: () => setFlag(m, '\\Flagged', !m.flagged) },
    { label: 'Archivar', icon: 'archive', onClick: () => moveTo([m.uid], '\\Archive') },
    { label: 'Marcar como spam', icon: 'shield-alert', onClick: () => moveTo([m.uid], '\\Junk') },
    '-', { label: 'Eliminar', icon: 'trash-2', danger: true, onClick: () => moveTo([m.uid], '\\Trash') },
  ];
}
async function setFlag(m, flag, on) {
  try {
    await be.flag({ id: S.acc.id, folder: S.folder, uids: [m.uid], flag, on });
    if (flag === '\\Seen') m.seen = on; else m.flagged = on;
    if (S.msg?.uid === m.uid && flag === '\\Flagged') S.msg.flagged = on;
    renderList(); renderReader(); loadFolders();
  } catch (e) { toast(e.message, 'error'); }
}
async function moveTo(uids, dest) {
  try {
    await be.move({ id: S.acc.id, folder: S.folder, uids, dest });
    S.items = S.items.filter((m) => !uids.includes(m.uid)); S.total -= uids.length;
    if (uids.includes(S.sel)) { S.sel = null; S.msg = null; renderReader(); }
    renderList(); loadFolders();
    toast(dest === '\\Trash' ? 'Movido a la papelera' : dest === '\\Archive' ? 'Archivado' : dest === '\\Junk' ? 'Marcado como spam' : 'Mensaje movido', 'ok', dest === '\\Trash' ? 'trash-2' : 'folder-input');
  } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================ Lectura */
async function openMessage(m) {
  S.sel = m.uid; S.showImages = !!(await astro.store.get('mail-images'));
  renderList();
  reader.replaceChildren(h('div', { class: 'loading', style: { flex: 1 } }, (() => { const i = icon('loader-circle'); i.classList.add('spin'); return i; })(), 'Abriendo…'));
  try {
    S.msg = await be.get({ id: S.acc.id, folder: S.folder, uid: m.uid });
    if (!m.seen) { m.seen = true; renderList(); loadFolders(); }
  } catch (e) { S.msg = null; toast(e.message, 'error'); }
  renderReader();
}
function sanitizeMail(html, allowImages) {
  let blocked = 0;
  const clean = DOMPurify.sanitize(html, { WHOLE_DOCUMENT: true, FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'meta', 'link', 'base'], FORBID_ATTR: ['srcset'] });
  const doc = new DOMParser().parseFromString(clean, 'text/html');
  doc.querySelectorAll('[src], [background]').forEach((el) => {
    for (const attr of ['src', 'background']) {
      const v = el.getAttribute(attr);
      if (v && /^(https?:)?\/\//i.test(v) && !allowImages) { el.setAttribute('data-blocked-' + attr, v); el.removeAttribute(attr); blocked++; }
    }
  });
  doc.querySelectorAll('[style*="url("]').forEach((el) => { if (!allowImages) { el.style.backgroundImage = 'none'; blocked++; } });
  doc.querySelectorAll('a[href]').forEach((a) => a.setAttribute('target', '_blank'));
  const style = doc.createElement('style');
  style.textContent = 'html,body{margin:0;padding:12px 16px;font:14px/1.55 "Inter Variable",system-ui,sans-serif;color:#1d2030;background:#fff;word-wrap:break-word;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap}blockquote{margin:8px 0;padding-left:12px;border-left:3px solid #d4d7e3;color:#555}table{max-width:100%}';
  doc.head.prepend(style);
  return { html: '<!doctype html>' + doc.documentElement.outerHTML, blocked };
}
function textToHTML(t) { return `<pre style="font-family:inherit;white-space:pre-wrap;margin:0">${escapeHTML(t || '').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>')}</pre>`; }
function renderReader() {
  const m = S.msg;
  if (!m) {
    reader.replaceChildren(h('div', { class: 'r-empty' }, h('div', {}, h('img', { src: appIconURL('mail') }), h('h3', {}, 'Selecciona un correo'), h('p', {}, S.items.length ? 'Elige un mensaje de la lista para leerlo.' : 'Tu bandeja está al día ✨'))));
    return;
  }
  const item = S.items.find((x) => x.uid === m.uid) || m;
  const { html, blocked } = sanitizeMail(m.html || textToHTML(m.text), S.showImages);
  const frame = h('iframe', { class: 'mail-frame', sandbox: 'allow-same-origin', srcdoc: html, title: 'Contenido del mensaje' });
  frame.addEventListener('load', () => {
    const d = frame.contentDocument; if (!d) return;
    const fit = () => { frame.style.height = Math.max(200, d.documentElement.scrollHeight + 4) + 'px'; };
    fit(); setTimeout(fit, 300); d.querySelectorAll('img').forEach((i) => i.addEventListener('load', fit));
    d.addEventListener('click', (e) => {
      const a = e.target.closest('a'); if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href') || '';
      if (/^mailto:/i.test(href)) compose({ to: decodeURIComponent(href.slice(7).split('?')[0]) });
      else if (/^https:\/\//i.test(href)) confirmLink(href);
      else if (/^http:\/\//i.test(href)) toast('Por seguridad solo se abren enlaces https://', 'info', 'shield');
    });
  });
  const tool = (ic, title, fn, extra = {}) => h('button', { class: 'icon-btn', title, onclick: fn, ...extra }, icon(ic));
  reader.replaceChildren(
    h('div', { class: 'r-tools' },
      tool('reply', 'Responder (R)', () => reply('reply')), tool('reply-all', 'Responder a todos (A)', () => reply('all')), tool('forward', 'Reenviar (F)', () => reply('forward')),
      h('div', { class: 'grow' }),
      tool('star', item.flagged ? 'Quitar destacado' : 'Destacar (S)', () => setFlag(item, '\\Flagged', !item.flagged), { style: item.flagged ? { color: '#f59e0b' } : {} }),
      tool('mail', 'Marcar como no leído (U)', () => { setFlag(item, '\\Seen', false); }),
      tool('archive', 'Archivar (E)', () => moveTo([m.uid], '\\Archive')),
      tool('folder-input', 'Mover a…', (e) => menuPopover(e.currentTarget, (S.folders[S.acc.id] || []).filter((f) => f.path !== S.folder).map((f) => ({ label: folderLabel(f), icon: FOLDER_META[f.special]?.[1] || 'folder', onClick: () => moveTo([m.uid], f.path) })), { align: 'end' })),
      tool('trash-2', 'Eliminar (Supr)', () => moveTo([m.uid], '\\Trash'))),
    h('div', { class: 'r-scroll' },
      h('div', { class: 'r-head' }, h('h1', { 'data-i18n-skip': '' }, m.subject),
        h('div', { class: 'r-from' }, avatar(m.from[0], 42),
          h('div', { class: 'who' }, h('b', { 'data-i18n-skip': '' }, who(m.from[0])), ' ', h('span', { class: 'addr' }, `<${m.from[0]?.address || ''}>`),
            h('div', { class: 'to' }, 'Para: ', h('span', { 'data-i18n-skip': '' }, fmtAddr(m.to) || '—'), ...(m.cc?.length ? [' · CC: ', h('span', { 'data-i18n-skip': '' }, fmtAddr(m.cc))] : []))),
          h('div', { class: 'when' }, fmtDate(m.date, true)))),
      blocked ? h('div', { class: 'banner' }, icon('shield-check', 16), `Se bloquearon ${blocked} imágenes remotas para proteger tu privacidad (pueden usarse para rastrearte).`,
        h('button', { class: 'btn outline', onclick: () => { S.showImages = true; renderReader(); } }, 'Mostrar imágenes')) : null,
      m.attachments?.length ? h('div', { class: 'atts' }, m.attachments.map((a) => h('div', { class: 'att', title: 'Guardar ' + a.filename, onclick: () => saveAttachment(a) },
        h('span', { class: 'ai' }, icon(/image/.test(a.contentType) ? 'image' : /pdf/.test(a.contentType) ? 'file-text' : 'paperclip', 16)), h('div', {}, h('b', { 'data-i18n-skip': '' }, a.filename), h('span', {}, fmtSize(a.size)))))) : null,
      frame,
      h('div', { class: 'quick-reply', onclick: () => reply('reply') }, icon('reply', 16), `Responder a ${who(m.from[0])}…`)));
}
async function confirmLink(href) {
  const u = new URL(href);
  const ok = await modal({ title: 'Abrir enlace', icon: 'external-link', body: h('div', {}, h('p', { style: { margin: '0 0 8px' } }, 'Vas a abrir este sitio en tu navegador:'), h('b', { style: { wordBreak: 'break-all', color: 'var(--text)' } }, u.hostname), h('div', { class: 'hint', style: { marginTop: '6px', wordBreak: 'break-all' } }, href)),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Abrir', primary: true, value: true }] });
  if (ok) astro.openExternal(href);
}
async function saveAttachment(a) {
  try { const p = await be.saveAttachment(S.msg.key, a.index); if (p) toast('Adjunto guardado', 'ok', 'download'); } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================ Redactar */
let composerEl = null;
async function compose(init = {}) {
  if (!S.acc) { addAccountDialog(); return; }
  if (composerEl) { composerEl.remove(); composerEl = null; }
  const atts = [...(init.attachments || [])];
  const field = (label, value = '', extra = {}) => { const i = h('input', { value, spellcheck: false, ...extra }); return [i, h('div', { class: 'c-field' }, h('label', {}, label), i)]; };
  const [to, toRow] = field('Para', init.to || '', { placeholder: 'correo@ejemplo.com, …' });
  const [cc, ccRow] = field('CC', init.cc || '');
  const [bcc, bccRow] = field('CCO', '');
  if (!init.cc) ccRow.style.display = 'none';
  bccRow.style.display = 'none';
  toRow.append(h('span', { class: 'lnk', onclick: () => { ccRow.style.display = ''; bccRow.style.display = ''; } }, 'CC/CCO'));
  const [subj, subjRow] = field('Asunto', init.subject || '');
  const fromSel = h('select', {}, S.accounts.map((a) => h('option', { value: a.id, selected: a.id === S.acc.id }, `${a.name} <${a.email}>`)));
  const fromRow = h('div', { class: 'c-field' }, h('label', {}, 'De'), fromSel);
  const sig = S.accounts.find((a) => a.id === S.acc.id)?.signature;
  const editor = h('div', { class: 'c-editor', contenteditable: 'true', spellcheck: 'true', html: (init.body || '<p><br></p>') + (sig ? `<p><br></p><div class="sig">--<br>${escapeHTML(sig).replace(/\n/g, '<br>')}</div>` : '') + (init.quote || '') });
  const attBox = h('div', { class: 'c-atts' });
  const renderAtts = () => attBox.replaceChildren(...atts.map((a, i) => h('span', {}, icon('paperclip', 13), a.filename, h('small', { style: { color: 'var(--text-3)' } }, fmtSize(a.size || a.content?.byteLength || 0)), h('button', { title: 'Quitar', onclick: () => { atts.splice(i, 1); renderAtts(); } }, icon('x', 13)))));
  renderAtts();
  const ex = (cmd, val) => () => { editor.focus(); document.execCommand(cmd, false, val); };
  const T = (ic, title, fn) => h('button', { class: 'r-btn icon-only', title, onmousedown: (e) => e.preventDefault(), onclick: fn }, icon(ic));
  const titleEl = h('b', {}, init.subject || 'Mensaje nuevo');
  subj.addEventListener('input', () => { titleEl.textContent = subj.value || 'Mensaje nuevo'; });
  const close = () => { composerEl?.remove(); composerEl = null; };
  const send = async () => {
    const recipients = to.value.trim();
    if (!recipients) { toast('Añade al menos un destinatario', 'error'); to.focus(); return; }
    const bad = [to.value, cc.value, bcc.value].join(',').split(',').map((s) => s.trim()).filter(Boolean).filter((s) => !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$|<[^@\s<>]+@[^@\s<>]+>$/.test(s));
    if (bad.length) { toast('Direcciones no válidas: ' + bad.join(', '), 'error'); return; }
    if (!subj.value.trim() && !(await confirmDialog('Sin asunto', '¿Enviar el mensaje sin asunto?', 'Enviar'))) return;
    sendBtn.disabled = true; sendBtn.lastChild.textContent = 'Enviando…';
    try {
      const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px">${editor.innerHTML}</div>`;
      await be.send({ id: fromSel.value, to: to.value, cc: cc.value, bcc: bcc.value, subject: subj.value, html, text: editor.innerText, inReplyTo: init.inReplyTo, references: init.references, replyFolder: init.replyFolder, replyUid: init.replyUid,
        attachments: atts.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })) });
      close();
      toast('Mensaje enviado 🚀', 'ok', 'send');
      if (S.acc.id === fromSel.value) loadFolders();
    } catch (e) { toast('No se pudo enviar: ' + e.message, 'error'); sendBtn.disabled = false; sendBtn.lastChild.textContent = 'Enviar'; }
  };
  const sendBtn = h('button', { class: 'btn primary send', title: 'Enviar (Ctrl+Intro)', onclick: send }, icon('send'), h('span', {}, 'Enviar'));
  composerEl = h('div', { class: 'composer' },
    h('div', { class: 'c-head', onclick: (e) => { if (!e.target.closest('button')) composerEl.classList.toggle('min'); } }, icon('square-pen', 16), titleEl,
      h('button', { class: 'icon-btn', title: 'Minimizar', onclick: () => composerEl.classList.toggle('min') }, icon('minus')),
      h('button', { class: 'icon-btn', title: 'Ampliar', onclick: () => composerEl.classList.toggle('max') }, icon('maximize-2')),
      h('button', { class: 'icon-btn', title: 'Descartar', onclick: async () => { if (!editor.innerText.trim() || await confirmDialog('Descartar mensaje', '¿Descartar este borrador?', 'Descartar', true)) close(); } }, icon('x'))),
    S.accounts.length > 1 ? fromRow : null, toRow, ccRow, bccRow, subjRow,
    h('div', { class: 'c-tools' }, T('bold', 'Negrita', ex('bold')), T('italic', 'Cursiva', ex('italic')), T('underline', 'Subrayado', ex('underline')), T('strikethrough', 'Tachado', ex('strikeThrough')),
      h('button', { class: 'r-btn icon-only', title: 'Color', onmousedown: (e) => e.preventDefault(), onclick: (e) => colorPopover(e.currentTarget, { onPick: (c) => { editor.focus(); document.execCommand('foreColor', false, c || '#000'); } }) }, icon('baseline')),
      T('list', 'Viñetas', ex('insertUnorderedList')), T('list-ordered', 'Numeración', ex('insertOrderedList')), T('quote', 'Cita', ex('formatBlock', 'blockquote')),
      T('link', 'Enlace', async () => { const u = await new Promise((res) => { const i = h('input', { class: 'input', value: 'https://' }); modal({ title: 'Insertar enlace', icon: 'link', body: i, actions: [{ label: 'Cancelar', value: null }, { label: 'Insertar', primary: true, onClick: () => i.value }] }).then(res); }); if (u) { editor.focus(); document.execCommand('createLink', false, u); } }),
      T('remove-formatting', 'Quitar formato', ex('removeFormat'))),
    editor, attBox,
    h('div', { class: 'c-foot' }, sendBtn,
      h('button', { class: 'icon-btn', title: 'Adjuntar archivos', onclick: async () => { const files = await pickFiles(); atts.push(...files); renderAtts(); } }, icon('paperclip')),
      h('div', { class: 'grow' }), h('span', { class: 'hint' }, `${modKey()}+Intro para enviar`)));
  composerEl.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); } if (e.key === 'Escape') composerEl.classList.add('min'); });
  editor.addEventListener('paste', (e) => { const htmlData = e.clipboardData.getData('text/html'); if (htmlData) { e.preventDefault(); document.execCommand('insertHTML', false, DOMPurify.sanitize(htmlData, { FORBID_TAGS: ['style', 'script', 'meta', 'link'] })); } });
  composerEl.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  composerEl.addEventListener('drop', async (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; e.preventDefault(); e.stopPropagation(); for (const f of fs) atts.push({ filename: f.name, content: new Uint8Array(await f.arrayBuffer()), contentType: f.type, size: f.size }); renderAtts(); });
  document.body.append(composerEl);
  (init.to ? editor : to).focus();
}
async function pickFiles() {
  if (be.pickAttachments && !astro.isWeb) return be.pickAttachments();
  return new Promise((res) => {
    const inp = h('input', { type: 'file', multiple: true });
    inp.onchange = async () => res(await Promise.all([...inp.files].map(async (f) => ({ filename: f.name, content: new Uint8Array(await f.arrayBuffer()), contentType: f.type, size: f.size }))));
    inp.click();
  });
}
function reply(kind) {
  const m = S.msg; if (!m) return;
  const me = S.acc.email.toLowerCase();
  const re = (s) => (/^(re|aw|sv):/i.test(s) ? s : 'Re: ' + s);
  const fw = (s) => (/^(fwd?|rv|reenv):/i.test(s) ? s : (isEN() ? 'Fwd: ' : 'Rv: ') + s);
  const target = m.replyTo?.length ? m.replyTo : m.from;
  const quoteHead = _t('El {0}, {1} &lt;{2}&gt; escribió:', fmtDate(m.date, true), escapeHTML(who(m.from[0])), escapeHTML(m.from[0]?.address || ''));
  const bodyHTML = m.html ? DOMPurify.sanitize(m.html, { FORBID_TAGS: ['style', 'script', 'meta', 'link', 'img'] }) : textToHTML(m.text);
  if (kind === 'forward') {
    compose({ subject: fw(m.subject), quote: `<br><div>---------- ${_t('Mensaje reenviado')} ----------<br>${_t('De:')} ${escapeHTML(fmtAddr(m.from))}<br>${_t('Fecha:')} ${fmtDate(m.date, true)}<br>${_t('Asunto:')} ${escapeHTML(m.subject)}<br>${_t('Para:')} ${escapeHTML(fmtAddr(m.to))}</div><br>${bodyHTML}` });
    return;
  }
  const cc = kind === 'all' ? [...m.to, ...(m.cc || [])].filter((p) => p.address && p.address.toLowerCase() !== me && !target.some((t) => t.address === p.address)) : [];
  compose({ to: fmtAddr(target), cc: fmtAddr(cc), subject: re(m.subject), inReplyTo: m.messageId, references: [...(m.references || []), m.messageId].filter(Boolean), replyFolder: S.folder, replyUid: m.uid,
    quote: `<br><div>${quoteHead}</div><blockquote>${bodyHTML}</blockquote>` });
}

/* ============================================================ Cuentas */
const PROV_STYLE = { gmail: ['G', '#ea4335'], yahoo: ['Y!', '#6001d2'], icloud: ['', '#1d1d1f'], zoho: ['Z', '#e42527'], gmx: ['GMX', '#1c449b'], fastmail: ['F', '#0067b9'], custom: ['@', '#64748b'] };
async function addAccountDialog() {
  if (!realBackend) { toast('Las cuentas reales están disponibles en la app de escritorio', 'info'); return; }
  let presets;
  try { presets = await realBackend.presets(); } catch (e) { toast('No se pudo abrir el asistente: ' + e.message, 'error'); return; }
  let prov = 'gmail';
  const name = h('input', { class: 'input', placeholder: 'Tu nombre' });
  const email = h('input', { class: 'input', placeholder: 'tu@correo.com', type: 'email' });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'Contraseña de aplicación' });
  const note = h('div', { class: 'hint box' });
  const srvBox = h('div', { style: { display: 'grid', gap: '8px' } });
  const imapH = h('input', { class: 'input' }); const imapP = h('input', { class: 'input', type: 'number' }); const imapS = h('select', { class: 'select' }, h('option', { value: '1' }, 'SSL/TLS'), h('option', { value: '0' }, 'STARTTLS'));
  const smtpH = h('input', { class: 'input' }); const smtpP = h('input', { class: 'input', type: 'number' }); const smtpS = h('select', { class: 'select' }, h('option', { value: '1' }, 'SSL/TLS'), h('option', { value: '0' }, 'STARTTLS'));
  const user = h('input', { class: 'input', placeholder: 'Usuario (si es distinto del correo)' });
  const showSrv = h('a', { style: { color: 'var(--accent)', cursor: 'pointer', fontSize: '12px' }, onclick: () => { srvBox.style.display = srvBox.style.display === 'none' ? 'grid' : 'none'; } }, 'Configuración avanzada del servidor');
  srvBox.append(h('label', { class: 'field' }, h('label', {}, 'Servidor de entrada (IMAP)'), h('div', { class: 'srv' }, imapH, imapP, imapS)),
    h('label', { class: 'field' }, h('label', {}, 'Servidor de salida (SMTP)'), h('div', { class: 'srv' }, smtpH, smtpP, smtpS)), user);
  const setProv = (k) => {
    prov = k; const p = presets[k];
    note.textContent = p.note;
    imapH.value = p.imap.host; imapP.value = p.imap.port; imapS.value = p.imap.secure ? '1' : '0';
    smtpH.value = p.smtp.host; smtpP.value = p.smtp.port; smtpS.value = p.smtp.secure ? '1' : '0';
    srvBox.style.display = k === 'custom' ? 'grid' : 'none';
    pass.placeholder = k === 'custom' ? 'Contraseña' : 'Contraseña de aplicación';
    grid.querySelectorAll('.prov').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  };
  const grid = h('div', { class: 'prov-grid' }, Object.entries(presets).map(([k, p]) => h('div', { class: 'prov', dataset: { k }, onclick: () => setProv(k) },
    h('div', { class: 'pi', style: { background: PROV_STYLE[k]?.[1] || '#64748b' } }, k === 'icloud' ? icon('cloud', 16) : PROV_STYLE[k]?.[0] || '@'), p.name.replace(' Mail', '').replace(' (IMAP/SMTP)', ''))));
  setProv('gmail');
  const status = h('div', { class: 'hint' });
  const r = await modal({ title: 'Añadir cuenta de correo', icon: 'mail-plus', wide: true,
    body: h('div', { style: { display: 'grid', gap: '12px' } }, grid, note,
      h('div', { class: 'form-grid' }, h('label', { class: 'field' }, h('label', {}, 'Nombre'), name), h('label', { class: 'field' }, h('label', {}, 'Correo electrónico'), email),
        h('label', { class: 'field full' }, h('label', {}, 'Contraseña'), pass)), showSrv, srvBox, status,
      h('div', { class: 'hint' }, '🔒 La contraseña se guarda cifrada con el llavero de tu sistema y solo se usa para conectar con tu proveedor.')),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Conectar', primary: true, onClick: async () => {
      status.textContent = 'Comprobando la conexión con el servidor…'; status.style.color = '';
      try {
        const acc = await realBackend.addAccount({ provider: prov, name: name.value.trim() || email.value.trim(), email: email.value.trim(), password: pass.value, user: user.value.trim() || undefined,
          imap: { host: imapH.value.trim(), port: +imapP.value, secure: imapS.value === '1' }, smtp: { host: smtpH.value.trim(), port: +smtpP.value, secure: smtpS.value === '1' }, color: COLORS[S.accounts.length % COLORS.length] });
        return acc;
      } catch (e) { status.textContent = '⚠️ ' + e.message; status.style.color = 'var(--danger)'; return false; }
    } }] });
  if (!r) return;
  be = realBackend;
  S.accounts = await be.accounts();
  welcomeEl?.remove();
  toast(`Cuenta ${r.email} conectada`, 'ok', 'mail-check');
  if (!r.secure) toast('Tu sistema no tiene un llavero seguro disponible: la contraseña se guarda sin cifrar en tu perfil.', 'info', 'shield-alert');
  selectAccount(S.accounts.find((a) => a.id === r.id));
}
async function settingsDialog() {
  const imgs = h('input', { type: 'checkbox', checked: !!(await astro.store.get('mail-images')) });
  const notif = h('input', { type: 'checkbox', checked: (await astro.store.get('mail-notify')) !== false });
  const accRows = S.accounts.filter(() => !be.demo).map((a) => {
    const sig = h('textarea', { class: 'input', rows: 2, placeholder: 'Firma (texto)' }, a.signature || '');
    sig.addEventListener('change', async () => { try { await be.updateAccount(a.id, { signature: sig.value }); a.signature = sig.value; toast('Firma guardada', 'ok'); } catch (e) { toast(e.message, 'error'); } });
    return h('div', { class: 'card', style: { display: 'grid', gap: '8px', padding: '12px', border: '1px solid var(--border)', borderRadius: '12px' } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, avatar({ name: a.name, address: a.email }, 32), h('div', { style: { flex: 1 } }, h('b', {}, a.name), h('div', { class: 'hint' }, a.email + (a.secure ? ' · contraseña cifrada' : ''))),
        h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Quitar cuenta', `¿Quitar ${a.email} de AstroMail? Tus correos siguen en el servidor.`, 'Quitar', true)) { await be.removeAccount(a.id); document.querySelector('.modal-backdrop')?.remove(); await boot(); } } }, icon('trash-2'), 'Quitar')), sig);
  });
  await modal({ title: 'Cuentas y ajustes', icon: 'settings', wide: true, body: h('div', { style: { display: 'grid', gap: '12px' } },
    ...accRows, h('button', { class: 'btn outline', onclick: () => { document.querySelector('.modal-backdrop')?.remove(); addAccountDialog(); } }, icon('mail-plus'), 'Añadir otra cuenta'),
    h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, imgs, 'Mostrar siempre las imágenes remotas (menos privado)'),
    h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } }, notif, 'Avisarme cuando lleguen correos nuevos')),
  actions: [{ label: 'Cerrar', primary: true, value: true }] });
  astro.store.set('mail-images', imgs.checked); astro.store.set('mail-notify', notif.checked);
}

/* ============================================================ Actualizar y avisos */
let lastUnseen = null;
async function refresh(manual) {
  if (!S.acc) return;
  const before = (S.folders[S.acc.id] || []).find((f) => f.special === '\\Inbox')?.unseen;
  await loadFolders();
  const inbox = (S.folders[S.acc.id] || []).find((f) => f.special === '\\Inbox');
  if (S.folder === inbox?.path || manual) loadList();
  if (inbox && lastUnseen != null && inbox.unseen > lastUnseen && !manual && (await astro.store.get('mail-notify')) !== false && !document.hasFocus()) {
    try { new Notification('AstroMail', { body: _t('Tienes {0} correo(s) nuevo(s)', inbox.unseen - lastUnseen), icon: appIconURL('mail') }); } catch { /* sin notificaciones */ }
  }
  lastUnseen = inbox?.unseen ?? before;
}
setInterval(() => refresh(false), 120000);

/* ============================================================ Atajos */
function openPalette() {
  commandPalette([
    { label: 'Redactar', icon: 'square-pen', kbd: 'Ctrl+N', run: () => compose() },
    { label: 'Actualizar', icon: 'refresh-cw', kbd: 'F5', run: () => refresh(true) },
    { label: 'Buscar', icon: 'search', kbd: 'Ctrl+F', run: () => searchIn.focus() },
    { label: 'Responder', icon: 'reply', kbd: 'R', run: () => reply('reply') },
    { label: 'Responder a todos', icon: 'reply-all', kbd: 'A', run: () => reply('all') },
    { label: 'Reenviar', icon: 'forward', kbd: 'F', run: () => reply('forward') },
    { label: 'Añadir cuenta', icon: 'mail-plus', run: addAccountDialog },
    { label: 'Cuentas y ajustes', icon: 'settings', run: settingsDialog },
    ...(S.folders[S.acc?.id] || []).map((f) => ({ label: _t('Ir a: {0}', FOLDER_META[f.special] ? _t(folderLabel(f)) : f.name), icon: FOLDER_META[f.special]?.[1] || 'folder', run: () => openFolder(f.path) })),
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: cycleTheme },
    { label: 'Acerca de AstroMail', icon: 'info', run: () => aboutDialog('mail') },
  ]);
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-backdrop') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName) || document.activeElement?.isContentEditable) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !document.querySelector('.modal-backdrop')) { e.preventDefault(); openPalette(); }
    return;
  }
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (mod) { const map = { n: () => compose(), f: () => searchIn.focus(), k: openPalette, p: () => e.shiftKey && openPalette(), r: () => refresh(true) }; if (map[k]) { e.preventDefault(); map[k](); } return; }
  if (e.key === 'F5') { e.preventDefault(); refresh(true); return; }
  const items = visibleItems(); const i = items.findIndex((m) => m.uid === S.sel);
  const cur = items[i];
  const map = {
    arrowdown: () => items[i + 1] && openMessage(items[i + 1]), j: () => items[i + 1] && openMessage(items[i + 1]),
    arrowup: () => i > 0 && openMessage(items[i - 1]), k: () => i > 0 && openMessage(items[i - 1]),
    r: () => reply('reply'), a: () => reply('all'), f: () => reply('forward'), c: () => compose(),
    s: () => cur && setFlag(cur, '\\Flagged', !cur.flagged), u: () => cur && setFlag(cur, '\\Seen', false),
    e: () => cur && moveTo([cur.uid], '\\Archive'), delete: () => cur && moveTo([cur.uid], '\\Trash'), '#': () => cur && moveTo([cur.uid], '\\Trash'),
  };
  if (map[k]) { e.preventDefault(); map[k](); }
});

/* ============================================================ Arranque */
let welcomeEl = null;
async function boot() {
  S.accounts = realBackend ? await realBackend.accounts() : [];
  renderFilters();
  if (S.accounts.length) be = realBackend;
  else if (!realBackend || (await astro.store.get('demo-content'))) {
    // Bandeja de demostración: solo en la versión web o en el modo de demostración (capturas y pruebas)
    be = demoBackend();
    S.accounts = await be.accounts();
  } else {
    // Sin cuentas y sin ejemplos: pantalla de bienvenida para conectar el correo
    be = realBackend; S.acc = null;
    renderNav(); renderReader();
    msgsEl.replaceChildren(h('div', { class: 'list-empty' }, icon('mail-plus'), 'Añade una cuenta para ver tu correo', h('button', { class: 'btn primary', onclick: () => addAccountDialog() }, icon('mail-plus'), 'Añadir cuenta')));
    welcomeEl = h('div', { class: 'welcome' }, h('div', { class: 'card' }, h('img', { src: appIconURL('mail') }), h('h1', {}, 'Bienvenido a AstroMail'),
      h('p', {}, 'Conecta tu correo de Gmail, Yahoo, iCloud, Zoho, Fastmail o cualquier servidor IMAP/SMTP. Tus mensajes se quedan en tu proveedor y en tu equipo: sin intermediarios.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn outline', onclick: () => welcomeEl.remove() }, 'Ahora no'),
        h('button', { class: 'btn primary', onclick: () => addAccountDialog() }, icon('mail-plus'), 'Añadir cuenta'))));
    document.body.append(welcomeEl);
    return;
  }
  await selectAccount(S.accounts[0]);
}
await boot();
astro.onOpenFile(async (p) => openEml(await astro.file.read(p)));
const pend = await astro.pendingFile();
if (pend) openEml(await astro.file.read(pend));
async function openEml(f) {
  if (!f || extOf(f.name) !== 'eml' || !astro.mail) return;
  const r = await astro.mail.parseEml(f.data);
  if (!r.ok) { toast(r.error, 'error'); return; }
  S.msg = { uid: -1, key: null, ...r.data, replyTo: [], references: [] }; S.sel = -1; renderReader();
}
void decodeText;
globalThis.__astroTest = { S, compose, openMessage, refresh, be: () => be };
