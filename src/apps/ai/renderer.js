import { t as _t, isEN } from '../../shared/i18n.js';
import './ai.css';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import {
  h, icon, Titlebar, initTheme, cycleTheme, toast, modal, confirmDialog, menuPopover, contextMenu, popover, closePopover,
  aboutDialog, askText, decodeText, extOf, locale,
} from '../../shared/ui.js';
import { astro } from '../../shared/bridge.js';

const ai = astro.ai;
/* ============================================================ Estado */
let S = { sys: null, engine: null, models: [], catalog: [], providers: [], ctx: 8192, gpu: 'auto', server: null, downloading: [] };
let detected = { ollama: null, lmstudio: null };
let apiModels = {}; // proveedor → [{id,name}] | 'loading' | {error}
let chats = [];
let prefs = { model: null, system: '', temperature: null };
let view = 'chat';
let cur = null;
let q = '';
let gen = null; // { reqId, chatId }
let serverState = null; // { loading, model } | { running, model }
const progress = new Map();
let attach = [];
let catFilter = 'all';
let hideBig = false;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const GB = 2 ** 30;
const fmtGB = (b) => (b >= GB ? (b / GB).toLocaleString(locale(), { maximumFractionDigits: 1 }) + ' GB' : Math.max(1, Math.round(b / 2 ** 20)) + ' MB');
const LOCAL_KINDS = new Set(['local', 'ollama', 'lmstudio']);
const providerName = (p) => ({ local: _t('En tu PC'), ollama: 'Ollama', lmstudio: 'LM Studio' }[p] || S.providers.find((x) => x.id === p)?.name || p);
const curChat = () => chats.find((c) => c.id === cur) || null;

marked.setOptions({ gfm: true, breaks: true });
const md = (s) => DOMPurify.sanitize(marked.parse(String(s || '')), { FORBID_TAGS: ['style', 'form', 'input', 'img'], FORBID_ATTR: ['style'] });

/* ============================================================ Guardado */
const saveChats = () => astro.store.set('ai-chats', chats);
const savePrefs = () => astro.store.set('ai-prefs', prefs);

/* ============================================================ Interfaz base */
await initTheme('ai');
const tb = Titlebar({
  appId: 'ai', docName: 'AstroAI', quick: [],
  right: [
    { icon: 'sun-moon', title: 'Cambiar tema', onClick: () => cycleTheme() },
    { icon: 'info', title: 'Acerca de', onClick: () => aboutDialog('ai') },
  ],
});
tb.el.querySelector('.doc-title').style.display = 'none';
const root = h('div', { class: 'airoot' });
document.getElementById('app').append(tb.el, root);

/* ============================================================ Datos */
async function refresh() {
  const r = await ai.state();
  if (r.ok) { S = r.data; for (const id of S.downloading) if (!progress.has(id)) progress.set(id, { label: id, done: 0, total: 0 }); }
}
async function detect() {
  const r = await ai.detect();
  if (r.ok) detected = r.data;
}
async function loadProviderModels(p, force) {
  if (!force && Array.isArray(apiModels[p])) return;
  apiModels[p] = 'loading';
  const r = await ai.providerModels(p);
  apiModels[p] = r.ok ? r.data : { error: r.error };
  astro.store.set('ai-api-models', Object.fromEntries(Object.entries(apiModels).filter(([, v]) => Array.isArray(v))));
}

// Todos los modelos que se pueden usar ahora mismo, agrupados.
function availableGroups() {
  const g = [];
  g.push({ kind: 'local', title: _t('En tu PC · privado'), items: S.models.map((m) => ({ provider: 'local', id: m.id, name: m.name, sub: fmtGB(m.size) })) });
  if (detected.ollama?.length) g.push({ kind: 'ollama', title: _t('Ollama · privado'), items: detected.ollama.map((m) => ({ provider: 'ollama', id: m.id, name: m.id, sub: m.size ? fmtGB(m.size) : '' })) });
  if (detected.lmstudio?.length) g.push({ kind: 'lmstudio', title: _t('LM Studio · privado'), items: detected.lmstudio.map((m) => ({ provider: 'lmstudio', id: m.id, name: m.id })) });
  for (const p of S.providers.filter((x) => x.configured)) {
    const list = apiModels[p.id];
    g.push({ kind: p.id, title: p.name, cloud: true, loading: list === 'loading', error: list?.error, items: Array.isArray(list) ? list.map((m) => ({ provider: p.id, id: m.id, name: m.name || m.id })) : [] });
  }
  return g;
}
const anyModel = () => availableGroups().some((g) => g.items.length);
function modelOk(m) {
  if (!m) return false;
  if (m.provider === 'local') return S.models.some((x) => x.id === m.id);
  if (m.provider === 'ollama') return !!detected.ollama?.some((x) => x.id === m.id);
  if (m.provider === 'lmstudio') return !!detected.lmstudio?.some((x) => x.id === m.id);
  return !!S.providers.find((p) => p.id === m.provider)?.configured;
}
function pickDefaultModel() {
  if (modelOk(prefs.model)) return;
  for (const g of availableGroups()) if (g.items[0]) { prefs.model = { provider: g.items[0].provider, id: g.items[0].id, name: g.items[0].name }; savePrefs(); return; }
}

/* ============================================================ Render principal */
function render() {
  closePopover();
  root.replaceChildren(sidebar(), h('main', { class: 'ai-main' }, view === 'models' ? modelsView() : view === 'settings' ? settingsView() : chatView()));
  if (view === 'chat') { scrollToEnd(true); setTimeout(() => root.querySelector('.composer textarea')?.focus(), 0); }
}
function setView(v) { view = v; render(); }

/* ---------- barra lateral */
function sidebar() {
  const list = chats.filter((c) => !q || norm(c.title + ' ' + c.messages.map((m) => m.content).join(' ')).includes(norm(q))).sort((a, b) => b.updated - a.updated);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const groups = [[_t('Hoy'), today.getTime()], [_t('Ayer'), today.getTime() - 864e5], [_t('Últimos 7 días'), today.getTime() - 7 * 864e5], [_t('Últimos 30 días'), today.getTime() - 30 * 864e5], [_t('Más antiguas'), -Infinity]];
  const out = []; let gi = -1;
  for (const c of list) {
    const idx = groups.findIndex(([, t]) => c.updated >= t);
    if (idx !== gi) { gi = idx; out.push(h('div', { class: 'nav-head' }, groups[idx][0])); }
    out.push(h('button', {
      class: 'chat-item' + (c.id === cur && view === 'chat' ? ' on' : ''), title: c.title,
      onclick: () => { cur = c.id; view = 'chat'; render(); },
      oncontextmenu: (e) => contextMenu(e, chatMenu(c)),
    }, h('span', { class: 'ci-t', 'data-i18n-skip': '' }, c.title || _t('Nueva conversación')),
    gen?.chatId === c.id ? h('span', { class: 'ci-dot' }) : null));
  }
  const dl = progress.size;
  return h('aside', { class: 'side' },
    h('button', { class: 'btn primary new-btn', onclick: () => newChat() }, icon('message-square-plus'), _t('Nueva conversación')),
    h('div', { class: 'side-search' }, icon('search'), h('input', { class: 'input', placeholder: _t('Buscar conversaciones'), value: q, oninput: (e) => { q = e.target.value; const s = sidebar(); root.querySelector('.side').replaceWith(s); const i = s.querySelector('.side-search input'); i.focus(); i.setSelectionRange(q.length, q.length); } })),
    h('div', { class: 'chat-list' }, out.length ? out : h('div', { class: 'side-empty' }, q ? _t('Sin resultados') : _t('Tus conversaciones aparecerán aquí'))),
    h('div', { class: 'side-foot' },
      h('button', { class: 'nav-item' + (view === 'models' ? ' on' : ''), onclick: () => setView('models') }, icon('hard-drive-download'), h('span', { class: 'nl' }, _t('Modelos')), dl ? h('small', { class: 'pill' }, String(dl)) : null),
      h('button', { class: 'nav-item' + (view === 'settings' ? ' on' : ''), onclick: () => setView('settings') }, icon('settings-2'), h('span', { class: 'nl' }, _t('Ajustes y APIs')))));
}
function chatMenu(c) {
  return [
    { icon: 'pencil', label: _t('Cambiar nombre'), onClick: async () => { const t = await askText(_t('Cambiar nombre'), _t('Nombre'), c.title); if (t?.trim()) { c.title = t.trim(); saveChats(); render(); } } },
    { icon: 'file-down', label: _t('Exportar como Markdown'), onClick: () => exportChat(c) },
    '-',
    { icon: 'trash-2', label: _t('Eliminar'), danger: true, onClick: () => deleteChat(c) },
  ];
}
async function deleteChat(c) {
  if (!(await confirmDialog(_t('Eliminar conversación'), _t('Se eliminará «{0}». No se puede deshacer.', c.title || _t('Nueva conversación')), _t('Eliminar'), true))) return;
  if (gen?.chatId === c.id) stopGen();
  chats = chats.filter((x) => x.id !== c.id);
  if (cur === c.id) cur = null;
  saveChats(); render();
}
async function exportChat(c) {
  const lines = [`# ${c.title}`, ''];
  for (const m of c.messages) {
    lines.push(m.role === 'user' ? `**${_t('Tú')}:**` : `**${m.model || 'IA'}:**`, '', m.content.replace(/<think>[\s\S]*?(<\/think>|$)/, '').trim(), '');
  }
  const r = await astro.file.save({ recent: false, defaultName: (c.title || 'chat').replace(/[\\/:*?"<>|]/g, '').slice(0, 60) + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }], data: lines.join('\n') });
  if (r?.path) toast(_t('Conversación exportada'), 'success');
}
function newChat() {
  if (gen) stopGen();
  cur = null; attach = []; view = 'chat'; render();
}

/* ============================================================ Chat */
function chatView() {
  const c = curChat();
  const m = c?.model || prefs.model;
  const ok = modelOk(m);
  const local = m && LOCAL_KINDS.has(m.provider);
  const head = h('div', { class: 'chat-head' },
    h('button', { class: 'model-btn', title: _t('Elegir modelo'), onclick: (e) => modelPicker(e.currentTarget) },
      h('span', { class: 'mb-ico ' + (local ? 'local' : 'cloud') }, icon(local ? 'laptop' : 'cloud')),
      h('span', { class: 'mb-txt' }, h('b', { 'data-i18n-skip': '' }, m ? (m.name || m.id) : _t('Elige un modelo')),
        m ? h('small', {}, local ? _t('Privado · no sale de tu equipo') : _t('Nube · {0}', providerName(m.provider))) : null),
      icon('chevron-down')),
    h('div', { class: 'grow' }),
    serverBadge(),
    c ? h('button', { class: 'icon-btn', title: _t('Instrucciones para esta conversación'), onclick: () => editSystem(c) }, icon('sliders-horizontal')) : null,
    c ? h('button', { class: 'icon-btn', title: _t('Más'), onclick: (e) => menuPopover(e.currentTarget, chatMenu(c), { align: 'end' }) }, icon('ellipsis')) : null);
  const body = h('div', { class: 'msgs' });
  if (!c || !c.messages.length) body.append(welcome(ok));
  else {
    const col = h('div', { class: 'msgs-col' });
    c.messages.forEach((msg, i) => col.append(messageEl(c, msg, i)));
    body.append(col);
  }
  body.addEventListener('click', onMsgClick);
  return h('div', { class: 'chat' }, head, body, composer(ok));
}
function serverBadge() {
  if (!serverState?.loading) return null;
  return h('span', { class: 'srv-badge' }, icon('loader-circle'), _t('Cargando modelo…'));
}
function welcome(ok) {
  const recs = S.catalog.filter((m) => m.fit === 'great');
  const sugg = [
    ['Explícame un concepto', 'Explícame qué es la inflación con un ejemplo sencillo.'],
    ['Redacta un correo', 'Redacta un correo amable para pedir un día libre la semana que viene.'],
    ['Resume un texto', 'Resume en 5 puntos el texto que voy a pegar a continuación:'],
    ['Ayúdame a programar', 'Escribe una función en JavaScript que valide un correo electrónico.'],
  ];
  return h('div', { class: 'welcome' },
    h('div', { class: 'w-ico' }, icon('sparkles')),
    h('h1', {}, _t('¿En qué te ayudo?')),
    h('p', { class: 'w-sub' }, _t('Chatea con modelos que funcionan en tu ordenador, sin internet y sin que nada salga de tu equipo. También puedes usar APIs como Claude o ChatGPT.')),
    ok ? h('div', { class: 'sugg' }, sugg.map(([t, p]) => h('button', { class: 'sugg-btn', onclick: () => { const ta = root.querySelector('.composer textarea'); ta.value = _t(p); autoGrow(ta); ta.focus(); } }, h('b', {}, _t(t)), h('span', {}, _t(p)))))
      : h('div', { class: 'setup' },
        h('h3', {}, _t('Aún no tienes ningún modelo')),
        recs[0] ? h('div', { class: 'setup-rec' }, catalogCard(recs[0], true)) : null,
        h('div', { class: 'setup-btns' },
          h('button', { class: 'btn outline', onclick: () => setView('models') }, icon('hard-drive-download'), _t('Ver todos los modelos')),
          h('button', { class: 'btn outline', onclick: () => setView('settings') }, icon('key-round'), _t('Usar una API')))));
}
function thinkSplit(content, think) {
  let t = think || ''; let c = content || ''; let open = false;
  const m = c.match(/^\s*<think>([\s\S]*?)(<\/think>|$)/);
  if (m) { t += m[1]; c = c.slice(m[0].length); open = !m[2]; }
  return { think: t.trim(), text: c.replace(/^\s+/, ''), open };
}
function messageEl(c, msg, i) {
  if (msg.role === 'user') {
    return h('div', { class: 'msg user', dataset: { i } },
      h('div', { class: 'bubble' },
        msg.attach?.length ? h('div', { class: 'att-row' }, msg.attach.map((a) => h('span', { class: 'att' }, icon('file-text'), h('span', { 'data-i18n-skip': '' }, a.name)))) : null,
        h('div', { class: 'utext', 'data-i18n-skip': '' }, msg.content)),
      h('div', { class: 'msg-tools' },
        h('button', { class: 'icon-btn sm', title: _t('Copiar'), dataset: { act: 'copy', i } }, icon('copy')),
        gen ? null : h('button', { class: 'icon-btn sm', title: _t('Editar y volver a enviar'), dataset: { act: 'edit', i } }, icon('pencil'))));
  }
  const last = i === c.messages.length - 1;
  const el = h('div', { class: 'msg bot', dataset: { i } },
    h('div', { class: 'bot-ava ' + (LOCAL_KINDS.has(msg.provider) ? 'local' : 'cloud') }, icon('sparkles')),
    h('div', { class: 'bot-col' },
      h('div', { class: 'bot-name', 'data-i18n-skip': '' }, msg.model || 'IA'),
      h('div', { class: 'bot-body' }),
      h('div', { class: 'msg-foot' })));
  fillBot(el, msg, last);
  return el;
}
function fillBot(el, msg, last) {
  const { think, text, open } = thinkSplit(msg.content, msg.think);
  const body = el.querySelector('.bot-body');
  const parts = [];
  if (think) {
    const d = h('details', { class: 'think', ...(msg.pending && open ? { open: '' } : {}) }, h('summary', {}, icon('brain'), msg.pending && (open || !text) ? _t('Pensando…') : _t('Razonamiento')), h('div', { class: 'think-body', 'data-i18n-skip': '' }));
    d.querySelector('.think-body').textContent = think;
    parts.push(d);
  }
  if (text) { const md1 = h('div', { class: 'md', 'data-i18n-skip': '' }); md1.innerHTML = md(text); addCodeCopy(md1); parts.push(md1); }
  if (msg.pending && !text && !think) parts.push(h('div', { class: 'typing' }, serverState?.loading && msg.provider === 'local' ? h('span', { class: 'typing-txt' }, _t('Cargando el modelo en memoria…')) : null, h('i'), h('i'), h('i')));
  if (msg.refusal) parts.push(h('div', { class: 'note warn' }, icon('shield-alert'), h('span', {}, msg.refusal)));
  if (msg.error) parts.push(h('div', { class: 'note err' }, icon('circle-alert'), h('span', { 'data-i18n-skip': '' }, msg.error)));
  if (msg.stopped) parts.push(h('div', { class: 'note' }, icon('circle-stop'), h('span', {}, _t('Respuesta detenida'))));
  if (msg.stop === 'length') parts.push(h('div', { class: 'note' }, icon('scissors'), h('span', {}, _t('La respuesta se cortó por su longitud.'))));
  body.replaceChildren(...parts);
  const foot = el.querySelector('.msg-foot');
  const i = Number(el.dataset.i);
  if (msg.pending) { foot.replaceChildren(); return; }
  const meta = [];
  if (msg.usage?.speed) meta.push(_t('{0} palabras/s', Math.round(msg.usage.speed * 0.75)));
  if (msg.usage?.output) meta.push(_t('{0} tokens', msg.usage.output));
  if (msg.ms) meta.push((msg.ms / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }) + ' s');
  foot.replaceChildren(
    text ? h('button', { class: 'icon-btn sm', title: _t('Copiar'), dataset: { act: 'copy', i } }, icon('copy')) : null,
    last && !gen ? h('button', { class: 'icon-btn sm', title: _t('Volver a generar'), dataset: { act: 'regen', i } }, icon('refresh-cw')) : null,
    meta.length ? h('span', { class: 'meta' }, meta.join(' · ')) : null);
}
function addCodeCopy(el) {
  for (const pre of el.querySelectorAll('pre')) {
    const lang = pre.querySelector('code')?.className.match(/language-([\w+#-]+)/)?.[1] || '';
    pre.prepend(h('div', { class: 'code-head' }, h('span', {}, lang), h('button', { class: 'code-copy', dataset: { act: 'code' } }, icon('copy'), h('span', {}, _t('Copiar')))));
  }
}
function onMsgClick(e) {
  const a = e.target.closest('a[href]');
  if (a) { e.preventDefault(); if (/^https?:\/\//i.test(a.href)) astro.openExternal(a.href.replace(/^http:/i, 'https:')); return; }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const c = curChat(); const act = b.dataset.act;
  if (act === 'code') { navigator.clipboard.writeText(b.closest('pre').querySelector('code')?.innerText || ''); toast(_t('Código copiado'), 'success'); return; }
  const msg = c?.messages[Number(b.dataset.i)];
  if (!msg) return;
  if (act === 'copy') { navigator.clipboard.writeText(thinkSplit(msg.content).text || msg.content); toast(_t('Copiado'), 'success'); }
  if (act === 'regen') { c.messages.splice(Number(b.dataset.i)); generate(c); }
  if (act === 'edit') {
    const idx = Number(b.dataset.i);
    attach = msg.attach ? [...msg.attach] : [];
    c.messages.splice(idx);
    saveChats(); render();
    const ta = root.querySelector('.composer textarea'); ta.value = msg.content; autoGrow(ta); ta.focus();
  }
}
async function editSystem(c) {
  const ta = h('textarea', { class: 'input', rows: 6, placeholder: _t('Por ejemplo: Responde siempre en español y de forma breve.'), value: c.system ?? prefs.system ?? '' });
  const r = await modal({ title: _t('Instrucciones para esta conversación'), icon: 'sliders-horizontal',
    body: h('div', { class: 'field' }, h('p', { class: 'hint' }, _t('El modelo las tendrá en cuenta en todas sus respuestas de esta conversación.')), ta),
    actions: [{ label: _t('Cancelar'), value: null }, { label: _t('Guardar'), primary: true, onClick: () => ta.value }] });
  if (r == null) return;
  c.system = r.trim(); saveChats();
  toast(_t('Instrucciones guardadas'), 'success');
}

/* ---------- selector de modelo */
function modelPicker(anchor) {
  for (const p of S.providers.filter((x) => x.configured)) if (!Array.isArray(apiModels[p.id]) && apiModels[p.id] !== 'loading') loadProviderModels(p.id).then(() => { if (document.querySelector('.picker')) { closePopover(); modelPicker(anchor); } });
  const c = curChat(); const selM = c?.model || prefs.model;
  const search = h('input', { class: 'input', placeholder: _t('Buscar modelo') });
  const list = h('div', { class: 'pk-list' });
  const fill = () => {
    const f = norm(search.value);
    list.replaceChildren();
    for (const g of availableGroups()) {
      const items = g.items.filter((m) => !f || norm(m.name + ' ' + m.id).includes(f));
      if (g.kind === 'local' && !items.length && !f) {
        list.append(h('div', { class: 'pk-head' }, icon('laptop'), g.title), h('button', { class: 'pk-item add', onclick: () => { closePopover(); setView('models'); } }, icon('download'), h('span', {}, _t('Descargar un modelo para usarlo sin internet'))));
        continue;
      }
      if (!items.length && !g.loading && !g.error) continue;
      list.append(h('div', { class: 'pk-head' }, icon(g.cloud ? 'cloud' : 'laptop'), g.title));
      if (g.loading) list.append(h('div', { class: 'pk-note' }, _t('Cargando modelos…')));
      if (g.error) list.append(h('div', { class: 'pk-note err', 'data-i18n-skip': '' }, g.error));
      for (const m of items) {
        const on = selM && selM.provider === m.provider && selM.id === m.id;
        list.append(h('button', { class: 'pk-item' + (on ? ' on' : ''), onclick: () => chooseModel(m) },
          h('span', { class: 'pk-name', 'data-i18n-skip': '' }, m.name), m.sub ? h('small', {}, m.sub) : null,
          S.server?.model === m.id && m.provider === 'local' ? h('span', { class: 'pk-live', title: _t('Cargado en memoria') }) : null,
          on ? icon('check') : null));
      }
    }
  };
  search.oninput = fill; fill();
  const box = h('div', { class: 'picker' }, search, list,
    h('div', { class: 'pk-foot' },
      h('button', { class: 'btn', onclick: () => { closePopover(); setView('models'); } }, icon('hard-drive-download'), _t('Más modelos')),
      h('button', { class: 'btn', onclick: () => { closePopover(); setView('settings'); } }, icon('key-round'), _t('Añadir API'))));
  popover(anchor, box);
  setTimeout(() => search.focus(), 20);
}
function chooseModel(m) {
  closePopover();
  const model = { provider: m.provider, id: m.id, name: m.name };
  prefs.model = model; savePrefs();
  const c = curChat(); if (c && !gen) { c.model = model; saveChats(); }
  render();
  if (m.provider === 'local' && S.server?.model !== m.id) ai.load(m.id).then((r) => { if (!r.ok) toast(r.error, 'error'); });
}

/* ---------- escribir */
function autoGrow(ta) { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 240) + 'px'; }
function composer(ok) {
  const ta = h('textarea', { rows: 1, placeholder: ok ? _t('Escribe un mensaje…') : _t('Primero elige o descarga un modelo'), oninput: (e) => autoGrow(e.target),
    onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } },
    onpaste: (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); addFiles(f); } } });
  const chips = h('div', { class: 'att-row' }, attach.map((a, i) => h('span', { class: 'att' }, icon('file-text'), h('span', { 'data-i18n-skip': '' }, a.name),
    h('button', { class: 'att-x', title: _t('Quitar'), onclick: () => { attach.splice(i, 1); chips.children[i]?.remove(); render(); } }, icon('x')))));
  const box = h('div', { class: 'composer' + (attach.length ? ' has-att' : '') },
    attach.length ? chips : null,
    h('div', { class: 'cp-row' },
      h('button', { class: 'icon-btn', title: _t('Adjuntar archivo de texto'), onclick: () => pickFiles() }, icon('paperclip')),
      ta,
      gen?.chatId === cur && cur ? h('button', { class: 'send stop', title: _t('Detener'), onclick: () => stopGen() }, icon('square'))
        : h('button', { class: 'send', title: _t('Enviar (Intro)'), onclick: () => send() }, icon('arrow-up'))));
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('drag'); });
  box.addEventListener('dragleave', () => box.classList.remove('drag'));
  box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('drag'); addFiles([...e.dataTransfer.files]); });
  return h('div', { class: 'cp-wrap' }, box, h('div', { class: 'cp-hint' }, _t('Intro para enviar · Mayús+Intro para nueva línea · Las respuestas de la IA pueden contener errores')));
}
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'py', 'java', 'c', 'h', 'cpp', 'hpp', 'cs', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'sql', 'sh', 'bat', 'ps1', 'yml', 'yaml', 'toml', 'ini', 'log', 'srt', 'tex', 'vue', 'svelte']);
async function pickFiles() {
  const r = await astro.file.open({ title: 'Adjuntar archivo de texto', filters: [{ name: 'Texto', extensions: [...TEXT_EXT] }] });
  const list = Array.isArray(r) ? r : r ? [r] : [];
  for (const f of list) addAttach(f.name || f.path?.split(/[\\/]/).pop(), f.data);
  render();
}
async function addFiles(files) {
  for (const f of files) {
    if (!TEXT_EXT.has(extOf(f.name))) { toast(_t('Solo se pueden adjuntar archivos de texto ({0})', f.name), 'error'); continue; }
    if (f.size > 2 * 2 ** 20) { toast(_t('El archivo es demasiado grande (máx. 2 MB)'), 'error'); continue; }
    addAttach(f.name, await f.text());
  }
  render();
}
function addAttach(name, data) {
  const text = decodeText(data);
  attach.push({ name, text: text.length > 200000 ? text.slice(0, 200000) + '\n[…]' : text });
}

/* ============================================================ Generar */
function apiMessages(c) {
  return c.messages.filter((m) => !m.error || m.content).map((m) => {
    let content = m.role === 'assistant' ? thinkSplit(m.content).text : m.content;
    if (m.attach?.length) content = m.attach.map((a) => `<archivo nombre="${a.name}">\n${a.text}\n</archivo>`).join('\n\n') + '\n\n' + content;
    return { role: m.role, content };
  }).filter((m) => m.content.trim());
}
async function send(textArg) {
  const ta = root.querySelector('.composer textarea');
  const text = (textArg ?? ta?.value ?? '').trim();
  if (!text && !attach.length) return;
  if (gen) { toast(_t('Espera a que termine la respuesta o detenla'), 'info'); return; }
  let c = curChat();
  const m = c?.model && modelOk(c.model) ? c.model : prefs.model;
  if (!modelOk(m)) { toast(_t('Elige primero un modelo'), 'info'); modelPicker(root.querySelector('.model-btn')); return; }
  if (!c) {
    c = { id: uid(), title: '', created: Date.now(), updated: Date.now(), model: m, system: prefs.system || '', messages: [] };
    chats.push(c); cur = c.id;
  }
  c.model = m;
  c.messages.push({ role: 'user', content: text, ...(attach.length ? { attach } : {}) });
  if (!c.title) c.title = (text || attach[0]?.name || '').replace(/\s+/g, ' ').slice(0, 60);
  attach = [];
  if (ta) ta.value = '';
  generate(c);
}
function generate(c) {
  const m = c.model;
  const msg = { role: 'assistant', content: '', think: '', provider: m.provider, model: m.name || m.id, pending: true };
  c.messages.push(msg); c.updated = Date.now();
  const reqId = uid();
  gen = { reqId, chatId: c.id, msg, t0: Date.now() };
  saveChats(); render();
  ai.chat(reqId, { provider: m.provider, model: m.id, system: c.system ?? prefs.system ?? '', temperature: prefs.temperature, messages: apiMessages({ messages: c.messages.slice(0, -1) }) });
}
function stopGen() { if (gen) ai.stop(gen.reqId); }
let raf = 0;
function paintPending() {
  raf = 0;
  if (!gen || gen.chatId !== cur || view !== 'chat') return;
  const c = curChat(); const i = c.messages.indexOf(gen.msg);
  const el = root.querySelector(`.msg.bot[data-i="${i}"]`);
  if (!el) return;
  const near = nearBottom();
  fillBot(el, gen.msg, true);
  if (near) scrollToEnd();
}
ai.onChunk((reqId, d) => {
  if (!gen || gen.reqId !== reqId) return;
  const msg = gen.msg;
  if (d.text) msg.content += d.text;
  if (d.think) msg.think += d.think;
  if (d.done) {
    msg.pending = false;
    if (d.error) msg.error = d.error;
    if (d.stopped) msg.stopped = true;
    if (d.refusal) msg.refusal = d.refusal;
    if (d.stop) msg.stop = d.stop;
    if (d.usage) msg.usage = d.usage;
    msg.ms = Date.now() - gen.t0;
    if (!msg.think) delete msg.think;
    const c = chats.find((x) => x.id === gen.chatId); if (c) c.updated = Date.now();
    gen = null; saveChats();
    if (view === 'chat') { const near = nearBottom(); render(); if (!near) { /* no mover */ } } else render();
    return;
  }
  if (!raf) raf = requestAnimationFrame(paintPending);
});
const msgsEl = () => root.querySelector('.msgs');
const nearBottom = () => { const m = msgsEl(); return !m || m.scrollHeight - m.scrollTop - m.clientHeight < 120; };
function scrollToEnd() { const m = msgsEl(); if (m) m.scrollTop = m.scrollHeight; }
ai.onServer((s) => {
  serverState = s.loading ? s : null;
  if (s.running) S.server = { model: s.model }; else if (s.running === false) S.server = null;
  const b = root.querySelector('.srv-badge');
  if (view === 'chat') { const head = root.querySelector('.chat-head'); if (head) { const nb = serverBadge(); if (b) b.replaceWith(nb || h('span')); else if (nb) head.querySelector('.grow').after(nb); } if (gen) paintPending(); }
});

/* ============================================================ Modelos */
const FIT = { great: ['Recomendado para tu PC', 'great', 'sparkles'], ok: ['Va bien en tu PC', 'ok', 'circle-check'], slow: ['Puede ir lento', 'slow', 'gauge'], no: ['Demasiado grande', 'no', 'circle-x'] };
function fitBadge(f) { const [l, cls, ic] = FIT[f]; return h('span', { class: 'fit ' + cls }, icon(ic), _t(l)); }
function progressEl(id) {
  const p = progress.get(id);
  const pct = p?.total ? Math.min(100, (p.done / p.total) * 100) : 0;
  return h('div', { class: 'prog', dataset: { prog: id } },
    h('div', { class: 'prog-bar' }, h('i', { style: { width: pct.toFixed(1) + '%' } })),
    h('div', { class: 'prog-row' }, h('span', { class: 'prog-txt' }, progText(p)),
      h('button', { class: 'btn sm', onclick: () => cancelDl(id) }, _t('Cancelar'))));
}
function progText(p) {
  if (!p) return _t('Preparando…');
  if (p.status && !p.total) return p.status;
  if (!p.total) return _t('Conectando…');
  return `${fmtGB(p.done)} / ${fmtGB(p.total)} · ${Math.floor((p.done / p.total) * 100)} %`;
}
async function cancelDl(id) {
  await ai.cancel(id, true);
  progress.delete(id);
  if (id !== 'engine') { await ai.cancel('engine', false); progress.delete('engine'); }
  render();
}
ai.onProgress((p) => {
  if (p.cancelled || p.finished) { progress.delete(p.id); updateProg(p.id); return; }
  progress.set(p.id, p);
  updateProg(p.id);
});
function updateProg(id) {
  const els = root.querySelectorAll(`[data-prog="${CSS.escape(id)}"]`);
  const p = progress.get(id);
  for (const el of els) {
    if (!p) { el.remove(); continue; }
    el.querySelector('.prog-bar i').style.width = (p.total ? Math.min(100, (p.done / p.total) * 100) : 0).toFixed(1) + '%';
    el.querySelector('.prog-txt').textContent = progText(p);
  }
  const pill = root.querySelector('.side-foot .pill');
  if (pill) { if (progress.size) pill.textContent = String(progress.size); else pill.remove(); }
}
async function installCatalog(m) {
  if (m.fit === 'no' && !(await confirmDialog(_t('Modelo muy grande'), _t('{0} ocupa {1} y probablemente no quepa en la memoria de tu equipo. ¿Descargarlo de todos modos?', m.name, fmtGB(m.size)), _t('Descargar')))) return;
  await runInstall({ catalog: m.id }, m.id, m.name);
}
async function runInstall(spec, id, name) {
  progress.set(id, { id, label: name, done: 0, total: 0 });
  if (!S.engine) progress.set('engine', { id: 'engine', label: _t('Motor de IA'), done: 0, total: 0 });
  render();
  const r = await ai.installModel(spec);
  progress.delete(id); progress.delete('engine');
  await refresh();
  if (r.ok) {
    toast(_t('{0} instalado. ¡Ya puedes chatear!', name), 'success');
    const inst = S.models.find((x) => x.catalog === id || x.id === id) || S.models[S.models.length - 1];
    if (inst && !modelOk(prefs.model)) { prefs.model = { provider: 'local', id: inst.id, name: inst.name }; savePrefs(); }
  } else if (r.error !== 'CANCELLED') toast(_t('No se pudo descargar: {0}', r.error), 'error');
  render();
}
function catalogCard(m, big) {
  const dl = progress.has(m.id);
  const inst = S.models.find((x) => x.catalog === m.id);
  return h('div', { class: 'mcard' + (big ? ' big' : '') + (m.fit === 'no' ? ' dim' : '') },
    h('div', { class: 'mc-top' },
      h('div', { class: 'mc-ava' }, m.maker.slice(0, 1)),
      h('div', { class: 'mc-title' }, h('b', { 'data-i18n-skip': '' }, isEN() ? m.name.replace(/(\d),(\d)/, '$1.$2') : m.name), h('small', {}, `${m.maker} · ${fmtGB(m.size)}`)),
      fitBadge(m.fit)),
    h('p', { class: 'mc-desc' }, _t(m.desc)),
    h('div', { class: 'mc-tags' }, m.tags.map((t) => h('span', { class: 'tag' }, _t({ chat: 'Conversación', code: 'Programación', reason: 'Razonamiento', small: 'Ligero' }[t])))),
    dl ? progressEl(m.id)
      : inst ? h('div', { class: 'mc-actions' }, h('span', { class: 'done' }, icon('circle-check'), _t('Instalado')), h('button', { class: 'btn primary sm', onclick: () => { chooseModel({ provider: 'local', id: inst.id, name: inst.name }); newChat(); } }, _t('Usar')))
        : h('div', { class: 'mc-actions' },
          h('button', { class: 'btn ' + (m.fit === 'no' ? 'outline' : 'primary') + ' sm', onclick: () => installCatalog(m) }, icon('download'), _t('Descargar')),
          detected.ollama && m.ollama ? h('button', { class: 'btn outline sm', title: _t('Descargar con Ollama'), onclick: () => pullOllama(m.ollama) }, _t('Con Ollama')) : null));
}
function modelsView() {
  const sys = S.sys;
  const gpu = sys?.gpus?.[0];
  const cards = [
    ['memory-stick', _t('Memoria'), sys ? fmtGB(sys.ram) : '—'],
    ['cpu', _t('Procesador'), sys ? `${sys.cpu}` : '—', sys ? _t('{0} núcleos', sys.cores) : ''],
    ['monitor', _t('Gráfica'), gpu ? gpu.name : _t('No detectada'), gpu?.vram ? fmtGB(gpu.vram) + ' VRAM' : sys?.apple ? _t('Memoria unificada') : ''],
    ['zap', _t('Motor local'), S.engine ? 'llama.cpp ' + S.engine.version : _t('Se instala solo'), S.engine ? (S.engine.gpu ? _t('Con aceleración gráfica') : _t('Solo procesador')) : _t('con el primer modelo')],
  ];
  const accelTxt = sys ? (sys.accel === 'apple' ? _t('Tu Mac usa la memoria unificada para la IA.') : sys.accel === 'gpu' ? _t('Tu gráfica acelerará los modelos.') : _t('Los modelos se ejecutarán en el procesador.')) : '';
  const tags = [['all', 'Todos'], ['chat', 'Conversación'], ['code', 'Programación'], ['reason', 'Razonamiento'], ['small', 'Ligeros']];
  const recs = S.catalog.filter((m) => m.fit === 'great');
  const list = S.catalog.filter((m) => (catFilter === 'all' || m.tags.includes(catFilter)) && (!hideBig || m.fit !== 'no'));
  const extraDl = [...progress.keys()].filter((id) => !S.catalog.some((m) => m.id === id));
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, _t('Modelos')), h('p', {}, _t('Descarga modelos de IA abiertos para usarlos sin internet. Todo se queda en tu equipo.'))),
      h('div', { class: 'grow' }),
      h('button', { class: 'btn outline', onclick: async () => { const r = await ai.addFile(); if (r.ok && r.data) { await refresh(); render(); toast(_t('Modelo añadido'), 'success'); } else if (!r.ok) toast(r.error, 'error'); } }, icon('file-plus'), _t('Añadir .gguf de tu PC')),
      h('button', { class: 'icon-btn', title: _t('Abrir carpeta de modelos'), onclick: () => ai.openFolder() }, icon('folder-open'))),
    h('section', { class: 'pc-card' },
      h('div', { class: 'pc-title' }, icon('laptop'), h('b', {}, _t('Tu equipo')), h('span', { class: 'pc-sub' }, accelTxt, sys ? ' ' + _t('Funcionan con soltura los modelos de hasta {0}.', fmtGB(Math.max(0, (sys.budget - 0.5 * GB) / 1.2))) : '')),
      h('div', { class: 'pc-grid' }, cards.map(([ic, l, v, sub]) => h('div', { class: 'pc-item' }, h('span', { class: 'pc-ico' }, icon(ic)), h('div', {}, h('small', {}, l), h('b', { 'data-i18n-skip': '', title: v }, v), sub ? h('span', {}, sub) : null))))),
    extraDl.length ? h('section', {}, h('h2', {}, _t('Descargando')), extraDl.map((id) => h('div', { class: 'dl-row' }, h('b', { 'data-i18n-skip': '' }, progress.get(id)?.label || id), progressEl(id)))) : null,
    S.models.length ? h('section', {}, h('h2', {}, _t('Instalados'), h('small', {}, fmtGB(S.models.reduce((a, m) => a + (m.size || 0), 0)))),
      h('div', { class: 'inst-list' }, S.models.map((m) => h('div', { class: 'inst' },
        h('span', { class: 'inst-ico' + (S.server?.model === m.id ? ' live' : '') }, icon('hard-drive')),
        h('div', { class: 'inst-t' }, h('b', { 'data-i18n-skip': '' }, m.name), h('small', { 'data-i18n-skip': '' }, [fmtGB(m.size), m.repo || (m.external ? _t('Archivo de tu PC') : '')].filter(Boolean).join(' · '))),
        S.server?.model === m.id ? h('span', { class: 'tag live' }, _t('En memoria')) : null,
        h('button', { class: 'btn primary sm', onclick: () => { chooseModel({ provider: 'local', id: m.id, name: m.name }); newChat(); } }, _t('Usar')),
        h('button', { class: 'icon-btn', title: m.external ? _t('Quitar de la lista') : _t('Eliminar'), onclick: () => removeModel(m) }, icon('trash-2')))))) : null,
    recs.length ? h('section', {}, h('h2', {}, icon('sparkles'), _t('Recomendados para tu PC')), h('div', { class: 'mgrid' }, recs.map((m) => catalogCard(m)))) : null,
    h('section', {}, h('div', { class: 'sec-row' }, h('h2', {}, _t('Catálogo')),
      h('div', { class: 'chips' }, tags.map(([k, l]) => h('button', { class: 'chip' + (catFilter === k ? ' on' : ''), onclick: () => { catFilter = k; render(); } }, _t(l)))),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: hideBig, onchange: (e) => { hideBig = e.target.checked; render(); } }), _t('Ocultar los que no caben'))),
    h('div', { class: 'mgrid' }, list.map((m) => catalogCard(m)))),
    hfSection(),
    ollamaSection());
}
async function removeModel(m) {
  if (!(await confirmDialog(m.external ? _t('Quitar modelo') : _t('Eliminar modelo'), m.external ? _t('{0} se quitará de la lista. El archivo seguirá en tu PC.', m.name) : _t('Se borrará {0} y liberarás {1}.', m.name, fmtGB(m.size)), m.external ? _t('Quitar') : _t('Eliminar'), !m.external))) return;
  const r = await ai.removeModel(m.id);
  if (!r.ok) return toast(r.error, 'error');
  await refresh();
  for (const c of chats) if (c.model?.provider === 'local' && c.model.id === m.id) { /* el chat conserva el nombre; pedirá otro modelo */ }
  if (prefs.model?.provider === 'local' && prefs.model.id === m.id) { prefs.model = null; pickDefaultModel(); savePrefs(); }
  render();
}
let hfResults = null; let hfQuery = '';
function hfSection() {
  const inp = h('input', { class: 'input', placeholder: _t('Buscar modelos GGUF (por ejemplo: qwen, llama, mistral)'), value: hfQuery, onkeydown: (e) => { if (e.key === 'Enter') doSearch(); } });
  const doSearch = async () => {
    hfQuery = inp.value.trim(); if (!hfQuery) return;
    hfResults = 'loading'; render();
    const r = await ai.searchHF(hfQuery);
    hfResults = r.ok ? r.data : { error: r.error };
    render();
    root.querySelector('.hf input')?.focus();
  };
  return h('section', { class: 'hf' }, h('h2', {}, _t('Instalar cualquier modelo de Hugging Face')),
    h('p', { class: 'hint' }, _t('Busca entre miles de modelos abiertos o escribe el repositorio (usuario/modelo).')),
    h('div', { class: 'hf-row' }, inp, h('button', { class: 'btn outline', onclick: doSearch }, icon('search'), _t('Buscar'))),
    hfResults === 'loading' ? h('div', { class: 'hint' }, _t('Buscando…'))
      : hfResults?.error ? h('div', { class: 'note err' }, icon('circle-alert'), h('span', {}, _t('No se pudo buscar: {0}', hfResults.error)))
        : Array.isArray(hfResults) ? (hfResults.length ? h('div', { class: 'hf-list' }, hfResults.map((r) => h('button', { class: 'hf-item', onclick: () => pickHFFile(r.repo) },
          icon('box'), h('span', { class: 'hf-name', 'data-i18n-skip': '' }, r.repo), h('small', {}, '↓ ' + r.downloads.toLocaleString(locale())))))
          : h('div', { class: 'hint' }, _t('Sin resultados'))) : null);
}
async function pickHFFile(repo) {
  const r = await ai.hfFiles(repo);
  if (!r.ok) return toast(_t('No se pudo abrir {0}: {1}', repo, r.error), 'error');
  const files = r.data.filter((f) => !/mmproj/i.test(f.path));
  if (!files.length) return toast(_t('Ese repositorio no tiene archivos GGUF.'), 'error');
  const fitOf = (size) => { const need = size * 1.2 + 0.5 * GB; return need <= S.sys.budget ? 'ok' : need <= S.sys.ram * 0.8 ? 'slow' : 'no'; };
  let chosen = null;
  const best = files.find((f) => /Q4_K_M/i.test(f.path)) || files[0];
  const rows = files.map((f) => {
    const split = /-\d{5}-of-\d{5}/.test(f.path);
    const row = h('label', { class: 'file-opt' + (split ? ' dis' : '') },
      h('input', { type: 'radio', name: 'hff', disabled: split, checked: f === best && !split, onchange: () => { chosen = f; } }),
      h('span', { class: 'fo-name', 'data-i18n-skip': '' }, f.path), h('small', {}, fmtGB(f.size)), split ? h('small', {}, _t('dividido')) : fitBadge(fitOf(f.size)));
    return row;
  });
  chosen = /-\d{5}-of-/.test(best.path) ? null : best;
  const ok = await modal({ title: repo, icon: 'download', wide: true, body: h('div', {}, h('p', { class: 'hint' }, _t('Elige la versión. Las «Q4_K_M» suelen ser el mejor equilibrio entre calidad y tamaño.')), h('div', { class: 'file-list' }, rows)),
    actions: [{ label: _t('Cancelar'), value: false }, { label: _t('Descargar'), primary: true, value: true }] });
  if (!ok || !chosen) return;
  const pid = 'hf-' + uid();
  runInstall({ repo, file: chosen.path, pid }, pid, chosen.path.split('/').pop().replace(/\.gguf$/i, ''));
}
function ollamaSection() {
  const od = detected.ollama; const ld = detected.lmstudio;
  const inp = h('input', { class: 'input', placeholder: _t('Nombre en Ollama (por ejemplo: llama3.2)') });
  return h('section', {}, h('h2', {}, _t('Ollama y LM Studio')),
    h('div', { class: 'srv-grid' },
      h('div', { class: 'srv ' + (od ? 'on' : '') }, h('b', {}, 'Ollama'), h('span', {}, od ? _t('Conectado · {0} modelos', od.length) : _t('No detectado')),
        od ? h('div', { class: 'hf-row' }, inp, h('button', { class: 'btn outline', onclick: () => pullOllama(inp.value.trim()) }, icon('download'), _t('Descargar'))) : h('button', { class: 'link-btn', onclick: () => astro.openExternal('https://ollama.com/download') }, _t('Descargar Ollama'), icon('external-link'))),
      h('div', { class: 'srv ' + (ld ? 'on' : '') }, h('b', {}, 'LM Studio'), h('span', {}, ld ? _t('Conectado · {0} modelos', ld.length) : _t('No detectado. Activa su servidor local para usarlo aquí.')),
        ld ? null : h('button', { class: 'link-btn', onclick: () => astro.openExternal('https://lmstudio.ai') }, _t('Descargar LM Studio'), icon('external-link')))),
    h('button', { class: 'btn sm', onclick: async () => { await detect(); render(); toast(_t('Búsqueda terminada'), 'info'); } }, icon('refresh-cw'), _t('Volver a buscar')));
}
async function pullOllama(name) {
  if (!name) return;
  const id = 'ollama:' + name;
  progress.set(id, { id, label: name, done: 0, total: 0 }); render();
  const r = await ai.ollamaPull(name);
  progress.delete(id);
  await detect();
  if (r.ok && r.data) { toast(_t('{0} instalado. ¡Ya puedes chatear!', name), 'success'); if (!modelOk(prefs.model)) { prefs.model = { provider: 'ollama', id: name.includes(':') ? name : name + ':latest', name }; pickDefaultModel(); savePrefs(); } } else if (!r.ok) toast(r.error, 'error');
  render();
}

/* ============================================================ Ajustes */
function settingsView() {
  const temp = h('input', { type: 'range', min: 0, max: 1.5, step: 0.05, value: prefs.temperature ?? 0.7, disabled: prefs.temperature == null, oninput: (e) => { prefs.temperature = Number(e.target.value); tv.textContent = prefs.temperature.toFixed(2); }, onchange: savePrefs });
  const tv = h('b', { class: 'tv' }, prefs.temperature == null ? _t('Automática') : prefs.temperature.toFixed(2));
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, _t('Ajustes y APIs')), h('p', {}, _t('Conecta servicios en la nube con tu propia clave o ajusta cómo funcionan los modelos locales.')))),
    h('section', {}, h('h2', {}, icon('cloud'), _t('APIs en la nube')),
      h('p', { class: 'hint' }, icon('shield-check'), _t('Las claves se guardan cifradas en tu equipo y solo se envían al proveedor correspondiente. Lo que escribas en un chat con una API sí sale de tu equipo.')),
      h('div', { class: 'prov-list' }, S.providers.map((p) => h('div', { class: 'prov' + (p.configured ? ' on' : '') },
        h('span', { class: 'prov-ico' }, p.id === 'custom' ? icon('server') : h('b', {}, p.name.slice(0, 1))),
        h('div', { class: 'prov-t' }, h('b', {}, _t(p.name)), h('small', { 'data-i18n-skip': '' }, p.configured ? [_t('Conectado'), p.hint, p.base].filter(Boolean).join(' · ') : _t('Sin configurar')),
          p.id === 'anthropic' && p.configured ? h('small', { class: 'fb' }, _t('Respaldo automático activado: si el modelo está saturado, Anthropic responde con otro equivalente.')) : null),
        p.keyUrl && !p.configured ? h('button', { class: 'link-btn', onclick: () => astro.openExternal(p.keyUrl) }, _t('Conseguir clave'), icon('external-link')) : null,
        h('button', { class: 'btn ' + (p.configured ? 'outline' : 'primary') + ' sm', onclick: () => configureProvider(p) }, p.configured ? _t('Cambiar') : _t('Conectar')),
        p.configured ? h('button', { class: 'icon-btn', title: _t('Quitar'), onclick: () => removeProvider(p) }, icon('trash-2')) : null)))),
    h('section', {}, h('h2', {}, icon('message-square'), _t('Conversación')),
      h('div', { class: 'field' }, h('label', {}, _t('Instrucciones por defecto para las conversaciones nuevas')),
        h('textarea', { class: 'input', rows: 3, placeholder: _t('Por ejemplo: Responde siempre en español y de forma breve.'), value: prefs.system || '', onchange: (e) => { prefs.system = e.target.value.trim(); savePrefs(); toast(_t('Guardado'), 'success'); } })),
      h('div', { class: 'set-row' }, h('div', {}, h('b', {}, _t('Creatividad (temperatura)')), h('small', {}, _t('Más baja: respuestas precisas. Más alta: respuestas variadas.'))),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: prefs.temperature == null, onchange: (e) => { prefs.temperature = e.target.checked ? null : 0.7; savePrefs(); render(); } }), _t('Automática')), temp, tv)),
    h('section', {}, h('h2', {}, icon('zap'), _t('Motor local')),
      h('div', { class: 'set-row' }, h('div', {}, h('b', {}, _t('Aceleración')), h('small', {}, _t('Si un modelo falla al cargar, prueba «Solo procesador».'))),
        h('select', { class: 'select', value: S.gpu, onchange: (e) => applySettings({ gpu: e.target.value }) }, [['auto', 'Automática'], ['gpu', 'Usar la gráfica'], ['cpu', 'Solo procesador']].map(([v, l]) => h('option', { value: v }, _t(l))))),
      h('div', { class: 'set-row' }, h('div', {}, h('b', {}, _t('Memoria de la conversación (contexto)')), h('small', {}, _t('Cuánto texto recuerda el modelo. Más contexto usa más memoria.'))),
        h('select', { class: 'select', value: String(S.ctx), onchange: (e) => applySettings({ ctx: Number(e.target.value) }) }, [2048, 4096, 8192, 16384, 32768].map((v) => h('option', { value: String(v) }, _t('{0} tokens', v.toLocaleString(locale())))))),
      h('div', { class: 'set-row' }, h('div', {}, h('b', {}, _t('Motor llama.cpp')), h('small', { 'data-i18n-skip': '' }, S.engine ? `${S.engine.version} · ${S.engine.asset}` : _t('No instalado'))),
        progress.has('engine') ? progressEl('engine') : h('button', { class: 'btn outline sm', onclick: () => reinstallEngine() }, icon('refresh-cw'), S.engine ? _t('Actualizar motor') : _t('Instalar motor')),
        S.server ? h('button', { class: 'btn sm', onclick: async () => { await ai.unload(); await refresh(); render(); } }, _t('Liberar memoria')) : null)),
    h('section', {}, h('h2', {}, icon('shield-check'), _t('Privacidad')),
      h('p', { class: 'hint' }, _t('Las conversaciones se guardan solo en este equipo. Con los modelos locales, Ollama y LM Studio nada sale de tu ordenador.')),
      h('button', { class: 'btn danger', disabled: !chats.length, onclick: async () => { if (await confirmDialog(_t('Borrar todas las conversaciones'), _t('Se borrarán {0} conversaciones. No se puede deshacer.', chats.length), _t('Borrar todo'), true)) { if (gen) stopGen(); chats = []; cur = null; saveChats(); render(); } } }, icon('trash-2'), _t('Borrar todas las conversaciones'))));
}
async function applySettings(s) {
  const r = await ai.settings(s);
  if (r.ok) { S.ctx = r.data.ctx; S.gpu = r.data.gpu; S.server = null; toast(_t('Guardado'), 'success'); }
}
async function reinstallEngine() {
  progress.set('engine', { id: 'engine', label: _t('Motor de IA'), done: 0, total: 0 }); render();
  const r = await ai.installEngine(S.gpu);
  progress.delete('engine'); await refresh(); render();
  if (r.ok) toast(_t('Motor instalado: {0}', r.data.version), 'success'); else if (r.error !== 'CANCELLED') toast(_t('No se pudo instalar el motor: {0}', r.error), 'error');
}
async function configureProvider(p) {
  const key = h('input', { class: 'input', type: 'password', placeholder: p.configured ? _t('Deja vacío para mantener la clave actual') : p.id === 'anthropic' ? 'sk-ant-…' : 'sk-…', autocomplete: 'off', spellcheck: false });
  const base = p.custom ? h('input', { class: 'input', placeholder: 'http://localhost:8000/v1', value: p.base || '' }) : null;
  const err = h('div', { class: 'gate-err' });
  const r = await modal({ title: _t('Conectar {0}', _t(p.name)), icon: 'key-round',
    body: h('div', { class: 'form' },
      p.custom ? h('p', { class: 'hint' }, _t('Cualquier servidor compatible con la API de OpenAI: vLLM, LocalAI, Jan, text-generation-webui…')) : null,
      base ? h('div', { class: 'field' }, h('label', {}, _t('Dirección del servidor')), base) : null,
      h('div', { class: 'field' }, h('label', {}, p.custom ? _t('Clave (opcional)') : _t('Clave de API')), key),
      p.keyUrl ? h('button', { class: 'link-btn', onclick: () => astro.openExternal(p.keyUrl) }, _t('¿Dónde consigo la clave?'), icon('external-link')) : null,
      err),
    actions: [{ label: _t('Cancelar'), value: null }, { label: _t('Conectar'), primary: true, onClick: async () => {
      if (!key.value.trim() && !p.configured && !p.custom) { err.textContent = _t('Escribe la clave.'); return false; }
      err.textContent = _t('Comprobando…');
      const res = await ai.setKey(p.id, { key: key.value, base: base?.value });
      if (!res.ok) { err.textContent = res.error; return false; }
      return res.data;
    } }] });
  if (!r) return;
  S.providers = r.providers; apiModels[p.id] = r.models;
  astro.store.set('ai-api-models', Object.fromEntries(Object.entries(apiModels).filter(([, v]) => Array.isArray(v))));
  toast(_t('{0} conectado · {1} modelos', _t(p.name), r.models.length), 'success');
  if (!modelOk(prefs.model) && r.models.length) {
    const def = r.models.find((m) => m.id === 'claude-opus-5-5') || r.models[0];
    prefs.model = { provider: p.id, id: def.id, name: def.name || def.id }; savePrefs();
  }
  render();
}
async function removeProvider(p) {
  if (!(await confirmDialog(_t('Quitar {0}', _t(p.name)), _t('Se borrará la clave guardada de este proveedor.'), _t('Quitar'), true))) return;
  const r = await ai.removeKey(p.id);
  if (r.ok) { S.providers = r.data; delete apiModels[p.id]; if (prefs.model?.provider === p.id) { prefs.model = null; pickDefaultModel(); savePrefs(); } render(); }
}

/* ============================================================ Atajos */
document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'n') { e.preventDefault(); newChat(); }
  if (e.key === 'Escape' && gen) stopGen();
});

/* ============================================================ Inicio */
chats = (await astro.store.get('ai-chats')) || [];
for (const c of chats) for (const m of c.messages) if (m.pending) { m.pending = false; m.stopped = true; }
prefs = { ...prefs, ...((await astro.store.get('ai-prefs')) || {}) };
apiModels = (await astro.store.get('ai-api-models')) || {};
await refresh();
await detect();
pickDefaultModel();
render();
for (const p of S.providers.filter((x) => x.configured)) loadProviderModels(p.id, true);

window.__astroTest = {
  get S() { return S; }, get chats() { return chats; }, get prefs() { return prefs; }, get detected() { return detected; }, get gen() { return gen; }, get progress() { return progress; },
  setView, render, refresh, detect, send, newChat, chooseModel, availableGroups, installCatalog, runInstall, thinkSplit, pickDefaultModel,
  select: (id) => { cur = id; view = 'chat'; render(); },
};
