// Prueba de humo: abre una app empaquetada con Electron, recoge errores y hace captura.
// Uso: xvfb-run node scripts/smoke.cjs <app> <salida.png> [modo]
const { _electron: electron } = require('playwright');
const path = require('node:path');
(async () => {
  const [id, out, mode] = process.argv.slice(2);
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [path.join(__dirname, '..', 'dist', id, 'main.js'), '--no-sandbox', ...(process.env.EXTRA_ARGS ? process.env.EXTRA_ARGS.split(' ') : [])],
    env: { ...process.env, ASTRO_SMOKE: '1' },
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  win.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + e.stack));
  await win.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await win.waitForTimeout(2500);
  if (mode) await require(path.resolve(mode))(win);
  await win.screenshot({ path: out });
  console.log(errors.length ? errors.join('\n') : 'sin errores');
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => {});
})().catch((e) => { console.error(e); process.exit(1); });
