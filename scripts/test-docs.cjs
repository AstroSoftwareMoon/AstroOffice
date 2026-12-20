// Pruebas de las apps de documentos (AstroWriter, AstroSheets, AstroSlides):
// · al abrir no aparece ningún diálogo de recuperación; tras un cierre inesperado se ofrece
//   la copia en una barra discreta, y tras «No guardar» ya no (sigue en Archivo → Recientes);
// · cerrar con cambios pregunta Guardar / No guardar / Cancelar;
// · el icono de la app abre el menú Archivo y la ventana de Opciones funciona;
// · AstroSheets: varios libros en pestañas, cada uno con su deshacer, y al cerrar una
//   pestaña o la ventana con cambios se pregunta por cada libro.
// Uso (Linux sin pantalla): xvfb-run -a node scripts/test-docs.cjs [es|en]
const ROOT = require('node:path').join(__dirname, '..');
const { _electron: electron } = require('playwright');
const ExcelJS = require('exceljs');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const LANG = process.argv[2] || process.env.ASTRO_LANG || 'es';
let fails = 0;
const ok = (c, msg) => { console.log(c ? '✔' : '✘', msg); if (!c) fails++; };
const exited = (app) => new Promise((res) => { const pr = app.process(); if (pr.exitCode != null) return res(true); pr.once('exit', () => res(true)); setTimeout(() => res(false), 6000); });
let HOME;
const launch = async (APP) => {
  const app = await electron.launch({ executablePath: require('electron'), args: [path.join(ROOT, 'dist', APP, 'main.js'), '--no-sandbox'], env: { ...process.env, HOME, XDG_CONFIG_HOME: path.join(HOME, '.config'), ASTRO_LANG: LANG } });
  const win = await app.firstWindow();
  await win.setViewportSize({ width: 1440, height: 900 });
  const errors = []; win.on('pageerror', (e) => errors.push(e.message));
  await win.waitForTimeout(2300);
  return { app, win, errors };
};

async function lifecycle(APP) {
  console.log(`— ${APP}: arranque y cierre`);
  HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-docs-'));
  const KEY = APP + '-recovery';
  const SAMPLE = { writer: { html: '<h1>Informe recuperado</h1><p>Texto que no se guardó antes del corte de luz.</p>' }, slides: { pres: { theme: 'minimal', slides: [{ id: 's1', layout: 'title', els: [] }] } }, sheets: { wb: { sheets: [{ name: 'Hoja 1', cells: { '0,0': { v: 'Recuperado' } }, rows: 100, cols: 26, colW: {}, rowH: {}, charts: [], cf: [] }], active: 0 } } }[APP];
  // 1. Primer arranque: plantillas, sin ningún diálogo
  let { app, win, errors } = await launch(APP);
  ok(await win.locator('.backstage').count() === 1 && await win.locator('.modal').count() === 0, '1er arranque: pantalla de plantillas y ningún diálogo');
  // Simula una copia automática de un cierre inesperado
  await win.evaluate(async ([k, s]) => { await window.astro.store.set(k, { ...s, name: 'Informe de prueba', time: Date.now() - 60000 }); }, [KEY, SAMPLE]);
  await win.waitForTimeout(1500); await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});   // «se va la luz»: sale sin preguntar
  // 2. Tras el cierre inesperado: barra discreta, sin modal ni plantillas encima
  ({ app, win, errors } = await launch(APP));
  ok(await win.locator('.modal').count() === 0, '2º arranque: no aparece ningún diálogo modal');
  ok(await win.locator('.recovery-bar').count() === 1 && await win.locator('.backstage').count() === 0, '2º arranque: barra de recuperación (sin pantalla de plantillas encima)');
  await win.click('.recovery-bar .btn.primary');
  await win.waitForTimeout(400);
  ok(await win.evaluate(() => __astroTest.isDirty?.() ?? true), 'Recuperar: el documento vuelve marcado como «sin guardar»');
  if (APP === 'writer') ok((await win.locator('.doc-editor').innerText()).includes('Informe recuperado'), 'Recuperar: el texto está en el documento');
  // 3. Cerrar con cambios → Cancelar: la ventana sigue abierta
  await win.click('.win-ctrls .close');
  await win.waitForSelector('.modal');
  const btns = await win.locator('.modal-foot .btn').allInnerTexts();
  ok(btns.length === 3, 'Cerrar con cambios: diálogo propio con 3 botones: ' + btns.join(' / '));
  await win.click('.modal-foot .btn >> nth=0');
  await win.waitForTimeout(500);
  ok(!app.process().exitCode && await win.evaluate(() => !document.querySelector('.modal')), 'Cancelar: la app sigue abierta con los cambios');
  // 4. Cerrar → No guardar: se cierra y la copia queda marcada como descartada
  await win.click('.win-ctrls .close');
  await win.waitForSelector('.modal');
  await win.click('.modal-foot .btn >> nth=1');
  ok(await exited(app), 'No guardar: la app se cierra');
  // 5. Siguiente arranque: nada de diálogos ni barra; la copia sigue en Recientes
  ({ app, win, errors } = await launch(APP));
  ok(await win.locator('.modal').count() === 0 && await win.locator('.recovery-bar').count() === 0, '3er arranque tras «No guardar»: ni diálogo ni barra');
  await win.click('.bs-item[data-id="recent"]');
  await win.waitForTimeout(300);
  ok(await win.locator('.recovery-item').count() === 1, 'Archivo → Recientes ofrece la copia por si acaso');
  // 6. Icono de la app = botón Archivo; Opciones
  await win.keyboard.press('Escape');
  await win.click('.app-badge.as-btn');
  ok(await win.locator('.backstage').count() === 1, 'El icono de la app abre el menú Archivo');
  await win.click('.bs-item[data-id="options"]');
  await win.waitForSelector('.settings-modal');
  await win.click('.settings-modal .set-row:has-text("' + (LANG === 'en' ? 'When the app opens' : 'Al abrir la app') + '") .set-seg button >> nth=1');
  await win.click('.settings-modal .set-row:has-text("' + (LANG === 'en' ? 'Ribbon' : 'Cinta de opciones') + '") .set-seg button >> nth=1');
    await win.click('.settings-modal .modal-foot .btn');
  ok(await win.evaluate(() => document.querySelector('.ribbon').classList.contains('collapsed')), 'Opciones: la cinta se contrae al momento');
  // 7. Cerrar sin cambios: sin preguntas
  await win.click('.win-ctrls .close');
  ok(await exited(app), 'Cerrar sin cambios: se cierra sin preguntar');
  // 8. Con «Documento en blanco» y cinta contraída guardadas
  ({ app, win, errors } = await launch(APP));
  ok(await win.locator('.backstage').count() === 0 && await win.locator('.modal').count() === 0, 'Opción «Documento en blanco»: abre directamente el documento');
  ok(await win.evaluate(() => document.querySelector('.ribbon').classList.contains('collapsed')), 'La cinta contraída se recuerda');
    ok(!errors.length, 'sin errores de página ' + errors.join(' | '));
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  fs.rmSync(HOME, { recursive: true, force: true });
}

async function sheetTabs() {
  console.log('— sheets: pestañas');
  HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-docs-'));
  const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'astro-docs-out-'));
  // Un .xlsx real hecho con ExcelJS (como si viniera de Excel)
  const x = new ExcelJS.Workbook(); const ws = x.addWorksheet('Ventas');
  ws.addRow(['Producto', 'Importe']); ws.addRow(['Clavos', 12.5]); ws.addRow(['Tornillos', 30]); ws.getCell('B4').value = { formula: 'SUM(B2:B3)' };
  const xlsx = Array.from(new Uint8Array(await x.xlsx.writeBuffer()));
  let { app, win, errors } = await launch('sheets');
  await win.keyboard.press('Escape');
  const T = (fn, arg) => win.evaluate(fn, arg);
  // 1. Un solo libro: no hay pestañas (la barra de título se ve como siempre)
  ok(await win.locator('.titlebar.has-tabs').count() === 0, 'Con un libro no se ven pestañas');
  // 2. Libro vacío + abrir archivo → lo sustituye (no crea pestaña inútil)
  await T(async (b) => __astroTest.openFile({ name: 'Ventas.xlsx', path: '/datos/Ventas.xlsx', data: new Uint8Array(b) }), xlsx);
  await win.waitForTimeout(300);
  ok((await T(() => __astroTest.docs().length)) === 1, 'Abrir con el libro vacío: lo sustituye, sin pestaña de más');
  ok((await T(() => __astroTest.val(3, 1))) === (LANG === 'en' ? '42.5' : '42,5'), 'La fórmula del .xlsx se calcula (=SUM(B2:B3))');
  // 3. Editar y abrir otro archivo → pestaña nueva
  await win.click('td[data-r="5"][data-c="0"]'); await win.keyboard.type('nota'); await win.keyboard.press('Enter');
  await T(() => __astroTest.openFile({ name: 'Notas.csv', path: '/datos/Notas.csv', data: new TextEncoder().encode('a,b\n1,2\n3,4') }));
  await win.waitForTimeout(300);
  ok((await T(() => __astroTest.docs().length)) === 2 && await win.locator('.titlebar.has-tabs .doc-tab').count() === 2, 'Abrir con cambios: el archivo se abre en una pestaña nueva');
  ok(await win.locator('.doc-tab:has-text("Ventas") .dt-dot').count() === 1, 'La pestaña con cambios sin guardar lleva el punto naranja');
  // 4. Abrir el mismo archivo otra vez → va a su pestaña
  await T(async (b) => __astroTest.openFile({ name: 'Ventas.xlsx', path: '/datos/Ventas.xlsx', data: new Uint8Array(b) }), xlsx);
  ok((await T(() => __astroTest.docs().length)) === 2 && (await T(() => __astroTest.meta().name)) === 'Ventas', 'Abrir un archivo ya abierto cambia a su pestaña en vez de duplicarlo');
  // 5. Cada pestaña conserva sus datos y su deshacer
  await win.click('.doc-tab:has-text("Notas")');
  ok((await T(() => __astroTest.val(1, 0))) === '1', 'Cambiar de pestaña muestra su libro');
  await win.keyboard.press('Control+z');
  await win.click('.doc-tab:has-text("Ventas")');
  ok((await T(() => __astroTest.val(5, 0))) === 'nota', 'Ctrl+Z en otra pestaña no deshace los cambios de esta');
  await win.keyboard.press('Control+z');
  ok((await T(() => __astroTest.val(5, 0))) === '', 'Ctrl+Z en su pestaña sí los deshace');
  await win.keyboard.press('Control+y');
  // 6. Ctrl+Tab cambia de pestaña
  await win.keyboard.press('Control+Tab');
  ok((await T(() => __astroTest.meta().name)) === 'Notas', 'Ctrl+Tab pasa a la pestaña siguiente');
  // 7. Plantilla nueva desde Archivo → otra pestaña; la pestaña «+» también
  await T(() => __astroTest.newFromTemplate('invoice'));
  await win.click('.doc-tab-add');
  ok((await T(() => __astroTest.docs().length)) === 4, 'Plantilla nueva y botón «+» abren pestañas nuevas');
  await win.click('.doc-tab-add');
  ok((await T(() => __astroTest.docs().length)) === 4, 'El «+» no crea otra pestaña si ya estás en un libro vacío');
  // 8. Cerrar una pestaña sin cambios: sin preguntas
  await win.click('.doc-tab.active .dt-close');
  ok((await T(() => __astroTest.docs().length)) === 3 && await win.locator('.modal').count() === 0, 'Cerrar una pestaña sin cambios: se cierra sin preguntar');
  // 9. Cerrar pestaña con cambios → Cancelar / No guardar
  await win.click('.doc-tab:has-text("Ventas") .dt-close');
  await win.waitForSelector('.modal');
  ok((await win.locator('.modal-foot .btn').count()) === 3, 'Cerrar pestaña con cambios: pregunta Guardar / No guardar / Cancelar');
  await win.click('.modal-foot .btn >> nth=0');
  ok((await T(() => __astroTest.docs().length)) === 3, 'Cancelar: la pestaña sigue abierta');
  // 10. Guardar desde el diálogo (el cuadro nativo se sustituye por una ruta fija)
  const target = path.join(OUT, 'Ventas.xlsx');
  await app.evaluate(({ dialog }, fp) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: fp }); }, target);
  await win.click('.doc-tab:has-text("Ventas") .dt-close');
  await win.waitForSelector('.modal');
  await win.click('.modal-foot .btn >> nth=2');
  await win.waitForTimeout(800);
  let savedOk = false;
  if (fs.existsSync(target)) { const y = new ExcelJS.Workbook(); await y.xlsx.readFile(target); const w = y.getWorksheet('Ventas'); savedOk = w.getCell('A6').value === 'nota' && w.getCell('B4').value?.formula === 'SUM(B2:B3)'; }
  ok(savedOk && (await T(() => __astroTest.docs().length)) === 2, 'Guardar: se guarda el .xlsx (con el cambio y la fórmula) y se cierra la pestaña');
  // 11. Cerrar la ventana con dos libros sin guardar: pregunta por cada uno
  await T(() => __astroTest.type(0, 0, 'cambio 1'));
  await win.click('.doc-tab >> nth=1');
  await T(() => __astroTest.type(0, 0, 'cambio 2'));
  await win.click('.win-ctrls .close');
  await win.waitForSelector('.modal');
  const first = await win.locator('.modal-body').innerText();
  await win.click('.modal-foot .btn >> nth=1');
  await win.waitForSelector('.modal');
  const second = await win.locator('.modal-body').innerText();
  ok(first !== second, 'Cerrar la ventana: pregunta por cada libro con cambios («' + first.slice(0, 60) + '» y luego otro)');
  await win.click('.modal-foot .btn >> nth=0');
  await win.waitForTimeout(400);
  ok(app.process().exitCode == null && (await T(() => __astroTest.docs().length)) === 2, 'Cancelar en cualquiera: la ventana no se cierra y no se pierde nada');
    ok(!errors.length, 'sin errores de página ' + errors.join(' | '));
  await win.click('.win-ctrls .close');
  await win.waitForSelector('.modal'); await win.click('.modal-foot .btn >> nth=1');
  await win.waitForSelector('.modal'); await win.click('.modal-foot .btn >> nth=1');
  ok(await exited(app), '«No guardar» en todos: la app se cierra');
  // 12. Siguiente arranque: nada de diálogos
  ({ app, win, errors } = await launch('sheets'));
  ok(await win.locator('.modal').count() === 0 && await win.locator('.recovery-bar').count() === 0, 'Al volver a abrir: ni diálogo ni barra de recuperación');
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.rmSync(HOME, { recursive: true, force: true });
}

(async () => {
  for (const app of ['writer', 'sheets', 'slides']) await lifecycle(app);
  await sheetTabs();
  console.log(fails ? `✘ ${fails} fallos` : '✔ todo bien');
  process.exit(fails ? 1 : 0);
})();
