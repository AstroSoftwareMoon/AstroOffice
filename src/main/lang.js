// Idioma de la suite (compartido por todas las apps y el launcher).
// Se guarda en <datos de aplicación>/AstroOffice/settings.json como "auto", "es" o "en".
const { app, ipcMain } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { setLang, getLang } = require('../shared/i18n.js');

const file = () => path.join(app.getPath('appData'), 'AstroOffice', 'settings.json');
function readSettings() { try { return JSON.parse(fs.readFileSync(file(), 'utf8')) || {}; } catch { return {}; } }
function writeSettings(patch) {
  const s = { ...readSettings(), ...patch };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(s, null, 1));
}
function systemLang() {
  let l = '';
  try { l = app.getPreferredSystemLanguages?.()[0] || app.getLocale() || ''; } catch { /* sin datos */ }
  if (!l) l = process.env.LANG || process.env.LC_ALL || 'es';
  return /^es([-_]|$)/i.test(l) ? 'es' : 'en';
}
const preference = () => (['es', 'en'].includes(readSettings().lang) ? readSettings().lang : 'auto');
// ASTRO_LANG=es|en fuerza el idioma (pruebas automáticas y capturas).
function resolveLang() { const f = process.env.ASTRO_LANG; const p = preference(); setLang(['es', 'en'].includes(f) ? f : p === 'auto' ? systemLang() : p); return getLang(); }

// Canales: astro:lang (síncrono, lo lee el preload al cargar) y astro:set-lang.
// isAllowed(e) comprueba que el mensaje viene de una ventana propia.
function registerLangIPC(isAllowed = () => true) {
  ipcMain.on('astro:lang', (e) => { e.returnValue = { lang: getLang(), pref: preference() }; });
  ipcMain.handle('astro:set-lang', (e, l) => {
    if (!isAllowed(e)) throw new Error('origen no permitido');
    writeSettings({ lang: ['es', 'en'].includes(l) ? l : 'auto' });
    return resolveLang();
  });
}

module.exports = { resolveLang, registerLangIPC, preference };
