import './installer.css';
import { h, icon, modal, toast, applyTheme } from '../shared/ui.js';
import { APPS, SUITE, appIconSVG, suiteIconSVG, iconDataURL } from '../shared/brand.js';

const I = window.installer || mockInstaller();
const ICON = (id) => iconDataURL(id === 'suite' ? suiteIconSVG() : appIconSVG(id));
const IDS = Object.keys(APPS);
const fmtSize = (b) => (!b ? '—' : b > 1e9 ? (b / 1e9).toFixed(2).replace('.', ',') + ' GB' : Math.round(b / 1e6) + ' MB');
const STEPS = ['Bienvenida', 'Componentes', 'Opciones', 'Instalación', 'Listo'];

const S = {
  step: 0, info: null, releases: [], release: null, sums: {}, sel: new Set(['writer', 'sheets', 'slides', 'notes']),
  dir: '', opts: { desktop: true, startMenu: true, associate: true, launch: true }, accepted: false, useLocal: false,
  netError: null, progress: {}, results: null, mode: 'install', theme: 'system',
};

/* ------------------------------------------------------------ Esqueleto */
document.documentElement.classList.add('platform-' + I.platform);
const stepsEl = h('div', { class: 'steps' });
const content = h('div', { class: 'content' });
const footer = h('div', { class: 'footer' });
const crumb = h('span', { class: 'crumb' });
const starCanvas = h('canvas');
const shell = h('div', { class: 'shell' },
  h('aside', { class: 'side' }, starCanvas, h('div', { class: 'glow' }), h('div', { class: 'glow b' }),
    h('div', { class: 'side-inner' },
      h('div', { class: 'brand' }, h('img', { src: ICON('suite') }), h('div', {}, h('h1', {}, SUITE.name), h('p', {}, SUITE.tagline))),
      stepsEl,
      h('div', { class: 'side-foot' }, h('span', { id: 'ver' }, ''), h('a', { onclick: () => I.openExternal(`https://github.com/${'AstroSoftwareMoon/AstroOffice'}/releases`) }, 'Ver todas las versiones en GitHub ↗')))),
  h('main', { class: 'main' },
    h('div', { class: 'topbar' }, crumb,
      h('button', { class: 'wc', title: 'Tema claro/oscuro', onclick: toggleTheme }, icon('sun-moon', 16)),
      h('button', { class: 'wc', title: 'Minimizar', onclick: () => I.minimize() }, icon('minus', 16)),
      h('button', { class: 'wc close', title: 'Cerrar', onclick: () => I.close() }, icon('x', 16))),
    content, footer));
document.getElementById('app').append(shell);

function toggleTheme() {
  const order = ['system', 'dark', 'light'];
  S.theme = order[(order.indexOf(S.theme) + 1) % 3];
  try { localStorage.setItem('inst-theme', S.theme); } catch { /* sin almacenamiento */ }
  applyTheme(S.theme);
}
try { S.theme = localStorage.getItem('inst-theme') || 'system'; } catch { /* sin almacenamiento */ }
applyTheme(S.theme);

/* ------------------------------------------------------------ Estrellas animadas */
(function stars() {
  const ctx = starCanvas.getContext('2d');
  let w; let hh; let pts = [];
  const resize = () => {
    w = starCanvas.width = starCanvas.offsetWidth * devicePixelRatio; hh = starCanvas.height = starCanvas.offsetHeight * devicePixelRatio;
    pts = Array.from({ length: 140 }, () => ({ x: Math.random() * w, y: Math.random() * hh, r: Math.random() * 1.4 + 0.2, s: Math.random() * 0.25 + 0.05, p: Math.random() * 6 }));
  };
  resize(); addEventListener('resize', resize);
  const tick = (t) => {
    ctx.clearRect(0, 0, w, hh);
    for (const p of pts) {
      p.y -= p.s; if (p.y < 0) { p.y = hh; p.x = Math.random() * w; }
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t / 1200 + p.p));
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * devicePixelRatio, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();

/* ------------------------------------------------------------ Datos */
function assetFor(id) {
  if (!S.release) return null;
  const name = `${APPS[id].name}-${S.release.version}-${S.info.platform}-${S.info.arch}.zip`;
  return S.release.assets.find((a) => a.name === name) || null;
}
function standaloneFor(id) {
  if (!S.release) return null;
  const n = APPS[id].name;
  const re = { win: new RegExp(`^${n}-Setup-.*-win-.*\\.exe$`), mac: new RegExp(`^${n}-.*-mac-${S.info.arch}\\.dmg$`), linux: new RegExp(`^${n}-.*-linux-.*\\.AppImage$`) }[S.info.platform];
  return S.release.assets.find((a) => re.test(a.name)) || null;
}
function source(id) {
  const local = S.info.local[id];
  if (local && (S.useLocal || !assetFor(id))) return { kind: 'local', size: local.size, version: local.version, localPath: local.path };
  const a = assetFor(id);
  if (a) return { kind: 'net', size: a.size, version: S.release.version, url: a.url, name: a.name };
  return null;
}
function selectedAvailable() { return [...S.sel].filter((id) => source(id)); }
function totals() {
  const ids = selectedAvailable();
  const dl = ids.reduce((s, id) => s + (source(id).kind === 'net' ? source(id).size : 0), 0);
  const disk = ids.reduce((s, id) => s + source(id).size * 2.3, 0);
  return { ids, dl, disk };
}

/* ------------------------------------------------------------ Navegación */
function go(step) { S.step = step; render(); }
function renderSteps() {
  const labels = S.mode === 'uninstall' ? ['Desinstalar', 'Listo'] : STEPS;
  const idx = S.mode === 'uninstall' ? (S.results ? 1 : 0) : S.step;
  stepsEl.replaceChildren(...labels.map((l, i) => h('div', { class: 'step' + (i === idx ? ' active' : i < idx ? ' done' : '') },
    h('span', { class: 'num' }, i < idx ? icon('check', 14) : String(i + 1)), l)));
  crumb.textContent = `Paso ${idx + 1} de ${labels.length} · ${labels[idx]}`;
}
function footerBtns(...btns) { footer.replaceChildren(...btns.filter(Boolean)); }
function render() {
  renderSteps();
  const screens = [welcome, components, options, progress, finish];
  const el = S.mode === 'uninstall' ? uninstallScreen() : screens[S.step]();
  el.classList.add('screen');
  content.replaceChildren(el);
  content.scrollTop = 0;
}

/* ------------------------------------------------------------ 1. Bienvenida */
function welcome() {
  const installedIds = Object.keys(S.info.installed);
  const relSel = h('select', { class: 'select', style: { width: '100%' } },
    S.releases.length ? S.releases.map((r, i) => h('option', { value: i, selected: r === S.release }, `${r.name}${r.prerelease ? ' (preliminar)' : i === 0 ? ' · última' : ''}`)) : [h('option', {}, 'Sin versiones publicadas')]);
  relSel.addEventListener('change', async () => { S.release = S.releases[+relSel.value]; S.sums = await I.checksums(S.release).catch(() => ({})); render(); });
  const localN = Object.keys(S.info.local).length;
  const srcChip = S.loadingReleases ? h('span', { class: 'chip' }, (() => { const i = icon('loader-circle'); i.classList.add('spin'); return i; })(), 'Buscando la última versión…')
    : S.netError
      ? h('div', {}, h('span', { class: 'chip ' + (localN ? 'warn' : 'err') }, icon(localN ? 'hard-drive' : 'wifi-off'), localN ? `Sin conexión · ${localN} paquetes locales` : 'No se pudo conectar con GitHub'),
        h('div', { class: 'note', style: { marginTop: '6px' } }, S.netError),
        h('button', { class: 'btn outline', style: { marginTop: '8px', height: '30px' }, onclick: () => loadReleases() }, icon('rotate-ccw'), 'Reintentar'))
      : S.release ? h('span', { class: 'chip ok' }, icon('cloud-download'), 'Descarga desde GitHub Releases') : h('span', { class: 'chip warn' }, icon('package-x'), 'Aún no hay versiones publicadas');
  // Botón grande: un solo clic acepta (o retira) la licencia.
  const lic = h('button', { id: 'accept-license', class: 'accept-btn' + (S.accepted ? ' on' : ''), type: 'button', 'aria-pressed': String(!!S.accepted),
    onclick: () => { S.accepted = !S.accepted; render(); } },
  h('span', { class: 'tick' }, icon('check', 16)), h('span', {}, S.accepted ? 'Licencia aceptada' : 'He leído y acepto la licencia'));
  const box = h('div', {},
    h('div', { class: 'hero' }, h('h2', {}, 'Bienvenido a AstroOffice'),
      h('p', {}, 'Instala solo lo que necesitas: procesador de textos, hojas de cálculo, presentaciones, notas, correo, agenda, editor de video y editor de imágenes. Podrás añadir o quitar apps cuando quieras.'),
      h('div', { class: 'app-row' }, IDS.map((id) => h('img', { src: ICON(id), title: APPS[id].name })))),
    installedIds.length ? h('div', { class: 'installed-banner' }, icon('circle-check'),
      h('div', { class: 'grow' }, h('b', {}, `${SUITE.name} ya está instalado`), h('div', { style: { fontSize: '12px', color: 'var(--text-3)' } }, `${installedIds.length} apps en ${S.info.dir}`)),
      h('button', { class: 'btn outline', onclick: () => { S.mode = 'uninstall'; render(); } }, icon('trash-2'), 'Desinstalar')) : null,
    h('div', { class: 'info-grid' },
      h('div', { class: 'card' }, h('h4', {}, icon('tag', 15), 'Versión'), relSel, h('div', { style: { marginTop: '10px' } }, srcChip)),
      h('div', { class: 'card' }, h('h4', {}, icon('monitor', 15), 'Tu equipo'),
        h('div', { style: { fontWeight: 600 } }, { win: 'Windows', mac: 'macOS', linux: 'Linux' }[S.info.platform] + ' · ' + S.info.arch),
        h('div', { style: { color: 'var(--text-3)', fontSize: '12px', marginTop: '4px' } }, S.info.os),
        S.info.free ? h('div', { style: { color: 'var(--text-3)', fontSize: '12px', marginTop: '4px' } }, 'Espacio libre: ' + fmtSize(S.info.free)) : null,
        localN ? h('label', { class: 'license', style: { marginTop: '8px' } }, (() => { const c = h('input', { type: 'checkbox', checked: S.useLocal }); c.onchange = () => { S.useLocal = c.checked; }; return c; })(), `Usar paquetes locales (${localN})`) : null)),
    h('div', { class: 'accept-row' }, lic, h('a', { class: 'lic-link', onclick: (e) => { e.preventDefault(); showLicense(); } }, icon('scale', 14), 'Leer la licencia MIT')));
  footerBtns(h('span', { class: 'summary' }, `Instalador v${S.info.version}`), h('div', { class: 'grow' }),
    h('button', { class: 'btn outline', onclick: () => I.close() }, 'Cancelar'),
    h('button', { class: 'btn primary', title: S.accepted ? '' : 'Al continuar aceptas la licencia MIT', onclick: () => { S.accepted = true; go(1); } }, installedIds.length ? 'Modificar instalación' : S.accepted ? 'Comenzar' : 'Aceptar y comenzar', icon('arrow-right')));
  return box;
}
function showLicense() {
  modal({ title: 'Licencia MIT', icon: 'scale', wide: true, body: h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px', margin: 0 } }, `MIT License

Copyright (c) 2026 AstroSoftwareMoon

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`),
  actions: [{ label: 'Acepto', primary: true, value: true }] }).then((ok) => { if (ok) { S.accepted = true; render(); } });
}

/* ------------------------------------------------------------ 2. Componentes */
function components() {
  const sum = h('span', { class: 'summary' });
  const nextBtn = h('button', { class: 'btn primary', onclick: () => go(2) }, 'Siguiente', icon('arrow-right'));
  const refresh = () => {
    const t = totals();
    sum.textContent = t.ids.length ? `${t.ids.length} apps · ${fmtSize(t.dl)} de descarga · ~${fmtSize(t.disk)} en disco` : 'Elige al menos una aplicación';
    nextBtn.disabled = !t.ids.length;
    grid.querySelectorAll('.comp').forEach((c) => c.classList.toggle('on', S.sel.has(c.dataset.id)));
  };
  const preset = (label, ic, ids) => h('button', { class: 'preset', onclick: () => { S.sel = new Set(ids.filter((id) => source(id))); refresh(); } }, icon(ic, 14), label);
  const grid = h('div', { class: 'comp-grid' }, IDS.map((id) => {
    const a = APPS[id];
    const src = source(id);
    const inst = S.info.installed[id];
    const sa = standaloneFor(id);
    const badge = !src ? h('span', { class: 'chip err' }, 'No disponible')
      : inst ? (inst.version !== src.version ? h('span', { class: 'chip warn' }, icon('arrow-up-circle'), 'Actualizar a v' + src.version) : h('span', { class: 'chip ok' }, icon('check'), 'Instalado'))
        : src.kind === 'local' ? h('span', { class: 'chip' }, icon('hard-drive'), 'Paquete local') : null;
    const card = h('div', { class: 'comp' + (src ? '' : ' disabled'), dataset: { id }, style: { '--c1': a.colors[0], '--c2': a.colors[1] } },
      h('img', { src: ICON(id) }),
      h('div', { class: 'body' },
        h('div', { class: 'title' }, a.name), h('div', { class: 'kind' }, a.kind), h('div', { class: 'desc' }, a.description),
        h('div', { class: 'meta' }, h('span', {}, icon('download', 12), ' ', fmtSize(src?.size)), badge,
          sa ? h('a', { title: 'Descargar el instalador independiente de esta app', onclick: (e) => { e.stopPropagation(); I.openExternal(sa.url); } }, 'Descargar por separado', icon('external-link')) : null)),
      h('span', { class: 'switch' }));
    card.style.setProperty('--c1', a.colors[0]); card.style.setProperty('--c2', a.colors[1]);
    if (src) card.addEventListener('click', () => { S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id); refresh(); });
    return card;
  }));
  const box = h('div', {},
    h('h2', {}, 'Elige tus aplicaciones'), h('p', { class: 'lead' }, 'Activa las apps que quieres instalar. Cada una también se puede descargar por separado desde la página de Releases.'),
    h('div', { class: 'toolbar' }, preset('Todo', 'sparkles', IDS), preset('Oficina', 'briefcase', ['writer', 'sheets', 'slides', 'notes', 'mail', 'agenda']), preset('Creativo', 'palette', ['clip', 'photo', 'slides']),
      h('button', { class: 'preset', onclick: () => { S.sel.clear(); refresh(); } }, icon('circle-off', 14), 'Ninguna')),
    grid);
  footerBtns(sum, h('div', { class: 'grow' }), h('button', { class: 'btn outline', onclick: () => go(0) }, icon('arrow-left'), 'Atrás'), nextBtn);
  for (const id of [...S.sel]) if (!source(id)) S.sel.delete(id);
  refresh();
  return box;
}

/* ------------------------------------------------------------ 3. Opciones */
function options() {
  const pathIn = h('input', { class: 'input', value: S.dir, spellcheck: false });
  pathIn.addEventListener('change', () => { S.dir = pathIn.value.trim(); });
  const opt = (key, ic, title, desc) => {
    const sw = h('span', { class: 'switch' + (S.opts[key] ? ' on' : '') });
    return h('div', { class: 'opt', onclick: () => { S.opts[key] = !S.opts[key]; sw.classList.toggle('on', S.opts[key]); } },
      h('span', { class: 'ico' }, icon(ic)), h('div', { class: 'grow' }, h('div', { class: 't' }, title), h('div', { class: 'd' }, desc)), sw);
  };
  const t = totals();
  const box = h('div', {},
    h('h2', {}, 'Opciones de instalación'), h('p', { class: 'lead' }, 'No se necesitan permisos de administrador: AstroOffice se instala solo para tu usuario.'),
    h('div', { class: 'card' }, h('h4', {}, icon('folder', 15), 'Carpeta de destino'),
      h('div', { class: 'path-row' }, pathIn, h('button', { class: 'btn outline', onclick: async () => { const d = await I.chooseDir(S.dir); if (d) { S.dir = d; pathIn.value = d; } } }, icon('folder-open'), 'Cambiar…')),
      h('div', { class: 'note' }, `Espacio necesario aproximado: ${fmtSize(t.disk)}${S.info.free ? ' · disponible: ' + fmtSize(S.info.free) : ''}`)),
    opt('desktop', 'monitor', 'Acceso directo en el escritorio', 'Un icono por cada app instalada.'),
    opt('startMenu', 'layout-grid', S.info.platform === 'win' ? 'Accesos en el menú Inicio' : S.info.platform === 'mac' ? 'Añadir a Aplicaciones' : 'Añadir al menú de aplicaciones', 'Encuéntralas desde el buscador del sistema.'),
    S.info.platform === 'win' ? opt('associate', 'file-check', 'Asociar tipos de archivo', 'Abre .awd, .asx, .asl, .acp y .aph con doble clic.') : null,
    opt('launch', 'rocket', 'Abrir al terminar', 'Lanza la primera app instalada.'),
    h('div', { class: 'card', style: { marginTop: '14px' } }, h('h4', {}, icon('package', 15), 'Se instalará'),
      h('div', { class: 'sel-apps' }, t.ids.map((id) => h('span', {}, h('img', { src: ICON(id) }), APPS[id].name, h('small', { style: { color: 'var(--text-3)' } }, ' v' + source(id).version))))));
  footerBtns(h('span', { class: 'summary' }, `${t.ids.length} apps · ${fmtSize(t.dl)} de descarga`), h('div', { class: 'grow' }),
    h('button', { class: 'btn outline', onclick: () => go(1) }, icon('arrow-left'), 'Atrás'),
    h('button', { class: 'btn primary', onclick: startInstall }, icon('download'), 'Instalar'));
  return box;
}

/* ------------------------------------------------------------ 4. Progreso */
const rows = {};
function progress() {
  const ids = Object.keys(S.progress);
  const ringFg = h('circle', {}); // se sustituye abajo por SVG real
  void ringFg;
  const ring = h('div', { class: 'ring', html: `<svg viewBox="0 0 100 100"><defs><linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#7c6cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs><circle cx="50" cy="50" r="42" fill="none" stroke="var(--surface-3)" stroke-width="10"/><circle id="rfg" cx="50" cy="50" r="42" fill="none" stroke="url(#rg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="264" stroke-dashoffset="264" style="transition:stroke-dashoffset .3s"/></svg><div class="pct">0%</div>` });
  const title = h('h3', {}, 'Instalando AstroOffice…');
  const sub = h('p', {}, 'Descargando y preparando tus aplicaciones.');
  const box = h('div', {}, h('div', { class: 'overall' }, ring, h('div', {}, title, sub)));
  for (const id of ids) {
    const bar = h('i');
    const info = h('small', {}, 'En cola');
    const st = h('span', { class: 'st' }, icon('clock'));
    const row = h('div', { class: 'prow', style: { '--c1': APPS[id].colors[0], '--c2': APPS[id].colors[1] } }, h('img', { src: ICON(id) }),
      h('div', { class: 'grow' }, h('div', { class: 'name' }, APPS[id].name, info), h('div', { class: 'bar' }, bar)), st);
    row.style.setProperty('--c1', APPS[id].colors[0]); row.style.setProperty('--c2', APPS[id].colors[1]);
    rows[id] = { row, bar, info, st };
    box.append(row);
  }
  rows._ring = ring; rows._title = title; rows._sub = sub;
  footerBtns(h('span', { class: 'summary' }, 'No cierres esta ventana durante la instalación.'), h('div', { class: 'grow' }),
    h('button', { class: 'btn outline', onclick: () => I.cancel() }, 'Cancelar'));
  return box;
}
function updateProgress(ev) {
  const p = S.progress[ev.id];
  if (!p) return;
  Object.assign(p, ev);
  const r = rows[ev.id];
  if (!r) return;
  let pct = 0; let text = '';
  switch (ev.phase) {
    case 'download': pct = ev.total ? (ev.received / ev.total) * 80 : 5; text = `Descargando ${fmtSize(ev.received)} de ${fmtSize(ev.total)}${ev.speed ? ' · ' + (ev.speed / 1e6).toFixed(1).replace('.', ',') + ' MB/s' : ''}`; r.st.replaceChildren(icon('cloud-download')); break;
    case 'verify': pct = 82; text = 'Verificando integridad (SHA-256)…'; r.st.replaceChildren(icon('shield-check')); break;
    case 'extract': pct = 84 + (ev.totalFiles ? (ev.files / ev.totalFiles) * 14 : 0); text = `Extrayendo archivos${ev.totalFiles ? ` (${ev.files}/${ev.totalFiles})` : ''}…`; r.st.replaceChildren(icon('loader-circle')); r.st.firstChild.classList.add('spin'); break;
    case 'shortcut': pct = 99; text = 'Creando accesos directos…'; break;
    case 'done': pct = 100; text = 'Instalado'; r.row.classList.add('done'); r.st.replaceChildren(icon('circle-check')); break;
    case 'error': pct = 100; text = ev.error; r.row.classList.add('error'); r.st.replaceChildren(icon('circle-alert')); break;
    default: break;
  }
  p.pct = pct;
  r.bar.style.width = pct + '%';
  r.info.textContent = text;
  const all = Object.values(S.progress);
  const total = all.reduce((s, x) => s + (x.pct || 0), 0) / all.length;
  const fg = rows._ring.querySelector('#rfg');
  fg.style.strokeDashoffset = String(264 - (264 * total) / 100);
  rows._ring.querySelector('.pct').textContent = Math.round(total) + '%';
  const cur = all.find((x) => x.phase && x.phase !== 'done' && x.phase !== 'error');
  if (cur) rows._sub.textContent = `${APPS[cur.id].name}: ${text}`;
}
I.onProgress(updateProgress);
async function startInstall() {
  const t = totals();
  if (!S.dir) { toast('Elige una carpeta de instalación', 'error'); return; }
  if (S.info.free && t.disk > S.info.free) { toast('No hay espacio suficiente en el disco', 'error'); return; }
  S.progress = Object.fromEntries(t.ids.map((id) => [id, { id, pct: 0 }]));
  go(3);
  const comps = t.ids.map((id) => {
    const src = source(id);
    return { id, url: src.url, localPath: src.localPath, size: src.size, version: src.version, sha256: src.name ? S.sums[src.name] : undefined };
  });
  try {
    S.results = await I.install({ components: comps, dir: S.dir, options: S.opts, version: S.release?.version || comps[0]?.version });
  } catch (e) { S.results = t.ids.map((id) => ({ id, ok: false, error: e.message })); }
  S.info = await I.info();
  const okIds = S.results.filter((r) => r.ok).map((r) => r.id);
  if (S.opts.launch && okIds.length) I.launch(okIds[0]);
  setTimeout(() => go(4), 600);
}

/* ------------------------------------------------------------ 5. Final */
function finish() {
  const ok = S.results.filter((r) => r.ok);
  const bad = S.results.filter((r) => !r.ok);
  const box = h('div', { class: 'finish' },
    h('div', { class: 'badge' + (ok.length ? '' : ' err') }, icon(ok.length ? 'check' : 'x')),
    h('h2', {}, ok.length ? (bad.length ? 'Instalación completada con avisos' : '¡Todo listo! 🚀') : 'No se pudo completar la instalación'),
    h('p', { class: 'lead', style: { margin: '0 auto' } }, ok.length ? `${ok.length} ${ok.length === 1 ? 'aplicación instalada' : 'aplicaciones instaladas'} en ${S.dir}.` : 'Revisa el detalle de los errores y vuelve a intentarlo.'),
    ok.length ? h('div', { class: 'launch-grid' }, ok.map((r) => h('div', { class: 'launch' }, h('img', { src: ICON(r.id) }), h('span', { class: 'grow' }, APPS[r.id].name),
      h('button', { class: 'btn outline', onclick: () => I.launch(r.id) }, icon('play'), 'Abrir')))) : null,
    bad.length ? h('div', { class: 'empty-box', style: { marginTop: '16px', textAlign: 'left' } }, bad.map((r) => h('div', {}, h('b', {}, APPS[r.id].name + ': '), r.error))) : null);
  if (ok.length) confetti();
  footerBtns(h('button', { class: 'btn outline', onclick: () => I.openDir() }, icon('folder-open'), 'Abrir carpeta'), h('div', { class: 'grow' }),
    bad.length ? h('button', { class: 'btn outline', onclick: () => { S.sel = new Set(bad.map((r) => r.id)); go(1); } }, icon('rotate-ccw'), 'Reintentar') : null,
    h('button', { class: 'btn primary', onclick: () => I.close() }, 'Finalizar'));
  return box;
}
function confetti() {
  const c = h('canvas', { class: 'confetti' });
  document.body.append(c);
  const ctx = c.getContext('2d');
  c.width = innerWidth; c.height = innerHeight;
  const cols = IDS.flatMap((id) => APPS[id].colors);
  const ps = Array.from({ length: 150 }, () => ({ x: innerWidth * 0.6, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -12 - 3, s: Math.random() * 7 + 3, c: cols[Math.floor(Math.random() * cols.length)], r: Math.random() * 6 }));
  let f = 0;
  const tick = () => {
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of ps) { p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.r += 0.1; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); }
    if (++f < 160) requestAnimationFrame(tick); else c.remove();
  };
  tick();
}

/* ------------------------------------------------------------ Desinstalar */
function uninstallScreen() {
  const ids = Object.keys(S.info.installed);
  if (S.results) {
    footerBtns(h('div', { class: 'grow' }), h('button', { class: 'btn primary', onclick: () => I.close() }, 'Cerrar'));
    return h('div', { class: 'finish' }, h('div', { class: 'badge' }, icon('check')), h('h2', {}, 'Desinstalación completada'),
      h('p', { class: 'lead', style: { margin: '0 auto' } }, S.results.complete ? 'AstroOffice se ha eliminado de tu equipo. ¡Hasta pronto! 👋' : 'Las aplicaciones seleccionadas se han eliminado.'));
  }
  const sel = new Set(ids);
  const list = h('div', { class: 'comp-grid' }, ids.map((id) => {
    const c = h('div', { class: 'comp on', style: { '--c1': '#ef4444' } }, h('img', { src: ICON(id) }),
      h('div', { class: 'body' }, h('div', { class: 'title' }, APPS[id].name), h('div', { class: 'kind' }, 'v' + S.info.installed[id].version), h('div', { class: 'desc' }, S.info.installed[id].path)), h('span', { class: 'switch' }));
    c.style.setProperty('--c1', '#ef4444');
    c.addEventListener('click', () => { sel.has(id) ? sel.delete(id) : sel.add(id); c.classList.toggle('on', sel.has(id)); });
    return c;
  }));
  footerBtns(h('span', { class: 'summary' }, 'Tus documentos no se borran.'), h('div', { class: 'grow' }),
    h('button', { class: 'btn outline', onclick: () => { if (S.info.uninstall) I.close(); else { S.mode = 'install'; render(); } } }, 'Cancelar'),
    h('button', { class: 'btn primary', style: { background: 'linear-gradient(135deg,#ef4444,#b91c1c)' }, onclick: async () => {
      if (!sel.size) return;
      const r = await I.uninstall({ ids: [...sel] });
      if (!r.ok) { toast(r.error, 'error'); return; }
      S.results = r; S.info = await I.info(); render();
    } }, icon('trash-2'), 'Desinstalar'));
  return h('div', {}, h('h2', {}, 'Desinstalar AstroOffice'), h('p', { class: 'lead' }, 'Elige qué aplicaciones quieres quitar. Si las quitas todas, también se eliminarán los accesos directos y el registro del sistema.'),
    ids.length ? list : h('div', { class: 'empty-box' }, 'No hay aplicaciones instaladas.'));
}

/* ------------------------------------------------------------ Arranque */
(async () => {
  S.info = await I.info();
  S.dir = S.info.dir;
  document.getElementById('ver').textContent = `Instalador v${S.info.version}`;
  if (S.info.uninstall) { S.mode = 'uninstall'; S.accepted = true; render(); return; }
  if (Object.keys(S.info.installed).length) { S.sel = new Set(Object.keys(S.info.installed)); S.accepted = true; }
  render();
  await loadReleases();
})();
async function loadReleases() {
  S.loadingReleases = true; S.netError = null; render();
  try {
    S.releases = await I.releases();
    S.release = S.releases.find((r) => !r.prerelease) || S.releases[0] || null;
    if (S.release) S.sums = await I.checksums(S.release).catch(() => ({}));
  } catch (e) { S.netError = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''); }
  S.loadingReleases = false;
  if (!S.release && Object.keys(S.info.local).length) S.useLocal = true;
  render();
}

/* Modo demostración en navegador (sin Electron) */
function mockInstaller() {
  const local = {};
  return {
    platform: 'web', info: async () => ({ version: '1.0.0', platform: 'win', arch: 'x64', os: 'Windows 11 (demostración)', dir: 'C:\\Users\\Tú\\AppData\\Local\\Programs\\AstroOffice', installed: {}, local, free: 256e9 }),
    releases: async () => [{ tag: 'v1.0.0', version: '1.0.0', name: 'AstroOffice 1.0.0', assets: IDS.flatMap((id) => [{ name: `${APPS[id].name}-1.0.0-win-x64.zip`, size: 105e6 + IDS.indexOf(id) * 7e6, url: '#' }, { name: `${APPS[id].name}-Setup-1.0.0-win-x64.exe`, size: 90e6, url: '#' }]) }],
    checksums: async () => ({}), chooseDir: async () => null, install: async () => [], cancel() {}, uninstall: async () => ({ ok: true }), launch() {}, openDir() {}, onProgress() {}, minimize() {}, close() {}, openExternal() {},
  };
}
