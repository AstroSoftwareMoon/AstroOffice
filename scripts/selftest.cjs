// Pruebas automáticas de extremo a extremo: abre cada app con Electron y
// comprueba que las exportaciones (DOCX, Markdown, XLSX, PPTX) funcionan.
// Uso (Linux sin pantalla): xvfb-run -a node scripts/selftest.cjs
const { _electron: electron } = require('playwright');
const path = require('node:path');

const CHECKS = {
  writer: async (win) => {
    await win.click('text=Informe profesional');
    await win.waitForTimeout(500);
    return win.evaluate(async () => {
      const T = globalThis.__astroTest;
      const docx = await T.serialize('docx');
      const md = await T.serialize('md');
      if (String.fromCharCode(docx[0], docx[1]) !== 'PK') throw new Error('DOCX no válido');
      if (!md.includes('# Resumen ejecutivo')) throw new Error('Markdown sin títulos');
      return `DOCX ${docx.length} bytes · Markdown ${md.length} caracteres`;
    });
  },
  sheets: async (win) => {
    await win.click('text=Presupuesto mensual');
    await win.waitForTimeout(500);
    return win.evaluate(async () => {
      const T = globalThis.__astroTest;
      const bytes = await T.writeXlsx();
      const wb = await T.readXlsx(bytes);
      const f = wb.sheets[0].cells['9,1']?.v;
      if (f !== '=SUM(B4:B9)') throw new Error('Fórmula exportada inesperada: ' + f);
      return `XLSX ${bytes.length} bytes · fórmula ${f} conservada`;
    });
  },
  slides: async (win) => {
    await win.waitForTimeout(500);
    return win.evaluate(async () => {
      const bytes = await globalThis.__astroTest.toPptx();
      if (String.fromCharCode(bytes[0], bytes[1]) !== 'PK') throw new Error('PPTX no válido');
      const back = await globalThis.__astroTest.importPptx(bytes);
      const texts = back.slides.reduce((n, s) => n + s.els.filter((e) => e.type === 'text' || e.type === 'shape').length, 0);
      if (!back.slides.length || !texts) throw new Error('La importación de PPTX no recuperó contenido');
      return `PPTX ${bytes.length} bytes · reimportado: ${back.slides.length} diapositivas, ${texts} elementos`;
    });
  },
  photo: async (win) => win.evaluate(() => { const T = globalThis.__astroTest; T.selectAll(); T.applyToLayer(T.QUICK.invert[1], 'Invertir'); return 'capas: ' + T.doc().layers.length; }),
  mail: async (win) => { await win.waitForTimeout(500); await win.click('.msg >> nth=0'); await win.waitForSelector('.mail-frame'); return win.evaluate(() => document.querySelectorAll('.msg').length + ' correos de demostración · lectura OK'); },
  agenda: async (win) => win.evaluate(() => { const T = globalThis.__astroTest; const n = T.fromICS(T.toICS(T.data().events), () => Math.random().toString(36)).length; if (n !== T.data().events.length) throw new Error('ICS incompleto'); return document.querySelectorAll('.tev').length + ' eventos en la semana · .ics OK'; }),
  notes: async (win) => win.evaluate(() => document.querySelectorAll('.note-card').length + ' notas de bienvenida'),
  clip: async (win) => win.evaluate(() => 'canvas ' + document.querySelector('canvas').width + 'px'),
  installer: async (win) => { await win.waitForSelector('.hero'); return 'asistente cargado'; },
};

(async () => {
  let failed = 0;
  for (const [id, check] of Object.entries(CHECKS)) {
    const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..', 'dist', id, 'main.js'), '--no-sandbox'] });
    const win = await app.firstWindow();
    const errors = [];
    win.on('pageerror', (e) => errors.push(e.message));
    await win.waitForTimeout(2000);
    // Las apps arrancan vacías; para pruebas y capturas se activa el contenido de demostración.
    if (['notes', 'agenda', 'mail', 'slides', 'photo'].includes(id)) {
      await win.evaluate(async () => { await window.astro.store.set('demo-content', true); await window.astro.store.set('notes-vault', null); await window.astro.store.set('agenda-data', null); });
      await win.waitForTimeout(600);
      await win.reload();
      await win.waitForTimeout(2500);
    }
    try {
      const r = await check(win);
      if (errors.length) throw new Error(errors.join('; '));
      console.log(`✔ ${id}: ${r}`);
    } catch (e) { failed++; console.log(`✘ ${id}: ${e.message.split('\n')[0]}`); }
    await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  }
  process.exit(failed ? 1 : 0);
})();
