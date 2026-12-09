// Identidad visual de AstroOffice: colores e iconos (SVG) de cada aplicación.
// Este archivo es la única fuente de verdad de los logos: lo usan las apps,
// el instalador y el script que genera los PNG/ICO de empaquetado.

export const SUITE = {
  name: 'AstroOffice',
  tagline: 'Tu universo de productividad',
  repo: 'AstroSoftwareMoon/AstroOffice',
};

export const APPS = {
  writer: {
    id: 'writer',
    name: 'AstroWriter',
    short: 'Writer',
    kind: 'Procesador de textos',
    description: 'Documentos con estilo: páginas reales, plantillas, tablas, imágenes, esquema y exportación a DOCX, PDF y Markdown.',
    colors: ['#4F7BFF', '#7C4DFF'],
    ext: 'awd',
  },
  sheets: {
    id: 'sheets',
    name: 'AstroSheets',
    short: 'Sheets',
    kind: 'Hojas de cálculo',
    description: 'Más de 80 funciones (en español e inglés), gráficos, varias hojas, relleno inteligente e importación/exportación XLSX y CSV.',
    colors: ['#10B981', '#0EA5A4'],
    ext: 'asx',
  },
  slides: {
    id: 'slides',
    name: 'AstroSlides',
    short: 'Slides',
    kind: 'Presentaciones',
    description: 'Diapositivas con temas, formas, imágenes, transiciones, modo presentador y exportación a PowerPoint (PPTX) y PDF.',
    colors: ['#FF7A45', '#FF3D71'],
    ext: 'asl',
  },
  notes: {
    id: 'notes',
    name: 'AstroNotes',
    short: 'Notes',
    kind: 'Notas y Markdown',
    description: 'Cuadernos, etiquetas, búsqueda instantánea, tareas y vista previa Markdown en vivo. Tus ideas, siempre a mano.',
    colors: ['#B15CFF', '#FF5CC8'],
    ext: 'md',
  },
  mail: {
    id: 'mail',
    name: 'AstroMail',
    short: 'Mail',
    kind: 'Correo electrónico',
    description: 'Tu correo de Gmail, Yahoo, iCloud y otros (IMAP/SMTP) en una bandeja moderna: carpetas, búsqueda, adjuntos, firmas y bloqueo de rastreadores.',
    colors: ['#2DD4BF', '#3B82F6'],
    ext: 'eml',
  },
  contacts: {
    id: 'contacts',
    name: 'AstroContacts',
    short: 'Contacts',
    kind: 'Contactos',
    description: 'Tu libreta de contactos: teléfonos, correos, direcciones, cumpleaños, grupos y favoritos, con importación y exportación vCard (.vcf) y CSV.',
    colors: ['#FDBA74', '#C2410C'],
    ext: 'vcf',
  },
  agenda: {
    id: 'agenda',
    name: 'AstroAgenda',
    short: 'Agenda',
    kind: 'Agenda y calendario',
    description: 'Calendario con vistas de mes, semana, día y lista, eventos repetidos, recordatorios, calendarios de colores e importación/exportación .ics.',
    colors: ['#FB7185', '#E11D48'],
    ext: 'ics',
  },
  tasks: {
    id: 'tasks',
    name: 'AstroTasks',
    short: 'Tasks',
    kind: 'Tareas y proyectos',
    description: 'Organiza tu día: proyectos, subtareas, fechas, prioridades, etiquetas, tareas que se repiten, recordatorios y vista de tablero.',
    colors: ['#38BDF8', '#1D4ED8'],
    ext: 'atask',
  },
  vault: {
    id: 'vault',
    name: 'AstroVault',
    short: 'Vault',
    kind: 'Gestor de contraseñas',
    description: 'Guarda contraseñas, tarjetas, redes Wi-Fi y notas privadas cifradas con AES-256 en tu equipo: generador, códigos 2FA, avisos de contraseñas débiles o repetidas y bloqueo automático.',
    colors: ['#34D399', '#047857'],
    ext: 'avault',
  },
  ai: {
    id: 'ai',
    name: 'AstroAI',
    short: 'AI',
    kind: 'Asistente de IA',
    description: 'Chat con inteligencia artificial privado: descarga modelos que funcionan sin internet en tu propio equipo (te recomienda los adecuados para tu PC) o conecta tu clave de OpenAI, Anthropic, Google y otros.',
    colors: ['#C084FC', '#6D28D9'],
    ext: null,
  },
  pdf: {
    id: 'pdf',
    name: 'AstroPDF',
    short: 'PDF',
    kind: 'Lector y editor de PDF',
    description: 'Lee, busca y anota PDF (resaltar, texto, dibujo, firma) y organiza páginas: unir, dividir, girar, ordenar y borrar.',
    colors: ['#F87171', '#B91C1C'],
    ext: 'pdf',
  },
  board: {
    id: 'board',
    name: 'AstroBoard',
    short: 'Board',
    kind: 'Pizarra y diagramas',
    description: 'Pizarra infinita para ideas y diagramas: notas adhesivas, formas, conectores, dibujo libre, textos e imágenes. Exporta a PNG y SVG.',
    colors: ['#FDE047', '#F97316'],
    ext: 'aboard',
  },
  clip: {
    id: 'clip',
    name: 'AstroClip',
    short: 'Clip',
    kind: 'Editor de video',
    description: 'Línea de tiempo multipista, recortes, textos animados, filtros, transiciones y música. Exporta a MP4/WebM sin salir de tu equipo.',
    colors: ['#22D3EE', '#6366F1'],
    ext: 'acp',
  },
  photo: {
    id: 'photo',
    name: 'AstroPhoto',
    short: 'Photo',
    kind: 'Editor de fotos y dibujo',
    description: 'Tu «Photoshop»: capas con modos de fusión, selecciones, pinceles con presión, degradados, texto, ajustes y filtros. Exporta a PNG, JPG o WebP.',
    colors: ['#FBBF24', '#F43F5E'],
    ext: 'aph',
  },
  finance: {
    id: 'finance',
    name: 'AstroFinance',
    short: 'Finance',
    kind: 'Finanzas personales',
    description: 'Controla ingresos y gastos con categorías, cuentas, presupuestos mensuales, movimientos periódicos, gráficos e importación/exportación CSV.',
    colors: ['#34D399', '#047857'],
    ext: 'afin',
  },
  draw: {
    id: 'draw',
    name: 'AstroDraw',
    short: 'Draw',
    kind: 'Diseño gráfico',
    description: 'Diseña posts, historias, miniaturas, carteles y tarjetas con plantillas, textos con estilo, formas, iconos y fotos. Exporta a PNG, JPG y PDF.',
    colors: ['#C084FC', '#DB2777'],
    ext: 'adraw',
  },
  audio: {
    id: 'audio',
    name: 'AstroAudio',
    short: 'Audio',
    kind: 'Grabador y editor de audio',
    description: 'Graba del micrófono y edita audio: cortar, unir, fundidos, normalizar, quitar silencios, efectos y exportación a WAV y MP3.',
    colors: ['#F472B6', '#6D28D9'],
    ext: 'wav',
  },
};

const sparkles = (fill = '#fff') => `
  <g fill="${fill}">
    <path d="M410 92l6 16 16 6-16 6-6 16-6-16-16-6 16-6z" opacity=".9"/>
    <circle cx="380" cy="150" r="5" opacity=".55"/>
    <circle cx="112" cy="420" r="4" opacity=".4"/>
  </g>`;

function frame(id, [c1, c2], glyph) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="glow-${id}" cx=".28" cy=".2" r=".9">
      <stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
    <filter id="sh-${id}" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#0b0b2a" flood-opacity=".35"/>
    </filter>
  </defs>
  <rect x="24" y="24" width="464" height="464" rx="112" fill="url(#bg-${id})"/>
  <rect x="24" y="24" width="464" height="464" rx="112" fill="url(#glow-${id})"/>
  <rect x="25.5" y="25.5" width="461" height="461" rx="110.5" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="3"/>
  ${sparkles()}
  <g filter="url(#sh-${id})">${glyph}</g>
</svg>`;
}

const GLYPHS = {
  writer: (c) => `
    <path d="M150 112h150l70 70v206a24 24 0 0 1-24 24H150a24 24 0 0 1-24-24V136a24 24 0 0 1 24-24z" fill="#fff"/>
    <path d="M300 112v50a20 20 0 0 0 20 20h50z" fill="${c[1]}" opacity=".35"/>
    <rect x="164" y="214" width="160" height="18" rx="9" fill="${c[0]}"/>
    <rect x="164" y="254" width="182" height="14" rx="7" fill="${c[1]}" opacity=".45"/>
    <rect x="164" y="286" width="150" height="14" rx="7" fill="${c[1]}" opacity=".45"/>
    <rect x="164" y="318" width="170" height="14" rx="7" fill="${c[1]}" opacity=".45"/>
    <rect x="164" y="350" width="104" height="14" rx="7" fill="${c[1]}" opacity=".45"/>`,
  sheets: (c) => `
    <rect x="112" y="112" width="288" height="288" rx="36" fill="#fff"/>
    <path d="M112 184h288M112 256h288M112 328h288M208 112v288M304 112v288" stroke="${c[1]}" stroke-opacity=".28" stroke-width="8"/>
    <rect x="112" y="112" width="288" height="72" rx="36" fill="${c[0]}" opacity=".18"/>
    <rect x="228" y="270" width="36" height="104" rx="10" fill="${c[0]}"/>
    <rect x="280" y="226" width="36" height="148" rx="10" fill="${c[1]}"/>
    <rect x="332" y="300" width="36" height="74" rx="10" fill="${c[0]}" opacity=".6"/>
    <rect x="140" y="300" width="56" height="16" rx="8" fill="${c[1]}" opacity=".5"/>
    <rect x="140" y="340" width="40" height="16" rx="8" fill="${c[1]}" opacity=".5"/>`,
  slides: (c) => `
    <rect x="96" y="118" width="320" height="216" rx="28" fill="#fff"/>
    <rect x="240" y="334" width="32" height="56" fill="#fff"/>
    <rect x="176" y="380" width="160" height="22" rx="11" fill="#fff"/>
    <path d="M226 178v100l84-50z" fill="${c[1]}"/>
    <circle cx="372" cy="160" r="16" fill="${c[0]}" opacity=".6"/>
    <rect x="132" y="292" width="88" height="12" rx="6" fill="${c[0]}" opacity=".45"/>`,
  notes: (c) => `
    <rect x="132" y="96" width="256" height="320" rx="32" fill="#fff"/>
    <rect x="132" y="96" width="56" height="320" rx="28" fill="${c[0]}" opacity=".22"/>
    <g fill="${c[0]}"><circle cx="160" cy="150" r="10"/><circle cx="160" cy="216" r="10"/><circle cx="160" cy="282" r="10"/><circle cx="160" cy="348" r="10"/></g>
    <path d="M218 172l18 18 34-36" stroke="${c[1]}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="286" y="166" width="70" height="14" rx="7" fill="${c[1]}" opacity=".5"/>
    <path d="M218 252l18 18 34-36" stroke="${c[1]}" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="286" y="246" width="56" height="14" rx="7" fill="${c[1]}" opacity=".5"/>
    <rect x="218" y="320" width="138" height="14" rx="7" fill="${c[1]}" opacity=".3"/>
    <path d="M330 96h40v86l-20-16-20 16z" fill="${c[1]}"/>`,
  mail: (c) => `
    <rect x="92" y="138" width="328" height="236" rx="34" fill="#fff"/>
    <path d="M112 166l144 104 144-104" stroke="${c[1]}" stroke-width="22" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M112 350l100-82M400 350l-100-82" stroke="${c[0]}" stroke-width="14" stroke-linecap="round" opacity=".45"/>
    <circle cx="392" cy="150" r="40" fill="#ff4d6d"/>
    <text x="392" y="166" font-family="Arial, sans-serif" font-size="46" font-weight="700" fill="#fff" text-anchor="middle">3</text>`,
  agenda: (c) => `
    <rect x="104" y="124" width="304" height="282" rx="40" fill="#fff"/>
    <path d="M104 164a40 40 0 0 1 40-40h224a40 40 0 0 1 40 40v40H104z" fill="${c[1]}"/>
    <rect x="168" y="96" width="24" height="64" rx="12" fill="#fff"/><rect x="320" y="96" width="24" height="64" rx="12" fill="#fff"/>
    <text x="256" y="350" font-family="Arial, sans-serif" font-size="128" font-weight="800" fill="${c[1]}" text-anchor="middle">31</text>
    <circle cx="372" cy="372" r="46" fill="${c[0]}" stroke="#fff" stroke-width="10"/>
    <path d="M372 348v26l16 12" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  pdf: (c) => `
    <path d="M150 104h150l74 74v226a26 26 0 0 1-26 26H150a26 26 0 0 1-26-26V130a26 26 0 0 1 26-26z" fill="#fff"/>
    <path d="M300 104v52a22 22 0 0 0 22 22h52z" fill="${c[1]}" opacity=".3"/>
    <rect x="96" y="250" width="226" height="96" rx="20" fill="${c[1]}"/>
    <text x="209" y="318" font-family="Arial, sans-serif" font-size="64" font-weight="800" fill="#fff" text-anchor="middle">PDF</text>
    <rect x="160" y="190" width="120" height="14" rx="7" fill="${c[0]}" opacity=".5"/>
    <rect x="160" y="370" width="150" height="14" rx="7" fill="${c[0]}" opacity=".5"/>`,
  board: (c) => `
    <rect x="96" y="120" width="320" height="250" rx="30" fill="#fff"/>
    <rect x="132" y="156" width="96" height="88" rx="10" fill="#FDE047" transform="rotate(-6 180 200)"/>
    <rect x="276" y="160" width="100" height="84" rx="10" fill="#93C5FD" transform="rotate(5 326 202)"/>
    <circle cx="196" cy="316" r="30" fill="none" stroke="${c[1]}" stroke-width="10"/>
    <path d="M226 304c40-10 70-24 96-52" stroke="#1d2030" stroke-width="9" fill="none" stroke-linecap="round"/>
    <path d="M304 246l20 4-6 20" stroke="#1d2030" stroke-width="9" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="236" y="384" width="40" height="40" rx="8" fill="#fff"/><rect x="246" y="370" width="20" height="24" fill="#fff"/>`,
  clip: (c) => `
    <rect x="96" y="132" width="320" height="236" rx="34" fill="#fff"/>
    <g fill="${c[1]}" opacity=".35"><rect x="116" y="150" width="26" height="20" rx="5"/><rect x="116" y="330" width="26" height="20" rx="5"/><rect x="370" y="150" width="26" height="20" rx="5"/><rect x="370" y="330" width="26" height="20" rx="5"/></g>
    <path d="M226 196v108l92-54z" fill="${c[1]}"/>
    <rect x="150" y="386" width="212" height="22" rx="11" fill="#fff" opacity=".9"/>
    <rect x="150" y="386" width="120" height="22" rx="11" fill="${c[0]}"/>
    <circle cx="270" cy="397" r="16" fill="#fff" stroke="${c[0]}" stroke-width="6"/>`,
  photo: (c) => `
    <path d="M256 104c-90 0-160 64-160 146 0 70 52 118 112 118 30 0 34-22 34-38 0-22 18-36 40-36h34c54 0 94-34 94-88 0-60-68-102-154-102z" fill="#fff"/>
    <circle cx="176" cy="224" r="20" fill="${c[0]}"/><circle cx="232" cy="168" r="20" fill="${c[1]}"/>
    <circle cx="306" cy="170" r="20" fill="#8b5cf6"/><circle cx="356" cy="222" r="20" fill="#22d3ee"/>
    <path d="M330 300l70 96" stroke="#fff" stroke-width="26" stroke-linecap="round"/>
    <path d="M318 284l24 34" stroke="${c[1]}" stroke-width="30" stroke-linecap="round"/>`,
  finance: (c) => `
    <rect x="96" y="150" width="320" height="220" rx="34" fill="#fff"/>
    <path d="M96 196h320v40H96z" fill="${c[1]}" opacity=".85"/>
    <rect x="300" y="258" width="116" height="64" rx="18" fill="${c[0]}" opacity=".35"/>
    <circle cx="334" cy="290" r="14" fill="${c[1]}"/>
    <path d="M136 334l44-40 34 26 52-54" stroke="${c[1]}" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="372" cy="138" r="40" fill="#FDE047"/><text x="372" y="154" font-family="Arial, sans-serif" font-size="46" font-weight="800" fill="#a16207" text-anchor="middle">€</text>`,
  tasks: (c) => `
    <rect x="104" y="96" width="304" height="320" rx="36" fill="#fff"/>
    ${[0, 1, 2].map((i) => `<circle cx="168" cy="${176 + i * 82}" r="26" fill="${i < 2 ? c[1] : 'none'}" stroke="${c[1]}" stroke-width="${i < 2 ? 0 : 10}"/>
    ${i < 2 ? `<path d="M156 ${176 + i * 82}l9 10 18-20" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    <rect x="214" y="${164 + i * 82}" width="${[150, 120, 160][i]}" height="24" rx="12" fill="${i < 2 ? c[0] : c[1]}" opacity="${i < 2 ? '.45' : '.85'}"/>`).join('')}`,
  vault: (c) => `
    <rect x="112" y="132" width="288" height="260" rx="40" fill="#fff"/>
    <path d="M182 132v-28a74 74 0 0 1 148 0v28" stroke="#fff" stroke-width="30" fill="none"/>
    <circle cx="256" cy="244" r="34" fill="${c[1]}"/>
    <rect x="242" y="256" width="28" height="70" rx="12" fill="${c[1]}"/>
    <circle cx="170" cy="350" r="10" fill="${c[0]}"/><circle cx="206" cy="350" r="10" fill="${c[0]}"/><circle cx="306" cy="350" r="10" fill="${c[0]}"/><circle cx="342" cy="350" r="10" fill="${c[0]}"/>`,
  ai: (c) => `
    <path d="M110 150a50 50 0 0 1 50-50h192a50 50 0 0 1 50 50v136a50 50 0 0 1-50 50H232l-74 62v-62h2a50 50 0 0 1-50-50z" fill="#fff"/>
    <path d="M256 150l18 46 46 18-46 18-18 46-18-46-46-18 46-18z" fill="${c[1]}"/>
    <path d="M338 128l7 18 18 7-18 7-7 18-7-18-18-7 18-7z" fill="${c[0]}"/>
    <circle cx="178" cy="282" r="12" fill="${c[0]}"/>`,
  contacts: (c) => `
    <rect x="112" y="92" width="288" height="328" rx="36" fill="#fff"/>
    <rect x="88" y="150" width="34" height="46" rx="12" fill="${c[1]}"/><rect x="88" y="232" width="34" height="46" rx="12" fill="${c[1]}"/><rect x="88" y="314" width="34" height="46" rx="12" fill="${c[1]}"/>
    <circle cx="256" cy="206" r="58" fill="${c[0]}"/>
    <path d="M168 352c8-52 46-82 88-82s80 30 88 82z" fill="${c[1]}"/>
    <rect x="300" y="124" width="66" height="20" rx="10" fill="${c[0]}" opacity=".6"/>`,
  draw: (c) => `
    <rect x="104" y="112" width="304" height="288" rx="30" fill="#fff"/>
    <circle cx="190" cy="196" r="44" fill="${c[0]}"/>
    <path d="M150 360l70-100 56 72 36-44 64 72z" fill="${c[1]}" opacity=".85"/>
    <rect x="262" y="160" width="104" height="22" rx="11" fill="${c[1]}" opacity=".35"/>
    <rect x="262" y="198" width="70" height="22" rx="11" fill="${c[0]}" opacity=".5"/>
    <path d="M392 330l46-46c10-10 26 6 16 16l-46 46z" fill="#FDE047" stroke="#fff" stroke-width="8"/>`,
  audio: (c) => `
    <rect x="96" y="120" width="320" height="272" rx="40" fill="#fff"/>
    ${[46, 92, 140, 70, 178, 120, 60, 150, 96, 40].map((hh, i) => `<rect x="${134 + i * 26}" y="${256 - hh / 2}" width="14" height="${hh}" rx="7" fill="${i % 2 ? c[1] : c[0]}"/>`).join('')}
    <circle cx="380" cy="380" r="46" fill="${c[1]}" stroke="#fff" stroke-width="10"/>
    <rect x="368" y="352" width="24" height="40" rx="12" fill="#fff"/><path d="M362 382a18 18 0 0 0 36 0M380 400v10" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round"/>`,
};

export function appIconSVG(id) {
  const app = APPS[id];
  return frame(id, app.colors, GLYPHS[id](app.colors));
}

// Logo de la suite: una «A» con órbita, satélite y estrella sobre un degradado violeta-rosa.
export function suiteIconSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="suite-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5B5BF7"/><stop offset=".5" stop-color="#8B3CF6"/><stop offset="1" stop-color="#E9488F"/></linearGradient>
    <radialGradient id="suite-hi" cx=".25" cy=".15" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="suite-lo" cx=".9" cy="1" r=".7"><stop offset="0" stop-color="#FFB86B" stop-opacity=".45"/><stop offset="1" stop-color="#FFB86B" stop-opacity="0"/></radialGradient>
    <filter id="suite-sh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#2a0b5e" flood-opacity=".45"/></filter>
  </defs>
  <rect x="24" y="24" width="464" height="464" rx="116" fill="url(#suite-bg)"/>
  <rect x="24" y="24" width="464" height="464" rx="116" fill="url(#suite-lo)"/>
  <rect x="24" y="24" width="464" height="464" rx="116" fill="url(#suite-hi)"/>
  <rect x="25.5" y="25.5" width="461" height="461" rx="114.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>
  <g filter="url(#suite-sh)">
    <path d="M150 318 A124 42 -16 0 1 380 236" stroke="#fff" stroke-opacity=".55" stroke-width="16" fill="none" stroke-linecap="round"/>
    <path d="M178 378 L256 146 L334 378" stroke="#fff" stroke-width="54" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M380 236 A124 42 -16 0 1 150 318" stroke="#fff" stroke-width="16" fill="none" stroke-linecap="round"/>
    <circle cx="386" cy="232" r="13" fill="#FFD27A"/>
    <path d="M364 112l8 22 22 8-22 8-8 22-8-22-22-8 22-8z" fill="#fff"/>
    <circle cx="130" cy="150" r="5" fill="#fff" opacity=".7"/><circle cx="408" cy="398" r="4" fill="#fff" opacity=".55"/>
  </g>
</svg>`;
}

export function iconDataURL(svg) {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
