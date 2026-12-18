// Pruebas automáticas de extremo a extremo: abre cada app con Electron y
// comprueba que las exportaciones (DOCX, Markdown, XLSX, PPTX) funcionan.
// Uso (Linux sin pantalla): xvfb-run -a node scripts/selftest.cjs [apps…]
// Con ASTRO_LANG=en se prueba la interfaz en inglés.
const { _electron: electron } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
// Perfil limpio en cada ejecución: sin datos de pruebas anteriores y siempre en español.
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-selftest-'));
const ENV = { ...process.env, HOME, XDG_CONFIG_HOME: path.join(HOME, '.config'), ASTRO_LANG: process.env.ASTRO_LANG || 'es' };

const CHECKS = {
  writer: async (win) => {
    await win.click('text=/Informe profesional|Professional report/');
    await win.waitForTimeout(500);
    return win.evaluate(async () => {
      const T = globalThis.__astroTest;
      const docx = await T.serialize('docx');
      const md = await T.serialize('md');
      if (String.fromCharCode(docx[0], docx[1]) !== 'PK') throw new Error('DOCX no válido');
      if (!/# (Resumen ejecutivo|Executive summary)/.test(md)) throw new Error('Markdown sin títulos');
      return `DOCX ${docx.length} bytes · Markdown ${md.length} caracteres`;
    });
  },
  sheets: async (win) => {
    await win.click('text=/Presupuesto mensual|Monthly budget/');
    await win.waitForTimeout(500);
    return win.evaluate(async () => {
      const T = globalThis.__astroTest;
      const bytes = await T.writeXlsx();
      const wb = await T.readXlsx(bytes);
      const f = wb.sheets[0].cells['9,1']?.v;
      if (f !== '=SUM(B4:B9)') throw new Error('Fórmula exportada inesperada: ' + f);
      // Tabla de datos: referencias estructuradas, totales, filtro y vuelta por .xlsx
      T.select(2, 0, 8, 3); T.createTable();
      const tn = T.wb().sheets[0].table.name;
      const hdr = T.val(2, 2);
      T.type(2, 5, `=SUM(${tn}[${hdr}])`);
      if (T.val(2, 5) !== T.val(9, 2)) throw new Error(`${tn}[${hdr}] = ${T.val(2, 5)}, esperado ${T.val(9, 2)}`);
      T.setFooter(true); T.setColumn(0, { type: 'list', list: ['x'] }); T.setFilter(0, [T.val(3, 0)]);
      if (T.hidden().length !== 1) throw new Error('El filtro no ocultó la fila');
      const back = await T.readXlsx(await T.writeXlsx());
      const t2 = back.sheets[0].table;
      if (!t2 || t2.cols[0]?.type !== 'list') throw new Error('La tabla no volvió del .xlsx');
      const fx = back.sheets[0].cells['2,5']?.v;
      if (!/^=SUM\(\$C\$4:\$C\$9\)$/.test(fx)) throw new Error('Referencia estructurada exportada como ' + fx);
      return `XLSX ${bytes.length} bytes · fórmula ${f} conservada · tabla ${tn} con filtro, totales y ${fx} en Excel`;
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
  pdf: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    const d = await T.PDFDocument.create();
    for (let i = 0; i < 3; i++) { const p = d.addPage([595, 842]); p.drawText('Contrato de prueba ' + (i + 1), { x: 50, y: 760, size: 20 }); }
    await T.openBytes(await d.save());
    await new Promise((r) => setTimeout(r, 1200));
    const hits = await T.runSearch('contrato');
    if (hits !== 3) throw new Error('Búsqueda: ' + hits + ' coincidencias');
    T.addAnnot(0, { type: 'text', x: 60, y: 120, rot: 0, text: 'Aprobado ñ', size: 18, color: '#e11d48', font: 'helv', bold: true });
    T.addAnnot(1, { type: 'hl', color: '#fde047', rects: [{ x: 40, y: 60, w: 300, h: 30 }] });
    T.rotatePages(90);
    const out = await T.buildPdf();
    const back = await T.PDFDocument.load(out);
    if (back.getPageCount() !== 3) throw new Error('El PDF guardado no tiene 3 páginas');
    return `PDF ${out.length} bytes · búsqueda ${hits} · anotaciones y giro guardados`;
  }),
  board: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    const a = T.add(T.newNote(0, 0)); const b = T.add(T.newShape('diamond', 400, 0));
    T.add({ type: 'line', a: { id: a }, b: { id: b }, color: '#475569', width: 2, curve: true, arrowEnd: true, label: 'sí' });
    const svg = T.toSVG().svg;
    if (!svg.includes('<path') || svg.includes('NaN')) throw new Error('SVG no válido');
    await T.openData(T.serialize());
    if (T.items().length !== 3) throw new Error('No se recuperó la pizarra');
    const png = await T.renderPNG(1);
    return `pizarra ${T.items().length} elementos · SVG ${svg.length} car. · PNG ${Math.round(png.length / 1024)} KB`;
  }),
  finance: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    if (T.data().tx.length) throw new Error('AstroFinance no debería arrancar con movimientos');
    await T.importCSV({ name: 'banco.csv', data: 'Fecha;Concepto;Importe\n01/03/2026;Nómina;1.850,00\n02/03/2026;Alquiler;-650,00\n05/03/2026;Supermercado;-82,35\n' });
    const t = T.totals(T.data().tx);
    if (t.inc !== 1850 || t.exp !== 732.35) throw new Error('Totales incorrectos: ' + JSON.stringify(t));
    const csv = T.toCSV();
    return `CSV importado (${T.data().tx.length} movimientos) · neto ${t.net} € · exportación ${csv.length} car.`;
  }),
  draw: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    T.useTemplate(0); T.addShape('star'); T.addIcon('rocket'); T.addText('title');
    const n = T.doc().els.length;
    await T.openData(T.serialize());
    if (T.doc().els.length !== n) throw new Error('No se recuperó el diseño');
    const c = T.renderToCanvas(T.doc(), 0.5);
    return `diseño ${T.doc().w}×${T.doc().h} · ${n} elementos · render ${c.width}×${c.height}`;
  }),
  audio: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    const sr = 44100; const d = new Float32Array(sr * 3); for (let i = 0; i < d.length; i++) d[i] = Math.sin(i / sr * 2 * Math.PI * 440) * 0.4;
    T.setClip({ sr, ch: [d] }, 'Prueba'); T.sel(1, 2); T.OPS.cut();
    if (Math.abs(T.dur() - 2) > 0.01) throw new Error('Cortar falló: ' + T.dur());
    T.OPS.normalize();
    const wav = T.encodeWAV(T.clip()); const back = await T.decode(wav);
    const mp3 = await T.encodeMP3(T.clip(), 128);
    return `audio ${T.dur().toFixed(2)} s · WAV ${Math.round(wav.length / 1024)} KB (${back.ch[0].length} muestras) · MP3 ${Math.round(mp3.length / 1024)} KB`;
  }),
  tasks: async (win) => win.evaluate(() => {
    const T = globalThis.__astroTest;
    const p = T.parseQuick('Informe en 3 días !1');
    if (!p.due || p.priority !== 1 || !/Informe/.test(p.title)) throw new Error('Entrada rápida: ' + JSON.stringify(p));
    return `${T.data().tasks.length} tareas · «${p.title}» vence ${p.due}`;
  }),
  contacts: async (win) => win.evaluate(() => {
    const T = globalThis.__astroTest;
    const [c] = T.parseVCard('BEGIN:VCARD\r\nVERSION:3.0\r\nN:Pérez;Ana;;;\r\nFN:Ana Pérez\r\nTEL;TYPE=CELL:+34 600 000 000\r\nEMAIL:ana@example.com\r\nBDAY:1990-05-04\r\nEND:VCARD').contacts;
    const back = T.parseVCard(T.toVCard([c])).contacts[0];
    if (back.first !== 'Ana' || back.last !== 'Pérez' || back.phones[0].value !== '+34 600 000 000' || back.birthday !== '1990-05-04') throw new Error('vCard: ' + JSON.stringify(back));
    return 'vCard ida y vuelta correcta';
  }),
  vault: async (win) => win.evaluate(async () => {
    const V = globalThis.__astroTest.V;
    const { key, kdf } = await V.newKey('una clave maestra larga');
    const b = await V.seal({ items: [{ password: 'secreta' }] }, key, kdf);
    if (JSON.stringify(b).includes('secreta')) throw new Error('el archivo guarda texto en claro');
    const r = await V.open(b, 'una clave maestra larga');
    let bad = false; try { await V.open(b, 'otra'); } catch { bad = true; }
    if (r.data.items[0].password !== 'secreta' || !bad) throw new Error('cifrado AES-GCM');
    return 'AES-256-GCM + PBKDF2: abre con la clave correcta y rechaza otra';
  }),
  ai: async (win) => win.evaluate(async () => {
    const T = globalThis.__astroTest;
    await T.refresh();
    const S = T.S;
    if (S.catalog.length < 10 || !S.sys.ram) throw new Error('catálogo o equipo vacío');
    const rec = S.catalog.filter((m) => m.fit === 'great').map((m) => m.name);
    if (!rec.length) throw new Error('sin recomendaciones');
    return `${S.catalog.length} modelos · ${Math.round(S.sys.ram / 2 ** 30)} GB RAM · recomendados: ${rec.join(', ')}`;
  }),
  clip: async (win) => win.evaluate(() => 'canvas ' + document.querySelector('canvas').width + 'px'),
  installer: async (win) => { await win.waitForSelector('.hero'); return 'asistente cargado'; },
};

(async () => {
  let failed = 0;
  const only = process.argv.slice(2); // p. ej. «node scripts/selftest.cjs writer sheets»
  for (const [id, check] of Object.entries(CHECKS)) {
    if (only.length && !only.includes(id)) continue;
    const app = await electron.launch({ executablePath: require('electron'), args: [path.join(__dirname, '..', 'dist', id, 'main.js'), '--no-sandbox'], env: ENV });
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
  fs.rmSync(HOME, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
})();
