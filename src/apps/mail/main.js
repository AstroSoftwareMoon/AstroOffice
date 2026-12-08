// AstroMail — proceso principal: cuentas, IMAP (ImapFlow), SMTP (Nodemailer) y
// análisis de mensajes (mailparser). Las contraseñas se guardan cifradas con
// safeStorage (llavero del sistema) y nunca llegan a la interfaz.
const { app, dialog, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { ImapFlow } = require('imapflow');
const { t } = require('../../shared/i18n.js');
const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const { simpleParser } = require('mailparser');
const { createAstroApp } = require('../../main/common.js');

const PRESETS = {
  gmail: { name: 'Gmail', imap: { host: 'imap.gmail.com', port: 993, secure: true }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true }, note: 'Activa la verificación en dos pasos y crea una «contraseña de aplicación» en myaccount.google.com/apppasswords.', autoSent: true },
  yahoo: { name: 'Yahoo Mail', imap: { host: 'imap.mail.yahoo.com', port: 993, secure: true }, smtp: { host: 'smtp.mail.yahoo.com', port: 465, secure: true }, note: 'Genera una contraseña de aplicación en la seguridad de tu cuenta de Yahoo.' },
  icloud: { name: 'iCloud Mail', imap: { host: 'imap.mail.me.com', port: 993, secure: true }, smtp: { host: 'smtp.mail.me.com', port: 587, secure: false }, note: 'Usa una contraseña específica de app creada en appleid.apple.com.' },
  zoho: { name: 'Zoho Mail', imap: { host: 'imap.zoho.com', port: 993, secure: true }, smtp: { host: 'smtp.zoho.com', port: 465, secure: true }, note: 'Activa IMAP en los ajustes de Zoho Mail.' },
  gmx: { name: 'GMX', imap: { host: 'imap.gmx.com', port: 993, secure: true }, smtp: { host: 'mail.gmx.com', port: 587, secure: false }, note: 'Activa el acceso POP3/IMAP en los ajustes de GMX.' },
  fastmail: { name: 'Fastmail', imap: { host: 'imap.fastmail.com', port: 993, secure: true }, smtp: { host: 'smtp.fastmail.com', port: 465, secure: true }, note: 'Crea una contraseña de aplicación en Ajustes → Contraseñas y seguridad.' },
  custom: { name: 'Otro servidor (IMAP/SMTP)', imap: { host: '', port: 993, secure: true }, smtp: { host: '', port: 465, secure: true }, note: 'Pide los datos IMAP y SMTP a tu proveedor de correo.' },
};

const MAX_ATTACH = 25 * 1024 * 1024;
let accounts = [];
const clients = new Map();
const queues = new Map();
const parsedCache = new Map();
const accountsFile = () => path.join(app.getPath('userData'), 'mail-accounts.json');

function loadAccounts() {
  try { accounts = JSON.parse(fs.readFileSync(accountsFile(), 'utf8')); } catch { accounts = []; }
}
function saveAccounts() {
  fs.mkdirSync(path.dirname(accountsFile()), { recursive: true });
  fs.writeFileSync(accountsFile(), JSON.stringify(accounts, null, 1), { mode: 0o600 });
}
function encrypt(pass) {
  if (safeStorage.isEncryptionAvailable()) return { enc: 'safe', v: safeStorage.encryptString(pass).toString('base64') };
  return { enc: 'plain', v: Buffer.from(pass, 'utf8').toString('base64') };
}
function decrypt(p) { return p.enc === 'safe' ? safeStorage.decryptString(Buffer.from(p.v, 'base64')) : Buffer.from(p.v, 'base64').toString('utf8'); }
const publicAccount = (a) => ({ id: a.id, name: a.name, email: a.email, provider: a.provider, color: a.color, signature: a.signature || '', secure: a.pass.enc === 'safe' });
const getAccount = (id) => { const a = accounts.find((x) => x.id === id); if (!a) throw new Error('La cuenta no existe'); return a; };

function friendly(e) {
  const m = String(e?.responseText || e?.response || e?.message || e);
  if (e?.authenticationFailed || /auth|login|credentials|password|535|534/i.test(m)) return 'El servidor rechazó el usuario o la contraseña. Si usas Gmail, Yahoo o iCloud necesitas una contraseña de aplicación.';
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return 'No se encuentra el servidor. Revisa el nombre del servidor y tu conexión a internet.';
  if (/ECONNREFUSED|ETIMEDOUT|timeout/i.test(m)) return 'No se pudo conectar con el servidor (puerto cerrado o sin conexión).';
  if (/certificate|self.signed|CERT/i.test(m)) return 'El certificado de seguridad del servidor no es válido.';
  return m;
}

function newClient(a, pass) {
  const c = new ImapFlow({ host: a.imap.host, port: a.imap.port, secure: a.imap.secure, auth: { user: a.user || a.email, pass }, logger: false, emitLogs: false, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: !a.insecureTLS } });
  c.on('error', () => clients.delete(a.id));
  c.on('close', () => clients.delete(a.id));
  return c;
}
async function client(id) {
  const existing = clients.get(id);
  if (existing?.usable) return existing;
  const a = getAccount(id);
  const c = newClient(a, decrypt(a.pass));
  await c.connect();
  clients.set(id, c);
  return c;
}
// Ejecuta las operaciones de cada cuenta en serie para no mezclar buzones abiertos.
function serial(id, fn) {
  const prev = queues.get(id) || Promise.resolve();
  const next = prev.catch(() => {}).then(fn);
  queues.set(id, next);
  return next;
}
async function withBox(id, boxPath, fn) {
  return serial(id, async () => {
    const c = await client(id);
    const lock = await c.getMailboxLock(boxPath);
    try { return await fn(c); } finally { lock.release(); }
  });
}
function addr(list) { return (list || []).map((x) => ({ name: x.name || '', address: x.address || '' })); }

async function listFolders(id) {
  return serial(id, async () => {
    const c = await client(id);
    const boxes = await c.list({ statusQuery: { unseen: true, messages: true } });
    return boxes.filter((b) => !b.flags?.has('\\Noselect')).map((b) => ({ path: b.path, name: b.name, special: b.specialUse || (b.path.toUpperCase() === 'INBOX' ? '\\Inbox' : null), unseen: b.status?.unseen || 0, total: b.status?.messages || 0, delimiter: b.delimiter }));
  });
}
async function listMessages({ id, folder, page = 0, size = 50, query = '' }) {
  return withBox(id, folder, async (c) => {
    const total = c.mailbox.exists;
    let range;
    let uidMode = false;
    if (query) {
      const uids = (await c.search({ or: [{ subject: query }, { from: query }, { to: query }, { body: query }] }, { uid: true })) || [];
      const slice = uids.sort((x, y) => y - x).slice(page * size, page * size + size);
      if (!slice.length) return { total: uids.length, items: [] };
      range = slice.join(','); uidMode = true;
    } else {
      if (!total) return { total: 0, items: [] };
      const end = total - page * size;
      if (end < 1) return { total, items: [] };
      const start = Math.max(1, end - size + 1);
      range = `${start}:${end}`;
    }
    const items = [];
    for await (const m of c.fetch(range, { uid: true, envelope: true, flags: true, internalDate: true, size: true, bodyStructure: true }, { uid: uidMode })) {
      const hasAttach = JSON.stringify(m.bodyStructure || {}).includes('"disposition":"attachment"');
      items.push({ uid: m.uid, subject: m.envelope?.subject || '(Sin asunto)', from: addr(m.envelope?.from)[0] || { name: '', address: '' }, to: addr(m.envelope?.to), date: (m.envelope?.date || m.internalDate)?.toISOString?.() || null, seen: m.flags?.has('\\Seen'), flagged: m.flags?.has('\\Flagged'), answered: m.flags?.has('\\Answered'), size: m.size, attach: hasAttach });
    }
    items.sort((x, y) => y.uid - x.uid);
    return { total, items };
  });
}
async function getMessage({ id, folder, uid }) {
  return withBox(id, folder, async (c) => {
    const msg = await c.fetchOne(String(uid), { source: true, flags: true }, { uid: true });
    if (!msg) throw new Error('El mensaje ya no existe');
    const p = await simpleParser(msg.source);
    if (!msg.flags?.has('\\Seen')) await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
    const key = crypto.randomUUID();
    parsedCache.set(key, p.attachments || []);
    if (parsedCache.size > 30) parsedCache.delete(parsedCache.keys().next().value);
    // Imágenes incrustadas (cid:) → data: para mostrarlas sin conexión
    let html = p.html || '';
    for (const at of p.attachments || []) if (at.contentId && html) html = html.split('cid:' + at.contentId.replace(/[<>]/g, '')).join(`data:${at.contentType};base64,${at.content.toString('base64')}`);
    return {
      uid, key, subject: p.subject || '(Sin asunto)', date: p.date?.toISOString() || null, messageId: p.messageId || '', references: [].concat(p.references || []),
      from: addr(p.from?.value), to: addr(p.to?.value), cc: addr(p.cc?.value), replyTo: addr(p.replyTo?.value),
      html, text: p.text || '', flagged: msg.flags?.has('\\Flagged'),
      attachments: (p.attachments || []).map((a, i) => ({ index: i, filename: a.filename || `adjunto-${i + 1}`, contentType: a.contentType, size: a.size, inline: !!a.contentId && a.contentDisposition === 'inline' })).filter((a) => !a.inline),
    };
  });
}
async function setFlag({ id, folder, uids, flag, on }) {
  return withBox(id, folder, async (c) => { const set = uids.join(','); if (on) await c.messageFlagsAdd(set, [flag], { uid: true }); else await c.messageFlagsRemove(set, [flag], { uid: true }); return true; });
}
async function specialPath(id, use) { const f = await listFolders(id); return f.find((x) => x.special === use)?.path; }
async function moveMessages({ id, folder, uids, dest }) {
  if (dest === '\\Trash' || dest === '\\Archive' || dest === '\\Junk') {
    const p = await specialPath(id, dest);
    if (!p) { if (dest === '\\Trash') return deleteForever({ id, folder, uids }); throw new Error('Esta cuenta no tiene carpeta de ' + (dest === '\\Archive' ? 'archivo' : 'spam')); }
    if (p === folder && dest === '\\Trash') return deleteForever({ id, folder, uids });
    dest = p;
  }
  return withBox(id, folder, async (c) => { await c.messageMove(uids.join(','), dest, { uid: true }); return true; });
}
async function deleteForever({ id, folder, uids }) { return withBox(id, folder, async (c) => { await c.messageDelete(uids.join(','), { uid: true }); return true; }); }

function transport(a) {
  return nodemailer.createTransport({ host: a.smtp.host, port: a.smtp.port, secure: a.smtp.secure, requireTLS: !a.smtp.secure && !a.insecureTLS, auth: { user: a.user || a.email, pass: decrypt(a.pass) }, tls: { minVersion: 'TLSv1.2', rejectUnauthorized: !a.insecureTLS } });
}
async function sendMail(m) {
  const a = getAccount(m.id);
  const total = (m.attachments || []).reduce((s, x) => s + (x.content?.byteLength || 0), 0);
  if (total > MAX_ATTACH) throw new Error('Los adjuntos superan los 25 MB.');
  const mail = {
    from: { name: a.name, address: a.email }, to: m.to, cc: m.cc || undefined, bcc: m.bcc || undefined, subject: m.subject || '',
    html: m.html, text: m.text, inReplyTo: m.inReplyTo || undefined, references: m.references?.length ? m.references : undefined,
    attachments: (m.attachments || []).map((x) => ({ filename: x.filename, content: Buffer.from(x.content), contentType: x.contentType })),
    headers: { 'X-Mailer': 'AstroMail' },
  };
  const raw = await new MailComposer(mail).compile().build();
  const t = transport(a);
  const envelope = { from: a.email, to: [m.to, m.cc, m.bcc].filter(Boolean).join(',').split(',').map((s) => s.trim()).filter(Boolean) };
  await t.sendMail({ envelope, raw });
  t.close();
  if (!PRESETS[a.provider]?.autoSent) {
    try {
      const sent = await specialPath(a.id, '\\Sent');
      if (sent) await serial(a.id, async () => (await client(a.id)).append(sent, raw, ['\\Seen']));
    } catch { /* el mensaje ya se envió; guardar la copia es opcional */ }
  }
  if (m.inReplyTo && m.replyFolder && m.replyUid) setFlag({ id: a.id, folder: m.replyFolder, uids: [m.replyUid], flag: '\\Answered', on: true }).catch(() => {});
  return true;
}

async function testAndAdd(input) {
  const preset = PRESETS[input.provider] || PRESETS.custom;
  const a = {
    id: crypto.randomUUID(), provider: input.provider, name: String(input.name || input.email).slice(0, 80), email: String(input.email).trim(), user: String(input.user || input.email).trim(),
    imap: { host: String(input.imap?.host || preset.imap.host).trim(), port: +(input.imap?.port || preset.imap.port), secure: input.imap?.secure ?? preset.imap.secure },
    smtp: { host: String(input.smtp?.host || preset.smtp.host).trim(), port: +(input.smtp?.port || preset.smtp.port), secure: input.smtp?.secure ?? preset.smtp.secure },
    color: input.color || '#3b82f6', signature: input.signature || '', insecureTLS: !!input.insecureTLS,
  };
  if (!/^[^@\s]+@[^@\s]+$/.test(a.email)) throw new Error('El correo electrónico no es válido');
  if (!a.imap.host || !a.smtp.host) throw new Error('Indica los servidores IMAP y SMTP');
  const pass = String(input.password || '');
  try { const c = newClient(a, pass); await c.connect(); await c.logout(); } catch (e) { throw new Error('IMAP: ' + friendly(e)); }
  try {
    const t = nodemailer.createTransport({ host: a.smtp.host, port: a.smtp.port, secure: a.smtp.secure, requireTLS: !a.smtp.secure && !a.insecureTLS, auth: { user: a.user, pass }, tls: { rejectUnauthorized: !a.insecureTLS } });
    await t.verify(); t.close();
  } catch (e) { throw new Error('SMTP: ' + friendly(e)); }
  a.pass = encrypt(pass);
  accounts.push(a); saveAccounts();
  return publicAccount(a);
}

const wrap = (fn) => async (_e, ...args) => { try { return { ok: true, data: await fn(...args) } ; } catch (e) { return { ok: false, error: friendly(e) }; } };

createAstroApp({
  id: 'mail',
  name: 'AstroMail',
  extensions: ['eml'],
  dropExtensions: ['eml'],
  background: '#0d0e1c',
  extraHandlers: ({ handle, getWin }) => {
    loadAccounts();
    handle('mail:presets', () => Object.fromEntries(Object.entries(PRESETS).map(([k, v]) => [k, { name: v.name, imap: v.imap, smtp: v.smtp, note: v.note }])));
    handle('mail:accounts', () => accounts.map(publicAccount));
    handle('mail:add-account', wrap(testAndAdd));
    handle('mail:update-account', wrap(async (id, patch) => { const a = getAccount(id); for (const k of ['name', 'signature', 'color']) if (patch[k] != null) a[k] = String(patch[k]).slice(0, 5000); saveAccounts(); return publicAccount(a); }));
    handle('mail:remove-account', wrap(async (id) => { const c = clients.get(id); clients.delete(id); try { await c?.logout(); } catch { /* ya cerrado */ } accounts = accounts.filter((a) => a.id !== id); saveAccounts(); return true; }));
    handle('mail:folders', wrap(listFolders));
    handle('mail:list', wrap(listMessages));
    handle('mail:get', wrap(getMessage));
    handle('mail:flag', wrap(setFlag));
    handle('mail:move', wrap(moveMessages));
    handle('mail:delete-forever', wrap(deleteForever));
    handle('mail:send', wrap(sendMail));
    handle('mail:save-attachment', wrap(async (key, index) => {
      const at = parsedCache.get(key)?.[index];
      if (!at) throw new Error('El adjunto ya no está disponible; vuelve a abrir el mensaje.');
      const r = await dialog.showSaveDialog(getWin(), { defaultPath: path.join(app.getPath('downloads'), path.basename(at.filename || 'adjunto')) });
      if (r.canceled || !r.filePath) return null;
      fs.writeFileSync(r.filePath, at.content);
      return r.filePath;
    }));
    handle('mail:pick-attachments', async () => {
      const r = await dialog.showOpenDialog(getWin(), { title: t('Adjuntar archivos'), properties: ['openFile', 'multiSelections'] });
      if (r.canceled) return [];
      return r.filePaths.filter((p) => fs.statSync(p).size <= MAX_ATTACH).map((p) => ({ filename: path.basename(p), content: fs.readFileSync(p), size: fs.statSync(p).size }));
    });
    handle('mail:parse-eml', wrap(async (bytes) => {
      const p = await simpleParser(Buffer.from(bytes));
      return { subject: p.subject || '(Sin asunto)', date: p.date?.toISOString() || null, from: addr(p.from?.value), to: addr(p.to?.value), cc: addr(p.cc?.value), html: p.html || '', text: p.text || '', attachments: [] };
    }));
    app.on('before-quit', () => { for (const c of clients.values()) c.logout().catch(() => {}); });
  },
});
