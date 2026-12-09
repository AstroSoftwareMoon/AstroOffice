import { t as _t } from '../../shared/i18n.js';
import './agenda.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, popover, closePopover, popoverAt, menuPopover,
  commandPalette, aboutDialog, debounce, extOf, decodeText, escapeHTML, appIconURL, modKey, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import { toICS, fromICS, occurrences, toLocalISO, parseLocal } from './ics.js';

/* ============================================================ Fechas */
const DAY = 864e5;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeek = (d) => { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const fmtTime = (d) => d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const fmtDay = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) => d.toLocaleDateString(locale(), o);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
// Días de la semana abreviados, de lunes a domingo, en el idioma de la interfaz (el 1-1-2024 fue lunes)
const DOW = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'short' }).replace('.', ''));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const COLORS = ['#3b82f6', '#e11d48', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#f97316', '#64748b'];
const REMINDERS = [[null, 'Sin aviso'], [0, 'A la hora'], [5, '5 minutos antes'], [10, '10 minutos antes'], [15, '15 minutos antes'], [30, '30 minutos antes'], [60, '1 hora antes'], [120, '2 horas antes'], [1440, '1 día antes'], [10080, '1 semana antes']];
const REPEATS = [['none', 'No se repite'], ['daily', 'Cada día'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']];

/* ============================================================ Datos */
function sampleData() {
  const t = startOfDay(new Date());
  const at = (days, hh, mm = 0) => toLocalISO(new Date(t.getFullYear(), t.getMonth(), t.getDate() + days, hh, mm));
  const mon = startOfWeek(t);
  const monAt = (d, hh, mm = 0) => toLocalISO(new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + d, hh, mm));
  const cals = [{ id: 'personal', name: 'Personal', color: '#3b82f6', visible: true }, { id: 'trabajo', name: 'Trabajo', color: '#e11d48', visible: true }, { id: 'familia', name: 'Familia', color: '#10b981', visible: true }, { id: 'cumple', name: 'Cumpleaños', color: '#f59e0b', visible: true }];
  const ev = (o) => ({ id: uid(), location: '', notes: '', allDay: false, repeat: { freq: 'none', interval: 1 }, reminder: 15, exdates: [], ...o });
  return {
    calendars: cals,
    events: [
      ev({ cal: 'trabajo', title: 'Reunión de equipo', start: monAt(0, 9, 30), end: monAt(0, 10, 30), location: 'Sala Andrómeda', repeat: { freq: 'weekly', interval: 1 } }),
      ev({ cal: 'trabajo', title: 'Revisión de diseño', start: monAt(2, 11), end: monAt(2, 12, 30), location: 'Videollamada', notes: 'Traer los prototipos de AstroOffice.' }),
      ev({ cal: 'trabajo', title: 'Comida con clientes', start: monAt(3, 14), end: monAt(3, 15, 30), location: 'Restaurante Órbita' }),
      ev({ cal: 'personal', title: 'Gimnasio', start: monAt(1, 18, 30), end: monAt(1, 19, 30), repeat: { freq: 'weekly', interval: 1 }, reminder: 30 }),
      ev({ cal: 'personal', title: 'Gimnasio', start: monAt(3, 18, 30), end: monAt(3, 19, 30), repeat: { freq: 'weekly', interval: 1 }, reminder: 30 }),
      ev({ cal: 'personal', title: 'Dentista', start: at(2, 17), end: at(2, 17, 45), location: 'Clínica Estrella', reminder: 60 }),
      ev({ cal: 'familia', title: 'Cena familiar', start: monAt(5, 20), end: monAt(5, 22), location: 'Casa de los abuelos' }),
      ev({ cal: 'familia', title: 'Excursión a la montaña', start: monAt(6, 0), end: monAt(6, 0), allDay: true }),
      ev({ cal: 'cumple', title: '🎂 Cumpleaños de Ana', start: at(4, 0), end: at(4, 0), allDay: true, repeat: { freq: 'yearly', interval: 1 }, reminder: 1440 }),
      ev({ cal: 'personal', title: '✈️ Vacaciones', start: at(16, 0), end: at(21, 0), allDay: true, reminder: null }),
      ev({ cal: 'trabajo', title: 'Entrega del proyecto', start: at(9, 12), end: at(9, 13), reminder: 1440 }),
    ],
  };
}
let data = null;
const save = debounce(() => astro.store.set('agenda-data', data), 300);
const calOf = (e) => data.calendars.find((c) => c.id === e.cal) || data.calendars[0];
const colorOf = (e) => e.color || calOf(e)?.color || '#3b82f6';

/* ============================================================ Estado de vista */
let view = 'week';
let cursor = startOfDay(new Date());
let query = '';
const HOUR = 48;

/* ============================================================ Layout */
await initTheme('agenda');
const tb = Titlebar({
  appId: 'agenda', docName: 'Agenda',
  quick: [{ icon: 'calendar-plus', title: `Nuevo evento (${modKey()}+N)`, onClick: () => editEvent() }],
  right: [
    { icon: 'download', title: 'Importar .ics', onClick: () => importICS() },
    { icon: 'upload', title: 'Exportar .ics', onClick: () => exportICS() },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('agenda') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const side = h('aside', { class: 'side' });
const title = h('h2', {});
const searchIn = h('input', { placeholder: 'Buscar eventos…' });
searchIn.addEventListener('input', debounce(() => { query = searchIn.value.trim().toLowerCase(); if (query && view !== 'list') setView('list'); else render(); }, 200));
const viewSeg = h('div', { class: 'seg' });
const viewEl = h('div', { class: 'view' });
const head = h('div', { class: 'head' },
  h('button', { class: 'btn outline', onclick: () => { cursor = startOfDay(new Date()); render(); } }, 'Hoy'),
  h('button', { class: 'icon-btn', title: 'Anterior', onclick: () => move(-1) }, icon('chevron-left')),
  h('button', { class: 'icon-btn', title: 'Siguiente', onclick: () => move(1) }, icon('chevron-right')),
  title, h('label', { class: 'search' }, icon('search'), searchIn), viewSeg);
const sbInfo = h('span', {});
const statusbar = h('footer', { class: 'statusbar' }, h('span', { class: 'pill' }, icon('calendar'), sbInfo), h('span', { class: 'grow' }), h('span', { class: 'pill' }, icon('bell'), 'Recordatorios activos mientras la agenda esté abierta'));
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, side, h('section', { class: 'main' }, head, viewEl)), statusbar);

/* ============================================================ Consulta de eventos */
function occIn(from, to) {
  const vis = new Set(data.calendars.filter((c) => c.visible).map((c) => c.id));
  const out = [];
  for (const e of data.events) {
    if (!vis.has(e.cal)) continue;
    if (query && !(e.title + ' ' + (e.location || '') + ' ' + (e.notes || '')).toLowerCase().includes(query)) continue;
    out.push(...occurrences(e, from, to));
  }
  return out.sort((a, b) => (b.ev.allDay - a.ev.allDay) || (a.start - b.start));
}

/* ============================================================ Navegación */
function setView(v) { view = v; render(); }
function move(d) {
  if (view === 'month') cursor = new Date(cursor.getFullYear(), cursor.getMonth() + d, 1);
  else if (view === 'week') cursor = addDays(cursor, 7 * d);
  else if (view === 'day') cursor = addDays(cursor, d);
  else cursor = addDays(cursor, 30 * d);
  render();
}
function render() {
  viewSeg.replaceChildren(...[['day', 'Día'], ['week', 'Semana'], ['month', 'Mes'], ['list', 'Lista']].map(([v, l]) => h('button', { class: view === v ? 'on' : '', onclick: () => setView(v) }, l)));
  if (view === 'month') renderMonth(); else if (view === 'list') renderList(); else renderTime(view === 'week' ? 7 : 1);
  renderSide();
}

/* ------------------------------------------------- Barra lateral */
let miniMonth = null;
function renderSide() {
  const mm = miniMonth || new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const first = startOfWeek(mm);
  const today = new Date();
  const busy = new Set(occIn(first, addDays(first, 42)).map((o) => startOfDay(o.start).getTime()));
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));
  const mini = h('div', { class: 'mini' },
    h('div', { class: 'mh' }, h('span', {}, cap(mm.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }))),
      h('button', { class: 'icon-btn', onclick: () => { miniMonth = new Date(mm.getFullYear(), mm.getMonth() - 1, 1); renderSide(); } }, icon('chevron-left')),
      h('button', { class: 'icon-btn', onclick: () => { miniMonth = new Date(mm.getFullYear(), mm.getMonth() + 1, 1); renderSide(); } }, icon('chevron-right'))),
    h('div', { class: 'grid' }, DOW.map((d) => h('div', { class: 'dow' }, d[0].toUpperCase())),
      days.map((d) => h('div', { class: 'd' + (d.getMonth() !== mm.getMonth() ? ' out' : '') + (sameDay(d, today) ? ' today' : '') + (sameDay(d, cursor) ? ' sel' : '') + (busy.has(d.getTime()) ? ' has' : ''), onclick: () => { cursor = d; miniMonth = null; if (view === 'month' || view === 'list') view = 'day'; render(); } }, d.getDate()))));
  const upcoming = occIn(startOfDay(today), addDays(startOfDay(today), 2)).filter((o) => o.ev.allDay || o.end > today).slice(0, 6);
  side.replaceChildren(
    h('button', { class: 'btn primary new-ev', onclick: () => editEvent() }, icon('plus'), 'Nuevo evento'),
    mini,
    h('div', { class: 'sec-t' }, 'Mis calendarios', h('button', { class: 'icon-btn', title: 'Nuevo calendario', onclick: () => editCalendar() }, icon('plus'))),
    ...data.calendars.map((c) => {
      const el = h('div', { class: 'cal-item', onclick: () => { c.visible = !c.visible; save(); render(); } },
        h('span', { class: 'chk', style: { borderColor: c.color, background: c.visible ? c.color : 'transparent' } }, c.visible ? icon('check') : null), h('span', { 'data-i18n-skip': '' }, c.name));
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); menuPopover({ getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }), contains: () => false }, [
        { label: 'Editar calendario', icon: 'pencil', onClick: () => editCalendar(c) },
        { label: 'Mostrar solo este', icon: 'eye', onClick: () => { data.calendars.forEach((x) => (x.visible = x === c)); save(); render(); } },
        { label: 'Exportar a .ics', icon: 'upload', onClick: () => exportICS(c) },
        '-', { label: 'Eliminar calendario', icon: 'trash-2', danger: true, onClick: () => deleteCalendar(c) }]); });
      return el;
    }),
    h('div', { class: 'sec-t' }, 'Hoy y mañana'),
    ...(upcoming.length ? upcoming.map((o) => h('div', { class: 'up-item', onclick: (e) => showDetail(o, e.currentTarget) }, h('span', { class: 'bar', style: { background: colorOf(o.ev) } }),
      h('div', {}, h('b', { 'data-i18n-skip': '' }, o.ev.title), h('small', {}, _t(sameDay(o.start, today) ? 'Hoy' : 'Mañana') + (o.ev.allDay ? _t(' · todo el día') : ' · ' + fmtTime(o.start)))))) : [h('div', { class: 'hint', style: { padding: '4px 8px', fontSize: '12px', color: 'var(--text-3)' } }, 'Nada programado. ¡Disfruta! ✨')]));
}

/* ------------------------------------------------- Mes */
function renderMonth() {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const start = startOfWeek(first);
  title.textContent = cap(first.toLocaleDateString(locale(), { month: 'long', year: 'numeric' }));
  const occ = occIn(start, addDays(start, 42));
  const today = new Date();
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    weeks.push(h('div', { class: 'wk' }, Array.from({ length: 7 }, (_, i) => {
      const d = addDays(start, w * 7 + i);
      const dayOcc = occ.filter((o) => o.start < addDays(d, 1) && o.end >= d && (o.ev.allDay || o.end > d));
      const max = 3;
      const cell = h('div', { class: 'cell' + (d.getMonth() !== first.getMonth() ? ' out' : '') + (sameDay(d, today) ? ' today' : '') + (i >= 5 ? ' weekend' : '') },
        h('span', { class: 'num', title: 'Ver el día', onclick: () => { cursor = d; setView('day'); } }, d.getDate()),
        dayOcc.slice(0, max).map((o) => chip(o, d)),
        dayOcc.length > max ? h('span', { class: 'more-ev', onclick: () => { cursor = d; setView('day'); } }, `+${dayOcc.length - max} más`) : null);
      cell.addEventListener('dblclick', (e) => { if (e.target === cell) editEvent({ start: toLocalISO(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9)), allDay: false }); });
      return cell;
    })));
  }
  viewEl.replaceChildren(h('div', { class: 'month' }, h('div', { class: 'dows' }, DOW.map((x) => h('div', {}, x))), ...weeks));
  const nMonth = occIn(first, new Date(first.getFullYear(), first.getMonth() + 1, 1)).length;
  sbInfo.textContent = nMonth === 1 ? _t('1 evento este mes') : _t('{0} eventos este mes', nMonth);
}
function chip(o) {
  const c = colorOf(o.ev);
  const el = h('div', { class: 'chip-ev ' + (o.ev.allDay ? 'all' : 'timed'), 'data-i18n-skip': '', style: { '--c': c }, title: o.ev.title, onclick: (e) => { e.stopPropagation(); showDetail(o, el); } },
    !o.ev.allDay ? h('span', { class: 't' }, fmtTime(o.start)) : null, h('span', {}, o.ev.title));
  el.style.setProperty('--c', c);
  return el;
}

/* ------------------------------------------------- Semana / día */
function renderTime(n) {
  const start = n === 7 ? startOfWeek(cursor) : startOfDay(cursor);
  const end = addDays(start, n);
  title.textContent = n === 7 ? `${start.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })} – ${addDays(end, -1).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}` : cap(fmtDay(start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
  const cols = `56px repeat(${n}, 1fr)`;
  const occ = occIn(start, end);
  const today = new Date();
  const days = Array.from({ length: n }, (_, i) => addDays(start, i));
  const headEl = h('div', { class: 'tg-head', style: { gridTemplateColumns: cols } }, h('div'),
    days.map((d) => h('div', { class: 'dh' + (sameDay(d, today) ? ' today' : ''), onclick: () => { cursor = d; setView('day'); } }, h('small', {}, DOW[(d.getDay() + 6) % 7]), h('b', {}, d.getDate()))));
  const allday = h('div', { class: 'allday', style: { gridTemplateColumns: cols } }, h('div', { class: 'lbl' }, 'todo el día'),
    days.map((d) => h('div', { class: 'col' }, occ.filter((o) => o.ev.allDay && o.start < addDays(d, 1) && o.end >= d).map((o) => chip(o, d)))));
  const hours = h('div', { class: 'hours' }, Array.from({ length: 24 }, (_, i) => h('div', { class: 'h' }, i ? `${String(i).padStart(2, '0')}:00` : '')));
  const colEls = days.map((d) => {
    const col = h('div', { class: 'daycol' + (sameDay(d, today) ? ' today' : ''), style: { height: 24 * HOUR + 'px' }, dataset: { day: d.getTime() } });
    const items = occ.filter((o) => !o.ev.allDay && o.start < addDays(d, 1) && o.end > d);
    layoutColumns(items).forEach(({ o, lane, lanes }) => {
      const s = Math.max(o.start, d); const e = Math.min(o.end, addDays(d, 1));
      const top = ((s - d) / 3600000) * HOUR; const hgt = Math.max(20, ((e - s) / 3600000) * HOUR - 2);
      const c = colorOf(o.ev);
      const el = h('div', { class: 'tev', style: { top: top + 'px', height: hgt + 'px', left: `calc(${(lane / lanes) * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` } },
        h('b', { 'data-i18n-skip': '' }, o.ev.title), hgt > 34 ? h('small', {}, `${fmtTime(o.start)} – ${fmtTime(o.end)}`) : null, hgt > 54 && o.ev.location ? h('small', { style: { display: 'block' } }, '📍 ' + o.ev.location) : null, h('div', { class: 'rz' }));
      el.style.setProperty('--c', c); el.style.background = c;
      el.addEventListener('mousedown', (ev) => dragEvent(ev, o, el, d, colEls));
      col.append(el);
    });
    if (sameDay(d, today)) col.append(h('div', { class: 'now-line', style: { top: ((today - d) / 3600000) * HOUR + 'px' } }));
    col.addEventListener('mousedown', (ev) => { if (ev.target === col && ev.button === 0) dragCreate(ev, col, d); });
    return col;
  });
  const body = h('div', { class: 'tg-body', style: { gridTemplateColumns: cols } }, hours, colEls);
  const grid = h('div', { class: 'tgrid' }, h('div', { class: 'tg-sticky' }, headEl, allday), body);
  viewEl.replaceChildren(grid);
  viewEl.scrollTop = n === 1 && sameDay(cursor, today) ? Math.max(0, (today.getHours() - 2) * HOUR) : 7.5 * HOUR;
  sbInfo.textContent = n === 7 ? (occ.length === 1 ? _t('1 evento esta semana') : _t('{0} eventos esta semana', occ.length))
    : occ.length === 1 ? _t('1 evento este día') : _t('{0} eventos este día', occ.length);
}
function layoutColumns(items) {
  // Reparte en carriles los eventos que se solapan
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = []; let group = []; let groupEnd = 0;
  const flush = () => { const lanes = []; for (const o of group) { let l = lanes.findIndex((end) => end <= o.start); if (l < 0) { l = lanes.length; lanes.push(0); } lanes[l] = o.end; out.push({ o, lane: l }); } const n = lanes.length; out.slice(-group.length).forEach((x) => (x.lanes = n)); group = []; };
  for (const o of sorted) { if (group.length && o.start >= groupEnd) flush(); group.push(o); groupEnd = Math.max(groupEnd, +o.end); }
  if (group.length) flush();
  return out;
}
const snap = (min) => Math.round(min / 15) * 15;
function minutesAt(ev, col) { const r = col.getBoundingClientRect(); return Math.max(0, Math.min(24 * 60, ((ev.clientY - r.top) / HOUR) * 60)); }
function dragCreate(ev, col, day) {
  ev.preventDefault();
  const m0 = snap(minutesAt(ev, col) - 7);
  const draft = h('div', { class: 'tev draft' }, h('b', {}, 'Nuevo evento'));
  col.append(draft);
  let m1 = m0 + 60;
  const paint = () => { const a = Math.min(m0, m1); const b = Math.max(m0, m1); Object.assign(draft.style, { top: (a / 60) * HOUR + 'px', height: ((b - a) / 60) * HOUR - 2 + 'px', left: '2px', width: 'calc(100% - 4px)' }); draft.lastChild?.remove?.(); draft.append(h('small', {}, `${hm(a)} – ${hm(b)}`)); };
  paint();
  const mm = (e) => { m1 = Math.max(m0 + 15, snap(minutesAt(e, col))); if (m1 <= m0) m1 = m0 + 15; paint(); };
  const mu = () => {
    window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
    const s = new Date(day.getTime() + Math.min(m0, m1) * 60000); const e2 = new Date(day.getTime() + Math.max(m0, m1) * 60000);
    draft.remove();
    editEvent({ start: toLocalISO(s), end: toLocalISO(e2) });
  };
  window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
}
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function dragEvent(ev, o, el, day, cols) {
  if (ev.button !== 0) return;
  ev.preventDefault(); ev.stopPropagation();
  const resize = ev.target.classList.contains('rz');
  const y0 = ev.clientY; const x0 = ev.clientX;
  const top0 = parseFloat(el.style.top); const h0 = parseFloat(el.style.height);
  let moved = false; let dMin = 0; let dDay = 0;
  const colW = cols[0].getBoundingClientRect().width;
  const mm = (e) => {
    const dy = e.clientY - y0; const dx = e.clientX - x0;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true; el.classList.add('ghost');
    dMin = snap((dy / HOUR) * 60);
    if (resize) { el.style.height = Math.max(20, h0 + (dMin / 60) * HOUR) + 'px'; return; }
    dDay = cols.length > 1 ? Math.round(dx / colW) : 0;
    el.style.top = top0 + (dMin / 60) * HOUR + 'px';
    el.style.transform = `translateX(${dDay * colW}px)`;
  };
  const mu = () => {
    window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu);
    if (!moved) { showDetail(o, el); return; }
    const e = o.ev;
    const s = parseLocal(e.start); const en = parseLocal(e.end);
    if (resize) { const ne = new Date(en.getTime() + dMin * 60000); if (ne - s >= 15 * 60000) e.end = toLocalISO(ne); }
    else { const sh = dMin * 60000 + dDay * DAY; e.start = toLocalISO(new Date(s.getTime() + sh)); e.end = toLocalISO(new Date(en.getTime() + sh)); }
    save(); render();
    toast(resize ? 'Duración actualizada' : e.repeat?.freq !== 'none' ? 'Serie de eventos movida' : 'Evento movido', 'ok', 'calendar-check');
  };
  window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
}

/* ------------------------------------------------- Lista */
function renderList() {
  const from = query ? addDays(startOfDay(new Date()), -365) : startOfDay(cursor);
  const to = addDays(from, query ? 730 : 60);
  title.textContent = query ? `Resultados para «${query}»` : `Próximos 60 días`;
  const occ = occIn(from, to);
  const byDay = new Map();
  for (const o of occ) { const k = startOfDay(o.start).getTime(); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(o); }
  const today = startOfDay(new Date());
  viewEl.replaceChildren(h('div', { class: 'list' }, byDay.size ? [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([k, items]) => {
    const d = new Date(k);
    return h('div', { class: 'day' + (sameDay(d, today) ? ' today' : '') }, h('div', { class: 'dl' }, h('b', {}, d.getDate()), h('small', {}, fmtDay(d, { weekday: 'short', month: 'short', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined }))),
      h('div', {}, items.map((o) => h('div', { class: 'it', onclick: (e) => showDetail(o, e.currentTarget) }, h('span', { class: 'dot', style: { background: colorOf(o.ev) } }),
        h('span', { class: 'tm' }, o.ev.allDay ? 'Todo el día' : `${fmtTime(o.start)} – ${fmtTime(o.end)}`), h('div', { 'data-i18n-skip': '' }, h('b', {}, o.ev.title), o.ev.location ? h('span', { class: 'loc' }, '📍 ' + o.ev.location) : null)))));
  }) : h('div', { class: 'empty-list' }, query ? 'No hay eventos que coincidan.' : 'No hay eventos en los próximos 60 días.')));
  sbInfo.textContent = occ.length === 1 ? _t('1 evento') : _t('{0} eventos', occ.length);
}

/* ============================================================ Detalle y edición */
function repeatLabel(r) {
  if (!r || r.freq === 'none') return '';
  const base = { daily: 'Cada día', weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año' }[r.freq];
  return base + (r.interval > 1 ? ` (cada ${r.interval})` : '') + (r.until ? ` hasta el ${parseLocal(r.until + 'T00:00').toLocaleDateString(locale())}` : '');
}
function showDetail(o, anchor) {
  const e = o.ev;
  const ln = (ic, txt, user) => (txt ? h('div', { class: 'ln' }, icon(ic), h('span', user ? { 'data-i18n-skip': '' } : {}, txt)) : null);
  const when = e.allDay ? (sameDay(o.start, o.end) ? fmtDay(o.start) : `${fmtDay(o.start, { day: 'numeric', month: 'short' })} – ${fmtDay(o.end, { day: 'numeric', month: 'short', year: 'numeric' })}`) : `${fmtDay(o.start)}, ${fmtTime(o.start)} – ${fmtTime(o.end)}`;
  popover(anchor, h('div', { class: 'popcard' },
    h('h4', {}, h('i', { style: { background: colorOf(e) } }), h('span', { 'data-i18n-skip': '' }, e.title)),
    ln('clock', when), ln('repeat', repeatLabel(e.repeat)), ln('map-pin', e.location, true), ln('bell', e.reminder != null ? REMINDERS.find((r) => r[0] === e.reminder)?.[1] : ''),
    ln('calendar', calOf(e)?.name, true), e.notes ? h('div', { class: 'ln' }, icon('notebook-pen'), h('span', { 'data-i18n-skip': '', style: { whiteSpace: 'pre-wrap' } }, e.notes)) : null,
    h('div', { class: 'acts' },
      h('button', { class: 'btn danger', onclick: () => { closePopover(); deleteEvent(o); } }, icon('trash-2'), 'Eliminar'),
      h('button', { class: 'btn outline', onclick: () => { closePopover(); duplicate(e); } }, icon('copy'), 'Duplicar'),
      h('button', { class: 'btn primary', onclick: () => { closePopover(); editEvent(e); } }, icon('pencil'), 'Editar'))));
}
function duplicate(e) { const c = { ...JSON.parse(JSON.stringify(e)), id: uid(), title: e.title + _t(' (copia)') }; data.events.push(c); save(); render(); toast('Evento duplicado', 'ok', 'copy'); }
async function deleteEvent(o) {
  const e = o.ev;
  if (e.repeat?.freq && e.repeat.freq !== 'none') {
    const r = await modal({ title: 'Eliminar evento repetido', icon: 'repeat', body: h('p', { style: { margin: 0 } }, `«${e.title}» se repite. ¿Qué quieres eliminar?`),
      actions: [{ label: 'Cancelar', value: null }, { label: 'Solo este', value: 'one' }, { label: 'Toda la serie', danger: true, value: 'all' }] });
    if (!r) return;
    if (r === 'one') { (e.exdates ||= []).push(toLocalISO(o.start)); save(); render(); toast('Se eliminó esta repetición', 'ok', 'trash-2'); return; }
  } else if (!(await confirmDialog('Eliminar evento', `¿Eliminar «${e.title}»?`, 'Eliminar', true))) return;
  data.events = data.events.filter((x) => x !== e); save(); render(); toast('Evento eliminado', 'ok', 'trash-2');
}
async function editEvent(init = {}) {
  const existing = data.events.includes(init) ? init : null;
  const now = new Date(); now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
  const base = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: uid(), cal: data.calendars.find((c) => c.visible)?.id || data.calendars[0].id, title: '', location: '', notes: '', allDay: false, repeat: { freq: 'none', interval: 1 }, reminder: 15, exdates: [],
    start: init.start || toLocalISO(sameDay(cursor, new Date()) ? now : new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), 9)), ...init,
  };
  if (!base.end) { const s = parseLocal(base.start); s.setHours(s.getHours() + 1); base.end = toLocalISO(s); }
  const titleIn = h('input', { class: 'input title-in', placeholder: 'Añade un título', value: base.title });
  const all = h('input', { type: 'checkbox', checked: base.allDay });
  const sd = h('input', { class: 'input', type: 'date', value: base.start.slice(0, 10) }); const st = h('input', { class: 'input', type: 'time', value: base.start.slice(11, 16), step: 300 });
  const ed = h('input', { class: 'input', type: 'date', value: base.end.slice(0, 10) }); const et = h('input', { class: 'input', type: 'time', value: base.end.slice(11, 16), step: 300 });
  const sync = () => { st.style.display = et.style.display = all.checked ? 'none' : ''; };
  all.addEventListener('change', sync); sync();
  sd.addEventListener('change', () => { const dur = parseLocal(`${base.end.slice(0, 10)}T00:00`) - parseLocal(`${base.start.slice(0, 10)}T00:00`); const ne = addDays(parseLocal(sd.value + 'T00:00'), Math.round(dur / DAY)); ed.value = toLocalISO(ne).slice(0, 10); base.start = sd.value + base.start.slice(10); base.end = ed.value + base.end.slice(10); });
  st.addEventListener('change', () => { const s0 = parseLocal(base.start); const e0 = parseLocal(base.end); const ns = parseLocal(sd.value + 'T' + st.value); const ne = new Date(ns.getTime() + (e0 - s0)); ed.value = toLocalISO(ne).slice(0, 10); et.value = toLocalISO(ne).slice(11, 16); base.start = toLocalISO(ns); base.end = toLocalISO(ne); });
  const calSel = h('select', { class: 'select', 'data-i18n-skip': '' }, data.calendars.map((c) => h('option', { value: c.id, selected: c.id === base.cal }, c.name)));
  const rep = h('select', { class: 'select' }, REPEATS.map(([v, l]) => h('option', { value: v, selected: (base.repeat?.freq || 'none') === v }, l)));
  const until = h('input', { class: 'input', type: 'date', value: base.repeat?.until || '', title: 'Repetir hasta (opcional)' });
  const untilWrap = h('label', { class: 'field' }, h('label', {}, 'Hasta (opcional)'), until);
  const syncRep = () => { untilWrap.style.visibility = rep.value === 'none' ? 'hidden' : 'visible'; };
  rep.addEventListener('change', syncRep); syncRep();
  const rem = h('select', { class: 'select' }, REMINDERS.map(([v, l]) => h('option', { value: v == null ? '' : v, selected: base.reminder === v }, l)));
  const loc = h('input', { class: 'input', placeholder: 'Añade una ubicación', value: base.location || '' });
  const notes = h('textarea', { class: 'input', rows: 3, placeholder: 'Notas' }, base.notes || '');
  let color = base.color || null;
  const dots = h('div', { class: 'color-dots' });
  const renderDots = () => dots.replaceChildren(h('button', { title: 'Color del calendario', class: !color ? 'on' : '', style: { background: `conic-gradient(${COLORS.slice(0, 4).join(',')})` }, onclick: () => { color = null; renderDots(); } }),
    ...COLORS.map((c) => h('button', { class: color === c ? 'on' : '', style: { background: c }, onclick: () => { color = c; renderDots(); } })));
  renderDots();
  const actions = [{ label: 'Cancelar', value: false }];
  if (existing) actions.unshift({ label: 'Eliminar', danger: true, value: 'delete' });
  actions.push({ label: 'Guardar', primary: true, onClick: () => {
    if (!titleIn.value.trim()) { titleIn.focus(); titleIn.style.borderColor = 'var(--danger)'; return false; }
    const s = all.checked ? sd.value + 'T00:00' : `${sd.value}T${st.value || '00:00'}`;
    const e = all.checked ? ed.value + 'T00:00' : `${ed.value}T${et.value || '00:00'}`;
    if (parseLocal(e) < parseLocal(s)) { toast('El final no puede ser anterior al inicio', 'error'); return false; }
    return true;
  } });
  const r = await modal({ title: existing ? 'Editar evento' : 'Nuevo evento', icon: 'calendar-plus', wide: true, actions,
    body: h('div', { class: 'ev-form' }, titleIn,
      h('label', { class: 'inline' }, all, 'Todo el día'),
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('label', {}, 'Empieza'), h('div', { style: { display: 'flex', gap: '6px' } }, sd, st)),
        h('label', { class: 'field' }, h('label', {}, 'Termina'), h('div', { style: { display: 'flex', gap: '6px' } }, ed, et))),
      h('div', { class: 'row3' }, h('label', { class: 'field' }, h('label', {}, 'Repetir'), rep), untilWrap, h('label', { class: 'field' }, h('label', {}, 'Aviso'), rem)),
      h('div', { class: 'row' }, h('label', { class: 'field' }, h('label', {}, 'Calendario'), calSel), h('div', { class: 'field' }, h('label', {}, 'Color'), dots)),
      h('label', { class: 'field' }, h('label', {}, 'Ubicación'), loc), h('label', { class: 'field' }, h('label', {}, 'Notas'), notes)) });
  if (r === 'delete') { deleteEvent({ ev: existing, start: parseLocal(existing.start) }); return; }
  if (r !== true) return;
  Object.assign(base, {
    title: titleIn.value.trim(), allDay: all.checked, cal: calSel.value, color, location: loc.value.trim(), notes: notes.value,
    start: all.checked ? sd.value + 'T00:00' : `${sd.value}T${st.value}`, end: all.checked ? ed.value + 'T00:00' : `${ed.value}T${et.value}`,
    repeat: { freq: rep.value, interval: 1, until: rep.value !== 'none' && until.value ? until.value : null }, reminder: rem.value === '' ? null : +rem.value,
  });
  if (existing) Object.assign(existing, base); else data.events.push(base);
  save();
  if (!existing) { cursor = startOfDay(parseLocal(base.start)); if (view === 'list') view = 'week'; }
  render();
  toast(existing ? 'Evento actualizado' : 'Evento creado', 'ok', 'calendar-check');
}

/* ============================================================ Calendarios */
async function editCalendar(c) {
  const name = h('input', { class: 'input', value: c?.name || '', placeholder: 'Nombre del calendario' });
  let color = c?.color || COLORS[data.calendars.length % COLORS.length];
  const dots = h('div', { class: 'color-dots' });
  const rd = () => dots.replaceChildren(...COLORS.map((x) => h('button', { class: color === x ? 'on' : '', style: { background: x }, onclick: () => { color = x; rd(); } })));
  rd();
  const ok = await modal({ title: c ? 'Editar calendario' : 'Nuevo calendario', icon: 'calendar', body: h('div', { class: 'ev-form' }, name, dots),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Guardar', primary: true, onClick: () => !!name.value.trim() }] });
  if (!ok) return;
  if (c) Object.assign(c, { name: name.value.trim(), color });
  else data.calendars.push({ id: uid(), name: name.value.trim(), color, visible: true });
  save(); render();
}
async function deleteCalendar(c) {
  if (data.calendars.length === 1) { toast('Debe quedar al menos un calendario', 'error'); return; }
  const n = data.events.filter((e) => e.cal === c.id).length;
  if (!(await confirmDialog('Eliminar calendario', `Se eliminará «${c.name}» y sus ${n} eventos.`, 'Eliminar', true))) return;
  data.events = data.events.filter((e) => e.cal !== c.id); data.calendars = data.calendars.filter((x) => x !== c); save(); render();
}

/* ============================================================ .ics */
async function importICS(f) {
  f ||= await astro.file.open({ filters: [{ name: 'Calendario iCalendar', extensions: ['ics'] }] });
  if (!f) return;
  try {
    const evs = fromICS(decodeText(f.data), uid);
    if (!evs.length) { toast('El archivo no contiene eventos', 'info'); return; }
    const name = f.name.replace(/\.ics$/i, '');
    const cal = { id: uid(), name: name.slice(0, 40) || 'Importado', color: COLORS[data.calendars.length % COLORS.length], visible: true };
    data.calendars.push(cal);
    for (const e of evs) { e.cal = cal.id; data.events.push(e); }
    save(); cursor = startOfDay(parseLocal(evs[0].start)); render();
    toast(`${evs.length} eventos importados en «${cal.name}»`, 'ok', 'calendar-check');
  } catch (e) { toast('No se pudo importar: ' + e.message, 'error'); }
}
async function exportICS(c) {
  const evs = c ? data.events.filter((e) => e.cal === c.id) : data.events;
  const r = await astro.file.save({ defaultName: `${c ? c.name : 'AstroAgenda'}.ics`, filters: [{ name: 'Calendario iCalendar', extensions: ['ics'] }], data: toICS(evs, c?.name || 'AstroAgenda'), mime: 'text/calendar', recent: false });
  if (r) toast(_t('{0} eventos exportados', evs.length), 'ok', 'upload');
}

/* ============================================================ Recordatorios */
const fired = new Set();
async function checkReminders() {
  const now = new Date();
  const soon = occIn(addDays(startOfDay(now), -1), addDays(now, 8)).filter((o) => o.ev.reminder != null);
  for (const o of soon) {
    const at = new Date(o.start.getTime() - o.ev.reminder * 60000);
    const key = o.key + '|' + o.ev.reminder;
    if (at <= now && now - at < 10 * 60000 && !fired.has(key)) {
      fired.add(key);
      const msg = o.ev.allDay ? `${o.ev.title} · ${sameDay(o.start, now) ? _t('hoy') : fmtDay(o.start, { weekday: 'long', day: 'numeric' })}` : `${o.ev.title} · ${fmtTime(o.start)}${o.ev.location ? ' · ' + o.ev.location : ''}`;
      try { new Notification('AstroAgenda', { body: msg, icon: appIconURL('agenda') }); } catch { /* sin notificaciones */ }
      toast('🔔 ' + msg, 'info', 'bell');
    }
  }
  astro.store.set('agenda-fired', [...fired].slice(-300));
}

/* ============================================================ Atajos */
function openPalette() {
  commandPalette([
    { label: 'Nuevo evento', icon: 'calendar-plus', kbd: 'Ctrl+N', run: () => editEvent() },
    { label: 'Ir a hoy', icon: 'calendar-check', kbd: 'T', run: () => { cursor = startOfDay(new Date()); render(); } },
    { label: 'Vista: día', icon: 'calendar-1', kbd: 'D', run: () => setView('day') },
    { label: 'Vista: semana', icon: 'calendar-range', kbd: 'W', run: () => setView('week') },
    { label: 'Vista: mes', icon: 'calendar-days', kbd: 'M', run: () => setView('month') },
    { label: 'Vista: lista', icon: 'list', kbd: 'L', run: () => setView('list') },
    { label: 'Nuevo calendario', icon: 'calendar', run: () => editCalendar() },
    { label: 'Importar .ics', icon: 'download', kbd: 'Ctrl+O', run: () => importICS() },
    { label: 'Exportar todo a .ics', icon: 'upload', kbd: 'Ctrl+S', run: () => exportICS() },
    { label: 'Buscar', icon: 'search', kbd: 'Ctrl+F', run: () => searchIn.focus() },
    { label: 'Imprimir', icon: 'printer', kbd: 'Ctrl+P', run: () => window.print() },
    { label: 'Cambiar tema claro/oscuro', icon: 'sun-moon', run: cycleTheme },
    { label: 'Acerca de AstroAgenda', icon: 'info', run: () => aboutDialog('agenda') },
  ]);
}
document.addEventListener('keydown', (e) => {
  if (document.querySelector('.modal-backdrop')) return;
  const inField = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (mod) { const map = { n: () => editEvent(), o: () => importICS(), s: () => exportICS(), f: () => searchIn.focus(), k: openPalette, p: () => (e.shiftKey ? openPalette() : window.print()) }; if (map[k]) { e.preventDefault(); map[k](); } return; }
  if (inField) { if (e.key === 'Escape') { searchIn.value = ''; query = ''; searchIn.blur(); render(); } return; }
  const map = { t: () => { cursor = startOfDay(new Date()); render(); }, d: () => setView('day'), w: () => setView('week'), m: () => setView('month'), l: () => setView('list'), n: () => editEvent(), c: () => editEvent(),
    arrowleft: () => move(-1), arrowright: () => move(1), j: () => move(1), k: () => move(-1) };
  if (map[k]) { e.preventDefault(); map[k](); }
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => { const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); if (extOf(f.name) !== 'ics') { toast('Arrastra un archivo .ics', 'info'); return; } importICS({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }); });

/* ============================================================ Arranque */
// Sin eventos de ejemplo: solo en el modo de demostración (capturas y pruebas).
const emptyData = () => translateDeep({ calendars: [{ id: 'personal', name: 'Personal', color: '#3b82f6', visible: true }, { id: 'trabajo', name: 'Trabajo', color: '#e11d48', visible: true }], events: [] });
data = (await astro.store.get('agenda-data')) || ((await astro.store.get('demo-content')) ? translateDeep(sampleData()) : emptyData());
if (!data.calendars?.length) data.calendars = emptyData().calendars;
save();
for (const k of (await astro.store.get('agenda-fired')) || []) fired.add(k);
view = (await astro.store.get('agenda-view')) || 'week';
const _setView = setView;
void _setView;
render();
setInterval(() => { checkReminders(); if (view === 'week' || view === 'day') { const nl = viewEl.querySelector('.now-line'); if (nl) { const now = new Date(); nl.style.top = ((now - startOfDay(now)) / 3600000) * HOUR + 'px'; } } }, 30000);
setTimeout(checkReminders, 2000);
new MutationObserver(() => astro.store.set('agenda-view', view)).observe(viewSeg, { childList: true });
astro.onOpenFile(async (p) => importICS(await astro.file.read(p)));
const pend = await astro.pendingFile();
if (pend) importICS(await astro.file.read(pend));
void escapeHTML; void popoverAt;
globalThis.__astroTest = { data: () => data, setView, editEvent, toICS, fromICS };
