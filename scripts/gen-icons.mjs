// Genera los iconos PNG (1024px) de cada app y de la suite a partir de src/shared/brand.js.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS, appIconSVG, suiteIconSVG } from '../src/shared/brand.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'build', 'icons');
await fs.mkdir(out, { recursive: true });

const icons = { ...Object.fromEntries(Object.keys(APPS).map((id) => [id, appIconSVG(id)])), suite: suiteIconSVG(), installer: suiteIconSVG() };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
for (const [id, svg] of Object.entries(icons)) {
  await fs.writeFile(path.join(out, `${id}.svg`), svg);
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('width="512" height="512"', 'width="1024" height="1024"')}</body></html>`);
  await page.locator('svg').screenshot({ path: path.join(out, `${id}.png`), omitBackground: true });
  console.log('icono', id);
}
await browser.close();
