// Empaqueta cada app (y el instalador) con electron-builder.
// Uso: node scripts/package.mjs [writer sheets ... installer] [--dir]
//   Windows: instalador NSIS propio + .zip (lo usa el instalador modular)
//   macOS:   .dmg + .zip      Linux: .AppImage + .zip
import { build, Platform, Arch } from 'electron-builder';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APPS } from '../src/shared/brand.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const dirOnly = args.includes('--dir');
const ids = args.filter((a) => !a.startsWith('--'));
const all = [...Object.keys(APPS), 'installer'];
const targets = ids.length ? ids : all;

const platform = process.platform === 'win32' ? Platform.WINDOWS : process.platform === 'darwin' ? Platform.MAC : Platform.LINUX;
const arches = process.platform === 'darwin' ? [Arch.x64, Arch.arm64] : [Arch.x64];

function appConfig(id) {
  const isInstaller = id === 'installer';
  const app = APPS[id];
  const productName = isInstaller ? 'AstroOffice Setup' : app.name;
  const artifactBase = isInstaller ? 'AstroOffice-Setup' : app.name;
  const exe = isInstaller ? 'AstroOfficeSetup' : app.name;
  const assoc = !isInstaller && app.ext && !['md', 'pdf', 'wav'].includes(app.ext)
    ? [{ ext: app.ext, name: `${app.name} document`, description: `Documento de ${app.name}`, role: 'Editor' }] : [];
  return {
    appId: isInstaller ? 'com.astrosoftwaremoon.astrooffice.setup' : `com.astrosoftwaremoon.${id}`,
    productName,
    executableName: exe,
    copyright: 'Copyright © 2026 AstroSoftwareMoon',
    directories: { output: `release/${id}`, buildResources: 'build' },
    files: [`dist/${id}/**/*`, 'package.json'],
    extraMetadata: { main: `dist/${id}/main.js`, name: isInstaller ? 'astrooffice-setup' : `astro-${id}`, productName, description: isInstaller ? 'Instalador modular de AstroOffice' : app.description },
    asar: true,
    electronLanguages: ['es', 'es-419', 'en-US'],
    icon: `build/icons/${id}.png`,
    artifactName: `${artifactBase}-\${version}-\${os}-\${arch}.\${ext}`,
    fileAssociations: assoc,
    publish: null,
    win: {
      target: isInstaller ? [{ target: 'portable', arch: ['x64'] }] : [{ target: 'nsis', arch: ['x64'] }, { target: 'zip', arch: ['x64'] }],
      artifactName: isInstaller ? 'AstroOffice-Setup-${version}-win-${arch}.${ext}' : `${artifactBase}-\${version}-win-\${arch}.\${ext}`,
    },
    portable: { artifactName: 'AstroOffice-Setup-${version}-win-${arch}.${ext}', requestExecutionLevel: 'user' },
    nsis: {
      oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, createStartMenuShortcut: true,
      shortcutName: productName, artifactName: `${artifactBase}-Setup-\${version}-win-\${arch}.\${ext}`, installerIcon: `build/icons/${id}.ico`, uninstallerIcon: `build/icons/${id}.ico`,
    },
    linux: {
      target: isInstaller ? ['AppImage'] : ['AppImage', 'zip'], category: 'Office', executableName: exe.toLowerCase(),
      synopsis: isInstaller ? 'Instalador de AstroOffice' : app.kind, maintainer: 'AstroSoftwareMoon',
      artifactName: `${artifactBase}-\${version}-linux-\${arch}.\${ext}`,
    },
    mac: {
      target: isInstaller ? ['dmg'] : ['dmg', 'zip'], category: 'public.app-category.productivity', identity: null,
      ...(id === 'audio' ? { extendInfo: { NSMicrophoneUsageDescription: 'AstroAudio usa el micrófono para grabar audio.' } } : {}),
      artifactName: `${artifactBase}-\${version}-mac-\${arch}.\${ext}`,
    },
  };
}

for (const id of targets) {
  console.log(`\n▶ Empaquetando ${id} (${platform.name})`);
  const config = appConfig(id);
  const tgt = dirOnly ? ['dir'] : (platform === Platform.WINDOWS ? config.win.target.map((t) => t.target) : platform === Platform.MAC ? config.mac.target : config.linux.target);
  await build({ projectDir: root, config, publish: 'never', targets: platform.createTarget(tgt, ...arches) });
}
