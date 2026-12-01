// Genera el texto de la página de Releases con la tabla de descargas por app.
import { APPS } from '../src/shared/brand.js';

const v = process.argv[2] || '1.0.0';
const base = `https://github.com/AstroSoftwareMoon/AstroOffice/releases/download/v${v}`;
const rows = Object.values(APPS).map((a) =>
  `| **${a.name}** — ${a.kind} | [Instalador .exe](${base}/${a.name}-Setup-${v}-win-x64.exe) · [.zip](${base}/${a.name}-${v}-win-x64.zip) | [Apple Silicon](${base}/${a.name}-${v}-mac-arm64.dmg) · [Intel](${base}/${a.name}-${v}-mac-x64.dmg) | [AppImage](${base}/${a.name}-${v}-linux-x86_64.AppImage) · [.zip](${base}/${a.name}-${v}-linux-x64.zip) |`);

console.log(`![AstroOffice](https://raw.githubusercontent.com/AstroSoftwareMoon/AstroOffice/v${v}/docs/images/banner.png)

## 🚀 Instalador completo (recomendado)

Descarga el instalador, elige qué apps quieres y él se encarga del resto:

| Windows | macOS | Linux |
| --- | --- | --- |
| [AstroOffice-Setup-${v}-win-x64.exe](${base}/AstroOffice-Setup-${v}-win-x64.exe) | [Apple Silicon](${base}/AstroOffice-Setup-${v}-mac-arm64.dmg) · [Intel](${base}/AstroOffice-Setup-${v}-mac-x64.dmg) | [AppImage](${base}/AstroOffice-Setup-${v}-linux-x86_64.AppImage) |

## 📦 Cada app por separado

| App | Windows | macOS | Linux |
| --- | --- | --- | --- |
${rows.join('\n')}

Todos los archivos tienen su suma SHA-256 en \`SHA256SUMS.txt\`; el instalador la comprueba automáticamente.

> **Nota:** los binarios aún no están firmados. En Windows, si SmartScreen avisa, pulsa *Más información → Ejecutar de todas formas*. En macOS, abre la app con clic derecho → *Abrir* la primera vez.`);
