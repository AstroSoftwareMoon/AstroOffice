import { t as _t, dec as _dec } from '../../shared/i18n.js';
import './finance.css';
import { Chart, registerables } from 'chart.js';
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu,
  commandPalette, aboutDialog, debounce, extOf, modKey, PALETTE, popover, closePopover, locale, tr, translateDeep, translateHTML, isEN, getLang
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

Chart.register(...registerables);

/* ============================================================ Utilidades */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => iso(new Date());
const ym = (s) => s.slice(0, 7);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const monthName = (key) => cap(new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }));
const shiftMonth = (key, n) => { const d = new Date(+key.slice(0, 4), +key.slice(5, 7) - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const cssProp = (el, k, v) => { el.style.setProperty(k, v); return el; };
const round2 = (n) => Math.round(n * 100) / 100;
function parseAmount(str) {
  let t = String(str).trim().replace(/[^\d,.\-]/g, '');
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = (t.match(/,/g).length > 1 || /^-?\d{1,3}(,\d{3})+$/.test(t) && t.split(',').length > 2) ? t.replace(/,/g, '') : t.replace(',', '.');
  else if ((t.match(/\./g) || []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(t)) t = t.replace(/\./g, ''); // «1.000» = mil
  const n = parseFloat(t);
  return Number.isFinite(n) ? round2(n) : NaN;
}
const CAT_ICONS = ['shopping-cart', 'utensils', 'house', 'car', 'fuel', 'bus', 'plane', 'gamepad-2', 'film', 'music', 'heart-pulse', 'pill', 'shopping-bag', 'shirt', 'receipt', 'zap', 'wifi', 'smartphone', 'graduation-cap', 'book', 'baby', 'paw-print', 'dumbbell', 'coffee', 'gift', 'wrench', 'briefcase', 'piggy-bank', 'coins', 'trending-up', 'landmark', 'hand-coins', 'circle-dollar-sign', 'tag'];
const COLORS = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#64748b'];

/* ============================================================ Datos */
function defaultData() {
  const c = (name, type, icon_, color) => ({ id: uid(), name, type, icon: icon_, color, budget: null });
  return {
    version: 1, currency: 'EUR',
    accounts: [{ id: uid(), name: 'Banco', color: '#3b82f6', icon: 'landmark', initial: 0 }, { id: uid(), name: 'Efectivo', color: '#10b981', icon: 'coins', initial: 0 }],
    categories: [
      c('Supermercado', 'expense', 'shopping-cart', '#10b981'), c('Restaurantes', 'expense', 'utensils', '#f97316'), c('Casa', 'expense', 'house', '#6366f1'),
      c('Facturas', 'expense', 'receipt', '#f59e0b'), c('Transporte', 'expense', 'car', '#06b6d4'), c('Ocio', 'expense', 'gamepad-2', '#d946ef'),
      c('Compras', 'expense', 'shopping-bag', '#ec4899'), c('Salud', 'expense', 'heart-pulse', '#ef4444'), c('Educación', 'expense', 'graduation-cap', '#8b5cf6'),
      c('Viajes', 'expense', 'plane', '#14b8a6'), c('Otros gastos', 'expense', 'tag', '#64748b'),
      c('Nómina', 'income', 'briefcase', '#10b981'), c('Extras', 'income', 'hand-coins', '#84cc16'), c('Regalos', 'income', 'gift', '#ec4899'), c('Otros ingresos', 'income', 'piggy-bank', '#06b6d4'),
    ],
    tx: [], recurring: [],
  };
}
function demoData() {
  const d = defaultData();
  const [bank, cash] = d.accounts; bank.initial = 2400; cash.initial = 120;
  const cat = (n) => d.categories.find((c) => c.name === n).id;
  for (const [n, b] of [['Supermercado', 350], ['Restaurantes', 120], ['Ocio', 90], ['Transporte', 80], ['Facturas', 180]]) d.categories.find((c) => c.id === cat(n)).budget = b;
  const now = new Date();
  let seed = 7; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let m = 5; m >= 0; m--) {
    const y = now.getFullYear(); const mo = now.getMonth() - m;
    const day = (dd) => iso(new Date(y, mo, Math.min(dd, 28)));
    const add = (type, amount, c, dd, note, acc = bank.id) => { if (m === 0 && dd > now.getDate()) return; d.tx.push({ id: uid(), date: day(dd), type, amount: round2(amount), cat: cat(c), account: acc, note }); };
    if (m > 0 || now.getDate() >= 8) d.tx.push({ id: uid(), date: day(8), type: 'transfer', amount: 80, account: bank.id, toAccount: cash.id, note: 'Retirada de cajero' });
    add('income', 1850, 'Nómina', 1, 'Nómina');
    add('expense', 650, 'Casa', 2, 'Alquiler');
    add('expense', 45 + rnd() * 30, 'Facturas', 5, 'Luz'); add('expense', 39.9, 'Facturas', 6, 'Internet y móvil');
    for (let k = 0; k < 4; k++) add('expense', 40 + rnd() * 60, 'Supermercado', 3 + k * 7, ['Mercadona', 'Lidl', 'Carrefour', 'Frutería'][k]);
    add('expense', 20 + rnd() * 40, 'Restaurantes', 9, 'Cena con amigos', cash.id); add('expense', 12 + rnd() * 20, 'Restaurantes', 21, 'Cafetería', cash.id);
    add('expense', 30 + rnd() * 30, 'Transporte', 12, 'Gasolina'); add('expense', 15 + rnd() * 40, 'Ocio', 16, ['Cine', 'Concierto', 'Videojuego'][m % 3]);
    if (m % 2) add('income', 120 + rnd() * 200, 'Extras', 18, 'Trabajo freelance');
    if (m === 2) add('expense', 89, 'Compras', 14, 'Zapatillas');
  }
  d.recurring.push({ id: uid(), type: 'expense', amount: 9.99, cat: cat('Ocio'), account: bank.id, note: 'Suscripción música', freq: 'monthly', next: iso(new Date(now.getFullYear(), now.getMonth() + 1, 3)) });
  return d;
}
let data = null;
let unsaved = false;
const persist = debounce(() => { astro.store.set('finance-data', data); unsaved = false; }, 300);
function changed() { unsaved = true; persist(); render(); }
window.addEventListener('beforeunload', () => { if (unsaved) astro.store.set('finance-data', data); });
const catOf = (id) => data.categories.find((c) => c.id === id) || { name: 'Sin categoría', icon: 'circle-help', color: '#94a3b8' };
const accOf = (id) => data.accounts.find((a) => a.id === id) || { name: '—', color: '#94a3b8', icon: 'wallet' };
let fmt = new Intl.NumberFormat(locale(), { style: 'currency', currency: 'EUR' });
const money = (n) => fmt.format(n || 0);
function setCurrency(c) { data.currency = c; fmt = new Intl.NumberFormat(locale(), { style: 'currency', currency: c }); }

/* ============================================================ Cálculos */
const inMonth = (key) => data.tx.filter((t) => ym(t.date) === key);
function totals(list) {
  let inc = 0; let exp = 0;
  for (const t of list) { if (t.type === 'income') inc += t.amount; else if (t.type === 'expense') exp += t.amount; }
  return { inc: round2(inc), exp: round2(exp), net: round2(inc - exp) };
}
function balance(accId, until = '9999-12-31') {
  const a = accOf(accId); let b = a.initial || 0;
  for (const t of data.tx) {
    if (t.date > until) continue;
    if (t.type === 'income' && t.account === accId) b += t.amount;
    else if (t.type === 'expense' && t.account === accId) b -= t.amount;
    else if (t.type === 'transfer') { if (t.account === accId) b -= t.amount; if (t.toAccount === accId) b += t.amount; }
  }
  return round2(b);
}
const totalBalance = (until) => round2(data.accounts.reduce((n, a) => n + balance(a.id, until), 0));
function spentByCat(key) {
  const m = new Map();
  for (const t of inMonth(key)) if (t.type === 'expense') m.set(t.cat, round2((m.get(t.cat) || 0) + t.amount));
  return m;
}
// Genera los movimientos periódicos que ya tocan
function runRecurring() {
  let n = 0; const t0 = today();
  for (const r of data.recurring) {
    let guard = 0;
    while (r.next <= t0 && guard++ < 120) {
      data.tx.push({ id: uid(), date: r.next, type: r.type, amount: r.amount, cat: r.cat, account: r.account, toAccount: r.toAccount, note: r.note, rec: r.id });
      const d = parseISO(r.next);
      if (r.freq === 'weekly') d.setDate(d.getDate() + 7); else if (r.freq === 'yearly') d.setFullYear(d.getFullYear() + 1); else d.setMonth(d.getMonth() + 1);
      r.next = iso(d); n++;
    }
  }
  return n;
}

/* ============================================================ Interfaz */
await initTheme('finance');
const tb = Titlebar({
  appId: 'finance', docName: 'Mis finanzas',
  quick: [{ icon: 'plus', title: `Nuevo movimiento (${modKey()}+N)`, onClick: () => editTx() }],
  right: [
    { icon: 'download', title: 'Importar', onClick: (e) => importMenu(e.currentTarget) },
    { icon: 'upload', title: 'Exportar', onClick: (e) => exportMenu(e.currentTarget) },
    { icon: 'command', title: 'Paleta de comandos (Ctrl+K)', onClick: () => openPalette() },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: async () => { await cycleTheme(); render(); } },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('finance') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const VIEWS = [['dash', 'layout-dashboard', 'Resumen'], ['tx', 'list', 'Movimientos'], ['budgets', 'target', 'Presupuestos'], ['accounts', 'wallet', 'Cuentas'], ['cats', 'shapes', 'Categorías'], ['recurring', 'repeat', 'Periódicos']];
let view = 'dash';
let month = today().slice(0, 7);
let filters = { q: '', type: 'all', cat: 'all', acc: 'all' };
const nav = h('nav', { class: 'nav' });
const side = h('aside', { class: 'side' },
  h('button', { class: 'btn primary new-tx', onclick: () => editTx() }, icon('plus'), 'Nuevo movimiento'),
  nav,
  h('div', { class: 'side-bal' }));
const main = h('main', { class: 'main' });
const app = document.getElementById('app');
app.append(tb.el, h('div', { class: 'workspace' }, side, main));

function setView(v) { view = v; render(); main.scrollTop = 0; }
const charts = [];
function destroyCharts() { while (charts.length) charts.pop().destroy(); }
const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function render() {
  nav.replaceChildren(...VIEWS.map(([id, ic, label]) => h('button', { class: 'nav-item' + (view === id ? ' on' : ''), onclick: () => setView(id) }, icon(ic), label)));
  side.querySelector('.side-bal').replaceChildren(h('small', {}, 'Saldo total'), h('b', { class: totalBalance() < 0 ? 'neg' : '' }, money(totalBalance())),
    ...data.accounts.map((a) => h('div', { class: 'sb-acc' }, h('span', { class: 'dot', style: { background: a.color } }), h('span', {}, a.name), h('em', {}, money(balance(a.id))))));
  destroyCharts();
  const fn = { dash: renderDash, tx: renderTx, budgets: renderBudgets, accounts: renderAccounts, cats: renderCats, recurring: renderRecurring }[view];
  main.replaceChildren(...fn());
}
function monthBar(extra = []) {
  return h('div', { class: 'mbar' },
    h('div', { class: 'mnav' },
      h('button', { class: 'icon-btn', title: 'Mes anterior', onclick: () => { month = shiftMonth(month, -1); render(); } }, icon('chevron-left')),
      h('h2', {}, monthName(month)),
      h('button', { class: 'icon-btn', title: 'Mes siguiente', onclick: () => { month = shiftMonth(month, 1); render(); } }, icon('chevron-right')),
      month !== today().slice(0, 7) ? h('button', { class: 'btn outline small', onclick: () => { month = today().slice(0, 7); render(); } }, 'Hoy') : null),
    h('div', { class: 'mextra' }, extra));
}
function empty(ic, title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'e-ico' }, icon(ic)), h('b', {}, title), h('span', {}, text), action || null);
}

/* ---------- Resumen */
function renderDash() {
  const t = totals(inMonth(month));
  const prev = totals(inMonth(shiftMonth(month, -1)));
  const diff = (a, b) => (b ? Math.round(((a - b) / b) * 100) : null);
  const kpi = (label, val, ic, cls, sub) => h('div', { class: 'kpi ' + cls }, h('div', { class: 'k-ico' }, icon(ic)), h('div', {}, h('small', {}, label), h('b', {}, money(val)), sub ? h('span', { class: 'k-sub' }, sub) : null));
  const dExp = diff(t.exp, prev.exp);
  const saveRate = t.inc ? Math.round((t.net / t.inc) * 100) : null;
  const out = [monthBar(),
    h('div', { class: 'kpis' },
      kpi('Ingresos', t.inc, 'arrow-down-left', 'inc'),
      kpi('Gastos', t.exp, 'arrow-up-right', 'exp', dExp != null ? `${dExp > 0 ? '+' : ''}${dExp} % vs. mes anterior` : null),
      kpi('Ahorro', t.net, 'piggy-bank', t.net >= 0 ? 'net' : 'exp', saveRate != null ? `${saveRate} % de los ingresos` : null),
      kpi('Saldo total', totalBalance(), 'wallet', 'bal', `${data.accounts.length} cuenta${data.accounts.length === 1 ? '' : 's'}`))];
  if (!data.tx.length) {
    out.push(empty('wallet', 'Empieza a registrar tus movimientos', 'Añade tus ingresos y gastos para ver gráficos, presupuestos y la evolución de tu dinero.',
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => editTx() }, icon('plus'), 'Nuevo movimiento'), h('button', { class: 'btn outline', onclick: () => importCSV() }, icon('file-spreadsheet'), 'Importar CSV del banco'))));
    return out;
  }
  const byCat = [...spentByCat(month)].sort((a, b) => b[1] - a[1]);
  const c1 = h('canvas'); const c2 = h('canvas');
  out.push(h('div', { class: 'grid2' },
    h('section', { class: 'card' }, h('h3', {}, 'Gastos por categoría'), byCat.length ? h('div', { class: 'donut-wrap' }, h('div', { class: 'chart-box donut' }, c1),
      h('div', { class: 'legend' }, byCat.slice(0, 8).map(([id, v]) => { const c = catOf(id); return h('div', { class: 'lg-item', onclick: () => { filters = { ...filters, cat: id }; setView('tx'); } }, h('span', { class: 'dot', style: { background: c.color } }), h('span', {}, c.name), h('em', {}, money(v)), h('small', {}, Math.round(v / t.exp * 100) + ' %')); }))) : h('p', { class: 'muted' }, 'Sin gastos este mes.')),
    h('section', { class: 'card' }, h('h3', {}, 'Ingresos y gastos · últimos 12 meses'), h('div', { class: 'chart-box' }, c2))));
  const budgets = data.categories.filter((c) => c.type === 'expense' && c.budget);
  const spent = spentByCat(month);
  out.push(h('div', { class: 'grid2' },
    h('section', { class: 'card' }, h('h3', {}, 'Presupuestos', h('button', { class: 'link', onclick: () => setView('budgets') }, 'Ver todos')),
      budgets.length ? budgets.slice(0, 5).map((c) => budgetRow(c, spent.get(c.id) || 0)) : h('p', { class: 'muted' }, 'Aún no tienes presupuestos. Defínelos en «Presupuestos».')),
    h('section', { class: 'card' }, h('h3', {}, 'Últimos movimientos', h('button', { class: 'link', onclick: () => setView('tx') }, 'Ver todos')),
      [...data.tx].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map(txRow))));
  requestAnimationFrame(() => {
    const txt = cssVar('--text-2'); const grid = cssVar('--border');
    if (byCat.length) charts.push(new Chart(c1, { type: 'doughnut', data: { labels: byCat.map(([id]) => catOf(id).name), datasets: [{ data: byCat.map(([, v]) => v), backgroundColor: byCat.map(([id]) => catOf(id).color), borderWidth: 2, borderColor: cssVar('--surface') }] },
      options: { cutout: '68%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ` ${c.label}: ${money(c.raw)}` } } }, maintainAspectRatio: false } }));
    const keys = [...Array(12).keys()].map((i) => shiftMonth(month, i - 11));
    const tt = keys.map((k) => totals(inMonth(k)));
    charts.push(new Chart(c2, { type: 'bar', data: { labels: keys.map((k) => cap(new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString(locale(), { month: 'short' }))),
      datasets: [{ label: _t('Ingresos'), data: tt.map((x) => x.inc), backgroundColor: '#10b981', borderRadius: 6 }, { label: _t('Gastos'), data: tt.map((x) => x.exp), backgroundColor: '#f43f5e', borderRadius: 6 },
        { type: 'line', label: _t('Saldo total'), data: keys.map((k) => totalBalance(k + '-31')), borderColor: cssVar('--accent'), backgroundColor: 'transparent', tension: 0.35, yAxisID: 'y2', pointRadius: 2 }] },
    options: { maintainAspectRatio: false, plugins: { legend: { labels: { color: txt, boxWidth: 12 } }, tooltip: { callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } } },
      scales: { x: { ticks: { color: txt }, grid: { display: false } }, y: { ticks: { color: txt, callback: (v) => money(v).replace(/,00/, '') }, grid: { color: grid } }, y2: { position: 'right', ticks: { color: txt, callback: (v) => money(v).replace(/,00/, '') }, grid: { display: false } } } } }));
  });
  return out;
}
function budgetRow(c, spent) {
  const pct = c.budget ? spent / c.budget : 0;
  const cls = pct >= 1 ? 'over' : pct >= 0.8 ? 'warn' : 'ok';
  return h('div', { class: 'bud ' + cls },
    h('div', { class: 'bud-top' }, h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)), h('b', {}, c.name),
      h('span', { class: 'bud-num' }, _t('{0} de {1}', money(spent), money(c.budget)))),
    h('div', { class: 'bar' }, h('i', { style: { width: Math.min(100, pct * 100) + '%' } })),
    h('small', {}, pct >= 1 ? `Te has pasado ${money(spent - c.budget)}` : `Quedan ${money(c.budget - spent)}`));
}
function txRow(t) {
  const c = t.type === 'transfer' ? { name: _t('Transferencia'), icon: 'arrow-left-right', color: '#64748b' } : catOf(t.cat);
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '';
  return h('div', { class: 'tx-row', onclick: () => editTx(t), oncontextmenu: (e) => contextMenu(e, [
    { label: 'Editar', icon: 'pencil', onClick: () => editTx(t) },
    { label: 'Duplicar', icon: 'copy', onClick: () => { data.tx.push({ ...t, id: uid(), date: today(), rec: undefined }); changed(); toast('Movimiento duplicado con fecha de hoy', 'ok'); } },
    '-', { label: 'Eliminar', icon: 'trash-2', danger: true, onClick: () => { data.tx = data.tx.filter((x) => x !== t); changed(); } }]) },
    h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)),
    h('div', { class: 'tx-main' }, h('b', t.note ? { 'data-i18n-skip': '' } : {}, t.note || c.name), h('small', {}, [c.name, t.type === 'transfer' ? `${accOf(t.account).name} → ${accOf(t.toAccount).name}` : accOf(t.account).name, t.rec ? _t('↻ periódico') : null].filter(Boolean).join(' · '))),
    h('span', { class: 'tx-amt ' + t.type }, sign + money(t.amount)));
}

/* ---------- Movimientos */
function renderTx() {
  const search = h('input', { class: 'input', placeholder: 'Buscar concepto…', value: filters.q });
  search.addEventListener('input', debounce(() => { filters.q = search.value; render(); setTimeout(() => { const s = main.querySelector('.f-search'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }, 0); }, 250));
  search.classList.add('f-search');
  const sel = (key, opts) => { const s = h('select', { class: 'select' }, opts.map(([v, l]) => h('option', { value: v, selected: filters[key] === v }, l))); s.onchange = () => { filters[key] = s.value; render(); }; return s; };
  const all = filters.month === 'all';
  let list = all ? [...data.tx] : inMonth(month);
  if (filters.type !== 'all') list = list.filter((t) => t.type === filters.type);
  if (filters.cat !== 'all') list = list.filter((t) => t.cat === filters.cat);
  if (filters.acc !== 'all') list = list.filter((t) => t.account === filters.acc || t.toAccount === filters.acc);
  if (filters.q) { const q = filters.q.toLowerCase(); list = list.filter((t) => (t.note || '').toLowerCase().includes(q) || catOf(t.cat).name.toLowerCase().includes(q)); }
  list.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const tt = totals(list);
  const out = [monthBar([h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: all, onchange: (e) => { filters.month = e.target.checked ? 'all' : null; render(); } }), 'Todos los meses')]),
    h('div', { class: 'filters' }, search,
      sel('type', [['all', 'Todos los tipos'], ['expense', 'Gastos'], ['income', 'Ingresos'], ['transfer', 'Transferencias']]),
      sel('cat', [['all', 'Todas las categorías'], ...data.categories.map((c) => [c.id, c.name])]),
      sel('acc', [['all', 'Todas las cuentas'], ...data.accounts.map((a) => [a.id, a.name])]),
      (filters.q || filters.type !== 'all' || filters.cat !== 'all' || filters.acc !== 'all') ? h('button', { class: 'btn outline', onclick: () => { filters = { q: '', type: 'all', cat: 'all', acc: 'all', month: filters.month }; render(); } }, icon('x'), 'Quitar filtros') : null),
    h('div', { class: 'sumline' }, h('span', {}, `${list.length} movimiento${list.length === 1 ? '' : 's'}`), h('span', { class: 'inc' }, '+' + money(tt.inc)), h('span', { class: 'exp' }, '−' + money(tt.exp)), h('b', {}, 'Neto ' + money(tt.net)))];
  if (!list.length) { out.push(empty('list', 'No hay movimientos', data.tx.length ? 'Prueba con otro mes o quita los filtros.' : 'Pulsa «Nuevo movimiento» para añadir el primero.')); return out; }
  const card = h('section', { class: 'card tx-list' });
  let cur = null;
  for (const t of list) {
    if (t.date !== cur) {
      cur = t.date;
      const dayTot = totals(list.filter((x) => x.date === cur));
      card.append(h('div', { class: 'day-h' }, cap(parseISO(cur).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', ...(all ? { year: 'numeric' } : {}) })), h('span', {}, money(dayTot.net))));
    }
    card.append(txRow(t));
  }
  out.push(card);
  return out;
}

/* ---------- Presupuestos */
function renderBudgets() {
  const spent = spentByCat(month);
  const cats = data.categories.filter((c) => c.type === 'expense');
  const withB = cats.filter((c) => c.budget);
  const totalB = withB.reduce((n, c) => n + c.budget, 0); const totalS = withB.reduce((n, c) => n + (spent.get(c.id) || 0), 0);
  const out = [monthBar()];
  if (withB.length) out.push(h('section', { class: 'card bud-total' }, budgetRow({ name: 'Total presupuestado', icon: 'target', color: cssVar('--accent') || '#10b981', budget: totalB }, totalS)));
  out.push(h('section', { class: 'card' }, h('h3', {}, 'Presupuesto mensual por categoría'), h('p', { class: 'muted' }, 'Escribe cuánto quieres gastar como máximo al mes en cada categoría. Déjalo vacío para no fijar límite.'),
    h('div', { class: 'bud-grid' }, cats.map((c) => {
      const inp = h('input', { class: 'input', placeholder: 'Sin límite', value: c.budget ? _dec(c.budget) : '' });
      inp.addEventListener('change', () => { const v = parseAmount(inp.value); c.budget = inp.value.trim() && v > 0 ? v : null; changed(); });
      return h('div', { class: 'bud-cell' }, c.budget ? budgetRow(c, spent.get(c.id) || 0) : h('div', { class: 'bud-top' }, h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)), h('b', {}, c.name), h('span', { class: 'bud-num' }, `Gastado ${money(spent.get(c.id) || 0)}`)),
        h('div', { class: 'bud-in' }, h('span', {}, 'Límite'), inp, h('span', {}, data.currency)));
    }))));
  return out;
}

/* ---------- Cuentas */
function renderAccounts() {
  const c = h('canvas');
  const out = [h('div', { class: 'mbar' }, h('h2', {}, 'Cuentas'), h('button', { class: 'btn primary', onclick: () => editAccount() }, icon('plus'), 'Nueva cuenta')),
    h('div', { class: 'acc-grid' }, data.accounts.map((a) => cssProp(h('div', { class: 'acc-card', onclick: () => editAccount(a) },
      h('span', { class: 'c-ico big', style: { background: a.color } }, icon(a.icon || 'wallet')), h('small', {}, a.name), h('b', { class: balance(a.id) < 0 ? 'neg' : '' }, money(balance(a.id))),
      h('span', { class: 'acc-sub' }, `${data.tx.filter((t) => t.account === a.id || t.toAccount === a.id).length} movimientos`)), '--ac', a.color))),
    h('section', { class: 'card' }, h('h3', {}, 'Evolución del saldo · últimos 12 meses'), h('div', { class: 'chart-box' }, c))];
  requestAnimationFrame(() => {
    const keys = [...Array(12).keys()].map((i) => shiftMonth(today().slice(0, 7), i - 11)); const txt = cssVar('--text-2');
    charts.push(new Chart(c, { type: 'line', data: { labels: keys.map((k) => cap(new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString(locale(), { month: 'short', year: '2-digit' }))), datasets: data.accounts.map((a) => ({ label: a.name, data: keys.map((k) => balance(a.id, k + '-31')), borderColor: a.color, backgroundColor: a.color + '22', fill: true, tension: 0.35, pointRadius: 2 })) },
      options: { maintainAspectRatio: false, plugins: { legend: { labels: { color: txt, boxWidth: 12 } }, tooltip: { callbacks: { label: (x) => ` ${x.dataset.label}: ${money(x.raw)}` } } }, scales: { x: { ticks: { color: txt }, grid: { display: false } }, y: { ticks: { color: txt, callback: (v) => money(v).replace(/,00/, '') }, grid: { color: cssVar('--border') } } } } }));
  });
  return out;
}
async function editAccount(a) {
  const isNew = !a; a = a ? { ...a } : { id: uid(), name: '', color: COLORS[data.accounts.length % COLORS.length], icon: 'wallet', initial: 0 };
  const name = h('input', { class: 'input', value: a.name, placeholder: 'p. ej. Cuenta nómina' });
  const init = h('input', { class: 'input', value: _dec(a.initial || 0) });
  const r = await modal({ title: isNew ? 'Nueva cuenta' : 'Editar cuenta', icon: 'wallet', body: h('div', { class: 'col' },
    h('div', { class: 'field' }, h('label', {}, 'Nombre'), name), h('div', { class: 'field' }, h('label', {}, `Saldo inicial (${data.currency})`), init),
    h('div', { class: 'field' }, h('label', {}, 'Color'), colorRow(a.color, (c) => { a.color = c; })),
    h('div', { class: 'field' }, h('label', {}, 'Icono'), iconRow(['wallet', 'landmark', 'credit-card', 'coins', 'piggy-bank', 'briefcase', 'smartphone', 'trending-up'], a.icon, (i) => { a.icon = i; }))),
  actions: [...(isNew ? [] : [{ label: 'Eliminar', danger: true, value: 'del' }]), { label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (r === 'del') {
    if (data.accounts.length <= 1) return toast('Debe quedar al menos una cuenta', 'error');
    const used = data.tx.some((t) => t.account === a.id || t.toAccount === a.id);
    if (used && !(await confirmDialog('Eliminar cuenta', 'Esta cuenta tiene movimientos. Se eliminarán también. ¿Continuar?', 'Eliminar', true))) return;
    data.accounts = data.accounts.filter((x) => x.id !== a.id); data.tx = data.tx.filter((t) => t.account !== a.id && t.toAccount !== a.id); changed(); return;
  }
  if (r !== 'ok') return;
  a.name = name.value.trim() || 'Cuenta'; a.initial = parseAmount(init.value) || 0;
  if (isNew) data.accounts.push(a); else Object.assign(data.accounts.find((x) => x.id === a.id), a);
  changed();
}
function colorRow(cur, fn) {
  const row = h('div', { class: 'sw-row' });
  const paint = (c) => row.replaceChildren(...COLORS.map((col) => h('button', { type: 'button', class: 'sw' + (col === c ? ' on' : ''), style: { background: col }, onclick: () => { fn(col); paint(col); } })));
  paint(cur); return row;
}
function iconRow(list, cur, fn) {
  const row = h('div', { class: 'ic-row' });
  const paint = (c) => row.replaceChildren(...list.map((i) => h('button', { type: 'button', class: 'ic-btn' + (i === c ? ' on' : ''), title: i, onclick: () => { fn(i); paint(i); } }, icon(i))));
  paint(cur); return row;
}

/* ---------- Categorías */
function renderCats() {
  const group = (type, title) => h('section', { class: 'card' }, h('h3', {}, title, h('button', { class: 'btn outline small', onclick: () => editCat(null, type) }, icon('plus'), 'Añadir')),
    h('div', { class: 'cat-grid' }, data.categories.filter((c) => c.type === type).map((c) => {
      const n = data.tx.filter((t) => t.cat === c.id).length;
      return h('button', { class: 'cat-card', onclick: () => editCat(c) }, h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)), h('div', { class: 'cc-text' }, h('b', { title: c.name }, c.name), h('small', {}, n === 1 ? _t('1 movimiento') : _t('{0} movimientos', n))));
    })));
  return [h('div', { class: 'mbar' }, h('h2', {}, 'Categorías')), group('expense', 'Gastos'), group('income', 'Ingresos')];
}
async function editCat(c, type = 'expense') {
  const isNew = !c; c = c ? { ...c } : { id: uid(), name: '', type, icon: 'tag', color: COLORS[data.categories.length % COLORS.length], budget: null };
  const name = h('input', { class: 'input', value: c.name });
  const r = await modal({ title: isNew ? 'Nueva categoría' : 'Editar categoría', icon: 'shapes', body: h('div', { class: 'col' },
    h('div', { class: 'field' }, h('label', {}, 'Nombre'), name),
    h('div', { class: 'field' }, h('label', {}, 'Color'), colorRow(c.color, (x) => { c.color = x; })),
    h('div', { class: 'field' }, h('label', {}, 'Icono'), iconRow(CAT_ICONS, c.icon, (x) => { c.icon = x; }))),
  actions: [...(isNew ? [] : [{ label: 'Eliminar', danger: true, value: 'del' }]), { label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: 'ok' }] });
  if (r === 'del') {
    const n = data.tx.filter((t) => t.cat === c.id).length;
    if (n && !(await confirmDialog('Eliminar categoría', `Hay ${n} movimientos en esta categoría; quedarán como «Sin categoría».`, 'Eliminar', true))) return;
    data.categories = data.categories.filter((x) => x.id !== c.id); changed(); return;
  }
  if (r !== 'ok') return;
  c.name = name.value.trim() || 'Categoría';
  if (isNew) data.categories.push(c); else Object.assign(data.categories.find((x) => x.id === c.id), c);
  changed();
}

/* ---------- Periódicos */
const FREQ = { weekly: 'Cada semana', monthly: 'Cada mes', yearly: 'Cada año' };
function renderRecurring() {
  const out = [h('div', { class: 'mbar' }, h('h2', {}, 'Movimientos periódicos'), h('button', { class: 'btn primary', onclick: () => editTx(null, true) }, icon('plus'), 'Nuevo periódico'))];
  if (!data.recurring.length) { out.push(empty('repeat', 'Sin movimientos periódicos', 'Alquiler, nómina, suscripciones… Se apuntan solos cuando llega la fecha.')); return out; }
  const monthly = data.recurring.reduce((n, r) => n + (r.type === 'income' ? 1 : r.type === 'expense' ? -1 : 0) * r.amount * (r.freq === 'weekly' ? 52 / 12 : r.freq === 'yearly' ? 1 / 12 : 1), 0);
  out.push(h('p', { class: 'muted' }, _t('Impacto mensual aproximado: {0}', money(monthly))),
    h('section', { class: 'card tx-list' }, data.recurring.map((r) => {
      const c = r.type === 'transfer' ? { name: _t('Transferencia'), icon: 'arrow-left-right', color: '#64748b' } : catOf(r.cat);
      return h('div', { class: 'tx-row', onclick: () => editRecurring(r) },
        h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)),
        h('div', { class: 'tx-main' }, h('b', r.note ? { 'data-i18n-skip': '' } : {}, r.note || c.name), h('small', {}, _t('{0} · próximo: {1} · {2}', _t(FREQ[r.freq]), parseISO(r.next).toLocaleDateString(locale()), accOf(r.account).name))),
        h('span', { class: 'tx-amt ' + r.type }, (r.type === 'income' ? '+' : r.type === 'expense' ? '−' : '') + money(r.amount)));
    })));
  return out;
}
async function editRecurring(r) {
  const ok = await modal({ title: 'Movimiento periódico', icon: 'repeat', body: h('p', {}, `${r.note || catOf(r.cat).name}: ${money(r.amount)}, ${FREQ[r.freq].toLowerCase()}. Próxima fecha: ${parseISO(r.next).toLocaleDateString(locale())}.`),
    actions: [{ label: 'Dejar de repetir', danger: true, value: 'del' }, { label: 'Editar…', value: 'edit' }, { label: 'Cerrar', primary: true, value: null }] });
  if (ok === 'del') { data.recurring = data.recurring.filter((x) => x !== r); changed(); toast('Ya no se repetirá', 'ok'); }
  if (ok === 'edit') editTx({ ...r, date: r.next }, true, r);
}

/* ============================================================ Editor de movimientos */
async function editTx(t = null, forceRepeat = false, recRef = null) {
  const isNew = !t || recRef;
  const m = t ? { ...t } : { id: uid(), date: today() > month + '-31' || today() < month + '-01' ? month + '-01' : today(), type: 'expense', amount: 0, cat: null, account: data.accounts[0]?.id, note: '' };
  let repeat = recRef ? recRef.freq : forceRepeat ? 'monthly' : 'none';
  const amount = h('input', { class: 'input amount', placeholder: _dec('0.00'), inputmode: 'decimal', value: m.amount ? _dec(m.amount) : '' });
  const date = h('input', { class: 'input', type: 'date', value: m.date });
  const note = h('input', { class: 'input', placeholder: 'Concepto (opcional)', value: m.note || '' });
  const accSel = (val) => { const s = h('select', { class: 'select' }, data.accounts.map((a) => h('option', { value: a.id, selected: a.id === val }, a.name))); return s; };
  const acc = accSel(m.account); const toAcc = accSel(m.toAccount || data.accounts[1]?.id || data.accounts[0]?.id);
  const rep = h('select', { class: 'select' }, [['none', 'No se repite'], ['weekly', 'Cada semana'], ['monthly', 'Cada mes'], ['yearly', 'Cada año']].map(([v, l]) => h('option', { value: v, selected: v === repeat }, l)));
  const typeSeg = h('div', { class: 'seg wide' }); const catBox = h('div', { class: 'cat-pick' });
  const toField = h('div', { class: 'field' }, h('label', {}, 'Hacia la cuenta'), toAcc);
  const paint = () => {
    typeSeg.replaceChildren(...[['expense', 'Gasto', 'arrow-up-right'], ['income', 'Ingreso', 'arrow-down-left'], ['transfer', 'Transferencia', 'arrow-left-right']].map(([v, l, ic]) =>
      h('button', { type: 'button', class: (m.type === v ? 'on ' : '') + v, onclick: () => { m.type = v; if (catOf(m.cat).type !== v) m.cat = null; paint(); } }, icon(ic), l)));
    const cats = data.categories.filter((c) => c.type === m.type);
    catBox.style.display = m.type === 'transfer' ? 'none' : ''; toField.style.display = m.type === 'transfer' ? '' : 'none';
    if (!m.cat && cats[0] && m.type !== 'transfer') m.cat = cats[0].id;
    catBox.replaceChildren(...cats.map((c) => cssProp(h('button', { type: 'button', class: 'cp' + (m.cat === c.id ? ' on' : ''), onclick: () => { m.cat = c.id; paint(); } }, h('span', { class: 'c-ico', style: { background: c.color } }, icon(c.icon)), c.name), '--cc', c.color)));
  };
  paint();
  const r = await modal({ title: recRef ? 'Editar periódico' : t ? 'Editar movimiento' : 'Nuevo movimiento', icon: 'receipt', cls: 'tx-modal', body: h('div', { class: 'col' },
    typeSeg, h('div', { class: 'amount-row' }, amount, h('span', {}, data.currency)),
    catBox, h('div', { class: 'row2' }, h('div', { class: 'field' }, h('label', {}, 'Fecha'), date), h('div', { class: 'field' }, h('label', {}, m.type === 'transfer' ? 'Desde la cuenta' : 'Cuenta'), acc)),
    toField, h('div', { class: 'field' }, h('label', {}, 'Concepto'), note),
    !t || recRef ? h('div', { class: 'field' }, h('label', {}, 'Repetir'), rep) : null),
  actions: [...(t && !recRef ? [{ label: 'Eliminar', danger: true, value: 'del' }] : []), { label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, onClick: () => {
    const v = parseAmount(amount.value);
    if (!(v > 0)) { amount.classList.add('err'); amount.focus(); toast('Escribe un importe válido', 'error'); return false; }
    return 'ok';
  } }] });
  setTimeout(() => amount.focus(), 40);
  if (r === 'del') { data.tx = data.tx.filter((x) => x.id !== m.id); changed(); toast('Movimiento eliminado', 'ok'); return; }
  if (r !== 'ok') return;
  Object.assign(m, { amount: parseAmount(amount.value), date: date.value || today(), note: note.value.trim(), account: acc.value });
  if (m.type === 'transfer') { m.toAccount = toAcc.value; m.cat = null; if (m.toAccount === m.account) return toast('Elige dos cuentas distintas', 'error'); } else delete m.toAccount;
  repeat = rep.value;
  if (recRef) {
    if (repeat === 'none') data.recurring = data.recurring.filter((x) => x !== recRef);
    else Object.assign(recRef, { type: m.type, amount: m.amount, cat: m.cat, account: m.account, toAccount: m.toAccount, note: m.note, freq: repeat, next: m.date });
    const n = runRecurring(); changed(); if (n) toast(`${n} movimiento(s) periódicos añadidos`, 'ok'); return;
  }
  if (t) Object.assign(data.tx.find((x) => x.id === m.id), m);
  else if (repeat !== 'none') {
    data.recurring.push({ id: uid(), type: m.type, amount: m.amount, cat: m.cat, account: m.account, toAccount: m.toAccount, note: m.note, freq: repeat, next: m.date });
    runRecurring();
  } else data.tx.push(m);
  if (ym(m.date) !== month && view !== 'recurring') month = ym(m.date);
  changed();
  toast(t ? 'Movimiento actualizado' : 'Movimiento añadido', 'ok', 'check');
}

/* ============================================================ Importar / exportar */
// Español: «;» y coma decimal (como el Excel en español). Inglés: «,» y punto decimal.
function csvEscape(v) { const s = String(v ?? ''); return /[;,"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function toCSV() {
  const rows = [['Fecha', 'Tipo', 'Importe', 'Categoría', 'Cuenta', 'Cuenta destino', 'Concepto'].map((x) => _t(x))];
  for (const t of [...data.tx].sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([t.date, _t({ income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia' }[t.type]), _dec((t.type === 'expense' ? -t.amount : t.amount).toFixed(2)), t.type === 'transfer' ? '' : catOf(t.cat).name, accOf(t.account).name, t.toAccount ? accOf(t.toAccount).name : '', t.note || '']);
  }
  return '﻿' + rows.map((r) => r.map(csvEscape).join(isEN() ? ',' : ';')).join('\r\n');
}
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0];
  const delim = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
function parseDate(s) {
  s = s.trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    // Día/mes/año; si el segundo número no puede ser un mes (p. ej. 12/31/2026), es mes/día/año.
    const [d, mo] = +m[2] > 12 && +m[1] <= 12 ? [m[2], m[1]] : [m[1], m[2]];
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  return null;
}
async function importCSV(f) {
  f ||= await astro.file.open({ filters: [{ name: 'CSV', extensions: ['csv', 'txt'] }] });
  if (!f) return;
  const rows = parseCSV(typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data));
  if (rows.length < 2) return toast('El CSV está vacío', 'error');
  const head = rows[0].map((x) => x.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  const used = new Set();
  const find = (...names) => { for (const n of names) { const i = head.findIndex((x, k) => !used.has(k) && x.includes(n)); if (i >= 0) { used.add(i); return i; } } return -1; };
  const iDate = find('fecha operacion', 'fecha', 'date', 'f. valor', 'f.valor'); const iAmt = find('importe', 'amount', 'cantidad', 'monto', 'valor'); const iNote = find('concepto', 'descripcion', 'description', 'note', 'detalle', 'memo');
  const iCat = find('categoria', 'category'); const iType = find('tipo', 'type'); const iTo = find('cuenta destino', 'destino', 'to account', 'destination'); const iAcc = find('cuenta', 'account');
  if (iDate < 0 || iAmt < 0) return toast('No encuentro las columnas de fecha e importe en el CSV', 'error');
  let n = 0; let skipped = 0;
  for (const r of rows.slice(1)) {
    const date = parseDate(r[iDate] || ''); let amt = parseAmount(r[iAmt] || '');
    if (!date || !Number.isFinite(amt) || !amt) { skipped++; continue; }
    const typeTxt = (iType >= 0 ? r[iType] : '').toLowerCase();
    let type = typeTxt.startsWith('transf') ? 'transfer' : typeTxt.startsWith('ingre') || typeTxt.startsWith('income') ? 'income' : typeTxt.startsWith('gast') || typeTxt.startsWith('expense') ? 'expense' : amt < 0 ? 'expense' : 'income';
    amt = Math.abs(amt);
    const accByName = (n) => data.accounts.find((a) => a.name.toLowerCase() === String(n || '').trim().toLowerCase());
    if (type === 'transfer') {
      const from = accByName(iAcc >= 0 && r[iAcc]); const to = accByName(iTo >= 0 && r[iTo]);
      if (from && to && from !== to) { data.tx.push({ id: uid(), date, type, amount: amt, account: from.id, toAccount: to.id, note: iNote >= 0 ? (r[iNote] || '').trim() : '' }); n++; continue; }
      type = parseAmount(r[iAmt]) < 0 ? 'expense' : 'income';
    }
    const catName = iCat >= 0 ? (r[iCat] || '').trim() : '';
    let cat = data.categories.find((c) => c.type === type && c.name.toLowerCase() === catName.toLowerCase());
    if (!cat && catName) { cat = { id: uid(), name: catName, type, icon: 'tag', color: COLORS[data.categories.length % COLORS.length], budget: null }; data.categories.push(cat); }
    cat ||= data.categories.find((c) => c.type === type && /^(otros|other)/i.test(c.name)) || data.categories.find((c) => c.type === type);
    const accName = iAcc >= 0 ? (r[iAcc] || '').trim() : '';
    const acc = data.accounts.find((a) => a.name.toLowerCase() === accName.toLowerCase()) || data.accounts[0];
    data.tx.push({ id: uid(), date, type, amount: amt, cat: cat?.id, account: acc.id, note: iNote >= 0 ? (r[iNote] || '').trim() : '' });
    n++;
  }
  changed();
  toast(`${n} movimientos importados${skipped ? ` (${skipped} filas ignoradas)` : ''}`, n ? 'ok' : 'error', 'file-spreadsheet');
}
async function exportXLSX() {
  const wb = new ExcelJS.Workbook(); wb.creator = 'AstroFinance';
  const ws = wb.addWorksheet('Movimientos');
  ws.columns = [{ header: 'Fecha', key: 'd', width: 12 }, { header: 'Tipo', key: 't', width: 14 }, { header: 'Importe', key: 'a', width: 14, style: { numFmt: '#,##0.00 [$€-es-ES];[Red]-#,##0.00 [$€-es-ES]' } }, { header: 'Categoría', key: 'c', width: 18 }, { header: 'Cuenta', key: 'ac', width: 16 }, { header: 'Concepto', key: 'n', width: 36 }];
  for (const t of [...data.tx].sort((a, b) => a.date.localeCompare(b.date))) ws.addRow({ d: parseISO(t.date), t: { income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia' }[t.type], a: t.type === 'expense' ? -t.amount : t.amount, c: t.type === 'transfer' ? '' : catOf(t.cat).name, ac: accOf(t.account).name, n: t.note || '' });
  ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } };
  ws.getColumn('d').numFmt = 'dd/mm/yyyy'; ws.autoFilter = 'A1:F1'; ws.views = [{ state: 'frozen', ySplit: 1 }];
  const ws2 = wb.addWorksheet('Resumen mensual');
  ws2.columns = [{ header: 'Mes', key: 'm', width: 20 }, { header: 'Ingresos', key: 'i', width: 14 }, { header: 'Gastos', key: 'e', width: 14 }, { header: 'Ahorro', key: 'n', width: 14 }];
  const months = [...new Set(data.tx.map((t) => ym(t.date)))].sort();
  months.forEach((k, i) => { const tt = totals(inMonth(k)); ws2.addRow({ m: monthName(k), i: tt.inc, e: tt.exp }); ws2.getCell(`D${i + 2}`).value = { formula: `B${i + 2}-C${i + 2}` }; });
  ['B', 'C', 'D'].forEach((c) => { ws2.getColumn(c).numFmt = '#,##0.00 €'; });
  ws2.getRow(1).font = { bold: true };
  const buf = await wb.xlsx.writeBuffer();
  const r = await astro.file.save({ defaultName: 'Mis finanzas.xlsx', filters: [{ name: 'Excel', extensions: ['xlsx'] }], data: new Uint8Array(buf), recent: false });
  if (r) toast('Exportado a Excel', 'ok', 'file-spreadsheet');
}
async function exportCSV() {
  const r = await astro.file.save({ defaultName: 'Movimientos.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], data: toCSV(), recent: false });
  if (r) toast('CSV exportado', 'ok');
}
async function backup() {
  const r = await astro.file.save({ defaultName: _t('Copia de finanzas {0}', today()) + '.afin', filters: [{ name: 'Copia de AstroFinance', extensions: ['afin'] }], data: JSON.stringify({ app: 'AstroFinance', ...data }) });
  if (r) toast('Copia de seguridad guardada', 'ok', 'save');
}
async function restore(f) {
  f ||= await astro.file.open({ filters: [{ name: 'Copia de AstroFinance', extensions: ['afin'] }] });
  if (!f) return;
  try {
    const d = JSON.parse(typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data));
    if (!Array.isArray(d.tx) || !Array.isArray(d.accounts) || !Array.isArray(d.categories)) throw new Error('No es una copia de AstroFinance');
    if (data.tx.length && !(await confirmDialog('Restaurar copia', 'Se reemplazarán todos tus datos actuales por los de la copia. ¿Continuar?', 'Restaurar', true))) return;
    data = { ...translateDeep(defaultData()), ...d, recurring: d.recurring || [] }; delete data.app; setCurrency(data.currency || 'EUR');
    changed(); toast('Copia restaurada', 'ok');
  } catch (e) { toast('No se pudo abrir: ' + e.message, 'error'); }
}
async function settings() {
  const cur = h('select', { class: 'select' }, [['EUR', 'Euro (€)'], ['USD', 'Dólar estadounidense ($)'], ['MXN', 'Peso mexicano'], ['ARS', 'Peso argentino'], ['COP', 'Peso colombiano'], ['CLP', 'Peso chileno'], ['PEN', 'Sol peruano'], ['GBP', 'Libra (£)']].map(([v, l]) => h('option', { value: v, selected: data.currency === v }, l)));
  const r = await modal({ title: 'Ajustes', icon: 'settings', body: h('div', { class: 'col' }, h('div', { class: 'field' }, h('label', {}, 'Moneda'), cur),
    h('button', { class: 'btn outline danger', onclick: async (e) => { e.currentTarget.closest('.modal').querySelector('.modal-foot .btn.outline').click(); if (await confirmDialog('Borrar todos los datos', 'Se eliminarán todos los movimientos, cuentas y presupuestos. Esta acción no se puede deshacer.', 'Borrar todo', true)) { data = translateDeep(defaultData()); changed(); } } }, icon('trash-2'), 'Borrar todos los datos…')),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Guardar', primary: true, value: true }] });
  if (r) { setCurrency(cur.value); changed(); }
}
function importMenu(anchor) {
  menuPopover(anchor, [
    { label: 'CSV del banco u hoja de cálculo…', icon: 'file-spreadsheet', onClick: () => importCSV() },
    { label: 'Restaurar copia (.afin)…', icon: 'archive-restore', onClick: () => restore() },
  ], { align: 'end' });
}
function exportMenu(anchor) {
  menuPopover(anchor, [
    { label: 'Excel (.xlsx)', icon: 'file-spreadsheet', onClick: () => exportXLSX() },
    { label: 'CSV', icon: 'file-text', onClick: () => exportCSV() },
    { label: 'Copia de seguridad (.afin)', icon: 'save', onClick: () => backup() },
    '-', { label: 'Ajustes…', icon: 'settings', onClick: () => settings() },
  ], { align: 'end' });
}
function openPalette() {
  commandPalette([
    { label: 'Nuevo movimiento', icon: 'plus', run: () => editTx() },
    { label: 'Nuevo gasto periódico', icon: 'repeat', run: () => editTx(null, true) },
    ...VIEWS.map(([id, ic, l]) => ({ label: 'Ir a ' + l, icon: ic, run: () => setView(id) })),
    { label: 'Importar CSV…', icon: 'file-spreadsheet', run: () => importCSV() },
    { label: 'Exportar a Excel', icon: 'file-spreadsheet', run: () => exportXLSX() },
    { label: 'Copia de seguridad', icon: 'save', run: () => backup() },
    { label: 'Ajustes', icon: 'settings', run: () => settings() },
    { label: 'Cambiar tema', icon: 'sun-moon', run: async () => { await cycleTheme(); render(); } },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (document.querySelector('.modal-backdrop')) return;
  if (mod && k === 'n') { e.preventDefault(); editTx(); }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); }
  if (mod && k === 's') { e.preventDefault(); backup(); }
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || mod) return;
  if (e.key === 'ArrowLeft' && ['dash', 'tx', 'budgets'].includes(view)) { month = shiftMonth(month, -1); render(); }
  if (e.key === 'ArrowRight' && ['dash', 'tx', 'budgets'].includes(view)) { month = shiftMonth(month, 1); render(); }
  const i = '123456'.indexOf(e.key); if (i >= 0) setView(VIEWS[i][0]);
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault();
  const file = { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
  if (extOf(f.name) === 'afin') restore(file); else if (['csv', 'txt'].includes(extOf(f.name))) importCSV(file);
});
async function openPath(p) {
  try { const f = await astro.file.read(p); if (extOf(f.name) === 'afin') restore(f); else importCSV(f); } catch (e) { toast(e.message, 'error'); }
}

/* ============================================================ Arranque */
data = (await astro.store.get('finance-data')) || ((await astro.store.get('demo-content')) ? translateDeep(demoData()) : translateDeep(defaultData()));
setCurrency(data.currency || 'EUR');
const added = runRecurring();
if (added) { persist(); setTimeout(() => toast(`Se han apuntado ${added} movimiento(s) periódicos`, 'info', 'repeat'), 600); }
render();
astro.onOpenFile((p) => openPath(p));
const pendingPath = await astro.pendingFile();
if (pendingPath) openPath(pendingPath);
void popover; void closePopover; void PALETTE;
globalThis.__astroTest = { data: () => data, totals, inMonth, balance, parseAmount, parseCSV, importCSV, toCSV, setView, month: () => month, runRecurring, render };
