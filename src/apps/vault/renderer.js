import { t as _t, isEN } from '../../shared/i18n.js';
import './vault.css';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu,
  commandPalette, aboutDialog, decodeText, extOf, locale, translateDeep,
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';
import * as V from './crypto.js';

/* ============================================================ Estado
 * Mientras está bloqueada, en memoria solo existe el blob cifrado.
 * Al desbloquear: `key` (CryptoKey no exportable) y `data` (los elementos descifrados).
 * Al bloquear se borran los dos y se vacía la interfaz. */
let blob = null;
let key = null;
let kdf = null;
let data = null;
let view = 'all';
let sel = null;
let q = '';
let reveal = false;
let settings = { autoLock: 5, clipSeconds: 20, lockOnBlur: false };
let lastActivity = Date.now();
let failed = 0;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const COLORS = ['#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#10b981', '#14b8a6', '#06b6d4', '#64748b'];
const hashColor = (s) => { let x = 0; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) | 0; return COLORS[Math.abs(x) % COLORS.length]; };
const TYPES = { login: ['key-round', 'Inicio de sesión', 'Inicios de sesión'], card: ['credit-card', 'Tarjeta', 'Tarjetas'], note: ['sticky-note', 'Nota segura', 'Notas seguras'], wifi: ['wifi', 'Wi-Fi', 'Redes Wi-Fi'] };
const STRENGTH_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981'];
const domainOf = (url) => { try { return new URL(/^[a-z]+:\/\//i.test(url) ? url : 'https://' + url).hostname.replace(/^www\./, ''); } catch { return ''; } };

/* ============================================================ Guardado */
async function save() {
  if (!key || !data) return;
  blob = await V.seal(data, key, kdf);
  await astro.store.set('vault-blob', blob);
}
async function changed(fn) { fn?.(); await save(); render(); }

/* ============================================================ Interfaz base */
await initTheme('vault');
const tb = Titlebar({
  appId: 'vault', docName: 'AstroVault',
  quick: [],
  right: [
    { icon: 'wand-sparkles', title: 'Generador de contraseñas', onClick: () => openGenerator() },
    { icon: 'lock', title: 'Bloquear (Ctrl+L)', onClick: () => lock(), cls: 'needs-open' },
    { icon: 'settings', title: 'Ajustes', onClick: () => openSettings(), cls: 'needs-open' },
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('vault') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const root = h('div', { class: 'vroot' });
document.getElementById('app').append(tb.el, root);
const lockBtns = () => tb.el.querySelectorAll('.needs-open');

/* ============================================================ Crear / desbloquear */
function meter(pw, gen) {
  const s = gen ? { score: gen.bits >= 80 ? 4 : gen.bits >= 60 ? 3 : 2, bits: gen.bits } : V.strength(pw);
  return h('div', { class: 'meter', title: _t('{0} bits de entropía (aprox.)', s.bits) },
    h('div', { class: 'meter-bar' }, [0, 1, 2, 3, 4].map((i) => h('i', { style: { background: pw && i <= s.score ? STRENGTH_COLORS[s.score] : null } }))),
    h('span', { style: { color: pw ? STRENGTH_COLORS[s.score] : null } }, pw ? _t(['Muy débil', 'Débil', 'Aceptable', 'Fuerte', 'Muy fuerte'][s.score]) : ''));
}
function pwInput(ph, opts = {}) {
  const inp = h('input', { class: 'input mono', type: 'password', placeholder: ph, autocomplete: 'off', spellcheck: 'false', ...opts });
  const eye = h('button', { class: 'icon-btn sm', type: 'button', title: 'Mostrar u ocultar', onclick: () => { inp.type = inp.type === 'password' ? 'text' : 'password'; eye.replaceChildren(icon(inp.type === 'password' ? 'eye' : 'eye-off')); } }, icon('eye'));
  return { inp, el: h('div', { class: 'pw-wrap' }, inp, eye) };
}
function renderSetup() {
  root.className = 'vroot gate';
  const p1 = pwInput(_t('Contraseña maestra')); const p2 = pwInput(_t('Repítela'));
  const hint = h('input', { class: 'input', placeholder: _t('Pista (opcional, no pongas la contraseña)'), spellcheck: 'false' });
  const m = h('div', {}); const err = h('div', { class: 'gate-err' });
  const ack = h('input', { type: 'checkbox' });
  p1.inp.addEventListener('input', () => m.replaceChildren(meter(p1.inp.value)));
  m.replaceChildren(meter(''));
  const go = async () => {
    const a = p1.inp.value; err.textContent = '';
    if (a.length < 10) { err.textContent = _t('Usa al menos 10 caracteres. Una frase de varias palabras es fácil de recordar y muy segura.'); return; }
    if (V.strength(a).score < 2) { err.textContent = _t('Esa contraseña es demasiado fácil de adivinar. Prueba con una frase más larga.'); return; }
    if (a !== p2.inp.value) { err.textContent = _t('Las dos contraseñas no coinciden.'); return; }
    if (!ack.checked) { err.textContent = _t('Marca la casilla para confirmar que lo has entendido.'); return; }
    btn.disabled = true; btn.replaceChildren(icon('loader-circle'), _t('Creando la bóveda…'));
    ({ key, kdf } = await V.newKey(a));
    data = { version: 1, items: [], hint: hint.value.trim(), created: new Date().toISOString() };
    await save(); await astro.store.set('vault-hint', data.hint || null);
    lastActivity = Date.now(); render(); toast('Bóveda creada y cifrada', 'ok', 'shield-check');
  };
  const btn = h('button', { class: 'btn primary big', onclick: go }, icon('shield-plus'), 'Crear mi bóveda');
  [p1.inp, p2.inp, hint].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
  root.replaceChildren(h('div', { class: 'gate-card' },
    h('div', { class: 'gate-ico' }, icon('shield-plus')),
    h('h1', {}, 'Crea tu bóveda de contraseñas'),
    h('p', { class: 'gate-sub' }, 'Todo se cifra en tu equipo con AES-256 y una clave que sale de tu contraseña maestra. Nada se envía a internet.'),
    h('div', { class: 'gate-fields' }, p1.el, m, p2.el, hint),
    h('label', { class: 'gate-ack' }, ack, h('span', {}, 'Entiendo que si olvido la contraseña maestra nadie podrá recuperar mis datos, ni siquiera AstroOffice.')),
    err, btn,
    h('button', { class: 'link-btn', onclick: () => importBackup() }, icon('archive-restore'), 'Tengo una copia (.avault)')));
  setTimeout(() => p1.inp.focus(), 50);
}
async function renderLock() {
  root.className = 'vroot gate';
  const p = pwInput(_t('Contraseña maestra'));
  const err = h('div', { class: 'gate-err' });
  const hintTxt = await astro.store.get('vault-hint');
  const go = async () => {
    if (!p.inp.value) return;
    btn.disabled = true; btn.replaceChildren(icon('loader-circle'), _t('Abriendo…'));
    try {
      const r = await V.open(blob, p.inp.value);
      ({ key, kdf, data } = r); failed = 0; reveal = false; sel = null; view = 'all'; q = '';
      lastActivity = Date.now(); render();
    } catch {
      failed++;
      // Cada intento fallido espera un poco más (además del coste de PBKDF2)
      await new Promise((r) => setTimeout(r, Math.min(8000, 400 * 2 ** (failed - 1))));
      err.textContent = _t('Contraseña incorrecta.') + (failed >= 3 && hintTxt ? ' ' + _t('Pista: {0}', hintTxt) : '');
      btn.disabled = false; btn.replaceChildren(icon('lock-open'), _t('Desbloquear'));
      p.inp.select(); root.querySelector('.gate-card').classList.remove('shake'); void root.offsetWidth; root.querySelector('.gate-card').classList.add('shake');
    }
  };
  const btn = h('button', { class: 'btn primary big', onclick: go }, icon('lock-open'), 'Desbloquear');
  p.inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  root.replaceChildren(h('div', { class: 'gate-card' },
    h('div', { class: 'gate-ico' }, icon('lock')),
    h('h1', {}, 'AstroVault está bloqueada'),
    h('p', { class: 'gate-sub' }, 'Escribe tu contraseña maestra para abrir la bóveda.'),
    h('div', { class: 'gate-fields' }, p.el), err, btn,
    h('div', { class: 'gate-foot' }, h('button', { class: 'link-btn', onclick: () => forgot() }, '¿Has olvidado la contraseña?'))));
  setTimeout(() => p.inp.focus(), 50);
}
async function forgot() {
  const word = _t('BORRAR');
  const inp = h('input', { class: 'input', placeholder: word });
  const r = await modal({ title: 'Contraseña olvidada', icon: 'circle-help', body: h('div', { class: 'col' },
    h('p', { style: { margin: 0 } }, 'Tu bóveda está cifrada con la contraseña maestra y no existe ninguna puerta trasera: sin ella no se puede abrir.'),
    h('p', { style: { margin: 0 } }, 'Si tienes una copia (.avault) de cuando recordabas otra contraseña, puedes restaurarla. Si no, solo queda borrar la bóveda y empezar de cero.'),
    h('div', { class: 'field' }, h('label', {}, _t('Para borrarla, escribe {0}', word)), inp)),
  actions: [{ label: 'Cancelar', value: false }, { label: 'Restaurar copia…', value: 'restore' }, { label: 'Borrar la bóveda', danger: true, onClick: () => (inp.value.trim().toUpperCase() === word ? 'wipe' : (toast(_t('Escribe {0} para confirmar', word), 'info'), false)) }] });
  if (r === 'restore') importBackup();
  if (r === 'wipe') { blob = null; await astro.store.set('vault-blob', null); await astro.store.set('vault-hint', null); render(); toast('Bóveda borrada', 'ok', 'trash-2'); }
}
function lock(reason) {
  if (!key) return;
  key = null; data = null; sel = null; reveal = false; q = '';
  document.querySelector('.modal-backdrop')?.remove();
  render();
  if (reason) toast(reason, 'info', 'lock');
}

/* ============================================================ Bóveda abierta */
const list = (v = view) => data.items.filter((x) => {
  if (v === 'fav') return x.fav;
  if (TYPES[v]) return x.type === v;
  if (v === 'health') return issues(x).length;
  return true;
});
function matches(x, s) {
  if (!s) return true;
  const hay = norm([x.title, x.username, x.url, x.ssid, x.holder, x.notes].join(' '));
  return norm(s).split(/\s+/).every((w) => hay.includes(w));
}
const visible = () => list().filter((x) => matches(x, q)).sort((a, b) => (view === 'health' ? issues(b).length - issues(a).length : 0) || a.title.localeCompare(b.title, locale()));
function reusedMap() {
  const m = new Map();
  for (const x of data.items) if (x.password) m.set(x.password, (m.get(x.password) || 0) + 1);
  return m;
}
let reuseCache = null;
function issues(x) {
  if (!x.password || (x.type !== 'login' && x.type !== 'wifi')) return [];
  reuseCache ||= reusedMap();
  const out = [];
  if (V.strength(x.password).score < 2) out.push('weak');
  if (reuseCache.get(x.password) > 1) out.push('reused');
  if (Date.now() - new Date(x.pwChanged || x.created).getTime() > 365 * 864e5) out.push('old');
  return out;
}
const ISSUE_TXT = { weak: 'Contraseña débil', reused: 'Contraseña repetida', old: 'Sin cambiar desde hace más de un año' };

function render() {
  reuseCache = null;
  lockBtns().forEach((b) => { b.style.display = key ? '' : 'none'; });
  if (!blob) return renderSetup();
  if (!key) return renderLock();
  root.className = 'vroot open';
  if (sel && !data.items.some((x) => x.id === sel)) sel = null;
  root.replaceChildren(renderSide(), renderList(), renderDetail());
}
function renderSide() {
  const item = (v, ic, label, n, extra) => h('button', { class: 'nav-item' + (view === v ? ' on' : '') + (extra || ''), title: label, onclick: () => { view = v; q = ''; sel = visible()[0]?.id || null; reveal = false; render(); } },
    icon(ic), h('span', { class: 'nl' }, label), n ? h('small', {}, n) : null);
  const healthN = data.items.filter((x) => issues(x).length).length;
  return h('aside', { class: 'side' },
    h('button', { class: 'btn primary new-btn', onclick: (e) => newMenu(e.currentTarget) }, icon('plus'), 'Añadir'),
    h('nav', { class: 'nav' },
      item('all', 'vault', 'Todos', data.items.length), item('fav', 'star', 'Favoritos', list('fav').length),
      h('div', { class: 'nav-head' }, 'Tipos'),
      ...Object.entries(TYPES).map(([k, [ic, , pl]]) => item(k, ic, pl, list(k).length)),
      h('div', { class: 'nav-head' }, 'Seguridad'),
      item('health', healthN ? 'shield-alert' : 'shield-check', 'Salud', healthN, healthN ? ' warn' : '')),
    h('div', { class: 'side-card' }, h('div', { class: 'sc-ico' }, icon('shield-check')),
      h('div', {}, h('b', {}, 'Cifrado AES-256'), h('span', {}, settings.autoLock ? _t('Se bloquea tras {0} min sin uso', settings.autoLock) : _t('Bloqueo automático desactivado')))),
    h('button', { class: 'btn outline lock-btn', onclick: () => lock() }, icon('lock'), 'Bloquear'));
}
function newMenu(anchor) {
  menuPopover(anchor, Object.entries(TYPES).map(([k, [ic, l]]) => ({ label: _t(l), icon: ic, onClick: () => editItem(null, k) })));
}
function avatarFor(x) {
  const d = x.type === 'login' ? domainOf(x.url).split('.').slice(-2).join('.') : '';
  const txt = (d || x.title || '?').replace(/^www\./, '');
  const col = hashColor(d || x.title);
  return h('span', { class: 'iav', style: { background: `linear-gradient(135deg, ${col}, color-mix(in srgb, ${col} 55%, #1e1b4b))` } },
    x.type === 'login' ? ([...txt][0] || '?').toUpperCase() : icon(TYPES[x.type][0]));
}
function subtitle(x) {
  if (x.type === 'login') return x.username || domainOf(x.url);
  if (x.type === 'card') return x.number ? '•••• ' + x.number.replace(/\D/g, '').slice(-4) : x.holder;
  if (x.type === 'wifi') return x.ssid;
  return (x.notes || '').split('\n')[0].slice(0, 60);
}
function renderList() {
  const items = visible();
  const search = h('input', { class: 'input search', placeholder: 'Buscar…', value: q, spellcheck: 'false',
    oninput: (e) => { q = e.target.value; const keep = e.target.selectionStart; render(); const s = root.querySelector('.search'); s.focus(); s.setSelectionRange(keep, keep); } });
  const title = view === 'all' ? 'Todos' : view === 'fav' ? 'Favoritos' : view === 'health' ? 'Salud de contraseñas' : TYPES[view][2];
  const head = h('div', { class: 'lhead' }, h('div', { class: 'ltitle' }, h('h2', {}, title), h('small', {}, items.length === 1 ? _t('1 elemento guardado') : _t('{0} elementos guardados', items.length))),
    h('div', { class: 'search-wrap' }, icon('search'), search));
  const box = h('div', { class: 'ilist' });
  if (view === 'health') box.append(healthSummary());
  if (!items.length) {
    box.append(h('div', { class: 'cempty' }, icon(view === 'health' ? 'shield-check' : q ? 'search-x' : 'key-round'),
      h('b', {}, view === 'health' ? '¡Todo en orden!' : q ? 'Sin resultados' : 'Aquí aún no hay nada'),
      h('span', {}, view === 'health' ? 'Ninguna contraseña es débil, repetida ni muy antigua.' : q ? 'Prueba con otra palabra.' : 'Guarda tu primera contraseña o importa las de tu navegador.'),
      !q && view !== 'health' ? h('div', { class: 'cempty-acts' }, h('button', { class: 'btn outline', onclick: () => editItem(null, TYPES[view] ? view : 'login') }, icon('plus'), 'Añadir'),
        h('button', { class: 'btn outline', onclick: () => importCSV() }, icon('download'), 'Importar del navegador…')) : null));
  }
  for (const x of items) {
    const iss = issues(x);
    const r = h('div', { class: 'irow' + (sel === x.id ? ' sel' : ''), 'data-id': x.id, onclick: () => { sel = x.id; reveal = false; render(); } },
      avatarFor(x), h('div', { class: 'ir-text', 'data-i18n-skip': '' }, h('b', {}, x.title || _t('Sin título')), h('span', {}, subtitle(x) || '')),
      iss.length ? h('span', { class: 'ir-warn', title: iss.map((i) => _t(ISSUE_TXT[i])).join(' · ') }, icon('triangle-alert')) : x.fav ? h('span', { class: 'ir-fav' }, icon('star')) : null);
    r.addEventListener('contextmenu', (e) => contextMenu(e, itemMenu(x)));
    box.append(r);
  }
  return h('section', { class: 'listcol' }, head, box);
}
function healthSummary() {
  const all = data.items.filter((x) => x.password && (x.type === 'login' || x.type === 'wifi'));
  const count = (k) => all.filter((x) => issues(x).includes(k)).length;
  const bad = all.filter((x) => issues(x).length).length;
  const score = all.length ? Math.round(100 * (1 - bad / all.length)) : 100;
  const R = 26; const C = 2 * Math.PI * R;
  const col = score >= 80 ? '#10b981' : score >= 50 ? '#eab308' : '#ef4444';
  return h('div', { class: 'health' },
    h('div', { class: 'ring', html: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${R}" class="r-bg"/><circle cx="32" cy="32" r="${R}" class="r-fg" style="stroke:${col}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - score / 100)}"/></svg>` }, h('b', {}, score)),
    h('div', { class: 'hs' }, [['weak', 'Débiles'], ['reused', 'Repetidas'], ['old', 'Antiguas']].map(([k, l]) => h('div', {}, h('b', { style: { color: count(k) ? '#ef4444' : null } }, count(k)), h('span', {}, l)))));
}
function itemMenu(x) {
  return [
    x.username ? { label: 'Copiar usuario', icon: 'user', onClick: () => copy(x.username, 'Usuario') } : null,
    x.password ? { label: 'Copiar contraseña', icon: 'key-round', kbd: 'Ctrl+C', onClick: () => copy(x.password, 'Contraseña', x) } : null,
    x.number ? { label: 'Copiar número', icon: 'credit-card', onClick: () => copy(x.number.replace(/\s/g, ''), 'Número') } : null,
    { label: 'Editar…', icon: 'pencil', kbd: 'E', onClick: () => editItem(x) },
    { label: x.fav ? 'Quitar de favoritos' : 'Añadir a favoritos', icon: 'star', onClick: () => changed(() => { x.fav = !x.fav; }) },
    { label: 'Duplicar', icon: 'copy-plus', onClick: () => changed(() => { const d = { ...structuredClone(x), id: uid(), title: x.title + ' ' + _t('(copia)'), created: new Date().toISOString() }; data.items.push(d); sel = d.id; }) },
    '-', { label: 'Eliminar', icon: 'trash-2', danger: true, onClick: () => removeItem(x) },
  ].filter(Boolean);
}
async function removeItem(x) {
  if (!(await confirmDialog('Eliminar', _t('Se eliminará «{0}» de la bóveda. No se puede deshacer.', x.title), 'Eliminar', true))) return;
  changed(() => { data.items = data.items.filter((y) => y.id !== x.id); sel = visible()[0]?.id || null; });
  toast('Eliminado', 'ok', 'trash-2');
}

/* ---------- Portapapeles que se vacía solo */
let clipTimer = null;
async function copy(value, what, item) {
  await navigator.clipboard.writeText(value);
  if (item) { item.lastUsed = new Date().toISOString(); save(); }
  clearTimeout(clipTimer);
  if (settings.clipSeconds) {
    clipTimer = setTimeout(async () => {
      try { if ((await navigator.clipboard.readText()) === value) await navigator.clipboard.writeText(''); } catch { await navigator.clipboard.writeText(''); }
    }, settings.clipSeconds * 1000);
    toast(_t('{0} copiado · se borrará del portapapeles en {1} s', _t(what), settings.clipSeconds), 'ok', 'copy');
  } else toast(_t('{0} copiado', _t(what)), 'ok', 'copy');
}

/* ---------- Ficha */
let totpTimer = null;
function renderDetail() {
  clearInterval(totpTimer);
  const x = data.items.find((y) => y.id === sel);
  if (!x) {
    return h('main', { class: 'detail' }, h('div', { class: 'd-empty' }, h('div', { class: 'd-empty-ico' }, icon('shield-check')),
      h('h3', {}, data.items.length ? 'Elige un elemento' : 'Tu bóveda está lista'),
      h('p', {}, data.items.length ? 'Verás sus datos aquí, con botones para copiarlos sin que se queden en el portapapeles.' : 'Guarda tus contraseñas, tarjetas, redes Wi-Fi y notas privadas. Todo queda cifrado en tu equipo.'),
      h('div', { class: 'd-empty-acts' }, h('button', { class: 'btn primary', onclick: () => editItem(null, 'login') }, icon('plus'), 'Añadir contraseña'),
        h('button', { class: 'btn outline', onclick: () => importCSV() }, icon('download'), 'Importar del navegador…'))));
  }
  const field = (label, value, { secret = false, mono = false, copyAs, link, extra } = {}) => {
    if (!value) return null;
    const shown = secret && !reveal ? '•'.repeat(Math.min(16, Math.max(8, value.length))) : value;
    return h('div', { class: 'dfield' },
      h('div', { class: 'df-text' }, h('small', {}, label), h('span', { class: mono || secret ? 'mono' : '', 'data-i18n-skip': '' }, shown)), extra,
      secret ? h('button', { class: 'icon-btn sm', title: reveal ? 'Ocultar' : 'Mostrar', onclick: () => { reveal = !reveal; render(); } }, icon(reveal ? 'eye-off' : 'eye')) : null,
      link ? h('button', { class: 'icon-btn sm', title: 'Abrir', onclick: () => astro.openExternal(link) }, icon('external-link')) : null,
      h('button', { class: 'icon-btn sm', title: 'Copiar', onclick: () => copy(value, copyAs || label, secret ? x : null) }, icon('copy')));
  };
  const rows = [];
  if (x.type === 'login') {
    const url = x.url ? (/^https?:\/\//i.test(x.url) ? x.url : 'https://' + x.url) : '';
    rows.push(field(_t('Usuario'), x.username, { copyAs: 'Usuario' }), field(_t('Contraseña'), x.password, { secret: true, copyAs: 'Contraseña', extra: meter(x.password) }),
      field(_t('Web'), x.url, { link: /^https:\/\//i.test(url) ? url : null, copyAs: 'Web' }));
  } else if (x.type === 'card') {
    const num = (x.number || '').replace(/\D/g, '');
    rows.push(field(_t('Titular'), x.holder, { copyAs: 'Titular' }), field(_t('Número'), reveal ? num.replace(/(.{4})/g, '$1 ').trim() : num ? '•••• •••• •••• ' + num.slice(-4) : '', { mono: true, copyAs: 'Número' }),
      field(_t('Caduca'), x.exp, { mono: true, copyAs: 'Caducidad' }), field(_t('CVV'), x.cvv, { secret: true, copyAs: 'CVV' }), field(_t('PIN'), x.pin, { secret: true, copyAs: 'PIN' }));
    if (num && !reveal) rows.splice(1, 1, h('div', { class: 'dfield' }, h('div', { class: 'df-text' }, h('small', {}, _t('Número')), h('span', { class: 'mono' }, '•••• •••• •••• ' + num.slice(-4))),
      h('button', { class: 'icon-btn sm', title: 'Mostrar', onclick: () => { reveal = true; render(); } }, icon('eye')), h('button', { class: 'icon-btn sm', title: 'Copiar', onclick: () => copy(num, 'Número') }, icon('copy'))));
  } else if (x.type === 'wifi') {
    rows.push(field(_t('Nombre de la red'), x.ssid, { copyAs: 'Nombre de la red' }), field(_t('Contraseña'), x.password, { secret: true, copyAs: 'Contraseña' }), field(_t('Seguridad'), x.security));
  }
  let totpBox = null;
  if (x.totp) {
    totpBox = h('div', { class: 'dfield totp' }, h('div', { class: 'df-text' }, h('small', {}, _t('Código de verificación (2FA)')), h('span', { class: 'mono big' }, '··· ···')), h('span', { class: 'tring' }),
      h('button', { class: 'icon-btn sm', title: 'Copiar', onclick: async () => { const r = await V.totp(x.totp); copy(r.code, 'Código'); } }, icon('copy')));
    const tick = async () => {
      try {
        const r = await V.totp(x.totp); if (!totpBox.isConnected) return;
        totpBox.querySelector('.big').textContent = r.code.replace(/(\d{3})(?=\d)/, '$1 ');
        totpBox.querySelector('.tring').style.setProperty('--p', r.remaining / r.period);
        totpBox.querySelector('.tring').textContent = r.remaining;
        totpBox.classList.toggle('ending', r.remaining <= 5);
      } catch { totpBox.querySelector('.big').textContent = _t('Clave 2FA no válida'); clearInterval(totpTimer); }
    };
    tick(); totpTimer = setInterval(tick, 1000);
  }
  const iss = issues(x);
  const card = x.type === 'card' ? h('div', { class: 'ccard ' + cardBrand(x.number).toLowerCase() }, h('div', { class: 'cc-chip' }), h('div', { class: 'cc-brand' }, cardBrand(x.number)),
    h('div', { class: 'cc-num mono', 'data-i18n-skip': '' }, '•••• •••• •••• ' + (x.number || '').replace(/\D/g, '').slice(-4)), h('div', { class: 'cc-foot', 'data-i18n-skip': '' }, h('span', {}, x.holder || ''), h('span', {}, x.exp || ''))) : null;
  const hist = (x.history || []).length ? h('details', { class: 'hist' }, h('summary', {}, _t('Contraseñas anteriores ({0})', x.history.length)),
    x.history.slice().reverse().map((p) => h('div', { class: 'hrow' }, h('span', { class: 'mono' }, reveal ? p.value : '••••••••'), h('small', {}, new Date(p.at).toLocaleDateString(locale())),
      h('button', { class: 'icon-btn sm', title: 'Copiar', onclick: () => copy(p.value, 'Contraseña') }, icon('copy'))))) : null;
  return h('main', { class: 'detail' }, h('div', { class: 'dwrap' },
    h('div', { class: 'dhead' }, avatarFor(x), h('div', { class: 'dh-text' }, h('h1', { 'data-i18n-skip': '' }, x.title || _t('Sin título')), h('span', {}, _t(TYPES[x.type][1]))),
      h('button', { class: 'star' + (x.fav ? ' on' : ''), title: x.fav ? 'Quitar de favoritos' : 'Añadir a favoritos', onclick: () => changed(() => { x.fav = !x.fav; }) }, icon('star')),
      h('button', { class: 'btn outline', onclick: () => editItem(x) }, icon('pencil'), 'Editar'),
      h('button', { class: 'icon-btn', title: 'Más', onclick: (e) => menuPopover(e.currentTarget, itemMenu(x), { align: 'end' }) }, icon('ellipsis'))),
    iss.length ? h('div', { class: 'warnbox' }, icon('triangle-alert'), h('div', {}, iss.map((i) => h('div', {}, _t(ISSUE_TXT[i]))), h('button', { class: 'link-btn', onclick: () => editItem(x, null, true) }, 'Cambiarla por una segura'))) : null,
    card,
    rows.filter(Boolean).length || totpBox ? h('div', { class: 'dcard' }, rows.filter(Boolean), totpBox) : null,
    x.notes ? h('div', { class: 'dcard notes' }, h('small', {}, 'Notas'), h('p', { 'data-i18n-skip': '' }, x.notes)) : null,
    hist,
    h('div', { class: 'dfoot' }, [_t('Creado el {0}', fmtDate(x.created)), x.updated ? _t('modificado el {0}', fmtDate(x.updated)) : null].filter(Boolean).join(' · '))));
}
const fmtDate = (s) => new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
function cardBrand(n) {
  const d = String(n || '').replace(/\D/g, '');
  if (/^4/.test(d)) return 'Visa'; if (/^(5[1-5]|2[2-7])/.test(d)) return 'Mastercard'; if (/^3[47]/.test(d)) return 'Amex';
  if (/^6(011|5)/.test(d)) return 'Discover'; return d ? _t('Tarjeta') : '';
}

/* ---------- Editar */
async function editItem(x = null, type = 'login', regen = false) {
  const isNew = !x;
  const w = x ? structuredClone(x) : { id: uid(), type, title: '', fav: view === 'fav', username: '', password: '', url: '', totp: '', notes: '', created: new Date().toISOString() };
  const T = w.type;
  const inp = (k, ph, o = {}) => h('input', { class: 'input' + (o.mono ? ' mono' : ''), value: w[k] || '', placeholder: _t(ph), spellcheck: 'false', autocomplete: 'off', oninput: (e) => { w[k] = e.target.value; o.on?.(e); }, ...(o.attrs || {}) });
  const f = (label, el) => h('div', { class: 'field' }, h('label', {}, label), el);
  const body = h('div', { class: 'ed' });
  const title = inp('title', T === 'login' ? 'Por ejemplo: Gmail, Amazon, el banco…' : T === 'card' ? 'Por ejemplo: Visa del banco' : T === 'wifi' ? 'Por ejemplo: Wi-Fi de casa' : 'Título');
  body.append(f(_t('Nombre'), title));
  let pwBox = null;
  if (T === 'login' || T === 'wifi') {
    const p = pwInput(_t('Contraseña'), { value: w.password });
    const m = h('div', {}, meter(w.password));
    p.inp.addEventListener('input', () => { w.password = p.inp.value; m.replaceChildren(meter(w.password)); });
    const gen = h('button', { class: 'btn outline', type: 'button', onclick: async () => { const r = await openGenerator(true); if (r) { p.inp.value = r; p.inp.type = 'text'; w.password = r; m.replaceChildren(meter(r)); } } }, icon('wand-sparkles'), 'Generar');
    pwBox = h('div', { class: 'field' }, h('label', {}, _t('Contraseña')), h('div', { class: 'pw-row' }, p.el, gen), m);
    if (regen) setTimeout(() => gen.click(), 60);
  }
  if (T === 'login') {
    const url = inp('url', 'https://…', { on: () => { if (!w.title || title.dataset.auto) { const d = domainOf(w.url); if (d) { title.value = w.title = d.split('.').slice(-2, -1)[0]?.replace(/^./, (c) => c.toUpperCase()) || d; title.dataset.auto = '1'; } } } });
    body.append(f(_t('Usuario o correo'), inp('username', 'nombre@ejemplo.com')), pwBox, f(_t('Web'), url),
      f(_t('Clave 2FA (opcional)'), inp('totp', 'Clave secreta o enlace otpauth://', { mono: true })));
  } else if (T === 'card') {
    body.append(f(_t('Titular'), inp('holder', 'Como aparece en la tarjeta')),
      f(_t('Número'), inp('number', '0000 0000 0000 0000', { mono: true, attrs: { inputmode: 'numeric' }, on: (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 19); e.target.value = v.replace(/(.{4})/g, '$1 ').trim(); w.number = e.target.value; } })),
      h('div', { class: 'ed-grid3' }, f(_t('Caduca'), inp('exp', 'MM/AA', { mono: true, on: (e) => { let v = e.target.value.replace(/\D/g, '').slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2); e.target.value = v; w.exp = v; } })),
        f(_t('CVV'), inp('cvv', '123', { mono: true, attrs: { type: 'password', inputmode: 'numeric', maxlength: 4 } })), f(_t('PIN'), inp('pin', '••••', { mono: true, attrs: { type: 'password', inputmode: 'numeric', maxlength: 8 } }))));
  } else if (T === 'wifi') {
    const secSel = h('select', { class: 'select', value: w.security || 'WPA2', onchange: (e) => { w.security = e.target.value; } }, ['WPA3', 'WPA2', 'WPA', 'WEP', _t('Abierta')].map((s) => h('option', { value: s }, s)));
    w.security ||= 'WPA2';
    body.append(f(_t('Nombre de la red (SSID)'), inp('ssid', 'MiCasa_5G')), pwBox, f(_t('Seguridad'), secSel));
  }
  const notes = h('textarea', { class: 'input', rows: T === 'note' ? 9 : 3, value: w.notes || '', spellcheck: 'false', placeholder: _t(T === 'note' ? 'Escribe aquí tu nota privada…' : 'Notas'), oninput: (e) => { w.notes = e.target.value; } });
  body.append(f(_t('Notas'), notes));
  const ok = await modal({ title: isNew ? _t('Nuevo: {0}', _t(TYPES[T][1])) : _t('Editar: {0}', x.title), icon: TYPES[T][0], body, wide: true, cls: 'ed-modal',
    actions: [{ label: 'Cancelar', value: false }, { label: 'Guardar', primary: true, onClick: () => {
      if (!w.title.trim()) w.title = T === 'login' ? domainOf(w.url) || w.username : T === 'wifi' ? w.ssid : '';
      if (!w.title.trim()) { toast('Ponle un nombre', 'info'); return false; }
      if (w.totp) { try { V.parseTotp(w.totp); } catch { toast('La clave 2FA no es válida', 'error'); return false; } }
      return true;
    } }] });
  if (!ok) return;
  w.title = w.title.trim(); w.updated = new Date().toISOString();
  if (x && x.password && w.password !== x.password) { w.history = [...(x.history || []), { value: x.password, at: x.pwChanged || x.updated || x.created }].slice(-10); w.pwChanged = w.updated; }
  if (isNew) w.pwChanged = w.created;
  await changed(() => { if (isNew) data.items.push(w); else Object.assign(x, w); sel = w.id; if (!list().includes(isNew ? w : x)) view = 'all'; q = ''; });
  toast(isNew ? 'Guardado en la bóveda' : 'Cambios guardados', 'ok', 'shield-check');
}

/* ---------- Generador */
let genOpts = { mode: 'password', length: 20, lower: true, upper: true, digits: true, symbols: true, avoidAmbiguous: false, words: 6, sep: '-', capitalize: true, number: true };
async function openGenerator(pick = false) {
  let cur = null;
  const out = h('div', { class: 'gen-out mono', 'data-i18n-skip': '' });
  const m = h('div', {});
  const regen = () => {
    cur = genOpts.mode === 'password' ? V.generatePassword(genOpts) : V.generatePassphrase({ ...genOpts, lang: isEN() ? 'en' : 'es' });
    out.replaceChildren(...[...cur.value].map((ch) => h('span', { class: /\d/.test(ch) ? 'd' : /[A-Za-z]/.test(ch) ? '' : 's' }, ch)));
    m.replaceChildren(meter(cur.value, cur), h('small', { class: 'bits' }, _t('{0} bits de entropía', cur.bits)));
    astro.store.set('vault-gen', genOpts);
  };
  const opts = h('div', { class: 'gen-opts' });
  const chk = (k, l) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: genOpts[k], onchange: (e) => { genOpts[k] = e.target.checked; regen(); } }), _t(l));
  const range = (k, min, max, l) => { const val = h('b', {}, genOpts[k]); return h('div', { class: 'rng' }, h('span', {}, _t(l)), h('input', { type: 'range', min, max, value: genOpts[k], oninput: (e) => { genOpts[k] = +e.target.value; val.textContent = e.target.value; regen(); } }), val); };
  const paintOpts = () => opts.replaceChildren(...(genOpts.mode === 'password'
    ? [range('length', 8, 64, 'Longitud'), h('div', { class: 'chks' }, chk('upper', 'Mayúsculas (A-Z)'), chk('lower', 'Minúsculas (a-z)'), chk('digits', 'Números (0-9)'), chk('symbols', 'Símbolos (!@#…)'), chk('avoidAmbiguous', 'Evitar parecidos (l, 1, O, 0)'))]
    : [range('words', 3, 10, 'Palabras'), h('div', { class: 'chks' }, chk('capitalize', 'Mayúscula inicial'), chk('number', 'Añadir un número'),
      h('label', { class: 'chk' }, _t('Separar con'), h('select', { class: 'select sm', value: genOpts.sep, onchange: (e) => { genOpts.sep = e.target.value; regen(); } }, ['-', '.', '_', ' ', ''].map((s) => h('option', { value: s }, s === ' ' ? _t('espacio') : s === '' ? _t('ninguno') : s)))))]));
  const seg = h('div', { class: 'seg' }, [['password', 'Contraseña'], ['phrase', 'Frase de palabras']].map(([k, l]) => h('button', { class: genOpts.mode === k ? 'on' : '', onclick: (e) => { genOpts.mode = k; seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget)); paintOpts(); regen(); } }, _t(l))));
  paintOpts(); regen();
  const body = h('div', { class: 'gen' }, seg, h('div', { class: 'gen-box' }, out, h('button', { class: 'icon-btn', title: 'Otra', onclick: regen }, icon('refresh-cw'))), m, opts);
  const r = await modal({ title: 'Generador de contraseñas', icon: 'wand-sparkles', body, cls: 'gen-modal',
    actions: pick ? [{ label: 'Cancelar', value: null }, { label: 'Usar esta', primary: true, onClick: () => cur.value }]
      : [{ label: 'Cerrar', value: null }, { label: 'Copiar', primary: true, onClick: () => { copy(cur.value, 'Contraseña'); return null; } }] });
  return r || null;
}

/* ---------- Ajustes */
async function openSettings() {
  if (!key) return;
  const sel = (k, opts) => h('select', { class: 'select', value: String(settings[k]), onchange: (e) => { settings[k] = +e.target.value || 0; astro.store.set('vault-settings', settings); render(); } },
    opts.map(([v, l]) => h('option', { value: String(v) }, l)));
  const body = h('div', { class: 'col' },
    h('div', { class: 'field' }, h('label', {}, 'Bloquear tras un tiempo sin usarla'), sel('autoLock', [[1, _t('1 minuto')], [2, _t('{0} minutos', 2)], [5, _t('{0} minutos', 5)], [10, _t('{0} minutos', 10)], [15, _t('{0} minutos', 15)], [30, _t('{0} minutos', 30)], [60, _t('1 hora')], [0, _t('Nunca')]])),
    h('div', { class: 'field' }, h('label', {}, 'Borrar del portapapeles lo copiado tras'), sel('clipSeconds', [[10, _t('{0} segundos', 10)], [20, _t('{0} segundos', 20)], [30, _t('{0} segundos', 30)], [60, _t('1 minuto')], [0, _t('Nunca')]])),
    h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: settings.lockOnBlur, onchange: (e) => { settings.lockOnBlur = e.target.checked; astro.store.set('vault-settings', settings); } }), _t('Bloquear al cambiar a otra ventana')),
    h('div', { class: 'set-acts' },
      h('button', { class: 'btn outline', onclick: () => changeMaster() }, icon('key-round'), 'Cambiar la contraseña maestra'),
      h('button', { class: 'btn outline', onclick: () => importCSV() }, icon('download'), 'Importar (CSV del navegador, Bitwarden, 1Password…)'),
      h('button', { class: 'btn outline', onclick: () => exportBackup() }, icon('save'), 'Copia de seguridad cifrada (.avault)'),
      h('button', { class: 'btn outline', onclick: () => importBackup() }, icon('archive-restore'), 'Restaurar una copia (.avault)'),
      h('button', { class: 'btn danger', onclick: () => exportPlainCSV() }, icon('file-warning'), 'Exportar sin cifrar (CSV)…')),
    h('p', { class: 'muted small' }, _t('Cifrado: AES-256-GCM · Clave: PBKDF2-SHA256 con {0} iteraciones · Último guardado: {1}', V.KDF_ITERATIONS.toLocaleString(locale()), new Date(blob.saved).toLocaleString(locale()))));
  await modal({ title: 'Ajustes', icon: 'settings', body, actions: [{ label: 'Cerrar', primary: true, value: true }] });
}
async function askMaster(title, text) {
  const p = pwInput(_t('Contraseña maestra'));
  const r = await modal({ title, icon: 'lock', body: h('div', { class: 'col' }, text ? h('p', { style: { margin: 0 } }, text) : null, p.el),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Continuar', primary: true, onClick: () => p.inp.value }] });
  if (r == null) return false;
  try { await V.open(blob, r); return true; } catch { toast('Contraseña incorrecta', 'error'); return false; }
}
async function changeMaster() {
  const cur = pwInput(_t('Contraseña actual')); const a = pwInput(_t('Nueva contraseña maestra')); const b = pwInput(_t('Repite la nueva'));
  const m = h('div', {}, meter(''));
  a.inp.addEventListener('input', () => m.replaceChildren(meter(a.inp.value)));
  const r = await modal({ title: 'Cambiar la contraseña maestra', icon: 'key-round', body: h('div', { class: 'col' }, cur.el, a.el, m, b.el),
    actions: [{ label: 'Cancelar', value: false }, { label: 'Cambiar', primary: true, onClick: async () => {
      try { await V.open(blob, cur.inp.value); } catch { toast('La contraseña actual no es correcta', 'error'); return false; }
      if (a.inp.value.length < 10 || V.strength(a.inp.value).score < 2) { toast('La nueva contraseña es demasiado débil', 'error'); return false; }
      if (a.inp.value !== b.inp.value) { toast('Las dos contraseñas no coinciden.', 'error'); return false; }
      return true;
    } }] });
  if (!r) return;
  ({ key, kdf } = await V.newKey(a.inp.value)); await save();
  toast('Contraseña maestra cambiada', 'ok', 'shield-check');
}
async function exportBackup() {
  await save();
  const r = await astro.file.save({ defaultName: _t('Copia de AstroVault {0}', new Date().toISOString().slice(0, 10)) + '.avault', filters: [{ name: 'AstroVault', extensions: ['avault'] }], data: JSON.stringify(blob) });
  if (r) toast('Copia cifrada guardada. Para abrirla hará falta tu contraseña maestra.', 'ok', 'save');
}
async function importBackup(f) {
  f ||= await astro.file.open({ filters: [{ name: 'AstroVault', extensions: ['avault'] }] });
  if (!f) return;
  let b;
  try { b = JSON.parse(decodeText(f.data)); if (b.format !== 'astrovault') throw new Error(); } catch { toast('El archivo no es una copia de AstroVault', 'error'); return; }
  const p = pwInput(_t('Contraseña de la copia'));
  const pw = await modal({ title: 'Restaurar copia', icon: 'archive-restore', body: h('div', { class: 'col' }, h('p', { style: { margin: 0 } }, key ? 'Los elementos de la copia se añadirán a tu bóveda.' : 'La copia pasará a ser tu bóveda. Se abrirá con la contraseña con la que se creó.'), p.el),
    actions: [{ label: 'Cancelar', value: null }, { label: 'Restaurar', primary: true, onClick: () => p.inp.value }] });
  if (pw == null) return;
  let r;
  try { r = await V.open(b, pw); } catch { toast('Contraseña incorrecta', 'error'); return; }
  if (key) {
    const ids = new Set(data.items.map((x) => x.id)); const add = r.data.items.filter((x) => !ids.has(x.id));
    await changed(() => { data.items.push(...add); });
    toast(_t('{0} elementos añadidos', add.length), 'ok', 'archive-restore');
  } else {
    blob = b; ({ key, kdf, data } = r); await save(); await astro.store.set('vault-hint', data.hint || null); lastActivity = Date.now(); render();
    toast('Copia restaurada', 'ok', 'archive-restore');
  }
}
async function exportPlainCSV() {
  if (!(await askMaster('Exportar sin cifrar', 'El archivo CSV tendrá todas tus contraseñas a la vista. Guárdalo solo un momento y bórralo después de usarlo.'))) return;
  const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['name', 'url', 'username', 'password', 'totp', 'note', 'type'], ...data.items.map((x) => [x.title, x.url || '', x.username || x.ssid || '', x.password || '', x.totp || '',
    [x.notes, x.number ? 'Card: ' + x.number + ' ' + (x.exp || '') + ' ' + (x.holder || '') : ''].filter(Boolean).join('\n'), x.type])];
  const r = await astro.file.save({ defaultName: 'astrovault-export.csv', filters: [{ name: 'CSV', extensions: ['csv'] }], data: rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n', recent: false });
  if (r) toast('Exportado. Recuerda borrar el archivo cuando termines.', 'info', 'file-warning');
}

/* ---------- Importar CSV (Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, LastPass, KeePass…) */
function parseCSV(text) {
  const t = text.replace(/^﻿/, ''); const rows = []; let row = []; let cur = ''; let inq = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inq) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++; } else inq = false; } else cur += ch; }
    else if (ch === '"') inq = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
function itemsFromCSV(text) {
  const rows = parseCSV(text); if (rows.length < 2) return [];
  const head = rows[0].map((x) => norm(x).trim());
  const col = (...names) => head.findIndex((x) => names.includes(x));
  const c = {
    title: col('name', 'title', 'nombre', 'account', 'item name'), url: col('url', 'login_uri', 'website', 'web site', 'uri', 'urls'),
    user: col('username', 'login_username', 'user name', 'login name', 'usuario', 'email', 'login'), pass: col('password', 'login_password', 'contrasena', 'contraseña'),
    totp: col('totp', 'login_totp', 'otpauth', 'otp', 'one-time password'), notes: col('note', 'notes', 'extra', 'notas', 'comments'), fav: col('favorite', 'fav'), type: col('type'),
  };
  if (c.pass < 0 && c.notes < 0) return [];
  return rows.slice(1).map((r) => {
    const g = (i) => (i >= 0 ? (r[i] || '').trim() : '');
    const type = g(c.type).toLowerCase();
    const x = { id: uid(), type: type === 'note' || type === 'securenote' ? 'note' : 'login', title: g(c.title) || domainOf(g(c.url)) || g(c.user), username: g(c.user), password: g(c.pass), url: g(c.url),
      totp: g(c.totp), notes: g(c.notes), fav: /^(1|true|yes|si)$/i.test(g(c.fav)), created: new Date().toISOString() };
    x.pwChanged = x.created;
    return x;
  }).filter((x) => x.title || x.password);
}
async function importCSV(f) {
  if (!key) return;
  f ||= await astro.file.open({ filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (!f) return;
  const items = itemsFromCSV(decodeText(f.data));
  if (!items.length) { toast('No se encontraron contraseñas en el archivo', 'info'); return; }
  const have = new Set(data.items.map((x) => [x.url, x.username, x.password].join('\u0000')));
  const add = items.filter((x) => !have.has([x.url, x.username, x.password].join('\u0000')));
  await changed(() => { data.items.push(...add); view = 'all'; sel = add[0]?.id || sel; });
  await modal({ title: 'Importación completada', icon: 'shield-check', body: h('div', { class: 'col' },
    h('p', { style: { margin: 0 } }, _t('Se han guardado {0} elementos en la bóveda ({1} ya estaban).', add.length, items.length - add.length)),
    h('div', { class: 'warnbox' }, icon('triangle-alert'), h('div', {}, h('b', {}, 'Borra ahora el archivo CSV'), h('div', {}, _t('«{0}» tiene tus contraseñas sin cifrar. Elimínalo y vacía la papelera.', f.name))))),
  actions: [{ label: 'Entendido', primary: true, value: true }] });
}

/* ============================================================ Bloqueo automático y atajos */
['mousemove', 'keydown', 'mousedown', 'wheel'].forEach((ev) => window.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));
setInterval(() => { if (key && settings.autoLock && Date.now() - lastActivity > settings.autoLock * 60e3) lock(_t('Bloqueada por inactividad')); }, 5000);
window.addEventListener('blur', () => { if (key && settings.lockOnBlur) setTimeout(() => { if (!document.hasFocus()) lock(); }, 400); });
function openPalette() {
  if (!key) return;
  commandPalette([
    ...Object.entries(TYPES).map(([k, [ic, l]]) => ({ label: _t('Nuevo: {0}', _t(l)), icon: ic, run: () => editItem(null, k) })),
    { label: 'Generador de contraseñas', icon: 'wand-sparkles', run: () => openGenerator() },
    { label: 'Salud de contraseñas', icon: 'shield-alert', run: () => { view = 'health'; render(); } },
    ...data.items.map((x) => ({ label: x.title, icon: TYPES[x.type][0], run: () => { view = 'all'; q = ''; sel = x.id; render(); } })),
    { label: 'Importar contraseñas…', icon: 'download', run: () => importCSV() },
    { label: 'Copia de seguridad cifrada', icon: 'save', run: () => exportBackup() },
    { label: 'Ajustes', icon: 'settings', run: () => openSettings() },
    { label: 'Bloquear', icon: 'lock', run: () => lock() },
  ]);
}
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase();
  if (mod && k === 'l') { e.preventDefault(); lock(); return; }
  if (!key || document.querySelector('.modal-backdrop')) return;
  if (mod && k === 'n') { e.preventDefault(); editItem(null, TYPES[view] ? view : 'login'); return; }
  if (mod && k === 'k') { e.preventDefault(); openPalette(); return; }
  if (mod && k === 'f') { e.preventDefault(); root.querySelector('.search')?.focus(); return; }
  if (mod && k === 'g') { e.preventDefault(); openGenerator(); return; }
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
  const x = data.items.find((y) => y.id === sel);
  if (mod && k === 'c' && !typing && x?.password && !window.getSelection()?.toString()) { e.preventDefault(); copy(x.password, 'Contraseña', x); return; }
  if (mod && k === 'b' && !typing && x?.username) { e.preventDefault(); copy(x.username, 'Usuario'); return; }
  if (typing || mod) return;
  const items = visible(); const i = items.findIndex((y) => y.id === sel);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]; if (n) { sel = n.id; reveal = false; render(); root.querySelector(`[data-id="${n.id}"]`)?.scrollIntoView({ block: 'nearest' }); } }
  if (x && k === 'e') { e.preventDefault(); editItem(x); }
  if (x && e.key === 'Delete') { e.preventDefault(); removeItem(x); }
  if (e.key === '/') { e.preventDefault(); root.querySelector('.search')?.focus(); }
});
window.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault();
  const file = { name: f.name, data: new Uint8Array(await f.arrayBuffer()) };
  if (extOf(f.name) === 'avault') importBackup(file); else if (key) importCSV(file);
});

/* ============================================================ Arranque */
settings = { ...settings, ...((await astro.store.get('vault-settings')) || {}) };
genOpts = { ...genOpts, ...((await astro.store.get('vault-gen')) || {}) };
blob = await astro.store.get('vault-blob');
render();
astro.onOpenFile(async (p) => { try { importBackup(await astro.file.read(p)); } catch (err) { toast(err.message, 'error'); } });
const pendingPath = await astro.pendingFile();
if (pendingPath) { try { importBackup(await astro.file.read(pendingPath)); } catch (err) { toast(err.message, 'error'); } }

function demoItems() {
  const d = (o) => ({ id: uid(), fav: false, username: '', password: '', url: '', totp: '', notes: '', created: new Date(Date.now() - (o.age || 30) * 864e5).toISOString(), pwChanged: new Date(Date.now() - (o.age || 30) * 864e5).toISOString(), ...o });
  return [
    d({ type: 'login', title: 'Gmail', url: 'https://mail.google.com', username: 'lucia.fernandez@ejemplo.com', password: V.generatePassword({ length: 20 }).value, fav: true, totp: 'JBSWY3DPEHPK3PXP' }),
    d({ type: 'login', title: 'Amazon', url: 'https://www.amazon.es', username: 'lucia.fernandez@ejemplo.com', password: 'Verano2019', age: 900 }),
    d({ type: 'login', title: 'Banco', url: 'https://banco.ejemplo.com', username: '12345678Z', password: V.generatePassphrase({ words: 6 }).value, fav: true, notes: 'Teléfono de atención: 900 000 000' }),
    d({ type: 'login', title: 'Netflix', url: 'https://www.netflix.com', username: 'lucia.fernandez@ejemplo.com', password: 'Verano2019' }),
    d({ type: 'login', title: 'GitHub', url: 'https://github.com', username: 'lucia-dev', password: V.generatePassword({ length: 24 }).value, totp: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ' }),
    d({ type: 'login', title: 'Spotify', url: 'https://open.spotify.com', username: 'lucia.fernandez@ejemplo.com', password: 'qwerty123' }),
    d({ type: 'card', title: 'Visa del banco', holder: 'LUCIA FERNANDEZ', number: '4111 1111 1111 1111', exp: '08/29', cvv: '123', pin: '4321' }),
    d({ type: 'wifi', title: 'Wi-Fi de casa', ssid: 'MiCasa_5G', password: V.generatePassword({ length: 16, symbols: false }).value, security: 'WPA2' }),
    d({ type: 'note', title: 'Códigos de recuperación', notes: '7F3K-29QD\nM8XT-44LP\nZ2RB-91HC\nQ6WN-08JV' }),
  ];
}
globalThis.__astroTest = {
  V, state: () => ({ locked: !key, hasVault: !!blob, items: data?.items.length ?? null, view, sel }), data: () => data, blob: () => blob,
  lock, render, setView: (v) => { view = v; render(); }, select: (id) => { sel = id; render(); }, itemsFromCSV, issues,
  loadDemo: async () => { await changed(() => { data.items.push(...translateDeep(demoItems())); sel = data.items[0].id; }); },
  settings: () => settings, setSettings: (s) => { Object.assign(settings, s); },
};
