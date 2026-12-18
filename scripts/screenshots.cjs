// Genera las capturas del README (modo claro y oscuro) y el banner.
// Uso: xvfb-run -a node scripts/screenshots.cjs [carpeta-con-videos-de-ejemplo]
//   ASTRO_LANG=en …           interfaz en inglés, en docs/images/en (para README.en.md)
//   ONLY=writer,launcher …    solo esas capturas (también «banner»)
const { _electron: electron, chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const EN = process.env.ASTRO_LANG === 'en';
const L = (es, en) => (EN ? en : es);
const out = path.join(root, 'docs', 'images', ...(EN ? ['en'] : []));
const media = process.argv[2];
const VERSION = require('../package.json').version;
fs.mkdirSync(out, { recursive: true });

// Documento de ejemplo de AstroPDF
const PDF = L({
  title: 'Informe trimestral', page: 'AstroOffice · Página ', note: '¡Buen trimestre!', search: 'contrato', file: 'Informe trimestral.pdf',
  body: ['Este documento resume los resultados del trimestre y los próximos', 'pasos del proyecto AstroOffice. La facturación creció un 18 % y el', 'equipo lanzó dos aplicaciones nuevas: AstroPDF y AstroBoard.', '', 'Objetivos para el próximo trimestre:', '  •  Ampliar la base de usuarios en un 25 %', '  •  Publicar la versión móvil', '  •  Firmar el contrato de colaboración'],
}, {
  title: 'Quarterly report', page: 'AstroOffice · Page ', note: 'Great quarter!', search: 'contract', file: 'Quarterly report.pdf',
  body: ['This document summarizes the results of the quarter and the next', 'steps of the AstroOffice project. Revenue grew by 18% and the', 'team launched two new applications: AstroPDF and AstroBoard.', '', 'Goals for next quarter:', '  •  Grow the user base by 25%', '  •  Release the mobile version', '  •  Sign the partnership contract'],
});
const CLIP = L({ media: ['aurora.mp4', 'galaxia.mp4', 'musica.mp3'], title: 'Título', text: 'Mi viaje espacial', sub: 'Editado con AstroClip' },
  { media: ['aurora.mp4', 'galaxy.mp4', 'music.mp3'], title: 'Title', text: 'My space trip', sub: 'Edited with AstroClip' });

const setTheme = (win, t) => win.evaluate((th) => { document.documentElement.dataset.theme = th; }, t);
const SETUP = {
  writer: async (win) => { await win.click('text=' + L('Informe profesional', 'Professional report')); await win.waitForTimeout(700); await win.click('.doc-editor h2'); },
  sheets: async (win) => {
    await win.click('text=' + L('Presupuesto mensual', 'Monthly budget')); await win.waitForTimeout(700);
    // Tabla de datos y el panel lateral abierto en «Tabla»
    await win.evaluate(() => { const T = globalThis.__astroTest; T.select(2, 0, 8, 3); T.createTable(); T.sideState.col = 2; T.openSide('table'); });
    await win.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
    await win.click('td[data-r="3"][data-c="1"]'); await win.keyboard.down('Shift'); for (let i = 0; i < 5; i++) await win.keyboard.press('ArrowDown'); await win.keyboard.press('ArrowRight'); await win.keyboard.up('Shift');
  },
  slides: async (win) => { await win.click('text=' + L('Pitch de startup', 'Startup pitch')); await win.waitForTimeout(700); await win.click('.thumb-item >> nth=2'); await win.waitForTimeout(300); await win.click('.stage .el-text >> nth=1'); },
  notes: async () => {},
  agenda: async (win) => { await win.click('.tev >> nth=1'); await win.waitForTimeout(400); },
  mail: async (win) => { await win.waitForTimeout(800); await win.click('.msg >> nth=1'); await win.waitForTimeout(1200); },
  pdf: async (win) => {
    await win.evaluate(async (S) => {
      const T = globalThis.__astroTest; const { PDFDocument, StandardFonts, rgb } = T.lib;
      const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica); const b = await d.embedFont(StandardFonts.HelveticaBold);
      for (let i = 1; i <= 5; i++) {
        const p = d.addPage([595, 842]);
        p.drawRectangle({ x: 0, y: 742, width: 595, height: 100, color: rgb(0.73, 0.11, 0.11) });
        p.drawText(S.title, { x: 50, y: 790, size: 30, font: b, color: rgb(1, 1, 1) });
        p.drawText(S.page + i, { x: 50, y: 762, size: 13, font: f, color: rgb(1, 0.85, 0.85) });
        S.body.forEach((l, k) => p.drawText(l, { x: 50, y: 680 - k * 24, size: 13, font: f, color: rgb(0.15, 0.15, 0.2) }));
        [0.62, 0.38, 0.85, 0.5].forEach((v, k) => p.drawRectangle({ x: 70 + k * 120, y: 330, width: 70, height: 200 * v, color: rgb(0.86 - k * 0.1, 0.25 + k * 0.1, 0.25) }));
      }
      await T.openBytes(await d.save(), S.file);
      await new Promise((r) => setTimeout(r, 1200));
      T.addAnnot(0, { type: 'hl', color: '#fde047', rects: [{ x: 48, y: 180, w: 420, h: 20 }] });
      T.addAnnot(0, { type: 'text', x: 360, y: 420, rot: 0, text: S.note, size: 22, color: '#e11d48', font: 'helv', bold: true });
      T.addAnnot(0, { type: 'ellipse', color: '#2563eb', width: 3, x: 60, y: 300, w: 220, h: 40 });
      T.addAnnot(0, { type: 'arrow', color: '#e11d48', width: 3, x1: 400, y1: 450, x2: 330, y2: 520 });
      await T.runSearch(S.search);
    }, PDF);
    await win.waitForTimeout(800);
  },
  board: async (win) => {
    await win.evaluate(() => globalThis.__astroTest.templatesDialog()); await win.waitForTimeout(800);
    await win.click('text=' + L('Lluvia de ideas', 'Brainstorm')); await win.waitForTimeout(300);
    await win.evaluate(() => globalThis.__astroTest.templatesDialog()); await win.waitForTimeout(800);
    await win.click('text=' + L('Diagrama de flujo', 'Flowchart')); await win.waitForTimeout(300);
    await win.evaluate(() => globalThis.__astroTest.fitAll()); await win.waitForTimeout(300);
  },
  clip: async (win) => {
    if (!media) return;
    await win.evaluate(async ({ d, S }) => {
      const T = globalThis.__astroTest;
      const a = await T.addMedia({ name: S.media[0], path: d + '/aurora.mp4' });
      const g = await T.addMedia({ name: S.media[1], path: d + '/galaxia.mp4' });
      const m = await T.addMedia({ name: S.media[2], path: d + '/musica.mp3' });
      T.addMediaClip(a); T.addMediaClip(g); T.addMediaClip(m, 'a2', 0);
      T.addText({ name: S.title, style: { font: "'Montserrat Variable'", size: 96, weight: 800, color: '#ffffff', y: 46, shadow: true, anim: 'none' }, text: S.text });
      T.addText({ name: 'Sub', style: { font: "'Inter Variable'", size: 38, weight: 600, color: '#ffffff', y: 86, box: 'rgba(0,0,0,0.55)', anim: 'none' }, text: S.sub });
      T.seek(2);
    }, { d: media, S: CLIP });
    await win.waitForTimeout(1500);
  },
  photo: async (win) => {
    const b = await win.locator('.canvas-box canvas').nth(1).boundingBox();
    await win.evaluate((n) => globalThis.__astroTest.addLayer(n), L('Trazos', 'Strokes'));
    await win.mouse.move(b.x + b.width * 0.15, b.y + b.height * 0.78); await win.mouse.down();
    for (let i = 0; i <= 24; i++) await win.mouse.move(b.x + b.width * (0.15 + i * 0.029), b.y + b.height * (0.8 - Math.sin(i / 3.5) * 0.08));
    await win.mouse.up();
    await win.keyboard.press('u');
    await win.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.12); await win.mouse.down();
    await win.mouse.move(b.x + b.width * 0.88, b.y + b.height * 0.34, { steps: 4 }); await win.mouse.up();
    await win.keyboard.press('b');
  },
  finance: async (win) => { await win.keyboard.press('ArrowLeft'); await win.waitForTimeout(900); },
  draw: async (win) => {
    await win.evaluate(() => { const T = globalThis.__astroTest; T.useTemplate(0); const e = T.doc().els.find((x) => x.type === 'text'); T.select([e.id]); });
    await win.waitForTimeout(900);
  },
  audio: async (win) => {
    await win.evaluate((name) => {
      const sr = 44100; const n = sr * 26; const Lc = new Float32Array(n); const R = new Float32Array(n); let ph = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr; const word = Math.max(0, Math.sin(t * 7.3) * Math.sin(t * 1.9 + 1)); const pause = (Math.floor(t / 2.6) % 4) === 3 ? 0.03 : 1;
        ph += (150 + 60 * Math.sin(t * 2.2)) / sr;
        const v = (Math.sin(2 * Math.PI * ph) * 0.6 + Math.sin(4 * Math.PI * ph) * 0.25 + (Math.random() - 0.5) * 0.12) * word * pause * 0.85;
        Lc[i] = v; R[i] = v * 0.92;
      }
      const T = globalThis.__astroTest; T.setClip({ sr, ch: [Lc, R] }, name); setTimeout(() => T.sel(6.2, 10.4), 50);
    }, L('Episodio 12 · Entrevista', 'Episode 12 · Interview'));
    await win.waitForTimeout(900);
  },
  tasks: async (win) => { await win.evaluate(() => globalThis.__astroTest.setView('today')); await win.waitForTimeout(700); },
  contacts: async (win) => {
    await win.evaluate(() => { const T = globalThis.__astroTest; const c = T.data().contacts.find((x) => x.photo || x.birthday) || T.data().contacts[0]; T.select(c.id); });
    await win.waitForTimeout(700);
  },
  vault: async (win) => {
    const pw = win.locator('.gate-fields input[type=password]');
    await pw.nth(0).fill('caballo-bateria-grapa-correcta-77'); await pw.nth(1).fill('caballo-bateria-grapa-correcta-77');
    await win.check('.gate-ack input'); await win.click('.gate-card .btn.primary'); await win.waitForTimeout(2600);
    await win.evaluate(() => globalThis.__astroTest.loadDemo()); await win.waitForTimeout(400);
    await win.evaluate(() => { const T = globalThis.__astroTest; T.select(T.data().items.find((x) => x.title === 'Gmail').id); });
    await win.waitForTimeout(1300);
  },
  ai: async (win) => {
    await win.evaluate((c) => {
      const T = globalThis.__astroTest; const GB = 2 ** 30;
      T.S.models.push({ id: 'qwen3-8b', name: 'Qwen 3 · 8B', size: 5 * GB, catalog: 'qwen3-8b', repo: 'bartowski/Qwen_Qwen3-8B-GGUF' });
      T.prefs.model = { provider: 'local', id: 'qwen3-8b', name: 'Qwen 3 · 8B' };
      const now = Date.now();
      const chat = (id, title, ago, msgs) => ({ id, title, created: now - ago, updated: now - ago, model: T.prefs.model, system: '', messages: msgs });
      T.chats.push(...c.older.map((t, i) => chat('o' + i, t, (i + 1) * 864e5 * (i > 1 ? 4 : 1), [{ role: 'user', content: t }])));
      T.chats.push(chat('main', c.title, 0, [
        { role: 'user', content: c.q },
        { role: 'assistant', provider: 'local', model: 'Qwen 3 · 8B', think: c.think, content: c.a, usage: { output: 212, speed: 23.4 }, ms: 9100 },
      ]));
      T.select('main');
    }, L({
      title: 'Plan de estudio para el examen',
      q: 'Tengo el examen de historia en 5 días. ¿Me haces un plan de estudio corto?',
      think: 'Cinco días, un repaso por bloques y un simulacro al final…',
      a: '¡Claro! Aquí tienes un plan de **5 días** con sesiones de unos 90 minutos:\n\n| Día | Tema | Tarea |\n|---|---|---|\n| 1 | Revolución Industrial | Resumen y esquema |\n| 2 | Revolución Francesa | Fechas clave y personajes |\n| 3 | Siglo XIX en España | Mapa conceptual |\n| 4 | Repaso general | Tarjetas de memoria |\n| 5 | Simulacro | Examen de prueba cronometrado |\n\n**Consejos:**\n- Estudia en bloques de 25 minutos con 5 de descanso (técnica *Pomodoro*).\n- Explica cada tema en voz alta como si se lo contaras a otra persona.\n- Duerme bien la noche antes: la memoria se consolida mientras duermes.\n\n¿Quieres que te prepare preguntas tipo test para el día 4?',
      older: ['Ideas para el cumpleaños de Lucía', 'Correo para pedir presupuesto', 'Receta con lo que hay en la nevera', 'Explícame qué es un ETF'],
    }, {
      title: 'Study plan for the exam',
      q: 'My history exam is in 5 days. Can you make me a short study plan?',
      think: 'Five days, review by blocks and a mock exam at the end…',
      a: 'Sure! Here is a **5-day** plan with sessions of about 90 minutes:\n\n| Day | Topic | Task |\n|---|---|---|\n| 1 | Industrial Revolution | Summary and outline |\n| 2 | French Revolution | Key dates and people |\n| 3 | 19th-century Europe | Concept map |\n| 4 | General review | Flashcards |\n| 5 | Mock exam | Timed practice test |\n\n**Tips:**\n- Study in 25-minute blocks with 5-minute breaks (the *Pomodoro* technique).\n- Explain each topic out loud as if you were teaching someone else.\n- Sleep well the night before: memory consolidates while you sleep.\n\nWould you like me to prepare multiple-choice questions for day 4?',
      older: ["Ideas for Lucy's birthday", 'Email asking for a quote', "Recipe with what's in the fridge", 'Explain what an ETF is'],
    }));
    await win.waitForTimeout(900);
  },
  installer: async (win) => { await win.click('#accept-license'); await win.click('.footer .btn.primary'); await win.waitForTimeout(500); },
  launcher: async () => {},
};

// El instalador y el launcher se abren con una carpeta personal temporal (el launcher, con
// 10 de las 13 apps instaladas) y con la versión actual como si ya estuviera publicada en
// GitHub, para que se vean igual que con conexión.
function tempHome(APPS, installed) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-shot-'));
  if (installed) {
    const dir = path.join(home, '.local', 'share', 'AstroOffice');
    const components = {};
    for (const id of installed) {
      const name = APPS[id].name; const p = path.join(dir, name); const exe = path.join(p, name.toLowerCase());
      fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(exe, '#!/bin/sh\n'); fs.chmodSync(exe, 0o755);
      components[id] = { version: VERSION, path: p, exe };
    }
    fs.writeFileSync(path.join(dir, 'astrooffice.json'), JSON.stringify({ version: VERSION, components }));
  }
  return home;
}
function fakeReleases(APPS) {
  const plat = { win32: 'win', darwin: 'mac' }[process.platform] || 'linux'; const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const tag = 'v' + VERSION; const page = `https://github.com/AstroSoftwareMoon/AstroOffice/releases/tag/${tag}`;
  const files = Object.values(APPS).map((a, i) => [`${a.name}-${VERSION}-${plat}-${arch}.zip`, 119e6 + ((i * 37) % 17) * 1.4e5]);
  files.push([`AstroOffice-Setup-${VERSION}-win-x64.exe`, 98e6], [`AstroOffice-Setup-${VERSION}-mac-${arch}.dmg`, 121e6], [`AstroOffice-Setup-${VERSION}-linux-x86_64.AppImage`, 112e6], ['SHA256SUMS.txt', 6e3]);
  const notes = execFileSync(process.execPath, [path.join(__dirname, 'release-notes.mjs'), VERSION], { encoding: 'utf8' });
  return [{ tag, version: VERSION, name: 'AstroOffice ' + tag, prerelease: false, published: new Date().toISOString(), page, notes: notes.slice(0, 4000), source: 'api',
    assets: files.map(([name, size]) => ({ name, size: Math.round(size), url: `https://github.com/AstroSoftwareMoon/AstroOffice/releases/download/${tag}/${name}` })) }];
}

(async () => {
  const { APPS, appIconSVG, suiteIconSVG } = await import(require('node:url').pathToFileURL(path.join(root, 'src/shared/brand.js')).href);
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  for (const [id, setup] of Object.entries(SETUP)) {
    if (only && !only.includes(id)) continue;
    const inst = id === 'installer' || id === 'launcher';
    const fresh = ['tasks', 'contacts', 'vault', 'ai'].includes(id); // perfil limpio: sin bóvedas ni chats de antes
    const home = inst || fresh ? tempHome(APPS, id === 'launcher' && ['writer', 'sheets', 'slides', 'notes', 'mail', 'contacts', 'agenda', 'tasks', 'pdf', 'photo', 'finance', 'draw', 'ai']) : null;
    const env = { ...process.env, ASTRO_LANG: EN ? 'en' : 'es', ...(home && { HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), ASTRO_INSTALLER_NO_API: '1' }) };
    const app = await electron.launch({ executablePath: require('electron'), args: [path.join(root, 'dist', inst ? 'installer' : id, 'main.js'), '--no-sandbox', ...(id === 'launcher' ? ['--launcher'] : [])], env });
    const win = await app.firstWindow();
    if (id !== 'launcher') await win.setViewportSize({ width: 1440, height: 900 }); // el launcher, a su tamaño normal
    await win.waitForTimeout(2200);
    if (inst) {
      await app.evaluate(({ ipcMain }, rel) => { ipcMain.removeHandler('inst:releases'); ipcMain.handle('inst:releases', () => rel); }, fakeReleases(APPS));
      if (id === 'launcher') await win.evaluate(() => localStorage.setItem('launcher-recent', JSON.stringify(['writer', 'sheets', 'draw', 'finance'])));
      await win.reload();
      await win.waitForTimeout(3500);
    }
    // Las apps arrancan vacías; para pruebas y capturas se activa el contenido de demostración.
    if (['notes', 'agenda', 'mail', 'slides', 'photo', 'finance', 'tasks', 'contacts'].includes(id)) {
      await win.evaluate(async () => { await window.astro.store.set('demo-content', true); await window.astro.store.set('notes-vault', null); await window.astro.store.set('agenda-data', null); await window.astro.store.set('finance-data', null); await window.astro.store.set('tasks-data', null); await window.astro.store.set('contacts-data', null); });
      await win.waitForTimeout(600);
      await win.reload();
      await win.waitForTimeout(2500);
    }
    if (id === 'installer') await win.screenshot({ path: path.join(out, 'installer-welcome.png') });
    await setup(win);
    await win.waitForTimeout(800);
    for (const th of id === 'installer' ? ['light'] : ['light', 'dark']) {
      await setTheme(win, th);
      await win.waitForTimeout(500);
      await win.screenshot({ path: path.join(out, `${id}${th === 'dark' ? '-dark' : ''}.png`) });
    }
    console.log('📸', id);
    await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
    if (home) fs.rmSync(home, { recursive: true, force: true });
  }
  if (only && !only.includes('banner')) return;
  // Banner (y, una sola vez para los dos idiomas, la tira de iconos)
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1600, height: 560 } });
  const icons = Object.keys(APPS).map((k) => `<div class="ap"><div class="ic">${appIconSVG(k)}</div><span>${APPS[k].name.replace('Astro', '')}</span></div>`).join('');
  await page.setContent(`<html><body style="margin:0;font-family:system-ui,'Segoe UI',sans-serif">
  <div style="width:1600px;height:560px;position:relative;overflow:hidden;color:#fff;background:radial-gradient(900px 500px at 0% 0%,#3b1e8f 0%,transparent 60%),radial-gradient(800px 500px at 100% 100%,#0e5f78 0%,transparent 60%),radial-gradient(600px 400px at 85% 10%,rgba(255,92,200,.45),transparent 60%),#0a0a22">
    <svg style="position:absolute;inset:0" width="1600" height="560">${Array.from({ length: 160 }, () => `<circle cx="${Math.random() * 1600}" cy="${Math.random() * 560}" r="${Math.random() * 1.6 + 0.3}" fill="#fff" opacity="${Math.random() * 0.7 + 0.2}"/>`).join('')}</svg>
    <div style="position:absolute;left:90px;top:92px;display:flex;align-items:center;gap:30px">
      <div style="width:150px;height:150px;filter:drop-shadow(0 20px 40px rgba(124,108,255,.6))">${suiteIconSVG().replace('width="512" height="512"', 'width="150" height="150"')}</div>
      <div><div style="font-size:84px;font-weight:800;letter-spacing:-2px">AstroOffice</div>
      <div style="font-size:28px;opacity:.85;margin-top:4px">${L('Tu universo de productividad · suite ofimática y creativa', 'Your productivity universe · office and creative suite')}</div></div>
    </div>
    <div style="position:absolute;left:90px;right:90px;bottom:64px;display:flex;justify-content:space-between">${icons}</div>
    <style>.ap{display:flex;flex-direction:column;align-items:center;gap:10px;font-size:14px;font-weight:600;opacity:.95;width:76px}.ic svg{width:70px;height:70px;filter:drop-shadow(0 12px 22px rgba(0,0,0,.45))}</style>
  </div></body></html>`);
  await page.screenshot({ path: path.join(out, 'banner.png') });
  if (!EN) {
    const p2 = await browser.newPage({ viewport: { width: Object.keys(APPS).length * 240 + 60, height: 300 } });
    await p2.setContent(`<html><body style="margin:0;background:transparent;display:flex;gap:40px;padding:30px">${Object.keys(APPS).map((k) => `<div style="width:200px;height:200px">${appIconSVG(k).replace('width="512" height="512"', 'width="200" height="200"')}</div>`).join('')}</body></html>`);
    await p2.screenshot({ path: path.join(out, 'icons.png'), omitBackground: true, clip: { x: 0, y: 0, width: Object.keys(APPS).length * 240 + 30, height: 260 } });
  }
  await browser.close();
  console.log('📸 banner');
})().catch((e) => { console.error(e); process.exit(1); });
