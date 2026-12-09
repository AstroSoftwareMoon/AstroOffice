import { t as _t, isEN } from '../../shared/i18n.js';
import './tasks.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu, askText,
  commandPalette, aboutDialog, debounce, extOf, modKey, decodeText, locale, translateDeep,
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

/* ============================================================ Utilidades */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const COLORS = ['#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#64748b'];
const PROJECT_ICONS = ['folder', 'briefcase', 'house', 'shopping-cart', 'graduation-cap', 'heart-pulse', 'plane', 'dumbbell', 'book-open', 'code', 'palette', 'music', 'piggy-bank', 'rocket', 'star', 'users'];
const PRIOS = [[0, 'Ninguna', '#94a3b8'], [1, 'Baja', '#3b82f6'], [2, 'Media', '#f59e0b'], [3, 'Alta', '#ef4444']];
const prioColor = (p) => PRIOS[p]?.[2] || PRIOS[0][2];
const STATUSES = [['todo', 'Por hacer', 'circle'], ['doing', 'En curso', 'loader'], ['done', 'Hecho', 'circle-check']];
const REPEATS = [['none', 'No se repite'], ['daily', 'Cada día'], ['weekdays', 'Días laborables'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];

/** Fecha corta y amable: «Hoy», «Mañana», «Ayer», «lun 15 dic»… */
function dueLabel(s) {
  const d = Math.round((parseISO(s) - parseISO(today())) / 864e5);
  if (d === 0) return _t('Hoy'); if (d === 1) return _t('Mañana'); if (d === -1) return _t('Ayer');
  const dt = parseISO(s);
  const opts = { weekday: 'short', day: 'numeric', month: 'short' };
  if (dt.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString(locale(), opts).replace(/\./g, '');
}
function nextDue(s, rep) {
  const d = parseISO(s || today());
  if (rep === 'daily') d.setDate(d.getDate() + 1);
  else if (rep === 'weekdays') { do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); }
  else if (rep === 'weekly') d.setDate(d.getDate() + 7);
  else if (rep === 'monthly') d.setMonth(d.getMonth() + 1);
  else if (rep === 'yearly') d.setFullYear(d.getFullYear() + 1);
  return iso(d);
}

/* ---------- Añadir rápido: «Llamar a Marta mañana 10:00 !alta #trabajo» */
const WEEKDAYS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6, sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const PRIO_WORDS = { alta: 3, high: 3, '3': 3, media: 2, medium: 2, '2': 2, baja: 1, low: 1, '1': 1 };
function parseQuick(text) {
  let s = ' ' + text.trim() + ' ';
  const out = { title: '', due: null, time: null, priority: 0, tags: [], project: null };
  const take = (re, fn) => { s = s.replace(re, (...m) => { fn(...m); return ' '; }); };
  take(/\s!(alta|high|media|medium|baja|low|[123])(?=\s)/i, (_, p) => { out.priority = PRIO_WORDS[p.toLowerCase()]; });
  take(/\s#([\p{L}\d_-]+)(?=\s)/gu, (_, tag) => {
    const p = data.projects.find((x) => norm(x.name) === norm(tag));
    if (p && !out.project) out.project = p.id; else out.tags.push(tag);
  });
  take(/\s(?:a las |at )?(\d{1,2})[:.](\d{2})(?=\s)/i, (_, hh, mm) => { if (+hh < 24 && +mm < 60) out.time = `${pad(+hh)}:${mm}`; });
  // «a las 10», «a la 1», «at 5», «10am», «at 7 pm», «a las 18h»
  // sin am/pm, de 1 a 7 se entiende por la tarde («a las 5» = 17:00)
  const hour = (hh, ap) => { let x = +hh; if ((/pm/i.test(ap || '') || (!ap && x >= 1 && x <= 7)) && x < 12) x += 12; if (/am/i.test(ap || '') && x === 12) x = 0; if (x < 24) out.time = `${pad(x)}:00`; };
  if (!out.time) take(/\s(?:a las|a la|at)\s(\d{1,2})(?:\s?(am|pm|h))?(?=\s)/i, (_, hh, ap) => hour(hh, ap));
  if (!out.time) take(/\s(\d{1,2})\s?(am|pm)(?=\s)/i, (_, hh, ap) => hour(hh, ap));
  take(/\s(pasado mañana|day after tomorrow)(?=\s)/i, () => { out.due = addDays(today(), 2); });
  take(/\s(hoy|today|esta noche|tonight)(?=\s)/i, () => { out.due = today(); });
  take(/\s(mañana|tomorrow)(?=\s)/i, () => { out.due = addDays(today(), 1); });
  take(/\s(la )?(próxima semana|proxima semana|next week)(?=\s)/i, () => { out.due = addDays(today(), 7); });
  take(/\s(?:en|in) (\d{1,3}) (días|dias|days|semanas|weeks)(?=\s)/i, (_, n, u) => { out.due = addDays(today(), +n * (/sem|week/i.test(u) ? 7 : 1)); });
  take(/\s(?:el |on |next |este |el próximo |el proximo )?(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo|monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?=\s)/i, (_, w) => {
    const want = WEEKDAYS[norm(w)]; const d = new Date(); let n = (want - d.getDay() + 7) % 7; if (n === 0) n = 7; out.due = addDays(today(), n);
  });
  take(/\s(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s)/, (_, a, b, y) => {
    let [day, mon] = isEN() ? [+b, +a] : [+a, +b];
    if (mon > 12 && day <= 12) [day, mon] = [mon, day];
    let year = y ? (+y < 100 ? 2000 + +y : +y) : new Date().getFullYear();
    let d = `${year}-${pad(mon)}-${pad(day)}`;
    if (!y && d < today()) d = `${year + 1}-${pad(mon)}-${pad(day)}`;
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) out.due = d;
  });
  // Con hora pero sin día: hoy (o mañana si esa hora ya ha pasado)
  if (out.time && !out.due) { const n = new Date(); out.due = out.time > `${pad(n.getHours())}:${pad(n.getMinutes())}` ? today() : addDays(today(), 1); }
  out.title = s.replace(/\s+/g, ' ').trim();
  return out;
}

/* ============================================================ Datos */
function newTask(o = {}) {
  return { id: uid(), title: '', notes: '', done: false, doneAt: null, created: new Date().toISOString(), due: null, time: null, priority: 0, project: null, tags: [], subtasks: [], status: 'todo', repeat: 'none', order: Date.now(), ...o };
}
function defaultData() {
  return { version: 1, projects: [{ id: uid(), name: 'Personal', color: '#6366f1', icon: 'house' }, { id: uid(), name: 'Trabajo', color: '#f97316', icon: 'briefcase' }], tasks: [], modes: {} };
}
function demoData() {
  const d = defaultData();
  const [pers, work] = d.projects;
  const viaje = { id: uid(), name: 'Viaje a Lisboa', color: '#14b8a6', icon: 'plane' };
  const web = { id: uid(), name: 'Web nueva', color: '#8b5cf6', icon: 'code' };
  d.projects.push(viaje, web);
  const t = (title, o = {}) => d.tasks.push(newTask({ title, ...o, order: d.tasks.length }));
  const st = (...xs) => xs.map((x) => ({ id: uid(), title: x.replace(/^\+/, ''), done: x.startsWith('+') }));
  t('Preparar la presentación del trimestre', { project: work.id, due: today(), time: '12:00', priority: 3, tags: ['reunión'], status: 'doing', subtasks: st('+Recoger las cifras de ventas', '+Gráficos en AstroSheets', 'Diapositivas en AstroSlides', 'Ensayar'), notes: 'La reunión es en la sala grande. Llevar el portátil y el adaptador HDMI.' });
  t('Llamar al fontanero', { project: pers.id, due: today(), priority: 2, tags: ['casa'] });
  t('Comprar fruta, pan y café', { project: pers.id, due: today(), tags: ['compras'], subtasks: st('Manzanas', 'Pan integral', 'Café') });
  t('Responder los correos de clientes', { project: work.id, due: addDays(today(), -1), priority: 2, tags: ['correo'] });
  t('Revisar el presupuesto de diciembre', { project: pers.id, due: addDays(today(), 1), tags: ['finanzas'], notes: 'Comparar con el mes pasado en AstroFinance.' });
  t('Reservar el hotel', { project: viaje.id, due: addDays(today(), 2), priority: 3, status: 'doing' });
  t('Comprar los billetes de avión', { project: viaje.id, done: true, doneAt: new Date().toISOString(), status: 'done' });
  t('Lista de sitios para visitar', { project: viaje.id, subtasks: st('+Torre de Belém', 'Alfama', 'LX Factory', 'Pastéis de Belém'), due: addDays(today(), 5) });
  t('Hacer la maleta', { project: viaje.id, due: addDays(today(), 9) });
  t('Diseñar la página de inicio', { project: web.id, priority: 2, status: 'doing', due: addDays(today(), 4), tags: ['diseño'] });
  t('Escribir los textos de «Quiénes somos»', { project: web.id, due: addDays(today(), 6), tags: ['textos'] });
  t('Elegir el alojamiento web', { project: web.id, done: true, doneAt: new Date().toISOString(), status: 'done' });
  t('Probar la web en el móvil', { project: web.id, due: addDays(today(), 8) });
  t('Ir al gimnasio', { project: pers.id, due: addDays(today(), 1), time: '19:30', repeat: 'weekly', tags: ['salud'] });
  t('Pagar el alquiler', { project: pers.id, due: addDays(today(), 3), repeat: 'monthly', priority: 3, tags: ['finanzas'] });
  t('Idea: aprender a tocar el ukelele');
  t('Leer «El principito»', { tags: ['lectura'] });
  return d;
}

let data;
let unsaved = false;
const persist = debounce(() => { astro.store.set('tasks-data', data); unsaved = false; }, 300);
const undoStack = [];
function snapshot() { undoStack.push(JSON.stringify(data)); if (undoStack.length > 40) undoStack.shift(); }
function changed() { unsaved = true; persist(); render(); }
window.addEventListener('beforeunload', () => { if (unsaved) astro.store.set('tasks-data', data); });
function undo() {
  const s = undoStack.pop(); if (!s) { toast('No hay nada que deshacer', 'info'); return; }
  data = JSON.parse(s); if (sel && !taskById(sel)) sel = null; changed(); toast('Deshecho', 'ok', 'undo-2');
}
const taskById = (id) => data.tasks.find((x) => x.id === id);
const projectById = (id) => data.projects.find((p) => p.id === id);
const allTags = () => [...new Set(data.tasks.flatMap((x) => x.tags))].sort((a, b) => a.localeCompare(b, locale()));
const isOverdue = (x) => !x.done && x.due && x.due < today();

/* ============================================================ Vistas */
const SMART = [
  ['inbox', 'inbox', 'Bandeja de entrada'], ['today', 'sun', 'Hoy'], ['upcoming', 'calendar-days', 'Próximos 7 días'],
  ['important', 'flag', 'Importantes'], ['all', 'list-checks', 'Todas'], ['done', 'circle-check-big', 'Completadas'],
];
let view = 'today';
let sel = null; // tarea abierta en el panel
let q = '';
let showDone = false;
let sort = 'smart';
function viewTitle(v = view) {
  if (v.startsWith('p:')) return projectById(v.slice(2))?.name || '';
  if (v.startsWith('t:')) return '#' + v.slice(2);
  return _t(SMART.find((s) => s[0] === v)?.[2] || '');
}
function inView(x, v = view) {
  if (v === 'done') return x.done;
  if (v === 'inbox') return !x.project;
  if (v === 'today') return !!x.due && x.due <= today() && (!x.done || (x.doneAt || '').slice(0, 10) === today());
  if (v === 'upcoming') return !!x.due && x.due <= addDays(today(), 7);
  if (v === 'important') return x.priority === 3;
  if (v === 'all') return true;
  if (v.startsWith('p:')) return x.project === v.slice(2);
  if (v.startsWith('t:')) return x.tags.includes(v.slice(2));
  return true;
}
const countOpen = (v) => data.tasks.filter((x) => !x.done && inView(x, v)).length;
function visibleTasks() {
  let list = data.tasks.filter((x) => inView(x));
  if (view !== 'done' && view !== 'today' && !showDone && mode() === 'list') list = list.filter((x) => !x.done);
  if (q) { const n = norm(q); list = list.filter((x) => norm(x.title + ' ' + x.notes + ' ' + x.tags.join(' ') + ' ' + x.subtasks.map((s) => s.title).join(' ')).includes(n)); }
  const by = {
    smart: (a, b) => (a.done - b.done) || ((a.due || '9999') + (a.time || '99')).localeCompare((b.due || '9999') + (b.time || '99')) || (b.priority - a.priority) || (a.order - b.order),
    manual: (a, b) => (a.done - b.done) || (a.order - b.order),
    priority: (a, b) => (a.done - b.done) || (b.priority - a.priority) || (a.due || '9999').localeCompare(b.due || '9999'),
    name: (a, b) => (a.done - b.done) || a.title.localeCompare(b.title, locale()),
  }[sort];
  return list.sort(by);
}
const mode = () => data.modes?.[view] || 'list';

/* ============================================================ Interfaz */
await initTheme('tasks');
const tb = Titlebar({
  appId: 'tasks', docName: 'Mis tareas',
  quick: [{ icon: 'plus', title: `Nueva tarea (${modKey()}+N)`, onClick: () => focusQuick() }],
  right: [
    { icon: 'download', title: 'Importar', onClick: (e) => importMenu(e.currentTarget) },
    { icon: 'upload', title: 'Exportar', onClick: (e) => exportMenu(e.currentTarget) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('tasks') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const nav = h('nav', { class: 'nav' });
const side = h('aside', { class: 'side' }, h('button', { class: 'btn primary new-btn', onclick: () => focusQuick() }, icon('plus'), 'Nueva tarea'), nav, h('div', { class: 'side-prog' }));
const main = h('main', { class: 'main' });
const detail = h('aside', { class: 'detail' });
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, side, main, detail));

function setView(v) { view = v; q = ''; render(); main.scrollTop = 0; }
function render() {
  renderNav();
  renderMain();
  renderDetail();
}

/* ---------- Barra lateral */
function navItem(v, ic, label, color, count) {
  const b = h('button', { class: 'nav-item' + (view === v ? ' on' : ''), onclick: () => setView(v) },
    color ? h('span', { class: 'p-ico', style: { background: color } }, icon(ic)) : icon(ic), h('span', { class: 'nl', 'data-i18n-skip': color ? '' : null }, label), count ? h('small', {}, count) : null);
  // Arrastrar una tarea a un proyecto, a «Hoy»… la mueve allí
  b.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-task')) { e.preventDefault(); b.classList.add('drop'); } });
  b.addEventListener('dragleave', () => b.classList.remove('drop'));
  b.addEventListener('drop', (e) => { e.preventDefault(); b.classList.remove('drop'); const x = taskById(e.dataTransfer.getData('text/x-task')); if (x) dropOnView(x, v); });
  return b;
}
function dropOnView(x, v) {
  snapshot();
  if (v.startsWith('p:')) x.project = v.slice(2);
  else if (v === 'inbox') x.project = null;
  else if (v === 'today') x.due = today();
  else if (v === 'upcoming') x.due = x.due && x.due > today() ? x.due : addDays(today(), 1);
  else if (v === 'important') x.priority = 3;
  else if (v === 'done') setDone(x, true, false);
  else if (v.startsWith('t:')) { if (!x.tags.includes(v.slice(2))) x.tags.push(v.slice(2)); }
  changed(); toast(_t('Tarea movida a {0}', viewTitle(v)), 'ok', 'check');
}
function renderNav() {
  const projects = data.projects.map((p) => {
    const b = navItem('p:' + p.id, p.icon, p.name, p.color, countOpen('p:' + p.id));
    b.addEventListener('contextmenu', (e) => contextMenu(e, projectMenuItems(p)));
    return b;
  });
  const tags = allTags();
  nav.replaceChildren(
    ...SMART.map(([v, ic, l]) => navItem(v, ic, l, null, v === 'done' ? 0 : countOpen(v))),
    h('div', { class: 'nav-head' }, h('span', {}, 'Proyectos'), h('button', { class: 'icon-btn sm', title: 'Nuevo proyecto', onclick: () => editProject() }, icon('plus'))),
    ...projects,
    tags.length ? h('div', { class: 'nav-head' }, h('span', {}, 'Etiquetas')) : null,
    tags.length ? h('div', { class: 'tag-cloud' }, tags.map((tg) => h('button', { class: 'tag' + (view === 't:' + tg ? ' on' : ''), onclick: () => setView('t:' + tg) }, '#' + tg))) : null);
  const todays = data.tasks.filter((x) => x.due && x.due <= today() && (!x.done || (x.doneAt || '').slice(0, 10) === today()));
  const doneT = todays.filter((x) => x.done).length;
  const pct = todays.length ? doneT / todays.length : 0;
  const R = 22; const C = 2 * Math.PI * R;
  side.querySelector('.side-prog').replaceChildren(
    h('div', { class: 'ring', html: `<svg viewBox="0 0 56 56"><circle cx="28" cy="28" r="${R}" class="r-bg"/><circle cx="28" cy="28" r="${R}" class="r-fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/></svg>` }, h('b', {}, Math.round(pct * 100) + '%')),
    h('div', {}, h('small', {}, 'Hoy'), h('div', { class: 'sp-big' }, todays.length ? _t('{0} de {1} hechas', doneT, todays.length) : _t('Nada para hoy')),
      h('div', { class: 'sp-sub' }, doneT === todays.length && todays.length ? '🎉 ' + _t('¡Todo listo!') : _t('{0} pendientes en total', data.tasks.filter((x) => !x.done).length))));
}
function projectMenuItems(p) {
  return [
    { label: 'Editar proyecto…', icon: 'pencil', onClick: () => editProject(p) },
    { label: 'Marcar todas como hechas', icon: 'check-check', onClick: () => { snapshot(); data.tasks.filter((x) => x.project === p.id && !x.done).forEach((x) => setDone(x, true, false)); changed(); } },
    '-', { label: 'Eliminar proyecto', icon: 'trash-2', danger: true, onClick: () => deleteProject(p) },
  ];
}
async function editProject(p = null) {
  const m = p ? { ...p } : { id: uid(), name: '', color: COLORS[data.projects.length % COLORS.length], icon: 'folder' };
  const name = h('input', { class: 'input', value: m.name, placeholder: 'Nombre del proyecto' });
  const colors = h('div', { class: 'swatch-row' }); const icons = h('div', { class: 'icon-grid' });
  const paint = () => {
    colors.replaceChildren(...COLORS.map((c) => h('button', { type: 'button', class: 'sw' + (m.color === c ? ' on' : ''), style: { background: c }, onclick: () => { m.color = c; paint(); } })));
    icons.replaceChildren(...PROJECT_ICONS.map((ic) => h('button', { type: 'button', class: 'ig' + (m.icon === ic ? ' on' : ''), style: m.icon === ic ? { background: m.color } : {}, onclick: () => { m.icon = ic; paint(); } }, icon(ic))));
  };
  paint();
  const r = await modal({ title: p ? 'Editar proyecto' : 'Nuevo proyecto', icon: 'folder-plus', body: h('div', { class: 'col' }, h('div', { class: 'field' }, h('label', {}, 'Nombre'), name), h('div', { class: 'field' }, h('label', {}, 'Color'), colors), h('div', { class: 'field' }, h('label', {}, 'Icono'), icons)),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, onClick: () => { if (!name.value.trim()) { name.focus(); return false; } return 'ok'; } }] });
  if (r !== 'ok') return;
  snapshot();
  m.name = name.value.trim();
  if (p) Object.assign(p, m); else { data.projects.push(m); view = 'p:' + m.id; }
  changed();
}
async function deleteProject(p) {
  const n = data.tasks.filter((x) => x.project === p.id).length;
  if (!(await confirmDialog('Eliminar proyecto', n ? _t('Se eliminará «{0}» y sus {1} tareas.', p.name, n) : _t('Se eliminará «{0}».', p.name), 'Eliminar', true))) return;
  snapshot();
  data.projects = data.projects.filter((x) => x !== p); data.tasks = data.tasks.filter((x) => x.project !== p.id);
  if (view === 'p:' + p.id) view = 'today';
  changed(); toast('Proyecto eliminado · Ctrl+Z para deshacer', 'ok', 'trash-2');
}

/* ---------- Lista principal */
const quick = h('input', { class: 'quick-input', placeholder: 'Añadir una tarea… (p. ej. «Llamar a Marta mañana 10:00 !alta #trabajo»)', spellcheck: false });
const quickHint = h('div', { class: 'quick-hint' });
quick.addEventListener('input', () => paintHint());
quick.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && quick.value.trim()) { addQuick(quick.value); quick.value = ''; paintHint(); }
  if (e.key === 'Escape') { quick.value = ''; paintHint(); quick.blur(); }
});
function paintHint() {
  const p = parseQuick(quick.value);
  const bits = [];
  if (p.due) bits.push(h('span', { class: 'chip' }, icon('calendar', 13), dueLabel(p.due) + (p.time ? ' ' + p.time : '')));
  else if (p.time) bits.push(h('span', { class: 'chip' }, icon('clock', 13), p.time));
  if (p.priority) bits.push(h('span', { class: 'chip', style: { color: prioColor(p.priority) } }, icon('flag', 13), _t(PRIOS[p.priority][1])));
  if (p.project) bits.push(h('span', { class: 'chip' }, icon('folder', 13), projectById(p.project).name));
  for (const tg of p.tags) bits.push(h('span', { class: 'chip' }, '#' + tg));
  quickHint.replaceChildren(...bits);
  quickHint.style.display = bits.length && quick.value.trim() ? '' : 'none';
}
function addQuick(text) {
  const p = parseQuick(text);
  if (!p.title) return;
  snapshot();
  const x = newTask({ title: p.title, due: p.due, time: p.time, priority: p.priority, tags: p.tags, project: p.project });
  // Lo que se añade dentro de una vista se queda en ella
  if (!x.project && view.startsWith('p:')) x.project = view.slice(2);
  if (!x.due && (view === 'today' || view === 'upcoming')) x.due = today();
  if (!x.priority && view === 'important') x.priority = 3;
  if (view.startsWith('t:') && !x.tags.includes(view.slice(2))) x.tags.push(view.slice(2));
  x.order = Math.min(0, ...data.tasks.map((t) => t.order)) - 1;
  data.tasks.push(x);
  changed();
  flash(x.id);
}
function flash(id) { requestAnimationFrame(() => main.querySelector(`[data-id="${id}"]`)?.classList.add('flash')); }
function focusQuick() { if (view === 'done') setView('today'); quick.focus(); }

function renderMain() {
  const list = visibleTasks();
  const search = h('input', { class: 'input search', placeholder: 'Buscar…', value: q, oninput: (e) => { q = e.target.value; renderMain(); requestAnimationFrame(() => { const s = main.querySelector('.search'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }); } });
  const sortSel = h('select', { class: 'select sm', title: 'Ordenar', onchange: (e) => { sort = e.target.value; renderMain(); } },
    [['smart', 'Por fecha'], ['priority', 'Por prioridad'], ['name', 'Por nombre'], ['manual', 'Manual (arrastrar)']].map(([v, l]) => h('option', { value: v, selected: sort === v }, l)));
  const modeSeg = h('div', { class: 'seg sm' }, [['list', 'list', 'Lista'], ['board', 'columns-3', 'Tablero']].map(([m, ic, l]) =>
    h('button', { class: mode() === m ? 'on' : '', title: l, onclick: () => { data.modes = { ...data.modes, [view]: m }; changed(); } }, icon(ic), l)));
  const proj = view.startsWith('p:') ? projectById(view.slice(2)) : null;
  const open = data.tasks.filter((x) => inView(x) && !x.done).length;
  const head = h('div', { class: 'mhead' },
    h('div', { class: 'mtitle' },
      proj ? h('span', { class: 'p-ico lg', style: { background: proj.color } }, icon(proj.icon)) : h('span', { class: 'v-ico' }, icon(SMART.find((s) => s[0] === view)?.[1] || 'hash')),
      h('div', {}, h('h2', { 'data-i18n-skip': view.includes(':') ? '' : null }, viewTitle()), h('small', {}, view === 'today' ? cap(new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })) + ' · ' + _t('{0} pendientes', open) : _t('{0} pendientes', open))),
      proj ? h('button', { class: 'icon-btn', title: 'Opciones del proyecto', onclick: (e) => menuPopover(e.currentTarget, projectMenuItems(proj)) }, icon('ellipsis')) : null),
    h('div', { class: 'mtools' }, search, sortSel, modeSeg,
      mode() === 'list' && !['done', 'today'].includes(view) ? h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: showDone, onchange: (e) => { showDone = e.target.checked; renderMain(); } }), 'Completadas') : null));
  const add = view === 'done' ? null : h('div', { class: 'quick' }, icon('plus'), quick, quickHint);
  paintHint();
  let body;
  if (mode() === 'board') body = renderBoard(list);
  else if (!list.length) body = emptyState();
  else if (view === 'upcoming' && sort === 'smart') body = grouped(list, (x) => x.due < today() ? 'overdue' : x.due, (k) => k === 'overdue' ? _t('Vencidas') : cap(dueLabel(k)) + (k > addDays(today(), 1) ? '' : ' · ' + parseISO(k).toLocaleDateString(locale(), { day: 'numeric', month: 'long' })));
  else if (view === 'today' && sort === 'smart') body = grouped(list, (x) => x.done ? 'done' : x.due < today() ? 'overdue' : 'today', (k) => ({ overdue: _t('Vencidas'), today: _t('Hoy'), done: _t('Hechas hoy') }[k]));
  else body = h('div', { class: 'tlist' }, list.map(taskRow));
  main.replaceChildren(head, add, body);
}
function grouped(list, keyFn, labelFn) {
  const groups = new Map();
  for (const x of list) { const k = keyFn(x); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const keys = [...groups.keys()].sort((a, b) => (a === 'overdue' ? -1 : b === 'overdue' ? 1 : a === 'done' ? 1 : b === 'done' ? -1 : a.localeCompare(b)));
  return h('div', { class: 'groups' }, keys.map((k) => h('section', { class: 'grp' + (k === 'overdue' ? ' late' : '') },
    h('h4', {}, labelFn(k), h('small', {}, groups.get(k).length)), h('div', { class: 'tlist' }, groups.get(k).map(taskRow)))));
}
function emptyState() {
  const msg = { today: ['sun', 'Nada pendiente para hoy', 'Disfruta del día o adelanta algo de «Próximos 7 días».'], done: ['circle-check-big', 'Aún no has completado tareas', 'Las tareas que marques como hechas aparecerán aquí.'],
    upcoming: ['calendar-days', 'Semana despejada', 'Ponles fecha a tus tareas y aparecerán aquí.'], important: ['flag', 'Sin tareas importantes', 'Las tareas con prioridad alta aparecen aquí.'] }[view]
    || ['list-checks', q ? 'Ninguna tarea coincide con la búsqueda' : 'Sin tareas', q ? 'Prueba con otras palabras.' : 'Escribe arriba para añadir la primera.'];
  return h('div', { class: 'empty' }, h('div', { class: 'e-ico' }, icon(msg[0])), h('b', {}, msg[1]), h('span', {}, msg[2]));
}
function checkBtn(x) {
  return h('button', { class: 'check' + (x.done ? ' on' : ''), style: { '--pc': prioColor(x.priority) }, title: x.done ? 'Marcar como pendiente' : 'Marcar como hecha',
    onclick: (e) => { e.stopPropagation(); toggleDone(x); } }, icon('check'));
}
function metaChips(x, inBoard = false) {
  const chips = [];
  if (x.due) chips.push(h('span', { class: 'chip' + (isOverdue(x) ? ' late' : x.due === today() ? ' today' : '') }, icon('calendar', 13), dueLabel(x.due) + (x.time ? ' ' + x.time : '')));
  if (x.repeat !== 'none') chips.push(h('span', { class: 'chip', title: _t(REPEATS.find((r) => r[0] === x.repeat)[1]) }, icon('repeat', 13)));
  if (x.subtasks.length) chips.push(h('span', { class: 'chip' }, icon('list-checks', 13), `${x.subtasks.filter((s) => s.done).length}/${x.subtasks.length}`));
  if (x.notes) chips.push(h('span', { class: 'chip', title: 'Tiene notas' }, icon('sticky-note', 13)));
  const p = projectById(x.project);
  if (p && (!view.startsWith('p:') || inBoard)) chips.push(h('span', { class: 'chip proj' }, h('span', { class: 'dot', style: { background: p.color } }), p.name));
  for (const tg of x.tags) chips.push(h('span', { class: 'chip tagc' }, '#' + tg));
  return chips;
}
function taskRow(x) {
  const row = h('div', { class: 'task' + (x.done ? ' done' : '') + (sel === x.id ? ' sel' : '') + (x.status === 'doing' && !x.done ? ' doing' : ''), dataset: { id: x.id }, draggable: true, onclick: () => select(x.id) },
    h('span', { class: 'grip' }, icon('grip-vertical', 14)),
    checkBtn(x),
    h('div', { class: 'tbody' }, h('div', { class: 'ttitle' }, h('span', { 'data-i18n-skip': '' }, x.title), x.status === 'doing' && !x.done ? h('span', { class: 'badge' }, 'En curso') : null), h('div', { class: 'tmeta' }, metaChips(x))),
    x.priority ? h('span', { class: 'flag', title: _t('Prioridad {0}', _t(PRIOS[x.priority][1]).toLowerCase()), style: { color: prioColor(x.priority) } }, icon('flag', 15)) : null);
  row.addEventListener('contextmenu', (e) => contextMenu(e, taskMenuItems(x)));
  row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-task', x.id); e.dataTransfer.effectAllowed = 'move'; row.classList.add('dragging'); });
  row.addEventListener('dragend', () => row.classList.remove('dragging'));
  row.addEventListener('dragover', (e) => { if (!e.dataTransfer.types.includes('text/x-task')) return; e.preventDefault(); const r = row.getBoundingClientRect(); row.classList.toggle('drop-above', e.clientY < r.top + r.height / 2); row.classList.toggle('drop-below', e.clientY >= r.top + r.height / 2); });
  row.addEventListener('dragleave', () => row.classList.remove('drop-above', 'drop-below'));
  row.addEventListener('drop', (e) => {
    e.preventDefault(); const above = row.classList.contains('drop-above'); row.classList.remove('drop-above', 'drop-below');
    const moved = taskById(e.dataTransfer.getData('text/x-task')); if (!moved || moved === x) return;
    snapshot();
    const list = visibleTasks().filter((t) => t !== moved);
    const i = list.indexOf(x); list.splice(above ? i : i + 1, 0, moved);
    list.forEach((t, k) => { t.order = k; });
    sort = 'manual'; changed();
  });
  return row;
}
function taskMenuItems(x) {
  return [
    { label: x.done ? 'Marcar como pendiente' : 'Marcar como hecha', icon: 'check', onClick: () => toggleDone(x) },
    { label: 'Para hoy', icon: 'sun', onClick: () => { snapshot(); x.due = today(); changed(); } },
    { label: 'Para mañana', icon: 'sunrise', onClick: () => { snapshot(); x.due = addDays(today(), 1); changed(); } },
    { label: 'Prioridad', icon: 'flag', onClick: (e) => setPriorityMenu(x) },
    { label: 'Duplicar', icon: 'copy', onClick: () => duplicate(x) },
    '-', { label: 'Eliminar', icon: 'trash-2', danger: true, onClick: () => removeTask(x) },
  ];
}
function setPriorityMenu(x) {
  const anchor = main.querySelector(`[data-id="${x.id}"] .tbody`) || main;
  menuPopover(anchor, PRIOS.map(([p, l, c]) => ({ label: l, icon: 'flag', style: { color: c }, onClick: () => { snapshot(); x.priority = p; changed(); } })));
}
function select(id) { sel = sel === id ? null : id; renderMain(); renderDetail(); }
function setDone(x, done, withRepeat = true) {
  x.done = done; x.doneAt = done ? new Date().toISOString() : null;
  x.status = done ? 'done' : (x.status === 'done' ? 'todo' : x.status);
  if (done && withRepeat && x.repeat !== 'none') {
    // Tarea que se repite: se apunta la siguiente
    const next = newTask({ ...JSON.parse(JSON.stringify(x)), id: uid(), done: false, doneAt: null, status: 'todo', created: new Date().toISOString(), due: nextDue(x.due, x.repeat) });
    next.subtasks.forEach((s) => { s.done = false; s.id = uid(); });
    x.repeat = 'none';
    data.tasks.push(next);
    return next;
  }
  return null;
}
function toggleDone(x) {
  snapshot();
  const next = setDone(x, !x.done);
  changed();
  if (x.done) toast(next ? _t('¡Hecha! La siguiente es {0}', dueLabel(next.due).toLowerCase()) : _t('¡Hecha!'), 'ok', 'circle-check');
}
function duplicate(x) {
  snapshot();
  const c = JSON.parse(JSON.stringify(x)); c.id = uid(); c.title = _t('{0} (copia)', x.title); c.created = new Date().toISOString(); c.order = x.order + 0.5;
  c.subtasks.forEach((s) => { s.id = uid(); });
  data.tasks.push(c); sel = c.id; changed();
}
function removeTask(x) {
  snapshot();
  data.tasks = data.tasks.filter((t) => t !== x); if (sel === x.id) sel = null;
  changed(); toast('Tarea eliminada · Ctrl+Z para deshacer', 'ok', 'trash-2');
}

/* ---------- Tablero */
function renderBoard(list) {
  const cols = STATUSES.map(([st, label, ic]) => {
    const items = list.filter((x) => (x.done ? 'done' : x.status === 'done' ? 'todo' : x.status) === st);
    const col = h('div', { class: 'bcol ' + st },
      h('div', { class: 'bhead' }, icon(ic, 16), h('b', {}, label), h('small', {}, items.length)),
      h('div', { class: 'bitems' }, items.map((x) => {
        const c = h('div', { class: 'bcard' + (sel === x.id ? ' sel' : '') + (x.done ? ' done' : ''), dataset: { id: x.id }, draggable: true, onclick: () => select(x.id), style: { '--pc': prioColor(x.priority) } },
          h('div', { class: 'bc-top' }, checkBtn(x), h('div', { class: 'ttitle', 'data-i18n-skip': '' }, x.title)), h('div', { class: 'tmeta' }, metaChips(x, true)));
        c.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/x-task', x.id); c.classList.add('dragging'); });
        c.addEventListener('dragend', () => c.classList.remove('dragging'));
        c.addEventListener('contextmenu', (e) => contextMenu(e, taskMenuItems(x)));
        return c;
      })),
      st !== 'done' ? h('button', { class: 'badd', onclick: async () => { const tt = await askText('Nueva tarea', 'Título'); if (tt?.trim()) { snapshot(); const x = newTask({ title: tt.trim(), status: st, project: view.startsWith('p:') ? view.slice(2) : null, due: view === 'today' ? today() : null }); data.tasks.push(x); changed(); } } }, icon('plus', 15), 'Añadir') : null);
    col.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/x-task')) { e.preventDefault(); col.classList.add('drop'); } });
    col.addEventListener('dragleave', (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove('drop'); });
    col.addEventListener('drop', (e) => {
      e.preventDefault(); col.classList.remove('drop');
      const x = taskById(e.dataTransfer.getData('text/x-task')); if (!x) return;
      snapshot();
      if (st === 'done') { if (!x.done) setDone(x, true); } else { if (x.done) setDone(x, false); x.status = st; }
      changed();
    });
    return col;
  });
  return h('div', { class: 'board' }, cols);
}

/* ---------- Panel de detalle */
function renderDetail() {
  const x = taskById(sel);
  detail.classList.toggle('open', !!x);
  if (!x) { detail.replaceChildren(); return; }
  const upd = (fn, full = true) => { snapshot(); fn(); unsaved = true; persist(); if (full) { renderNav(); renderMain(); } };
  const title = h('textarea', { class: 'd-title', rows: 1, spellcheck: true }); title.value = x.title;
  const fit = () => { title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px'; };
  title.addEventListener('input', () => { x.title = title.value.replace(/\n/g, ' '); unsaved = true; persist(); fit(); const r = main.querySelector(`[data-id="${x.id}"] .ttitle`); if (r?.firstChild) r.firstChild.nodeValue = x.title; });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('focus', () => snapshot(), { once: true });
  requestAnimationFrame(fit);
  const due = h('input', { class: 'input', type: 'date', value: x.due || '', onchange: (e) => upd(() => { x.due = e.target.value || null; }) });
  const time = h('input', { class: 'input', type: 'time', value: x.time || '', onchange: (e) => upd(() => { x.time = e.target.value || null; }) });
  const quickDates = h('div', { class: 'qd' }, [['Hoy', 0], ['Mañana', 1], ['Próx. semana', 7]].map(([l, n]) => h('button', { class: 'btn outline small', onclick: () => upd(() => { x.due = addDays(today(), n); }) || renderDetail() }, l)),
    x.due ? h('button', { class: 'btn small', title: 'Quitar la fecha', onclick: () => { upd(() => { x.due = null; x.time = null; }); renderDetail(); } }, icon('x', 14)) : null);
  const prio = h('div', { class: 'seg prio' }, PRIOS.map(([p, l, c]) => h('button', { class: x.priority === p ? 'on' : '', style: x.priority === p ? { background: c, color: '#fff' } : { color: c }, onclick: () => { upd(() => { x.priority = p; }); renderDetail(); } }, icon('flag', 14), l)));
  const proj = h('select', { class: 'select', onchange: (e) => upd(() => { x.project = e.target.value || null; }) },
    h('option', { value: '' }, 'Bandeja de entrada'), data.projects.map((p) => h('option', { value: p.id, selected: x.project === p.id }, p.name)));
  const status = h('select', { class: 'select', onchange: (e) => { upd(() => { if (e.target.value === 'done') setDone(x, true); else { if (x.done) setDone(x, false); x.status = e.target.value; } }); renderDetail(); } },
    STATUSES.map(([v, l]) => h('option', { value: v, selected: (x.done ? 'done' : x.status) === v }, l)));
  const rep = h('select', { class: 'select', onchange: (e) => { upd(() => { x.repeat = e.target.value; if (x.repeat !== 'none' && !x.due) x.due = today(); }); renderDetail(); } },
    REPEATS.map(([v, l]) => h('option', { value: v, selected: x.repeat === v }, l)));
  // Etiquetas
  const tagIn = h('input', { class: 'tag-in', placeholder: 'Añadir etiqueta…', list: 'tag-list' });
  const addTag = () => { const v = tagIn.value.trim().replace(/^#/, '').replace(/\s+/g, '-'); if (v && !x.tags.includes(v)) { upd(() => x.tags.push(v)); renderDetail(); detail.querySelector('.tag-in')?.focus(); } tagIn.value = ''; };
  tagIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } if (e.key === 'Backspace' && !tagIn.value && x.tags.length) { upd(() => x.tags.pop()); renderDetail(); detail.querySelector('.tag-in')?.focus(); } });
  const tags = h('div', { class: 'tags-box' }, x.tags.map((tg) => h('span', { class: 'chip tagc' }, '#' + tg, h('button', { title: 'Quitar', onclick: () => { upd(() => { x.tags = x.tags.filter((y) => y !== tg); }); renderDetail(); } }, icon('x', 12)))), tagIn,
    h('datalist', { id: 'tag-list' }, allTags().filter((tg) => !x.tags.includes(tg)).map((tg) => h('option', { value: tg }))));
  // Subtareas
  const subIn = h('input', { class: 'sub-in', placeholder: 'Añadir un paso…' });
  subIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && subIn.value.trim()) { upd(() => x.subtasks.push({ id: uid(), title: subIn.value.trim(), done: false })); renderDetail(); detail.querySelector('.sub-in')?.focus(); } });
  const subs = h('div', { class: 'subs' }, x.subtasks.map((s) => {
    const inp = h('input', { class: 'sub-t', value: s.title, onchange: (e) => upd(() => { s.title = e.target.value; }, false) });
    return h('div', { class: 'sub' + (s.done ? ' done' : '') },
      h('button', { class: 'check sm' + (s.done ? ' on' : ''), onclick: () => { upd(() => { s.done = !s.done; }); renderDetail(); } }, icon('check')), inp,
      h('button', { class: 'icon-btn sm', title: 'Quitar paso', onclick: () => { upd(() => { x.subtasks = x.subtasks.filter((y) => y !== s); }); renderDetail(); } }, icon('x', 14)));
  }), h('div', { class: 'sub add' }, icon('plus', 15), subIn));
  const subDone = x.subtasks.filter((s) => s.done).length;
  const notes = h('textarea', { class: 'input notes', rows: 5, placeholder: 'Notas, enlaces, detalles…' }); notes.value = x.notes;
  notes.addEventListener('focus', () => snapshot(), { once: true });
  notes.addEventListener('input', () => { x.notes = notes.value; unsaved = true; persist(); });
  notes.addEventListener('blur', () => renderMain());
  const field = (label, ...c) => h('div', { class: 'field' }, h('label', {}, label), ...c);
  detail.replaceChildren(
    h('div', { class: 'd-head' }, checkBtn(x), title, h('button', { class: 'icon-btn', title: 'Cerrar panel', onclick: () => select(x.id) }, icon('panel-right-close'))),
    h('div', { class: 'd-body' },
      field('Fecha', h('div', { class: 'row2' }, due, time), quickDates),
      field('Prioridad', prio),
      h('div', { class: 'row2' }, field('Proyecto', proj), field('Estado', status)),
      field('Repetir', rep),
      field('Etiquetas', tags),
      field(x.subtasks.length ? _t('Pasos · {0} de {1}', subDone, x.subtasks.length) : _t('Pasos'), x.subtasks.length ? h('div', { class: 'mini-bar' }, h('i', { style: { width: (subDone / x.subtasks.length) * 100 + '%' } })) : null, subs),
      field('Notas', notes)),
    h('div', { class: 'd-foot' },
      h('small', {}, x.done && x.doneAt ? _t('Hecha el {0}', new Date(x.doneAt).toLocaleDateString(locale())) : _t('Creada el {0}', new Date(x.created).toLocaleDateString(locale()))),
      h('div', { class: 'grow' }),
      h('button', { class: 'icon-btn', title: 'Duplicar', onclick: () => duplicate(x) }, icon('copy')),
      h('button', { class: 'icon-btn danger', title: 'Eliminar tarea', onclick: () => removeTask(x) }, icon('trash-2'))));
}

/* ============================================================ Importar y exportar */
function toCSV() {
  const esc = (v) => /[",\n;]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const rows = [['Título', 'Hecha', 'Fecha', 'Hora', 'Prioridad', 'Proyecto', 'Etiquetas', 'Pasos', 'Notas'].map((x) => _t(x))];
  for (const x of data.tasks) rows.push([x.title, x.done ? _t('Sí') : _t('No'), x.due || '', x.time || '', _t(PRIOS[x.priority][1]), projectById(x.project)?.name || '', x.tags.join(' '), x.subtasks.map((s) => (s.done ? '[x] ' : '[ ] ') + s.title).join(' | '), x.notes]);
  return '﻿' + rows.map((r) => r.map(esc).join(',')).join('\n');
}
function toMarkdown() {
  const out = [`# ${_t('Mis tareas')}`, ''];
  const section = (title, list) => {
    if (!list.length) return;
    out.push(`## ${title}`, '');
    for (const x of list) {
      const meta = [x.due ? '📅 ' + x.due + (x.time ? ' ' + x.time : '') : '', x.priority ? '⚑ ' + _t(PRIOS[x.priority][1]) : '', ...x.tags.map((tg) => '#' + tg)].filter(Boolean).join(' · ');
      out.push(`- [${x.done ? 'x' : ' '}] ${x.title}${meta ? '  — ' + meta : ''}`);
      for (const s of x.subtasks) out.push(`  - [${s.done ? 'x' : ' '}] ${s.title}`);
      if (x.notes) out.push('  > ' + x.notes.replace(/\n/g, '\n  > '));
    }
    out.push('');
  };
  section(_t('Bandeja de entrada'), data.tasks.filter((x) => !x.project));
  for (const p of data.projects) section(p.name, data.tasks.filter((x) => x.project === p.id));
  return out.join('\n');
}
// Markdown o texto: «- [ ] tarea», «- [x] hecha», «## Proyecto» y líneas sueltas
function fromMarkdown(text) {
  let project = null; let last = null; let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\t/g, '  ');
    const hd = /^#{1,3}\s+(.+)/.exec(line);
    if (hd) {
      const name = hd[1].trim();
      if (/^(mis tareas|my tasks)$/i.test(name)) continue;
      if (/^(bandeja de entrada|inbox)$/i.test(name)) { project = null; continue; }
      project = data.projects.find((p) => norm(p.name) === norm(name)) || (() => { const p = { id: uid(), name, color: COLORS[data.projects.length % COLORS.length], icon: 'folder' }; data.projects.push(p); return p; })();
      continue;
    }
    const m = /^(\s*)[-*+]\s+(?:\[( |x|X)\]\s+)?(.+)$/.exec(line) || (/^\S/.test(line) && !/^>/.test(line) ? [null, '', null, line] : null);
    if (!m) continue;
    const done = /x/i.test(m[2] || ''); let title = m[3].replace(/\s+— .*$/, '').trim();
    if (!title) continue;
    if (m[1].length >= 2 && last) { last.subtasks.push({ id: uid(), title, done }); continue; }
    const p = parseQuick(title); title = p.title || title;
    last = newTask({ title, done, doneAt: done ? new Date().toISOString() : null, status: done ? 'done' : 'todo', due: p.due, time: p.time, priority: p.priority, tags: p.tags, project: project?.id || p.project, order: data.tasks.length });
    data.tasks.push(last); n++;
  }
  return n;
}
async function exportMarkdown() {
  const r = await astro.file.save({ defaultName: _t('Mis tareas') + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }], data: toMarkdown(), recent: false });
  if (r) toast('Tareas exportadas', 'ok', 'check');
}
async function exportCSV() {
  const r = await astro.file.save({ defaultName: _t('Mis tareas') + '.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], data: toCSV(), recent: false });
  if (r) toast('Tareas exportadas', 'ok', 'check');
}
async function backup() {
  const r = await astro.file.save({ defaultName: _t('Copia de tareas {0}', today()) + '.atask', filters: [{ name: 'Copia de AstroTasks', extensions: ['atask'] }], data: JSON.stringify({ app: 'AstroTasks', ...data }) });
  if (r) toast('Copia de seguridad guardada', 'ok', 'save');
}
async function importFile(f) {
  f ||= await astro.file.open({ filters: [{ name: 'Tareas', extensions: ['atask', 'md', 'txt'] }] });
  if (!f) return;
  try {
    const text = decodeText(f.data);
    if (extOf(f.name) === 'atask') {
      const d = JSON.parse(text);
      if (!Array.isArray(d.tasks)) throw new Error(_t('El archivo no es una copia de AstroTasks'));
      if (!(await confirmDialog('Restaurar copia', 'Se sustituirán todas tus tareas y proyectos por los de la copia.', 'Restaurar', true))) return;
      snapshot(); delete d.app; data = { modes: {}, ...d }; view = 'today'; sel = null; changed(); toast('Copia restaurada', 'ok', 'archive-restore');
    } else {
      snapshot(); const n = fromMarkdown(text); changed();
      toast(n ? _t('{0} tareas importadas', n) : _t('No se encontraron tareas en el archivo'), n ? 'ok' : 'info', 'download');
    }
  } catch (e) { toast(_t('No se pudo importar: {0}', e.message), 'error'); }
}
function importMenu(anchor) {
  menuPopover(anchor, [
    { label: 'Lista de tareas (Markdown o texto)…', icon: 'file-text', onClick: () => importFile() },
    { label: 'Restaurar copia (.atask)…', icon: 'archive-restore', onClick: () => importFile() },
  ], { align: 'end' });
}
function exportMenu(anchor) {
  menuPopover(anchor, [
    { label: 'Markdown (lista de tareas)', icon: 'file-text', onClick: () => exportMarkdown() },
    { label: 'CSV (Excel, AstroSheets)', icon: 'file-spreadsheet', onClick: () => exportCSV() },
    { label: 'Copia de seguridad (.atask)', icon: 'save', onClick: () => backup() },
    '-', { label: 'Borrar las completadas', icon: 'trash-2', danger: true, onClick: () => clearDone() },
  ], { align: 'end' });
}
async function clearDone() {
  const n = data.tasks.filter((x) => x.done).length;
  if (!n) { toast('No hay tareas completadas', 'info'); return; }
  if (!(await confirmDialog('Borrar las completadas', _t('Se eliminarán {0} tareas completadas.', n), 'Borrar', true))) return;
  snapshot(); data.tasks = data.tasks.filter((x) => !x.done); if (sel && !taskById(sel)) sel = null; changed();
  toast('Completadas borradas · Ctrl+Z para deshacer', 'ok', 'trash-2');
}

/* ============================================================ Recordatorios */
// Mientras la app está abierta, avisa a la hora de las tareas que la tienen
const notified = new Set();
function checkReminders() {
  const now = new Date(); const d = iso(now); const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  for (const x of data.tasks) {
    if (x.done || x.due !== d || !x.time || x.time > hm || notified.has(x.id + x.due + x.time)) continue;
    notified.add(x.id + x.due + x.time);
    if (x.time < hm && Date.now() - startedAt < 60e3) continue; // las que ya pasaron antes de abrir la app no se avisan
    try { new Notification('AstroTasks · ' + x.time, { body: x.title, silent: false }).onclick = () => { setView('today'); select(x.id); }; } catch { /* sin notificaciones */ }
    toast(_t('Recordatorio: {0}', x.title), 'info', 'bell');
  }
}
const startedAt = Date.now();

/* ============================================================ Atajos y arranque */
function openPalette() {
  commandPalette([
    { label: 'Nueva tarea', icon: 'plus', run: () => focusQuick() },
    { label: 'Nuevo proyecto', icon: 'folder-plus', run: () => editProject() },
    ...SMART.map(([v, ic, l]) => ({ label: _t('Ir a {0}', _t(l)), icon: ic, run: () => setView(v) })),
    ...data.projects.map((p) => ({ label: _t('Ir a {0}', p.name), icon: p.icon, run: () => setView('p:' + p.id) })),
    { label: 'Cambiar a vista de tablero', icon: 'columns-3', run: () => { data.modes = { ...data.modes, [view]: 'board' }; changed(); } },
    { label: 'Cambiar a vista de lista', icon: 'list', run: () => { data.modes = { ...data.modes, [view]: 'list' }; changed(); } },
    { label: 'Exportar a Markdown', icon: 'file-text', run: () => exportMarkdown() },
    { label: 'Exportar a CSV', icon: 'file-spreadsheet', run: () => exportCSV() },
    { label: 'Copia de seguridad', icon: 'save', run: () => backup() },
    { label: 'Importar lista de tareas…', icon: 'download', run: () => importFile() },
    { label: 'Borrar las completadas', icon: 'trash-2', run: () => clearDone() },
    { label: 'Deshacer', icon: 'undo-2', run: () => undo() },
    { label: 'Cambiar tema', icon: 'sun-moon', run: () => cycleTheme() },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (document.querySelector('.modal-backdrop')) return;
  if (mod && k === 'n') { e.preventDefault(); focusQuick(); return; }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && k === 'f') { e.preventDefault(); main.querySelector('.search')?.focus(); return; }
  if (mod && k === 's') { e.preventDefault(); backup(); return; }
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  if (mod && k === 'z' && !typing) { e.preventDefault(); undo(); return; }
  if (typing || mod) return;
  const list = visibleTasks(); const i = list.findIndex((x) => x.id === sel);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault(); const n = list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) { sel = n.id; renderMain(); renderDetail(); main.querySelector(`[data-id="${n.id}"]`)?.scrollIntoView({ block: 'nearest' }); }
  }
  const x = taskById(sel);
  if (x && (e.key === ' ' || e.key === 'Enter') && document.activeElement === document.body) { e.preventDefault(); toggleDone(x); }
  if (x && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeTask(x); }
  if (e.key === 'Escape' && sel) { sel = null; renderMain(); renderDetail(); }
  const n = '123456'.indexOf(e.key); if (n >= 0 && !x) setView(SMART[n][0]);
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault();
  importFile({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) });
});

data = (await astro.store.get('tasks-data')) || ((await astro.store.get('demo-content')) ? translateDeep(demoData()) : translateDeep(defaultData()));
data.modes ||= {};
render();
setInterval(checkReminders, 20e3); setTimeout(checkReminders, 3000);
astro.onOpenFile(async (p) => { try { importFile(await astro.file.read(p)); } catch (e) { toast(e.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { importFile(await astro.file.read(pendingPath)); } catch (e) { toast(e.message, 'error'); } }
globalThis.__astroTest = { data: () => data, parseQuick, setView, select, toggleDone, addQuick, toMarkdown, fromMarkdown, toCSV, undo, render, visibleTasks, nextDue };
