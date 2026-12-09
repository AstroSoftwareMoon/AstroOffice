import { t as _t, tc as _tc, isEN } from '../../shared/i18n.js';
import './contacts.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu,
  commandPalette, aboutDialog, debounce, extOf, modKey, decodeText, locale, translateDeep,
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

/* ============================================================ Utilidades */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
const digits = (s) => String(s || '').replace(/[^\d+]/g, '').replace(/^00/, '+');
const COLORS = ['#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#64748b'];
const hashColor = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return COLORS[Math.abs(x) % COLORS.length]; };

const LABELS = {
  phone: [['mobile', 'Móvil'], ['work', 'Trabajo'], ['home', 'Casa'], ['other', 'Otro']],
  email: [['home', 'Personal'], ['work', 'Trabajo'], ['other', 'Otro']],
  address: [['home', 'Casa'], ['work', 'Trabajo'], ['other', 'Otro']],
};
const labelName = (kind, k) => _t((LABELS[kind].find((x) => x[0] === k) || LABELS[kind].at(-1))[1]);

/* ---------- Nombres */
const fullName = (c) => [c.first, c.last].filter(Boolean).join(' ').trim() || c.company || (c.emails[0]?.value) || (c.phones[0]?.value) || _t('Sin nombre');
const initials = (c) => {
  const n = [c.first, c.last].filter(Boolean);
  const src = n.length ? n : [c.company || c.emails[0]?.value || '?'];
  return src.map((x) => [...x.trim()][0] || '').join('').slice(0, 2).toUpperCase();
};
let sortBy = 'first';
const sortKey = (c) => norm(sortBy === 'last' && c.last ? c.last + ' ' + c.first : fullName(c));
const letterOf = (c) => { const ch = sortKey(c).charAt(0).toUpperCase(); return /[A-ZÑ]/.test(ch) ? ch : '#'; };

/* ---------- Cumpleaños («1990-05-14» o «--05-14» si no se sabe el año) */
function nextBirthday(b, from = new Date()) {
  if (!b) return null;
  const m = /^(\d{4}|--)-?(\d{2})-(\d{2})$/.exec(b); if (!m) return null;
  const mon = +m[2] - 1; const day = +m[3];
  const base = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const at = (y) => { const d = new Date(y, mon, day); if (d.getMonth() !== mon) d.setDate(0); return d; }; // 29 feb → 28 feb
  let d = at(base.getFullYear()); if (d < base) d = at(base.getFullYear() + 1);
  const days = Math.round((d - base) / 864e5);
  const age = m[1] !== '--' ? d.getFullYear() - +m[1] : null;
  return { date: d, days, age };
}
function bdayText(b) {
  const n = nextBirthday(b); if (!n) return '';
  if (n.days === 0) return '🎂 ' + _t('¡Hoy!');
  if (n.days === 1) return _t('Mañana');
  return _t('En {0} días', n.days);
}
function bdayLong(b) {
  const m = /^(\d{4}|--)-?(\d{2})-(\d{2})$/.exec(b || ''); if (!m) return '';
  const d = new Date(m[1] === '--' ? 2000 : +m[1], +m[2] - 1, +m[3]);
  return d.toLocaleDateString(locale(), m[1] === '--' ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

/* ============================================================ Datos */
function newContact(o = {}) {
  return { id: uid(), first: '', last: '', company: '', title: '', photo: null, fav: false, groups: [], phones: [], emails: [], addresses: [], website: '', birthday: '', notes: '', created: new Date().toISOString(), updated: new Date().toISOString(), ...o };
}
function defaultData() {
  return { version: 1, groups: [{ id: uid(), name: 'Familia', color: '#ec4899' }, { id: uid(), name: 'Amigos', color: '#10b981' }, { id: uid(), name: 'Trabajo', color: '#f97316' }], contacts: [] };
}
function demoData() {
  const d = defaultData();
  const [fam, ami, tra] = d.groups.map((g) => g.id);
  const now = new Date(); const y = now.getFullYear();
  const soon = (n, year) => { const x = new Date(now); x.setDate(x.getDate() + n); return `${year ? year + '-' : '--'}${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  const c = (o) => d.contacts.push(newContact(o));
  c({ first: 'Lucía', last: 'Fernández Ruiz', fav: true, groups: [fam], phones: [{ label: 'mobile', value: '+34 612 345 678' }], emails: [{ label: 'home', value: 'lucia.fernandez@ejemplo.es' }], birthday: soon(0, y - 34), addresses: [{ label: 'home', value: 'Calle Mayor 12, 3º B, 28013 Madrid' }], notes: 'Le encantan las orquídeas y el café sin azúcar.' });
  c({ first: 'Marta', last: 'Gómez', company: 'Estudio Norte', title: 'Directora de arte', fav: true, groups: [tra], phones: [{ label: 'work', value: '+34 910 222 333' }, { label: 'mobile', value: '+34 655 100 200' }], emails: [{ label: 'work', value: 'marta@estudionorte.es' }], website: 'https://estudionorte.es', birthday: soon(3, y - 41) });
  c({ first: 'Javier', last: 'Ortega', groups: [ami], phones: [{ label: 'mobile', value: '+34 699 876 543' }], emails: [{ label: 'home', value: 'javi.ortega@ejemplo.com' }], birthday: soon(12), notes: 'Compañero de escalada. Los jueves a las 19:00.' });
  c({ first: 'Ana', last: 'Belén Torres', groups: [fam], fav: true, phones: [{ label: 'mobile', value: '+34 622 111 999' }, { label: 'home', value: '+34 915 555 010' }], birthday: soon(40, y - 62) });
  c({ first: 'Carlos', last: 'Medina', company: 'Medina Fontanería', title: 'Fontanero', phones: [{ label: 'work', value: '+34 600 300 400' }], notes: 'Vino a arreglar la caldera en octubre. Muy puntual.' });
  c({ first: 'Sofía', last: 'Navarro', company: 'AstroSoftware', title: 'Jefa de producto', groups: [tra], emails: [{ label: 'work', value: 'sofia.navarro@ejemplo.com' }], phones: [{ label: 'work', value: '+34 910 000 111' }], birthday: soon(-20, y - 29) });
  c({ first: 'Diego', last: 'Ramos', groups: [ami], phones: [{ label: 'mobile', value: '+34 644 777 888' }], emails: [{ label: 'home', value: 'diego.ramos@ejemplo.org' }], addresses: [{ label: 'home', value: 'Rua Augusta 40, 1100-053 Lisboa, Portugal' }] });
  c({ first: 'Elena', last: 'Castro', company: 'Clínica Dental Sonrisa', title: 'Dentista', phones: [{ label: 'work', value: '+34 913 456 789' }], website: 'https://ejemplo.com/sonrisa', notes: 'Revisión cada seis meses.' });
  c({ first: 'Pablo', last: 'Iglesias Mora', groups: [tra], company: 'Estudio Norte', title: 'Desarrollador', emails: [{ label: 'work', value: 'pablo@estudionorte.es' }], birthday: soon(75, y - 37) });
  c({ first: 'Irene', last: 'Vidal', groups: [ami, fam], phones: [{ label: 'mobile', value: '+34 633 222 444' }], birthday: soon(150) });
  c({ first: 'Hugo', last: 'Serrano', groups: [ami], emails: [{ label: 'home', value: 'hugo.serrano@ejemplo.net' }] });
  c({ company: 'Biblioteca Municipal', phones: [{ label: 'work', value: '+34 914 000 222' }], addresses: [{ label: 'work', value: 'Plaza del Sol 1, Madrid' }], website: 'https://ejemplo.com/biblioteca' });
  c({ first: 'Rosa', last: 'Martín', groups: [fam], phones: [{ label: 'home', value: '+34 916 333 222' }], birthday: soon(25, y - 88), notes: 'La abuela. Llamar los domingos.' });
  c({ first: 'Tomás', last: 'Álvarez', company: 'Gestoría Álvarez', title: 'Asesor fiscal', phones: [{ label: 'work', value: '+34 917 888 999' }], emails: [{ label: 'work', value: 'tomas@gestoria-alvarez.es' }] });
  return d;
}

let data;
let unsaved = false;
const persist = debounce(() => { astro.store.set('contacts-data', data); unsaved = false; }, 300);
const undoStack = [];
function snapshot() { undoStack.push(JSON.stringify(data)); if (undoStack.length > 40) undoStack.shift(); }
function changed() { unsaved = true; persist(); render(); }
window.addEventListener('beforeunload', () => { if (unsaved) astro.store.set('contacts-data', data); });
function undo() {
  const s = undoStack.pop(); if (!s) { toast('No hay nada que deshacer', 'info'); return; }
  data = JSON.parse(s); if (sel && !byId(sel)) sel = null; changed(); toast('Deshecho', 'ok', 'undo-2');
}
const byId = (id) => data.contacts.find((c) => c.id === id);
const groupById = (id) => data.groups.find((g) => g.id === id);

/* ============================================================ Vistas */
const SMART = [['all', 'users', 'Todos'], ['fav', 'star', 'Favoritos'], ['bday', 'cake', 'Cumpleaños'], ['recent', 'clock', 'Añadidos hace poco']];
let view = 'all';
let sel = null;
let q = '';
function viewTitle(v = view) {
  if (v.startsWith('g:')) return groupById(v.slice(2))?.name || '';
  return _t(SMART.find((s) => s[0] === v)?.[2] || '');
}
function inView(c, v = view) {
  if (v === 'fav') return c.fav;
  if (v === 'bday') return !!nextBirthday(c.birthday);
  if (v === 'recent') return Date.now() - new Date(c.created).getTime() < 30 * 864e5;
  if (v.startsWith('g:')) return c.groups.includes(v.slice(2));
  return true;
}
function matches(c, s) {
  if (!s) return true;
  const hay = norm([c.first, c.last, c.company, c.title, c.notes, c.website, ...c.emails.map((x) => x.value), ...c.addresses.map((x) => x.value), ...c.groups.map((g) => groupById(g)?.name)].join(' '));
  const dq = digits(s);
  return norm(s).split(/\s+/).every((w) => hay.includes(w)) || (dq.replace('+', '').length >= 3 && c.phones.some((p) => digits(p.value).includes(dq)));
}
function visible() {
  const list = data.contacts.filter((c) => inView(c) && matches(c, q));
  if (view === 'bday') return list.sort((a, b) => nextBirthday(a.birthday).days - nextBirthday(b.birthday).days);
  if (view === 'recent') return list.sort((a, b) => b.created.localeCompare(a.created));
  return list.sort((a, b) => sortKey(a).localeCompare(sortKey(b), locale()));
}

/* ============================================================ Interfaz */
await initTheme('contacts');
const tb = Titlebar({
  appId: 'contacts', docName: 'Contactos',
  quick: [{ icon: 'user-plus', title: `Nuevo contacto (${modKey()}+N)`, onClick: () => editContact() }],
  right: [
    { icon: 'download', title: 'Importar', onClick: (e) => importMenu(e.currentTarget) },
    { icon: 'upload', title: 'Exportar', onClick: (e) => exportMenu(e.currentTarget) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('contacts') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const nav = h('nav', { class: 'nav' });
const sideCard = h('div', { class: 'side-card' });
const side = h('aside', { class: 'side' }, h('button', { class: 'btn primary new-btn', onclick: () => editContact() }, icon('user-plus'), 'Nuevo contacto'), nav, sideCard);
const listCol = h('section', { class: 'listcol' });
const detail = h('main', { class: 'detail' });
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, side, listCol, detail));

function setView(v) { view = v; q = ''; render(); listCol.querySelector('.clist')?.scrollTo(0, 0); }
function render() { renderNav(); renderList(); renderDetail(); }

/* ---------- Barra lateral */
function navItem(v, ic, label, color, count) {
  const b = h('button', { class: 'nav-item' + (view === v ? ' on' : ''), title: label, onclick: () => setView(v) },
    color ? h('span', { class: 'g-dot', style: { background: color } }) : icon(ic), h('span', { class: 'nl', 'data-i18n-skip': color ? '' : null }, label), count ? h('small', {}, count) : null);
  b.addEventListener('dragover', (e) => { if (v.startsWith('g:') && e.dataTransfer.types.includes('text/x-contact')) { e.preventDefault(); b.classList.add('drop'); } });
  b.addEventListener('dragleave', () => b.classList.remove('drop'));
  b.addEventListener('drop', (e) => {
    e.preventDefault(); b.classList.remove('drop');
    const c = byId(e.dataTransfer.getData('text/x-contact')); const g = v.slice(2);
    if (c && !c.groups.includes(g)) { snapshot(); c.groups.push(g); changed(); toast(_t('{0} añadido a {1}', fullName(c), viewTitle(v)), 'ok', 'check'); }
  });
  return b;
}
function renderNav() {
  const count = (v) => data.contacts.filter((c) => inView(c, v)).length;
  nav.replaceChildren(
    ...SMART.map(([v, ic, l]) => navItem(v, ic, l, null, count(v))),
    h('div', { class: 'nav-head' }, h('span', {}, 'Grupos'), h('button', { class: 'icon-btn sm', title: 'Nuevo grupo', onclick: () => editGroup() }, icon('plus'))),
    ...data.groups.map((g) => {
      const b = navItem('g:' + g.id, null, g.name, g.color, count('g:' + g.id));
      b.addEventListener('contextmenu', (e) => contextMenu(e, [
        { label: 'Editar grupo…', icon: 'pencil', onClick: () => editGroup(g) },
        { label: 'Exportar grupo (vCard)', icon: 'upload', onClick: () => exportVCF(data.contacts.filter((c) => c.groups.includes(g.id)), g.name) },
        '-', { label: 'Eliminar grupo', icon: 'trash-2', danger: true, onClick: () => deleteGroup(g) },
      ]));
      return b;
    }));
  // Tarjeta con el próximo cumpleaños
  const next = data.contacts.map((c) => [c, nextBirthday(c.birthday)]).filter((x) => x[1]).sort((a, b) => a[1].days - b[1].days)[0];
  sideCard.replaceChildren(
    h('small', {}, 'Próximo cumpleaños'),
    next ? h('button', { class: 'nb', onclick: () => { setView('bday'); select(next[0].id); } }, avatar(next[0], 'sm'),
      h('div', {}, h('b', { 'data-i18n-skip': '' }, fullName(next[0])), h('span', {}, bdayText(next[0].birthday) + (next[1].age ? ' · ' + _t('cumple {0}', next[1].age) : ''))))
      : h('span', { class: 'muted' }, 'Ningún cumpleaños guardado'),
    h('div', { class: 'sc-foot' }, data.contacts.length === 1 ? _t('1 contacto') : _t('{0} contactos', data.contacts.length)));
}
async function editGroup(g = null) {
  const name = h('input', { class: 'input', value: g?.name || '', placeholder: _t('Nombre del grupo') });
  let color = g?.color || COLORS[data.groups.length % COLORS.length];
  const sw = h('div', { class: 'swatch-row' });
  const paint = () => sw.replaceChildren(...COLORS.map((c) => h('button', { class: 'sw' + (c === color ? ' on' : ''), style: { background: c }, onclick: () => { color = c; paint(); } })));
  paint();
  const ok = await modal({ title: g ? 'Editar grupo' : 'Nuevo grupo', icon: 'users', body: h('div', { class: 'col' }, h('div', { class: 'field' }, h('label', {}, 'Nombre'), name), h('div', { class: 'field' }, h('label', {}, 'Color'), sw)),
    actions: [{ label: 'Cancelar', value: false }, { label: g ? 'Guardar' : 'Crear', primary: true, onClick: () => (name.value.trim() ? true : (toast('Escribe un nombre', 'info'), false)) }] });
  if (!ok) return;
  snapshot();
  if (g) Object.assign(g, { name: name.value.trim(), color });
  else { const ng = { id: uid(), name: name.value.trim(), color }; data.groups.push(ng); view = 'g:' + ng.id; }
  changed();
}
async function deleteGroup(g) {
  if (!(await confirmDialog('Eliminar grupo', _t('Se eliminará el grupo «{0}». Los contactos no se borran.', g.name), 'Eliminar', true))) return;
  snapshot(); data.groups = data.groups.filter((x) => x.id !== g.id); data.contacts.forEach((c) => { c.groups = c.groups.filter((x) => x !== g.id); });
  if (view === 'g:' + g.id) view = 'all'; changed();
}

/* ---------- Avatar */
function avatar(c, size = '') {
  if (c.photo) return h('span', { class: 'av ' + size, style: { backgroundImage: `url(${c.photo})` } });
  const col = hashColor(c.id + fullName(c));
  return h('span', { class: 'av ' + size, style: { background: `linear-gradient(135deg, ${col}, color-mix(in srgb, ${col} 55%, #1e1b4b))` } }, initials(c));
}

/* ---------- Lista */
function renderList() {
  const list = visible();
  const search = h('input', { class: 'input search', placeholder: 'Buscar nombre, teléfono, correo…', value: q,
    oninput: (e) => { q = e.target.value; renderList(); const s = listCol.querySelector('.search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
  const sortBtn = h('button', { class: 'icon-btn', title: sortBy === 'first' ? 'Ordenado por nombre' : 'Ordenado por apellido',
    onclick: (e) => menuPopover(e.currentTarget, [
      { label: 'Ordenar por nombre', icon: sortBy === 'first' ? 'check' : null, onClick: () => { sortBy = 'first'; astro.store.set('contacts-sort', sortBy); render(); } },
      { label: 'Ordenar por apellido', icon: sortBy === 'last' ? 'check' : null, onClick: () => { sortBy = 'last'; astro.store.set('contacts-sort', sortBy); render(); } },
    ], { align: 'end' }) }, icon('arrow-down-a-z'));
  const head = h('div', { class: 'lhead' },
    h('div', { class: 'ltitle' }, h('h2', { 'data-i18n-skip': view.startsWith('g:') ? '' : null }, viewTitle()), h('small', {}, list.length === 1 ? _t('1 contacto') : _t('{0} contactos', list.length))),
    h('div', { class: 'ltools' }, h('div', { class: 'search-wrap' }, icon('search'), search), sortBtn));
  const box = h('div', { class: 'clist' });
  const letters = [];
  if (!list.length) {
    box.append(h('div', { class: 'cempty' }, icon(q ? 'search-x' : view === 'bday' ? 'cake' : view === 'fav' ? 'star' : 'users'),
      h('b', {}, q ? 'Sin resultados' : view === 'fav' ? 'Aún no tienes favoritos' : view === 'bday' ? 'Nadie tiene cumpleaños guardado' : 'No hay contactos'),
      h('span', {}, q ? 'Prueba con otra palabra o con parte del número.' : view === 'fav' ? 'Pulsa la estrella de un contacto para tenerlo a mano.' : 'Crea un contacto o importa una vCard o un CSV.'),
      !q && view !== 'fav' ? h('button', { class: 'btn outline', onclick: () => editContact() }, icon('user-plus'), 'Nuevo contacto') : null));
  } else if (view === 'bday' || view === 'recent') {
    box.append(...list.map((c) => row(c, view === 'bday' ? bdayText(c.birthday) : null)));
  } else {
    let cur = null;
    for (const c of list) {
      const L = letterOf(c);
      if (L !== cur) { cur = L; letters.push(L); box.append(h('div', { class: 'letter', 'data-letter': L }, L)); }
      box.append(row(c));
    }
  }
  const index = letters.length > 4 ? h('div', { class: 'az' }, letters.map((L) => h('button', { onclick: () => box.querySelector(`[data-letter="${L}"]`)?.scrollIntoView({ block: 'start' }) }, L))) : null;
  const scroll = listCol.querySelector('.clist')?.scrollTop || 0;
  listCol.replaceChildren(head, h('div', { class: 'cl-wrap' }, box, index));
  box.scrollTop = scroll;
}
function row(c, extra) {
  const sub = c.company ? [c.title, c.company].filter(Boolean).join(' · ') : c.phones[0]?.value || c.emails[0]?.value || '';
  const r = h('div', { class: 'crow' + (sel === c.id ? ' sel' : ''), 'data-id': c.id, draggable: 'true', onclick: () => select(c.id) },
    avatar(c), h('div', { class: 'cr-text', 'data-i18n-skip': '' }, h('b', {}, fullName(c)), sub ? h('span', {}, sub) : null),
    extra ? h('span', { class: 'cr-extra' }, extra) : c.fav ? h('span', { class: 'cr-fav' }, icon('star')) : null);
  r.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-contact', c.id); e.dataTransfer.effectAllowed = 'copy'; });
  r.addEventListener('contextmenu', (e) => contextMenu(e, contactMenuItems(c)));
  return r;
}
function contactMenuItems(c) {
  return [
    { label: 'Editar…', icon: 'pencil', kbd: 'E', onClick: () => editContact(c) },
    { label: c.fav ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: 'star', onClick: () => toggleFav(c) },
    { label: 'Copiar datos', icon: 'copy', onClick: () => copyCard(c) },
    { label: 'Exportar vCard (.vcf)', icon: 'upload', onClick: () => exportVCF([c], fullName(c)) },
    { label: 'Duplicar', icon: 'copy-plus', onClick: () => duplicate(c) },
    '-', { label: 'Eliminar', icon: 'trash-2', danger: true, kbd: 'Supr', onClick: () => removeContact(c) },
  ];
}
function select(id) {
  sel = id; renderList(); renderDetail();
  listCol.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}
function toggleFav(c) { snapshot(); c.fav = !c.fav; changed(); }
function duplicate(c) {
  snapshot(); const d = newContact({ ...structuredClone(c), id: uid(), fav: false, first: c.first ? c.first + ' ' + _t('(copia)') : c.first, created: new Date().toISOString() });
  data.contacts.push(d); sel = d.id; changed();
}
async function removeContact(c) {
  snapshot(); data.contacts = data.contacts.filter((x) => x.id !== c.id);
  if (sel === c.id) { const l = visible(); sel = l[0]?.id || null; }
  changed(); toast(_t('{0} eliminado · Ctrl+Z para deshacer', fullName(c)), 'ok', 'trash-2');
}
function copyCard(c) {
  const lines = [fullName(c), [c.title, c.company].filter(Boolean).join(' · '),
    ...c.phones.map((p) => `${labelName('phone', p.label)}: ${p.value}`), ...c.emails.map((p) => `${labelName('email', p.label)}: ${p.value}`),
    ...c.addresses.map((p) => `${labelName('address', p.label)}: ${p.value}`), c.website, c.birthday ? _tc('Cumpleaños', 'fecha') + ': ' + bdayLong(c.birthday) : ''].filter(Boolean);
  navigator.clipboard.writeText(lines.join('\n')); toast('Datos copiados', 'ok', 'copy');
}

/* ---------- Ficha */
function renderDetail() {
  const c = byId(sel);
  if (!c) {
    detail.replaceChildren(h('div', { class: 'd-empty' }, h('div', { class: 'd-empty-ico' }, icon('contact-round')),
      h('h3', {}, data.contacts.length ? 'Elige un contacto' : 'Tu agenda está vacía'),
      h('p', {}, data.contacts.length ? 'Su ficha aparecerá aquí, con botones para llamar, escribir o abrir su web.' : 'Añade a tu gente o importa la agenda del móvil en formato vCard (.vcf).'),
      h('div', { class: 'd-empty-acts' }, h('button', { class: 'btn primary', onclick: () => editContact() }, icon('user-plus'), 'Nuevo contacto'),
        h('button', { class: 'btn outline', onclick: () => importFile() }, icon('download'), 'Importar…'))));
    return;
  }
  const open = (url) => astro.openExternal(url);
  const act = (ic, label, fn, on = true) => h('button', { class: 'qa', disabled: !on, onclick: fn }, h('span', {}, icon(ic)), label);
  const copyBtn = (v) => h('button', { class: 'icon-btn sm', title: 'Copiar', onclick: (e) => { e.stopPropagation(); navigator.clipboard.writeText(v); toast('Copiado', 'ok', 'copy'); } }, icon('copy'));
  const item = (ic, label, value, onClick, extra) => h('div', { class: 'ditem' + (onClick ? ' link' : ''), onclick: onClick || null },
    h('span', { class: 'di-ico' }, icon(ic)), h('div', { class: 'di-text' }, h('small', {}, label), h('span', { 'data-i18n-skip': '' }, value)), extra, copyBtn(value));
  const nb = nextBirthday(c.birthday);
  const web = c.website ? (/^https?:\/\//i.test(c.website) ? c.website : 'https://' + c.website) : '';
  const sections = [];
  if (c.phones.length) sections.push(h('div', { class: 'dcard' }, c.phones.map((p) => item('phone', labelName('phone', p.label), p.value, () => open('tel:' + digits(p.value))))));
  if (c.emails.length) sections.push(h('div', { class: 'dcard' }, c.emails.map((p) => item('mail', labelName('email', p.label), p.value, () => open('mailto:' + p.value)))));
  if (c.addresses.length) {
    sections.push(h('div', { class: 'dcard' }, c.addresses.map((p) => item('map-pin', labelName('address', p.label), p.value,
      () => open('https://www.openstreetmap.org/search?query=' + encodeURIComponent(p.value)), h('span', { class: 'di-hint' }, 'Ver en el mapa')))));
  }
  const more = [];
  if (web) more.push(item('globe', 'Web', c.website, () => open(web)));
  if (nb) more.push(item('cake', _tc('Cumpleaños', 'fecha'), bdayLong(c.birthday), null, h('span', { class: 'di-hint' + (nb.days <= 7 ? ' soon' : '') }, bdayText(c.birthday) + (nb.age ? ' · ' + _t('cumple {0}', nb.age) : ''))));
  if (more.length) sections.push(h('div', { class: 'dcard' }, more));
  if (c.notes) sections.push(h('div', { class: 'dcard notes' }, h('small', {}, 'Notas'), h('p', { 'data-i18n-skip': '' }, c.notes)));
  detail.replaceChildren(h('div', { class: 'dwrap' },
    h('div', { class: 'dhero' },
      avatar(c, 'xl'),
      h('h1', {}, h('span', { 'data-i18n-skip': '' }, fullName(c)), h('button', { class: 'star' + (c.fav ? ' on' : ''), title: c.fav ? 'Quitar de favoritos' : 'Añadir a favoritos', onclick: () => toggleFav(c) }, icon('star'))),
      c.title || c.company ? h('p', { class: 'dsub', 'data-i18n-skip': '' }, [c.title, c.company].filter(Boolean).join(' · ')) : null,
      c.groups.length ? h('div', { class: 'dgroups' }, c.groups.map((g) => groupById(g)).filter(Boolean).map((g) => h('button', { class: 'gchip', 'data-i18n-skip': '', style: { '--g': g.color }, onclick: () => setView('g:' + g.id) }, g.name))) : null,
      h('div', { class: 'qas' },
        act('phone', 'Llamar', () => open('tel:' + digits(c.phones[0].value)), c.phones.length),
        act('mail', 'Correo', () => open('mailto:' + c.emails[0].value), c.emails.length),
        act('globe', 'Web', () => open(web), !!web),
        act('pencil', 'Editar', () => editContact(c)),
        h('button', { class: 'qa', onclick: (e) => menuPopover(e.currentTarget, contactMenuItems(c), { align: 'end' }) }, h('span', {}, icon('ellipsis')), 'Más'))),
    sections.length ? h('div', { class: 'dsections' }, sections) : h('div', { class: 'dcard muted-card' }, h('span', {}, 'Este contacto no tiene más datos.'), h('button', { class: 'btn outline', onclick: () => editContact(c) }, icon('pencil'), 'Añadir datos')),
    h('div', { class: 'dfoot' }, _t('Modificado el {0}', new Date(c.updated).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })))));
}

/* ---------- Editar */
async function pickPhoto() {
  const f = await astro.file.open({ filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (!f) return null;
  const url = URL.createObjectURL(new Blob([f.data]));
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error(_t('No es una imagen válida'))); i.src = url; });
    const S = 256; const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const s = Math.min(img.width, img.height);
    cv.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, S, S);
    return cv.toDataURL('image/jpeg', 0.86);
  } finally { URL.revokeObjectURL(url); }
}
async function editContact(c = null) {
  const isNew = !c;
  const w = structuredClone(c || newContact({ groups: view.startsWith('g:') ? [view.slice(2)] : [], fav: view === 'fav' }));
  const inp = (key, ph, type = 'text') => h('input', { class: 'input', type, value: w[key] || '', placeholder: ph, oninput: (e) => { w[key] = e.target.value; if (key === 'first' || key === 'last' || key === 'company') paintAv(); } });
  const avBox = h('div', { class: 'ed-av' });
  const paintAv = () => avBox.replaceChildren(avatar(w, 'lg'), h('div', { class: 'ed-av-btns' },
    h('button', { class: 'btn outline sm', onclick: async () => { try { const p = await pickPhoto(); if (p) { w.photo = p; paintAv(); } } catch (e) { toast(e.message, 'error'); } } }, icon('image'), w.photo ? 'Cambiar foto' : 'Añadir foto'),
    w.photo ? h('button', { class: 'btn danger sm', onclick: () => { w.photo = null; paintAv(); } }, 'Quitar') : null));
  paintAv();
  const multi = (kind, key, ic, ph, type) => {
    const box = h('div', { class: 'multi' });
    const paint = () => box.replaceChildren(
      ...w[key].map((it, i) => h('div', { class: 'mrow' },
        h('select', { class: 'select', value: it.label, onchange: (e) => { it.label = e.target.value; } }, LABELS[kind].map(([k, l]) => h('option', { value: k }, l))),
        kind === 'address' ? h('textarea', { class: 'input', rows: 2, value: it.value, placeholder: ph, oninput: (e) => { it.value = e.target.value; } })
          : h('input', { class: 'input', type, value: it.value, placeholder: ph, oninput: (e) => { it.value = e.target.value; } }),
        h('button', { class: 'icon-btn sm', title: 'Quitar', onclick: () => { w[key].splice(i, 1); paint(); } }, icon('x')))),
      h('button', { class: 'add-line', onclick: () => { w[key].push({ label: LABELS[kind][w[key].length ? LABELS[kind].length - 1 : 0][0], value: '' }); paint(); box.querySelectorAll('input,textarea')[w[key].length - 1]?.focus(); } }, icon('plus'),
        { phone: 'Añadir teléfono', email: 'Añadir correo', address: 'Añadir dirección' }[kind]));
    paint();
    return h('div', { class: 'ed-sec' }, h('div', { class: 'ed-sec-h' }, icon(ic)), box);
  };
  if (isNew) { w.phones.push({ label: 'mobile', value: '' }); w.emails.push({ label: 'home', value: '' }); }
  // Cumpleaños: día + mes + año opcional
  const bm = /^(\d{4}|--)-?(\d{2})-(\d{2})$/.exec(w.birthday || '');
  const bDay = h('input', { class: 'input', type: 'number', min: 1, max: 31, placeholder: _t('Día'), value: bm ? +bm[3] : '' });
  const bMon = h('select', { class: 'select', value: bm ? String(+bm[2]) : '' }, h('option', { value: '' }, _t('Mes')),
    ...Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1) }, new Date(2000, i, 1).toLocaleDateString(locale(), { month: 'long' }))));
  const bYear = h('input', { class: 'input', type: 'number', min: 1900, max: new Date().getFullYear(), placeholder: _t('Año (opcional)'), value: bm && bm[1] !== '--' ? bm[1] : '' });
  const groups = h('div', { class: 'ed-groups' }, data.groups.map((g) => h('label', { class: 'gpick', style: { '--g': g.color } },
    h('input', { type: 'checkbox', checked: w.groups.includes(g.id), onchange: (e) => { w.groups = e.target.checked ? [...w.groups, g.id] : w.groups.filter((x) => x !== g.id); } }), g.name)));
  const notes = h('textarea', { class: 'input', rows: 3, value: w.notes, placeholder: _t('Notas'), oninput: (e) => { w.notes = e.target.value; } });
  const body = h('div', { class: 'ed' },
    avBox,
    h('div', { class: 'ed-grid' }, inp('first', _t('Nombre')), inp('last', _t('Apellidos')), inp('company', _t('Empresa')), inp('title', _t('Cargo'))),
    multi('phone', 'phones', 'phone', _t('Teléfono'), 'tel'),
    multi('email', 'emails', 'mail', _t('Correo electrónico'), 'email'),
    multi('address', 'addresses', 'map-pin', _t('Dirección')),
    h('div', { class: 'ed-sec' }, h('div', { class: 'ed-sec-h' }, icon('globe')), inp('website', _t('Web'), 'url')),
    h('div', { class: 'ed-sec' }, h('div', { class: 'ed-sec-h' }, icon('cake')), h('div', { class: 'bday-row' }, bDay, bMon, bYear)),
    data.groups.length ? h('div', { class: 'ed-sec' }, h('div', { class: 'ed-sec-h' }, icon('users')), groups) : null,
    h('div', { class: 'ed-sec' }, h('div', { class: 'ed-sec-h' }, icon('notebook-pen')), notes));
  const ok = await modal({ title: isNew ? 'Nuevo contacto' : 'Editar contacto', icon: isNew ? 'user-plus' : 'user-pen', body, wide: true, cls: 'ed-modal',
    actions: [{ label: 'Cancelar', value: false }, { label: 'Guardar', primary: true, onClick: () => {
      const d = +bDay.value; const m = +bMon.value; const y = +bYear.value;
      if ((d || m) && !(d >= 1 && d <= 31 && m >= 1 && m <= 12)) { toast('Completa el día y el mes del cumpleaños', 'info'); return false; }
      w.birthday = d && m ? `${y >= 1900 ? y + '-' : '--'}${pad(m)}-${pad(d)}` : '';
      for (const k of ['phones', 'emails', 'addresses']) w[k] = w[k].map((x) => ({ ...x, value: x.value.trim() })).filter((x) => x.value);
      for (const k of ['first', 'last', 'company', 'title', 'website', 'notes']) w[k] = (w[k] || '').trim();
      if (!w.first && !w.last && !w.company && !w.phones.length && !w.emails.length) { toast('Escribe al menos un nombre, un teléfono o un correo', 'info'); return false; }
      return true;
    } }] });
  if (!ok) return;
  snapshot();
  w.updated = new Date().toISOString();
  if (isNew) data.contacts.push(w); else Object.assign(c, w);
  sel = w.id;
  if (!inView(w) || !matches(w, q)) { q = ''; if (!inView(w)) view = 'all'; }
  changed();
  toast(isNew ? _t('{0} añadido', fullName(w)) : 'Cambios guardados', 'ok', 'check');
}

/* ============================================================ vCard */
const vEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const vUnesc = (s) => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
function fold(line) {
  const out = []; let cur = '';
  for (const ch of line) { if (new TextEncoder().encode(cur + ch).length > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch; }
  out.push(cur); return out.join('\r\n');
}
const TYPE_OUT = { phone: { mobile: 'CELL', work: 'WORK', home: 'HOME', other: 'VOICE' }, email: { home: 'HOME', work: 'WORK', other: 'INTERNET' }, address: { home: 'HOME', work: 'WORK', other: 'POSTAL' } };
function toVCard(list) {
  return list.map((c) => {
    const L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(c.last)};${vEsc(c.first)};;;`, `FN:${vEsc(fullName(c))}`];
    if (c.company) L.push(`ORG:${vEsc(c.company)}`);
    if (c.title) L.push(`TITLE:${vEsc(c.title)}`);
    c.phones.forEach((p) => L.push(`TEL;TYPE=${TYPE_OUT.phone[p.label] || 'VOICE'}:${p.value}`));
    c.emails.forEach((p) => L.push(`EMAIL;TYPE=${TYPE_OUT.email[p.label] || 'INTERNET'}:${p.value}`));
    c.addresses.forEach((p) => L.push(`ADR;TYPE=${TYPE_OUT.address[p.label] || 'POSTAL'}:;;${vEsc(p.value.replace(/\n/g, ', '))};;;;`));
    if (c.website) L.push(`URL:${c.website}`);
    if (c.birthday) L.push(`BDAY:${c.birthday.startsWith('--') ? '--' + c.birthday.slice(2).replace('-', '') : c.birthday}`);
    if (c.notes) L.push(`NOTE:${vEsc(c.notes)}`);
    const gs = c.groups.map((g) => groupById(g)?.name).filter(Boolean);
    if (gs.length) L.push(`CATEGORIES:${gs.map(vEsc).join(',')}`);
    if (c.fav) L.push('X-ASTRO-FAVORITE:1');
    if (c.photo?.startsWith('data:image/')) { const [, mt, b64] = /^data:image\/(\w+);base64,(.*)$/.exec(c.photo) || []; if (b64) L.push(`PHOTO;ENCODING=b;TYPE=${mt.toUpperCase()}:${b64}`); }
    L.push('END:VCARD');
    return L.map(fold).join('\r\n');
  }).join('\r\n') + '\r\n';
}
function qpDecode(s, charset = 'utf-8') {
  const bytes = []; const t = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '=' && /^[0-9A-F]{2}$/i.test(t.substr(i + 1, 2))) { bytes.push(parseInt(t.substr(i + 1, 2), 16)); i += 2; } else bytes.push(t.charCodeAt(i) & 255);
  }
  try { return new TextDecoder(charset).decode(new Uint8Array(bytes)); } catch { return new TextDecoder().decode(new Uint8Array(bytes)); }
}
function labelFromTypes(kind, types) {
  const t = types.join(',').toUpperCase();
  if (kind === 'phone') return /CELL|MOBILE|IPHONE/.test(t) ? 'mobile' : /WORK/.test(t) ? 'work' : /HOME/.test(t) ? 'home' : 'other';
  if (kind === 'email') return /WORK/.test(t) ? 'work' : /HOME|PERSONAL/.test(t) ? 'home' : 'home';
  return /WORK/.test(t) ? 'work' : /HOME/.test(t) ? 'home' : 'other';
}
function parseVCard(text) {
  // Las líneas que empiezan con espacio o tabulador continúan la anterior
  const raw = text.replace(/\r\n/g, '\n').replace(/=\n/g, '=\r\n').replace(/\n[ \t]/g, '').split('\n');
  const lines = []; // las de quoted-printable con «=» al final también continúan
  for (const l of raw) { if (lines.length && /=\r$/.test(lines.at(-1))) lines[lines.length - 1] = lines.at(-1).slice(0, -2) + l; else lines.push(l.replace(/\r$/, '')); }
  const out = []; let c = null; const groupNames = new Set();
  for (const line of lines) {
    const m = /^(?:[\w-]+\.)?([\w-]+)((?:;[^:]*)?):(.*)$/.exec(line); if (!m) continue;
    const name = m[1].toUpperCase(); let val = m[3];
    const params = m[2].split(';').filter(Boolean);
    const types = params.flatMap((p) => { const [k, v] = p.includes('=') ? p.split('=') : ['TYPE', p]; return k.toUpperCase() === 'TYPE' ? v.replace(/"/g, '').split(',') : []; });
    const pget = (k) => params.find((p) => p.toUpperCase().startsWith(k + '='))?.split('=')[1];
    if (/QUOTED-PRINTABLE/i.test(m[2])) val = qpDecode(val, pget('CHARSET') || 'utf-8');
    if (name === 'BEGIN' && /VCARD/i.test(val)) { c = newContact(); continue; }
    if (!c) continue;
    if (name === 'END') { if (!c.first && !c.last && c._fn && c._fn !== c.company) { const p = c._fn.split(' '); c.first = p.shift(); c.last = p.join(' '); } delete c._fn; out.push(c); c = null; continue; }
    const parts = val.split(/(?<!\\);/).map(vUnesc);
    switch (name) {
      case 'N': c.last = (parts[0] || '').trim(); c.first = [parts[1], parts[2]].filter(Boolean).join(' ').trim(); break;
      case 'FN': c._fn = vUnesc(val).trim(); break;
      case 'ORG': c.company = parts.filter(Boolean).join(' · '); break;
      case 'TITLE': c.title = vUnesc(val); break;
      case 'TEL': if (val.trim()) c.phones.push({ label: labelFromTypes('phone', types), value: val.replace(/^tel:/i, '').trim() }); break;
      case 'EMAIL': if (val.trim()) c.emails.push({ label: labelFromTypes('email', types), value: val.replace(/^mailto:/i, '').trim() }); break;
      case 'ADR': { const a = [parts[2], parts[1], [parts[5], parts[3]].filter(Boolean).join(' '), parts[4], parts[6]].map((x) => (x || '').trim()).filter(Boolean).join(', '); if (a) c.addresses.push({ label: labelFromTypes('address', types), value: a }); break; }
      case 'URL': c.website ||= vUnesc(val).trim(); break;
      case 'BDAY': {
        const b = val.trim().replace(/T.*$/, '');
        let r = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(b); if (r) { c.birthday = `${r[1]}-${r[2]}-${r[3]}`; break; }
        r = /^--(\d{2})-?(\d{2})$/.exec(b); if (r) c.birthday = `--${r[1]}-${r[2]}`;
        break;
      }
      case 'NOTE': c.notes = (c.notes ? c.notes + '\n' : '') + vUnesc(val); break;
      case 'CATEGORIES': parts.join(',').split(/(?<!\\),/).map((x) => vUnesc(x).trim()).filter(Boolean).forEach((g) => { c._groups = [...(c._groups || []), g]; groupNames.add(g); }); break;
      case 'X-ASTRO-FAVORITE': c.fav = val.trim() === '1'; break;
      case 'PHOTO': {
        if (/^data:image\//.test(val)) c.photo = val;
        else if (/ENCODING=(b|BASE64)/i.test(m[2]) || /^[A-Za-z0-9+/=]{100,}$/.test(val)) { const tpe = (types.find((x) => /JPE?G|PNG|GIF|WEBP/i.test(x)) || 'JPEG').toLowerCase().replace('jpg', 'jpeg'); c.photo = `data:image/${tpe};base64,${val.replace(/\s/g, '')}`; }
        break;
      }
      default: break;
    }
  }
  return { contacts: out, groupNames: [...groupNames] };
}
// «--05-14» siempre, venga como venga
function fixPartialBday(c) { const m = /^-+(\d{2})-?(\d{2})$/.exec(c.birthday || ''); if (m) c.birthday = `--${m[1]}-${m[2]}`; return c; }

/* ============================================================ CSV */
function csvCell(v) { const s = String(v ?? ''); return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
function toCSV(list = data.contacts) {
  const head = ['Nombre', 'Apellidos', 'Empresa', 'Cargo', 'Teléfono 1', 'Teléfono 2', 'Correo 1', 'Correo 2', 'Dirección', 'Web', 'Cumpleaños', 'Grupos', 'Notas'].map((x) => _t(x));
  const rows = list.map((c) => [c.first, c.last, c.company, c.title, c.phones[0]?.value, c.phones[1]?.value, c.emails[0]?.value, c.emails[1]?.value, c.addresses[0]?.value, c.website, c.birthday,
    c.groups.map((g) => groupById(g)?.name).filter(Boolean).join(', '), c.notes]);
  return [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function parseCSV(text) {
  const t = text.replace(/^\uFEFF/, '');
  const firstLine = t.split('\n')[0];
  const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : (firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',');
  const rows = []; let row = []; let cur = ''; let inq = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inq) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += ch; }
    else if (ch === '"') inq = true;
    else if (ch === sep) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function contactsFromCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) return { contacts: [], groupNames: [] };
  const head = rows[0].map(norm);
  const find = (...res) => head.findIndex((x) => res.some((re) => re.test(x)));
  const all = (re) => head.map((x, i) => (re.test(x) ? i : -1)).filter((i) => i >= 0);
  const col = {
    first: find(/^(nombre|first name|given name|nombre de pila)$/, /^(first|given)/),
    last: find(/^(apellidos?|last name|family name|surname)$/, /^(last|family)/),
    full: find(/^(name|nombre completo|full name|display name)$/),
    company: find(/^(empresa|company|organization( 1)?( - name)?|organizacion)$/, /^(organization|company)/),
    title: find(/^(cargo|job title|title|organization( 1)? - title|puesto)$/),
    web: find(/^(web|website|web page|pagina web|website( 1)? - value)$/),
    bday: find(/^(cumpleanos|birthday|fecha de nacimiento)$/),
    groups: find(/^(grupos|groups|group membership|labels|etiquetas|categories|categorias)$/),
    notes: find(/^(notas|notes|note)$/),
  };
  const phones = all(/(telefono|phone|movil|mobile)(?!.*type)(?!.*label)/);
  const emails = all(/(correo|e-?mail)(?!.*type)(?!.*label)/);
  const addrs = all(/(direccion|address)(?!.*type)(?!.*label)/).filter((i) => !/(street|city|postal|country|region|po box|extended)/.test(head[i]) || /formatted/.test(head[i]));
  const gNames = new Set();
  const contacts = rows.slice(1).map((r) => {
    const g = (i) => (i >= 0 ? (r[i] || '').trim() : '');
    const c = newContact({ first: g(col.first), last: g(col.last), company: g(col.company), title: g(col.title), website: g(col.web), notes: g(col.notes) });
    if (!c.first && !c.last && g(col.full)) { const p = g(col.full).split(' '); c.first = p.shift(); c.last = p.join(' '); }
    const lab = (i, kind) => labelFromTypes(kind, [head[i]]);
    phones.forEach((i) => g(i) && g(i).split(/\s*:::\s*/).forEach((v) => c.phones.push({ label: /movil|mobile/.test(head[i]) ? 'mobile' : lab(i, 'phone'), value: v })));
    emails.forEach((i) => g(i) && g(i).split(/\s*:::\s*/).forEach((v) => c.emails.push({ label: lab(i, 'email'), value: v })));
    addrs.forEach((i) => g(i) && c.addresses.push({ label: lab(i, 'address'), value: g(i) }));
    const b = g(col.bday); let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(b))) c.birthday = `${m[1]}-${m[2]}-${m[3]}`;
    else if ((m = /^--(\d{2})-?(\d{2})$/.exec(b))) c.birthday = `--${m[1]}-${m[2]}`;
    else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(b))) { const [d, mo] = isEN() ? [m[2], m[1]] : [m[1], m[2]]; c.birthday = `${m[3]}-${pad(+mo)}-${pad(+d)}`; }
    const gs = g(col.groups).split(/\s*(?:,|:::)\s*/).map((x) => x.replace(/^\* /, '').trim()).filter((x) => x && !/^(mycontacts|starred|my contacts)$/i.test(x));
    if (/starred/i.test(g(col.groups))) c.fav = true;
    if (gs.length) { c._groups = gs; gs.forEach((x) => gNames.add(x)); }
    return c;
  }).filter((c) => c.first || c.last || c.company || c.phones.length || c.emails.length);
  return { contacts, groupNames: [...gNames] };
}

/* ============================================================ Importar, exportar, duplicados */
function addImported({ contacts, groupNames }) {
  for (const n of groupNames) if (!data.groups.some((g) => norm(g.name) === norm(n))) data.groups.push({ id: uid(), name: n, color: COLORS[data.groups.length % COLORS.length] });
  for (const c of contacts) {
    fixPartialBday(c);
    c.groups = [...new Set((c._groups || []).map((n) => data.groups.find((g) => norm(g.name) === norm(n))?.id).filter(Boolean))];
    delete c._groups; data.contacts.push(c);
  }
  return contacts.length;
}
async function importFile(f) {
  f ||= await astro.file.open({ filters: [{ name: 'Contactos', extensions: ['vcf', 'vcard', 'csv', 'acontacts'] }] });
  if (!f) return;
  try {
    const text = decodeText(f.data); const ext = extOf(f.name);
    if (ext === 'acontacts') {
      const d = JSON.parse(text);
      if (!Array.isArray(d.contacts)) throw new Error(_t('El archivo no es una copia de AstroContacts'));
      if (!(await confirmDialog('Restaurar copia', 'Se sustituirán todos tus contactos y grupos por los de la copia.', 'Restaurar', true))) return;
      snapshot(); delete d.app; data = { groups: [], ...d }; view = 'all'; sel = null; changed(); toast('Copia restaurada', 'ok', 'archive-restore'); return;
    }
    const parsed = ext === 'csv' || !/BEGIN:VCARD/i.test(text) ? contactsFromCSV(text) : parseVCard(text);
    if (!parsed.contacts.length) { toast('No se encontraron contactos en el archivo', 'info'); return; }
    snapshot(); const n = addImported(parsed); view = 'recent'; q = ''; sel = parsed.contacts[0].id; changed();
    toast(n === 1 ? _t('1 contacto importado') : _t('{0} contactos importados', n), 'ok', 'download');
    if (findDuplicates().length) setTimeout(() => toast('Hay contactos repetidos: usa «Combinar duplicados»', 'info', 'users'), 900);
  } catch (e) { toast(_t('No se pudo importar: {0}', e.message), 'error'); }
}
async function exportVCF(list = data.contacts, name = _t('Contactos')) {
  if (!list.length) { toast('No hay contactos para exportar', 'info'); return; }
  const r = await astro.file.save({ defaultName: name + '.vcf', filters: [{ name: 'vCard', extensions: ['vcf'] }], data: toVCard(list), recent: false });
  if (r) toast(list.length === 1 ? 'Contacto exportado' : _t('{0} contactos exportados', list.length), 'ok', 'check');
}
async function exportCSV() {
  const r = await astro.file.save({ defaultName: _t('Contactos') + '.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], data: '\uFEFF' + toCSV(), recent: false });
  if (r) toast('Contactos exportados', 'ok', 'check');
}
async function backup() {
  const r = await astro.file.save({ defaultName: _t('Copia de contactos {0}', iso(new Date())) + '.acontacts', filters: [{ name: 'Copia de AstroContacts', extensions: ['acontacts'] }], data: JSON.stringify({ app: 'AstroContacts', ...data }) });
  if (r) toast('Copia de seguridad guardada', 'ok', 'save');
}
function findDuplicates() {
  const sets = []; const seen = new Map();
  const keys = (c) => [norm(fullName(c)) && (c.first || c.last) ? 'n:' + norm([c.first, c.last].join(' ')) : null,
    ...c.emails.map((e) => 'e:' + norm(e.value)), ...c.phones.map((p) => digits(p.value).replace(/^\+34/, '')).filter((d) => d.length >= 6).map((d) => 'p:' + d)].filter(Boolean);
  for (const c of data.contacts) {
    const hit = keys(c).map((k) => seen.get(k)).find(Boolean);
    if (hit) { hit.push(c); keys(c).forEach((k) => seen.set(k, hit)); } else { const s = [c]; sets.push(s); keys(c).forEach((k) => seen.set(k, s)); }
  }
  return sets.filter((s) => s.length > 1);
}
function mergeInto(a, others) {
  for (const b of others) {
    for (const k of ['first', 'last', 'company', 'title', 'website', 'birthday', 'photo']) if (!a[k] && b[k]) a[k] = b[k];
    const dedupe = (list, keyFn) => { const s = new Set(); return list.filter((x) => { const k = keyFn(x.value); if (s.has(k)) return false; s.add(k); return true; }); };
    a.phones = dedupe([...a.phones, ...b.phones], (v) => digits(v).replace(/^\+34/, ''));
    a.emails = dedupe([...a.emails, ...b.emails], norm);
    a.addresses = dedupe([...a.addresses, ...b.addresses], norm);
    a.groups = [...new Set([...a.groups, ...b.groups])];
    if (b.notes && !a.notes.includes(b.notes)) a.notes = [a.notes, b.notes].filter(Boolean).join('\n');
    a.fav = a.fav || b.fav;
  }
  a.updated = new Date().toISOString();
  const ids = new Set(others.map((x) => x.id)); data.contacts = data.contacts.filter((x) => !ids.has(x.id));
  return a;
}
async function mergeDuplicates() {
  const sets = findDuplicates();
  if (!sets.length) { toast('No hay contactos duplicados', 'ok', 'circle-check'); return; }
  const pick = sets.map(() => true);
  const body = h('div', { class: 'dups' }, h('p', { class: 'muted' }, _t('Se han encontrado {0} grupos de contactos que parecen la misma persona. Al combinarlos se juntan sus teléfonos, correos y demás datos.', sets.length)),
    ...sets.map((s, i) => h('label', { class: 'dup' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { pick[i] = e.target.checked; } }),
      h('div', { class: 'dup-avs' }, s.slice(0, 3).map((c) => avatar(c, 'sm'))),
      h('div', { class: 'dup-t', 'data-i18n-skip': '' }, h('b', {}, fullName(s[0])), h('span', {}, s.map((c) => [fullName(c), c.phones[0]?.value || c.emails[0]?.value].filter(Boolean).join(' · ')).join('  ·  '))))));
  const ok = await modal({ title: 'Combinar duplicados', icon: 'users', body, actions: [{ label: 'Cancelar', value: false }, { label: 'Combinar', primary: true, value: true }] });
  if (!ok) return;
  snapshot(); let n = 0;
  sets.forEach((s, i) => { if (pick[i]) { mergeInto(s[0], s.slice(1)); n++; } });
  if (sel && !byId(sel)) sel = null;
  changed(); toast(n === 1 ? _t('1 contacto combinado') : _t('{0} contactos combinados', n), 'ok', 'users');
}
function importMenu(anchor) {
  menuPopover(anchor, [
    { label: 'vCard (.vcf) del móvil o de Gmail…', icon: 'contact-round', onClick: () => importFile() },
    { label: 'CSV (Excel, Outlook, Gmail)…', icon: 'file-spreadsheet', onClick: () => importFile() },
    { label: 'Restaurar copia (.acontacts)…', icon: 'archive-restore', onClick: () => importFile() },
  ], { align: 'end' });
}
function exportMenu(anchor) {
  menuPopover(anchor, [
    { label: 'vCard (.vcf) con todos', icon: 'contact-round', onClick: () => exportVCF() },
    { label: 'vCard (.vcf) de esta vista', icon: 'list', onClick: () => exportVCF(visible(), viewTitle()) },
    { label: 'CSV (Excel, AstroSheets)', icon: 'file-spreadsheet', onClick: () => exportCSV() },
    { label: 'Copia de seguridad (.acontacts)', icon: 'save', onClick: () => backup() },
    '-', { label: 'Combinar duplicados…', icon: 'users', onClick: () => mergeDuplicates() },
  ], { align: 'end' });
}

/* ============================================================ Atajos y arranque */
function openPalette() {
  commandPalette([
    { label: 'Nuevo contacto', icon: 'user-plus', run: () => editContact() },
    { label: 'Nuevo grupo', icon: 'users', run: () => editGroup() },
    ...SMART.map(([v, ic, l]) => ({ label: _t('Ir a {0}', _t(l)), icon: ic, run: () => setView(v) })),
    ...data.groups.map((g) => ({ label: _t('Ir a {0}', g.name), icon: 'users', run: () => setView('g:' + g.id) })),
    ...data.contacts.map((c) => ({ label: fullName(c), icon: 'contact-round', run: () => { if (!inView(c)) view = 'all'; q = ''; select(c.id); renderNav(); } })),
    { label: 'Importar contactos…', icon: 'download', run: () => importFile() },
    { label: 'Exportar a vCard', icon: 'contact-round', run: () => exportVCF() },
    { label: 'Exportar a CSV', icon: 'file-spreadsheet', run: () => exportCSV() },
    { label: 'Copia de seguridad', icon: 'save', run: () => backup() },
    { label: 'Combinar duplicados', icon: 'users', run: () => mergeDuplicates() },
    { label: 'Deshacer', icon: 'undo-2', run: () => undo() },
    { label: 'Cambiar tema', icon: 'sun-moon', run: () => cycleTheme() },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (document.querySelector('.modal-backdrop')) return;
  if (mod && k === 'n') { e.preventDefault(); editContact(); return; }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && k === 'f') { e.preventDefault(); listCol.querySelector('.search')?.focus(); return; }
  if (mod && k === 's') { e.preventDefault(); backup(); return; }
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (mod && k === 'z' && !typing) { e.preventDefault(); undo(); return; }
  if (typing && e.key === 'ArrowDown' && document.activeElement.classList.contains('search')) { const f = visible()[0]; if (f) { document.activeElement.blur(); select(f.id); } return; }
  if (typing || mod) return;
  const list = visible(); const i = list.findIndex((c) => c.id === sel);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); const n = list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) select(n.id);
    return;
  }
  const c = byId(sel);
  if (c && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeContact(c); }
  if (c && k === 'e') { e.preventDefault(); editContact(c); }
  if (c && k === 'f') { e.preventDefault(); toggleFav(c); }
  if (e.key === '/') { e.preventDefault(); listCol.querySelector('.search')?.focus(); }
  if (e.key === 'Escape' && sel) { sel = null; renderList(); renderDetail(); }
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault();
  importFile({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
});

sortBy = (await astro.store.get('contacts-sort')) || 'first';
data = (await astro.store.get('contacts-data')) || ((await astro.store.get('demo-content')) ? translateDeep(demoData()) : translateDeep(defaultData()));
data.groups ||= [];
sel = visible()[0]?.id || null;
render();
astro.onOpenFile(async (p) => { try { importFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { importFile(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
globalThis.__astroTest = {
  data: () => data, setView, select, toVCard, parseVCard, toCSV, contactsFromCSV, addImported, findDuplicates, mergeDuplicates, mergeInto,
  nextBirthday, visible, setQuery: (s) => { q = s; renderList(); }, render, undo, editContact, importFile,
};
