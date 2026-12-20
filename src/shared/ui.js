// Kit de interfaz compartido por todas las apps de AstroOffice.
import { icons, createElement } from 'lucide';
import { APPS, appIconSVG, suiteIconSVG, iconDataURL, SUITE } from './brand.js';
import { astro } from './bridge.js';
import { t, tc, tr, startDOMTranslation, getLang, isEN, locale, dec, translateDeep, translateHTML } from './i18n.js';

export { t, tc, tr, getLang, isEN, locale, dec, translateDeep, translateHTML };
startDOMTranslation();

/* ------------------------------------------------------------------ DOM */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  // En <textarea> y <select> el atributo «value» no hace nada: hay que darles el valor como propiedad
  // (y en el <select>, después de añadir sus opciones). Sin esto, un <textarea> con texto salía vacío.
  if ((tag === 'textarea' || tag === 'select') && props?.value != null && props.value !== false) el.value = props.value;
  return el;
}

const pascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
export function icon(name, size) {
  const node = icons[pascal(name)] || icons.Circle;
  const el = createElement(node);
  el.classList.add('lucide');
  if (size) { el.style.width = size + 'px'; el.style.height = size + 'px'; }
  return el;
}

export const appIconURL = (id) => iconDataURL(id === 'suite' ? suiteIconSVG() : appIconSVG(id));

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export const isMac = () => document.documentElement.classList.contains('platform-darwin');
export const modKey = () => (isMac() ? '⌘' : 'Ctrl');

/* ------------------------------------------------------------------ Tema */
export async function initTheme(appId, fallback = 'system') {
  const app = APPS[appId];
  const root = document.documentElement;
  root.style.setProperty('--accent', app.colors[0]);
  root.style.setProperty('--accent-2', app.colors[1]);
  root.classList.add('platform-' + (astro.platform || 'web'));
  const saved = (await astro.store.get('theme')) || fallback;
  applyTheme(saved);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', async () => {
    if (((await astro.store.get('theme')) || 'system') === 'system') applyTheme('system');
  });
}
export function applyTheme(mode) {
  const dark = mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeMode = mode;
}
export async function cycleTheme() {
  const order = ['system', 'light', 'dark'];
  const cur = (await astro.store.get('theme')) || 'system';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  await astro.store.set('theme', next);
  applyTheme(next);
  toast({ system: 'Tema: automático (sistema)', light: 'Tema: claro', dark: 'Tema: oscuro' }[next], 'info', 'palette');
  return next;
}

/* ------------------------------------------------------------- Title bar */
export function Titlebar({ appId, docName = t('Sin título'), onRename, quick = [], right = [], onIcon }) {
  const app = APPS[appId];
  const input = h('input', { value: docName, spellcheck: false, title: 'Cambiar nombre del documento' });
  input.addEventListener('change', () => onRename && onRename(input.value.trim() || t('Sin título')));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  const maxBtn = h('button', { title: 'Maximizar', onclick: () => astro.win.toggleMaximize() }, icon('square'));
  const el = h('header', { class: 'titlebar' },
    // Con onIcon, el icono de la app abre el menú Archivo (como el botón «Archivo» de la cinta)
    onIcon ? h('button', { class: 'app-badge as-btn', title: 'Menú Archivo: nuevo, abrir, guardar, opciones…', onclick: onIcon }, h('img', { src: appIconURL(appId), alt: '' }))
      : h('div', { class: 'app-badge' }, h('img', { src: appIconURL(appId), alt: '' })),
    h('span', { class: 'tb-name' }, app.name),
    quick.length ? h('div', { class: 'tb-sep' }) : null,
    h('div', { class: 'tb-quick no-drag' }, quick.map((q) => iconButton(q))),
    h('div', { class: 'doc-title no-drag' }, h('span', { class: 'dirty-dot', title: 'Cambios sin guardar' }), input),
    h('div', { class: 'tb-tabs no-drag' }),
    h('div', { class: 'tb-right' },
      ...right.map((q) => iconButton(q)),
      h('div', { class: 'win-ctrls' },
        h('button', { title: 'Minimizar', onclick: () => astro.win.minimize() }, icon('minus')),
        maxBtn,
        h('button', { class: 'close', title: 'Cerrar', onclick: () => astro.win.close() }, icon('x')))));
  astro.win.onState?.((s) => {
    maxBtn.replaceChildren(icon(s.maximized ? 'copy' : 'square'));
    maxBtn.title = s.maximized ? 'Restaurar' : 'Maximizar';
  });
  return {
    el,
    setName(n) { input.value = n; },
    setDirty(d) { el.classList.toggle('dirty', !!d); },
    // Pestañas de documentos en el centro de la barra de título (sustituyen al nombre mientras haya 2 o más)
    setTabs(nodes) { const box = el.querySelector('.tb-tabs'); box.replaceChildren(...(nodes || [])); el.classList.toggle('has-tabs', !!nodes?.length); },
  };
}

/* ------------------------------------------- Cambios sin guardar al cerrar
   Devuelve 'save', 'discard' o 'cancel'.                                    */
export async function askSaveChanges(name) {
  const r = await modal({ title: 'Cambios sin guardar', icon: 'triangle-alert',
    body: h('p', { style: { margin: 0 } }, t('¿Quieres guardar los cambios de «{0}» antes de cerrarlo?', name)),
    actions: [{ label: 'Cancelar', value: 'cancel' }, { label: 'No guardar', value: 'discard' }, { label: 'Guardar', primary: true, value: 'save' }] });
  return r || 'cancel';
}

/* ------------------------------------------------- Copia de recuperación
   Barra discreta (no bloquea) para ofrecer la versión sin guardar tras un
   cierre inesperado. Solo se ofrece una vez; después sigue en «Recientes».  */
export function recoveryBar({ name, time, onRestore, onDiscard }) {
  const bar = h('div', { class: 'recovery-bar' },
    icon('life-buoy'),
    h('span', { class: 'rb-text' }, t('La app se cerró con cambios sin guardar en «{0}» ({1}).', name, new Date(time).toLocaleString(locale()))),
    h('button', { class: 'btn primary', onclick: () => { bar.remove(); onRestore(); } }, 'Recuperar'),
    h('button', { class: 'btn outline', onclick: () => { bar.remove(); onDiscard(); } }, 'Descartar'),
    h('button', { class: 'icon-btn', title: 'Ahora no (seguirá en Archivo → Recientes)', onclick: () => bar.remove() }, icon('x')));
  return bar;
}

/* ----------------------------------------------- Opciones de cada app
   Se guardan en la propia app (astro.store, clave «prefs").                */
export async function getPrefs(defaults = {}) { return { startup: 'start', ribbon: 'full', ...defaults, ...((await astro.store.get('prefs')) || {}) }; }
export async function setPref(k, v) { const p = (await astro.store.get('prefs')) || {}; p[k] = v; await astro.store.set('prefs', p); }
const segCtl = (options, value, onPick) => {
  const box = h('div', { class: 'set-seg' });
  for (const [v, label] of options) {
    box.append(h('button', { class: v === value ? 'on' : '', onclick: (e) => { box.querySelectorAll('button').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on'); onPick(v); } }, label));
  }
  return box;
};
export const settingRow = (label, desc, ctl) => h('div', { class: 'set-row' }, h('div', { class: 'set-txt' }, h('b', {}, label), desc ? h('small', {}, desc) : null), ctl);
export const settingSwitch = (checked, onChange) => {
  const cb = h('input', { type: 'checkbox', class: 'set-switch' }); cb.checked = !!checked;
  cb.addEventListener('change', () => onChange(cb.checked));
  return cb;
};
export const settingSeg = segCtl;
// sections: [{ title, rows: [settingRow(...)] }] con las opciones propias de la app
export async function settingsDialog({ appId, ribbon, startup = true, sections = [] }) {
  const p = await getPrefs();
  const theme = (await astro.store.get('theme')) || 'system';
  const langNames = { auto: 'Automático', es: 'Español', en: 'English' };
  const general = [
    settingRow('Tema', 'Claro, oscuro o el mismo que tu sistema.', segCtl([['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Oscuro']], theme, async (v) => { await astro.store.set('theme', v); applyTheme(v); })),
    settingRow('Idioma', 'Común a todas las apps de AstroOffice.', h('button', { class: 'btn outline', onclick: () => languageDialog() }, icon('languages'), h('span', { 'data-i18n-skip': '' }, t(langNames[astro.lang?.pref || 'auto'])))),
  ];
  if (startup) general.push(settingRow('Al abrir la app', 'Mostrar las plantillas o empezar directamente con un documento en blanco.', segCtl([['start', 'Plantillas'], ['blank', 'Documento en blanco']], p.startup, (v) => setPref('startup', v))));
  if (ribbon) general.push(settingRow('Cinta de opciones', 'Contraída deja más espacio: al hacer clic en una pestaña se despliega.', segCtl([['full', 'Visible'], ['collapsed', 'Contraída']], p.ribbon, (v) => { setPref('ribbon', v); ribbon.el.classList.toggle('collapsed', v === 'collapsed'); })));
  const block = (title, rows) => h('div', { class: 'set-block' }, h('div', { class: 'set-h' }, title), ...rows);
  const body = h('div', { class: 'set-list' },
    block('General', general),
    ...sections.map((sec) => block(sec.title, sec.rows)),
    block('Copias de seguridad', [h('p', { class: 'set-note' }, t('{0} guarda cada pocos segundos una copia de los cambios sin guardar. Si la app se cierra de forma inesperada, te la ofrecerá al volver a abrirla; también la encontrarás en Archivo → Recientes.', APPS[appId].name))]));
  await modal({ title: 'Opciones', icon: 'settings', body, cls: 'settings-modal', actions: [{ label: 'Cerrar', primary: true, value: true }] });
}

export function iconButton({ icon: ic, title, onClick, id, cls = '' }) {
  const b = h('button', { class: 'icon-btn ' + cls, title, onclick: onClick }, icon(ic));
  if (id) b.id = id;
  return b;
}

/* ---------------------------------------------------------------- Ribbon
   tabs: [{ id, label, groups: [{ label, items: [item] }] }]
   item: { type: 'btn'|'lg'|'select'|'color'|'row'|'col'|'el', ... }        */
export function Ribbon({ tabs, onFile, extraRight }) {
  const tabBar = h('div', { class: 'ribbon-tabs' });
  const panel = h('div', { class: 'ribbon-panel' });
  const el = h('div', { class: 'ribbon' }, tabBar, panel);
  const updaters = [];
  let active = tabs[0].id;

  if (onFile) tabBar.append(h('button', { class: 'ribbon-tab file', onclick: onFile }, 'Archivo'));
  const tabBtns = tabs.map((t) => {
    const b = h('button', { class: 'ribbon-tab', onclick: () => api.setActive(t.id) }, t.label);
    b.addEventListener('dblclick', () => el.classList.toggle('collapsed'));
    tabBar.append(b);
    return [t.id, b];
  });
  tabBar.append(h('div', { class: 'spacer' }));
  if (extraRight) tabBar.append(...extraRight);
  tabBar.append(h('button', { class: 'icon-btn', title: 'Contraer/expandir la cinta', onclick: () => el.classList.toggle('collapsed') }, icon('chevrons-up-down')));

  function renderItem(it) {
    switch (it.type) {
      case 'row': return h('div', { class: 'r-row' }, it.items.map(renderItem));
      case 'col': return h('div', { class: 'r-col' }, it.items.map(renderItem));
      case 'el': return typeof it.el === 'function' ? it.el() : it.el;
      case 'select': {
        const s = h('select', { class: 'r-select', title: it.title, style: { width: (it.width || 120) + 'px' } },
          it.options.map((o) => {
            const [v, l] = Array.isArray(o) ? o : [o, o];
            const opt = h('option', { value: v }, l);
            if (it.fontPreview) opt.style.fontFamily = v;
            return opt;
          }));
        s.addEventListener('mousedown', () => it.onOpen && it.onOpen());
        s.addEventListener('change', () => it.onChange(s.value));
        if (it.value) updaters.push(() => {
          const v = it.value();
          if (v == null || document.activeElement === s) return;
          if (v !== '' && ![...s.options].some((o) => o.value === v)) s.append(h('option', { value: v }, v));
          s.value = v;
        });
        return s;
      }
      case 'color': {
        const bar = h('span', { class: 'swatch-bar', style: { background: it.initial || '#000' } });
        const b = h('button', { class: 'r-btn icon-only color-btn', title: it.title }, icon(it.icon), bar);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => colorPopover(b, { allowNone: it.allowNone, onPick: (c) => { if (c) bar.style.background = c; it.onPick(c); } }));
        return b;
      }
      case 'lg': {
        const b = h('button', { class: 'r-btn lg', title: it.title || it.label },
          h('span', { class: 'big-ico' }, icon(it.icon)), h('span', {}, it.label));
        b.addEventListener('mousedown', (e) => it.keepFocus !== false && e.preventDefault());
        b.addEventListener('click', (e) => it.onClick(e, b));
        if (it.active) updaters.push(() => b.classList.toggle('on', !!it.active()));
        return b;
      }
      default: {
        const b = h('button', { class: 'r-btn' + (it.label ? '' : ' icon-only'), title: it.title || it.label },
          it.icon ? icon(it.icon) : null, it.label ? h('span', {}, it.label) : null, it.menu ? icon('chevron-down') : null);
        if (it.menu) b.lastChild.classList.add('caret');
        b.addEventListener('mousedown', (e) => it.keepFocus !== false && e.preventDefault());
        b.addEventListener('click', (e) => (it.menu ? menuPopover(b, typeof it.menu === 'function' ? it.menu() : it.menu) : it.onClick(e, b)));
        if (it.active) updaters.push(() => b.classList.toggle('on', !!it.active()));
        if (it.disabled) updaters.push(() => (b.disabled = !!it.disabled()));
        return b;
      }
    }
  }

  const api = {
    el,
    setActive(id) {
      active = id;
      el.classList.remove('collapsed');
      for (const [tid, b] of tabBtns) b.classList.toggle('active', tid === id);
      updaters.length = 0;
      const tab = tabs.find((t) => t.id === id);
      panel.replaceChildren(...tab.groups.map((g) =>
        h('div', { class: 'r-group' }, h('div', { class: 'r-items' }, g.items.map(renderItem)), h('div', { class: 'r-label' }, g.label))));
      api.update();
    },
    get active() { return active; },
    update() { for (const u of updaters) u(); },
  };
  api.setActive(active);
  return api;
}

/* -------------------------------------------------------------- Popovers */
let openPop = null;
export function closePopover() { if (openPop) { openPop.remove(); openPop = null; } }
export function popover(anchor, content, { align = 'start', cls = '' } = {}) {
  closePopover();
  const pop = h('div', { class: 'popover ' + cls }, content);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  let left = align === 'end' ? r.right - pr.width : r.left;
  let top = r.bottom + 6;
  if (left + pr.width > innerWidth - 8) left = innerWidth - pr.width - 8;
  if (top + pr.height > innerHeight - 8) top = Math.max(8, r.top - pr.height - 6);
  pop.style.left = Math.max(8, left) + 'px';
  pop.style.top = top + 'px';
  openPop = pop;
  setTimeout(() => {
    const off = (e) => {
      if (!pop.contains(e.target) && !anchor.contains(e.target)) { closePopover(); document.removeEventListener('mousedown', off, true); }
    };
    document.addEventListener('mousedown', off, true);
  });
  return pop;
}
export function popoverAt(x, y, content, cls = '') {
  const fake = { getBoundingClientRect: () => ({ left: x, right: x, top: y, bottom: y }), contains: () => false };
  return popover(fake, content, { cls });
}

export function menuPopover(anchor, items, opts) {
  const m = h('div', { class: 'menu' }, items.map((it) => it === '-' ? h('div', { class: 'menu-sep' }) :
    h('div', { class: 'menu-item' + (it.danger ? ' danger' : ''), onmousedown: (e) => e.preventDefault(), onclick: () => { closePopover(); it.onClick(); } },
      it.icon ? icon(it.icon) : null, h('span', { style: it.style || {} }, it.label), it.kbd ? h('span', { class: 'kbd' }, it.kbd) : null)));
  return popover(anchor, m, opts);
}
export function contextMenu(e, items) {
  e.preventDefault();
  const fake = { getBoundingClientRect: () => ({ left: e.clientX, right: e.clientX, top: e.clientY, bottom: e.clientY }), contains: () => false };
  return menuPopover(fake, items);
}

export const PALETTE = [
  '#000000', '#3f3f46', '#71717a', '#a1a1aa', '#d4d4d8', '#ffffff', '#7f1d1d', '#9a3412', '#854d0e', '#14532d',
  '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9',
  '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e', '#1e3a8a', '#312e81', '#4c1d95',
  '#fee2e2', '#ffedd5', '#fef9c3', '#dcfce7', '#cffafe', '#dbeafe', '#e0e7ff', '#ede9fe', '#fae8ff', '#fce7f3',
];
export function colorPopover(anchor, { onPick, allowNone }) {
  const custom = h('input', { type: 'color', value: '#6d5bff', style: { width: '36px', height: '28px', border: 0, background: 'none', padding: 0 } });
  custom.addEventListener('change', () => { closePopover(); onPick(custom.value); });
  const content = h('div', {},
    h('div', { class: 'pop-title' }, 'Colores'),
    h('div', { class: 'swatches' },
      PALETTE.map((c) => h('div', { class: 'swatch', title: c, style: { background: c }, onmousedown: (e) => e.preventDefault(), onclick: () => { closePopover(); onPick(c); } }))),
    h('div', { class: 'pop-row' },
      allowNone ? h('button', { class: 'btn outline', onmousedown: (e) => e.preventDefault(), onclick: () => { closePopover(); onPick(null); } }, h('span', { class: 'swatch none', style: { width: '14px', height: '14px' } }), 'Sin color') : null,
      h('label', { class: 'btn outline' }, 'Personalizado…', custom)));
  return popover(anchor, content);
}

/* ----------------------------------------------------------------- Modal */
export function modal({ title, icon: ic, body, actions = [{ label: 'Aceptar', primary: true, value: true }], wide = false, onClose, cls = '' }) {
  return new Promise((resolve) => {
    const close = (v) => { bd.remove(); document.removeEventListener('keydown', key); onClose && onClose(v); resolve(v); };
    const key = (e) => {
      if (e.key === 'Escape') close(undefined);
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { const p = actions.find((a) => a.primary); if (p) { e.preventDefault(); run(p); } }
    };
    const run = async (a) => { if (a.onClick) { const r = await a.onClick(); if (r === false) return; close(r ?? a.value); } else close(a.value); };
    const m = h('div', { class: 'modal ' + (wide ? 'wide ' : '') + cls },
      title ? h('div', { class: 'modal-head' }, ic ? h('span', { class: 'big-ico', style: { color: 'var(--accent)' } }, icon(ic)) : null, h('h3', {}, title),
        h('button', { class: 'icon-btn', onclick: () => close(undefined) }, icon('x'))) : null,
      h('div', { class: 'modal-body' }, body),
      actions.length ? h('div', { class: 'modal-foot' }, actions.map((a) =>
        h('button', { class: 'btn ' + (a.primary ? 'primary' : a.danger ? 'danger' : 'outline'), onclick: () => run(a) }, a.label))) : null);
    const bd = h('div', { class: 'modal-backdrop', onmousedown: (e) => { if (e.target === bd) close(undefined); } }, m);
    document.body.append(bd);
    document.addEventListener('keydown', key);
    setTimeout(() => m.querySelector('input,textarea,select')?.focus(), 30);
  });
}
export async function askText(title, label, value = '', ic = 'pencil') {
  const inp = h('input', { class: 'input', value });
  const r = await modal({ title, icon: ic, body: h('div', { class: 'field' }, h('label', {}, label), inp),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Aceptar', primary: true, onClick: () => inp.value }] });
  return r == null ? null : r;
}
export async function confirmDialog(title, text, okLabel = 'Aceptar', danger = false) {
  return !!(await modal({ title, icon: danger ? 'triangle-alert' : 'circle-help', body: h('p', { style: { margin: 0 } }, text),
    actions: [{ label: 'Cancelar', value: false }, { label: okLabel, primary: !danger, danger, value: true }] }));
}

/* ----------------------------------------------------------------- Toast */
let toastBox;
export function toast(msg, type = 'info', ic) {
  if (!toastBox) { toastBox = h('div', { class: 'toasts' }); document.body.append(toastBox); }
  const t = h('div', { class: 'toast ' + type },
    h('span', { class: 'ico' }, icon(ic || (type === 'ok' ? 'circle-check' : type === 'error' ? 'circle-alert' : 'info'))),
    h('span', {}, msg));
  toastBox.append(t);
  setTimeout(() => { t.classList.add('hide'); setTimeout(() => t.remove(), 220); }, type === 'error' ? 5200 : 2800);
}

/* ------------------------------------------------------- Command palette */
export function commandPalette(commands) {
  if (astro.setLang && !commands.some((c) => c.lang)) commands = [...commands, { lang: true, label: 'Idioma (Language)', icon: 'languages', keywords: 'idioma language english español ingles', run: () => languageDialog() }];
  let sel = 0;
  const input = h('input', { placeholder: 'Escribe un comando… (p. ej. «exportar», «tabla», «tema»)' });
  const list = h('div', { class: 'palette-list' });
  let filtered = commands;
  const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const render = () => {
    list.replaceChildren(...filtered.map((c, i) => h('div', { class: 'palette-item' + (i === sel ? ' sel' : ''), onmouseenter: () => { sel = i; render(); }, onclick: () => runCmd(c) },
      icon(c.icon || 'zap'), h('span', {}, c.label), c.kbd ? h('span', { class: 'kbd' }, c.kbd) : null)));
    list.children[sel]?.scrollIntoView({ block: 'nearest' });
  };
  const bd = h('div', { class: 'modal-backdrop', onmousedown: (e) => { if (e.target === bd) bd.remove(); } },
    h('div', { class: 'modal palette' }, input, list));
  const runCmd = (c) => { bd.remove(); setTimeout(() => c.run(), 10); };
  input.addEventListener('input', () => {
    const q = norm(input.value.trim());
    filtered = commands.filter((c) => norm(c.label + ' ' + tr(c.label) + ' ' + (c.keywords || '')).includes(q));
    sel = 0; render();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(filtered.length - 1, sel + 1); render(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    if (e.key === 'Enter' && filtered[sel]) runCmd(filtered[sel]);
    if (e.key === 'Escape') bd.remove();
  });
  document.body.append(bd);
  render();
  input.focus();
}

/* ----------------------------------------------------------------- About */
export async function aboutDialog(appId) {
  const info = await astro.info();
  const app = APPS[appId];
  await modal({
    title: 'Acerca de ' + app.name, icon: 'info',
    body: h('div', {},
      h('div', { class: 'about-hero' }, h('img', { src: appIconURL(appId) }),
        h('div', {}, h('h2', {}, app.name), h('div', {}, app.kind + ' · versión ' + info.version),
          h('div', { style: { color: 'var(--text-3)', fontSize: '12px' } }, `Electron ${info.electron || '—'} · Chromium ${info.chrome || '—'} · ${info.platform}`))),
      h('p', {}, app.description),
      h('p', { style: { marginBottom: '4px' } }, `Parte de la suite ${SUITE.name} — ${SUITE.tagline}.`),
      h('div', { class: 'about-apps' }, ['suite', ...Object.keys(APPS)].map((id) => h('img', { src: appIconURL(id), title: id === 'suite' ? SUITE.name : APPS[id].name })))),
    actions: [
      ...(astro.setLang ? [{ label: 'Idioma (Language)', onClick: () => { languageDialog(); return false; } }] : []),
      { label: 'Ver en GitHub', onClick: () => { astro.openExternal(`https://github.com/${SUITE.repo}`); return false; } },
      { label: 'Descargar otras apps', onClick: () => { astro.openExternal(`https://github.com/${SUITE.repo}/releases/latest`); return false; } },
      { label: 'Cerrar', primary: true, value: true }],
  });
}

/* -------------------------------------------------------------- Idioma
   Español o inglés para toda la suite. Se aplica al reiniciar la app.      */
export async function languageDialog(api = astro) {
  const cur = api.lang?.pref || 'auto';
  let pick = cur;
  const opt = (val, label, sub) => h('label', { class: 'lang-opt' + (val === cur ? ' on' : '') },
    h('input', { type: 'radio', name: 'astro-lang', value: val, checked: val === cur, onchange: (e) => { pick = val; e.target.closest('.lang-list').querySelectorAll('.lang-opt').forEach((x) => x.classList.toggle('on', x.contains(e.target))); } }),
    h('span', { class: 'lang-txt' }, h('b', val === 'auto' ? {} : { 'data-i18n-skip': '' }, label), sub ? h('small', {}, sub) : null));
  const body = h('div', { class: 'lang-list' },
    opt('auto', 'Automático', 'Usa el idioma de tu sistema'),
    opt('es', 'Español', null),
    opt('en', 'English', null),
    h('p', { class: 'lang-note' }, 'El idioma se aplica a todas las apps de AstroOffice. La app se reiniciará para cambiarlo.'));
  const ok = await modal({ title: 'Idioma (Language)', icon: 'languages', body, cls: 'lang-modal',
    actions: [{ label: 'Cancelar', value: false }, { label: 'Aplicar y reiniciar', primary: true, value: true }] });
  if (!ok || pick === cur) return;
  const before = getLang();
  const now = await api.setLang(pick);
  if (now !== before) api.relaunch();
  else toast(pick === 'auto' ? 'Se usará el idioma del sistema' : 'Idioma guardado', 'success', 'languages');
}

/* ------------------------------------------------------------- Backstage
   sections: [{ id, label, icon, render(main) | action() }]                */
export function Backstage({ sections, initial }) {
  let el = null;
  const api = {
    open(id = initial) {
      api.close();
      const main = h('div', { class: 'bs-main' });
      const nav = h('nav', { class: 'bs-nav' },
        h('button', { class: 'btn back', onclick: () => api.close() }, icon('arrow-left'), 'Volver'));
      const show = (sid) => {
        const s = sections.find((x) => x.id === sid);
        if (s.action) { api.close(); s.action(); return; }
        nav.querySelectorAll('.bs-item').forEach((b) => b.classList.toggle('active', b.dataset.id === sid));
        main.replaceChildren();
        s.render(main);
      };
      for (const s of sections) {
        if (s === '-') { nav.append(h('div', { class: 'grow' })); continue; }
        nav.append(h('button', { class: 'bs-item', dataset: { id: s.id }, onclick: () => show(s.id) }, icon(s.icon), s.label));
      }
      el = h('div', { class: 'backstage' }, nav, main);
      document.body.append(el);
      document.addEventListener('keydown', api._esc);
      show(id);
    },
    _esc(e) { if (e.key === 'Escape') api.close(); },
    close() { if (el) { el.remove(); el = null; document.removeEventListener('keydown', api._esc); } },
    get isOpen() { return !!el; },
  };
  return api;
}

// recovery (opcional): { get: async () => ({ name, time }) | null, restore, discard }
export function recentSection(appId, openPath, recovery) {
  return async (main) => {
    main.append(h('h1', {}, 'Recientes'), h('div', { class: 'sub' }, 'Retoma tu trabajo donde lo dejaste.'));
    const rec = recovery ? await recovery.get() : null;
    if (rec) {
      const card = h('div', { class: 'recent-item recovery-item' },
        h('span', { class: 'ri-ico' }, icon('life-buoy')),
        h('div', {}, h('div', { style: { fontWeight: 600 } }, t('Versión sin guardar: «{0}»', rec.name)), h('div', { class: 'ri-path' }, t('Copia automática del {0}', new Date(rec.time).toLocaleString(locale())))),
        h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
          h('button', { class: 'btn primary', onclick: (e) => { e.stopPropagation(); recovery.restore(); } }, 'Recuperar'),
          h('button', { class: 'btn outline', onclick: async (e) => { e.stopPropagation(); await recovery.discard(); card.remove(); } }, 'Borrar copia')));
      main.append(card);
    }
    const list = (await astro.recent.list()) || [];
    if (!list.length) { main.append(h('div', { class: 'empty' }, icon('clock'), 'Todavía no hay archivos recientes.')); return; }
    const box = h('div', { class: 'recent-list' });
    for (const r of list) {
      box.append(h('div', { class: 'recent-item', onclick: () => openPath(r.path) },
        h('span', { class: 'ri-ico' }, icon('file-text')),
        h('div', { 'data-i18n-skip': '' }, h('div', { style: { fontWeight: 600 } }, r.name), h('div', { class: 'ri-path' }, r.path)),
        h('span', { style: { marginLeft: 'auto', color: 'var(--text-3)', fontSize: '12px' } }, new Date(r.time).toLocaleString())));
    }
    main.append(box, h('button', { class: 'btn outline', style: { marginTop: '14px' }, onclick: async () => { await astro.recent.clear(); main.replaceChildren(); recentSection(appId, openPath)(main); } }, icon('trash-2'), 'Limpiar lista'));
  };
}

export function exportCard({ icon: ic, title, desc, onClick, color }) {
  return h('button', { class: 'export-card', onclick: onClick },
    h('span', { class: 'ec-ico', style: color ? { background: color } : {} }, icon(ic)),
    h('div', {}, h('b', {}, title), h('span', {}, desc)));
}

/* ----------------------------------------------------------- Drop files */
export function enableFileDrop(onFile) {
  const hint = h('div', { class: 'drop-hint' }, h('div', {}, 'Suelta el archivo para abrirlo'));
  document.body.append(hint);
  let depth = 0;
  window.addEventListener('dragenter', (e) => { if (e.dataTransfer?.types?.includes('Files')) { depth++; hint.classList.add('show'); } });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) hint.classList.remove('show'); });
  window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop', async (e) => {
    depth = 0; hint.classList.remove('show');
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    e.preventDefault();
    onFile(await astro.file.fromDropped(f));
  });
}

/* ---------------------------------------------------------------- Utils */
export const fileBase = (name) => (name || 'Sin título').replace(/\.[^.]+$/, '');
export const extOf = (name) => (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
export const decodeText = (data) => (typeof data === 'string' ? data : new TextDecoder().decode(data));
export function escapeHTML(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function readImageFile() {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: 'image/*' });
    inp.onchange = () => {
      const f = inp.files[0];
      if (!f) return resolve(null);
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.readAsDataURL(f);
    };
    inp.click();
  });
}

/* -------------------------------------- Arranque y cierre de apps de documentos
   Común a AstroWriter, AstroSheets y AstroSlides:
   · Al cerrar con cambios pregunta Guardar / No guardar / Cancelar.
   · Al abrir NO bloquea con un diálogo de recuperación: si la app se cerró de forma
     inesperada ofrece la copia una vez en una barra discreta; si el usuario eligió
     «No guardar», la copia no se ofrece (sigue disponible en Archivo → Recientes).   */
export async function markRecoveryDiscarded(key) {
  const rec = await astro.store.get(key);
  if (rec && typeof rec === 'object') await astro.store.set(key, { ...rec, discarded: true });
}
// cfg: { key, isValid, restore } o una función que lo devuelve (por si aún no está definido)
export function recoveryAccess(cfg) {
  const c = () => (typeof cfg === 'function' ? cfg() : cfg);
  return {
    get: async () => { const r = await astro.store.get(c().key); return r && c().isValid(r) ? r : null; },
    restore: async () => { const r = await astro.store.get(c().key); if (r && c().isValid(r)) c().restore(r); },
    discard: () => astro.store.set(c().key, null),
  };
}
// confirmClose (opcional): función propia que devuelve true si se puede cerrar (p. ej. con varias pestañas)
export async function startDocApp({ ribbon, backstage, isDirty, getName, save, recoveryKey, isValid, restore, confirmClose, skipStart = false }) {
  const prefs = await getPrefs();
  if (prefs.ribbon === 'collapsed') ribbon.el.classList.add('collapsed');
  astro.win.setCloseGuard?.(true);
  let asking = false;
  astro.win.onCloseRequest?.(async () => {
    if (asking) return;
    asking = true;
    try {
      let ok;
      if (confirmClose) ok = await confirmClose();
      else if (!isDirty()) ok = true;
      else {
        const r = await askSaveChanges(getName());
        if (r === 'save') { await save(); ok = !isDirty(); } else if (r === 'discard') { await markRecoveryDiscarded(recoveryKey); ok = true; } else ok = false;
      }
      if (ok) astro.win.forceClose();
    } finally { asking = false; }
  });
  const rec = await astro.store.get(recoveryKey);
  if (rec && isValid(rec) && !rec.discarded && !rec.notified) {
    await astro.store.set(recoveryKey, { ...rec, notified: true });
    ribbon.el.after(recoveryBar({ name: rec.name, time: rec.time, onRestore: () => restore(rec), onDiscard: () => astro.store.set(recoveryKey, null) }));
    return 'recovery';
  }
  if (!skipStart && prefs.startup !== 'blank') backstage.open('new');
  return prefs.startup;
}
