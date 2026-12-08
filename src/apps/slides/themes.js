import { translateDeep } from '../../shared/i18n.js';
// Temas y diseños de AstroSlides.
export const W = 1280;
export const H = 720;

export const THEMES = {
  aurora: { name: 'Aurora', bg: { angle: 135, stops: ['#1b1446', '#2e1a66', '#0e5f78'] }, glows: [{ x: 0.88, y: 0.12, r: 0.55, color: 'rgba(236,72,153,0.38)' }, { x: 0.05, y: 0.95, r: 0.5, color: 'rgba(34,211,238,0.25)' }], title: '#ffffff', text: '#e4e1ff', accent: ['#a78bfa', '#22d3ee', '#f472b6', '#fbbf24'], head: "'Montserrat Variable', sans-serif", body: "'Inter Variable', sans-serif", dark: true },
  nebula: { name: 'Nebulosa', bg: { angle: 160, stops: ['#0b1023', '#1d1645', '#43145a'] }, glows: [{ x: 0.2, y: 0.2, r: 0.5, color: 'rgba(99,102,241,0.45)' }, { x: 0.9, y: 0.85, r: 0.55, color: 'rgba(255,92,200,0.35)' }], title: '#ffffff', text: '#d9d6f5', accent: ['#ff5cc8', '#7c6cff', '#38bdf8', '#facc15'], head: "'Playfair Display Variable', serif", body: "'Inter Variable', sans-serif", dark: true },
  minimal: { name: 'Minimal', bg: { angle: 180, stops: ['#ffffff', '#f4f5fa'] }, glows: [], title: '#111427', text: '#3c4058', accent: ['#4f46e5', '#0ea5e9', '#f97316', '#10b981'], head: "'Montserrat Variable', sans-serif", body: "'Inter Variable', sans-serif", dark: false, bar: '#4f46e5' },
  ocean: { name: 'Océano', bg: { angle: 135, stops: ['#03264a', '#044e73', '#0891b2'] }, glows: [{ x: 0.9, y: 0.1, r: 0.45, color: 'rgba(125,211,252,0.35)' }], title: '#ffffff', text: '#d5f1ff', accent: ['#67e8f9', '#38bdf8', '#a7f3d0', '#fde68a'], head: "'Montserrat Variable', sans-serif", body: "'Inter Variable', sans-serif", dark: true },
  sunset: { name: 'Atardecer', bg: { angle: 135, stops: ['#ff7a45', '#ff3d71', '#7c3aed'] }, glows: [{ x: 0.15, y: 0.1, r: 0.5, color: 'rgba(255,214,102,0.45)' }], title: '#ffffff', text: '#fff1ec', accent: ['#ffffff', '#fde68a', '#1e1b4b', '#fecaca'], head: "'Montserrat Variable', sans-serif", body: "'Inter Variable', sans-serif", dark: true },
  forest: { name: 'Bosque', bg: { angle: 150, stops: ['#062a22', '#0b4a3a', '#127a5a'] }, glows: [{ x: 0.85, y: 0.2, r: 0.5, color: 'rgba(163,230,53,0.25)' }], title: '#f0fdf4', text: '#cdeedd', accent: ['#34d399', '#a3e635', '#fbbf24', '#5eead4'], head: "'Lora Variable', serif", body: "'Inter Variable', sans-serif", dark: true },
  graphite: { name: 'Grafito', bg: { angle: 180, stops: ['#17181c', '#25272e'] }, glows: [{ x: 1, y: 0, r: 0.6, color: 'rgba(250,204,21,0.12)' }], title: '#fafafa', text: '#c9cad1', accent: ['#facc15', '#f97316', '#60a5fa', '#a3a3a3'], head: "'JetBrains Mono Variable', monospace", body: "'Inter Variable', sans-serif", dark: true },
  paper: { name: 'Papel', bg: { angle: 180, stops: ['#fbf7ef', '#f3ecdf'] }, glows: [{ x: 0.95, y: 0.05, r: 0.4, color: 'rgba(194,65,12,0.10)' }], title: '#2b1d10', text: '#4a3b2a', accent: ['#c2410c', '#0f766e', '#7c2d12', '#ca8a04'], head: "'Playfair Display Variable', serif", body: "'Lora Variable', serif", dark: false, bar: '#c2410c' },
};

export function themeCSS(t) {
  const glows = (t.glows || []).map((g) => `radial-gradient(circle at ${g.x * 100}% ${g.y * 100}%, ${g.color}, transparent ${g.r * 100}%)`);
  return [...glows, `linear-gradient(${t.bg.angle}deg, ${t.bg.stops.join(', ')})`].join(', ');
}

// Dibuja el fondo del tema en un canvas (para exportar a PPTX).
export function themeBackgroundPNG(t, slideBg) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (slideBg?.type === 'color') { g.fillStyle = slideBg.value; g.fillRect(0, 0, W, H); return c.toDataURL('image/png'); }
  const bg = slideBg?.type === 'gradient' ? slideBg.value : t.bg;
  const a = ((bg.angle - 90) * Math.PI) / 180;
  const len = Math.abs(W * Math.cos(a)) + Math.abs(H * Math.sin(a));
  const cx = W / 2; const cy = H / 2;
  const lg = g.createLinearGradient(cx - (Math.cos(a) * len) / 2, cy - (Math.sin(a) * len) / 2, cx + (Math.cos(a) * len) / 2, cy + (Math.sin(a) * len) / 2);
  bg.stops.forEach((s, i) => lg.addColorStop(i / Math.max(1, bg.stops.length - 1), s));
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  if (!slideBg) {
    for (const gl of t.glows || []) {
      const R = gl.r * Math.hypot(W, H) * 0.75;
      const rg = g.createRadialGradient(gl.x * W, gl.y * H, 0, gl.x * W, gl.y * H, R);
      rg.addColorStop(0, gl.color); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(0, 0, W, H);
    }
  }
  return c.toDataURL('image/jpeg', 0.92);
}

export const GRADIENTS = [
  { angle: 135, stops: ['#667eea', '#764ba2'] }, { angle: 135, stops: ['#f093fb', '#f5576c'] }, { angle: 135, stops: ['#4facfe', '#00f2fe'] },
  { angle: 135, stops: ['#43e97b', '#38f9d7'] }, { angle: 135, stops: ['#fa709a', '#fee140'] }, { angle: 135, stops: ['#30cfd0', '#330867'] },
  { angle: 160, stops: ['#0f0c29', '#302b63', '#24243e'] }, { angle: 135, stops: ['#ff9a9e', '#fad0c4'] }, { angle: 135, stops: ['#a18cd1', '#fbc2eb'] },
  { angle: 135, stops: ['#ffecd2', '#fcb69f'] }, { angle: 180, stops: ['#e0eafc', '#cfdef3'] }, { angle: 135, stops: ['#141e30', '#243b55'] },
];
export const gradCSS = (g) => `linear-gradient(${g.angle}deg, ${g.stops.join(', ')})`;

let uid = 0;
export const newId = () => 'e' + Date.now().toString(36) + (uid++).toString(36);

const text = (role, x, y, w, h, html, style = {}) => ({ id: newId(), type: 'text', role, x, y, w, h, rot: 0, text: html, style: { valign: 'top', ...style } });

export const LAYOUTS = {
  title: { name: 'Título', icon: 'presentation', build: () => [
    text('title', 120, 230, 1040, 150, 'Título de la presentación', { fontSize: 72, bold: true, align: 'center', valign: 'bottom' }),
    text('subtitle', 200, 400, 880, 80, 'Subtítulo o nombre del ponente', { fontSize: 30, align: 'center' })] },
  content: { name: 'Título y contenido', icon: 'layout-list', build: () => [
    text('title', 90, 60, 1100, 100, 'Título de la diapositiva', { fontSize: 50, bold: true, valign: 'middle' }),
    text('body', 90, 190, 1100, 460, '<ul><li>Primer punto clave</li><li>Segundo punto con más detalle</li><li>Tercer punto para cerrar la idea</li></ul>', { fontSize: 30 })] },
  two: { name: 'Dos columnas', icon: 'columns-2', build: () => [
    text('title', 90, 60, 1100, 100, 'Comparativa', { fontSize: 50, bold: true, valign: 'middle' }),
    text('body', 90, 200, 520, 440, '<b>Antes</b><ul><li>Procesos manuales</li><li>Datos dispersos</li></ul>', { fontSize: 28 }),
    text('body', 670, 200, 520, 440, '<b>Después</b><ul><li>Todo automatizado</li><li>Una sola fuente de verdad</li></ul>', { fontSize: 28 })] },
  section: { name: 'Encabezado de sección', icon: 'heading', build: () => [
    { id: newId(), type: 'shape', shape: 'round', x: 90, y: 300, w: 90, h: 10, rot: 0, fill: 'accent0', stroke: null, strokeW: 0, text: '', style: {} },
    text('title', 90, 330, 1000, 120, 'Nueva sección', { fontSize: 66, bold: true }),
    text('subtitle', 90, 460, 900, 60, 'Breve descripción de lo que viene', { fontSize: 26 })] },
  image: { name: 'Imagen y texto', icon: 'image', build: () => [
    { id: newId(), type: 'shape', shape: 'round', x: 690, y: 90, w: 500, h: 540, rot: 0, fill: 'accent1', opacity: 0.25, stroke: null, strokeW: 0, radius: 6, text: '<span style="opacity:.8">Haz doble clic en Insertar › Imagen</span>', style: { fontSize: 22, align: 'center', valign: 'middle' } },
    text('title', 90, 120, 540, 160, 'Una imagen vale más que mil palabras', { fontSize: 46, bold: true }),
    text('body', 90, 320, 540, 300, 'Describe aquí la imagen y el mensaje principal que quieres transmitir.', { fontSize: 26 })] },
  quote: { name: 'Cita', icon: 'quote', build: () => [
    text('title', 160, 180, 960, 260, '«El universo está hecho de historias, no de átomos.»', { fontSize: 54, italic: true, align: 'center', valign: 'middle' }),
    text('subtitle', 160, 470, 960, 60, '— Muriel Rukeyser', { fontSize: 28, align: 'center' })] },
  blank: { name: 'En blanco', icon: 'square', build: () => [] },
};

export function newSlide(layout = 'content') { return translateDeep(newSlideRaw(layout)); }
function newSlideRaw(layout = 'content') {
  return { id: newId(), layout, bg: null, transition: 'fade', notes: '', els: LAYOUTS[layout].build() };
}

export function sampleDeck(kind = 'project') { return translateDeep(sampleDeckRaw(kind)); }
function sampleDeckRaw(kind = 'project') {
  const s = (layout, edits) => { const sl = newSlideRaw(layout); edits(sl.els, sl); return sl; };
  if (kind === 'pitch') {
    return [
      s('title', (e) => { e[0].text = 'Nébula'; e[1].text = 'La forma más sencilla de organizar tu equipo'; }),
      s('content', (e) => { e[0].text = 'El problema'; e[1].text = '<ul><li>Los equipos pierden 5 h/semana buscando información</li><li>Herramientas desconectadas</li><li>Decisiones lentas</li></ul>'; }),
      s('two', (e) => { e[0].text = 'Nuestra solución'; e[1].text = '<b>Un espacio único</b><ul><li>Documentos, tareas y chat</li><li>Búsqueda instantánea</li></ul>'; e[2].text = '<b>Con IA integrada</b><ul><li>Resúmenes automáticos</li><li>Recordatorios inteligentes</li></ul>'; }),
      s('section', (e) => { e[1].text = '+250 %'; e[2].text = 'Crecimiento de usuarios en los últimos 6 meses'; }),
      s('quote', (e) => { e[0].text = '«Por fin tenemos todo en un mismo lugar.»'; e[1].text = '— Laura, directora de operaciones'; }),
      s('title', (e) => { e[0].text = '¡Gracias!'; e[1].text = 'hola@nebula.app'; }),
    ];
  }
  if (kind === 'lesson') {
    return [
      s('title', (e) => { e[0].text = 'El sistema solar'; e[1].text = 'Ciencias naturales · Unidad 4'; }),
      s('content', (e) => { e[0].text = 'Objetivos de la clase'; e[1].text = '<ul><li>Conocer los planetas y su orden</li><li>Diferenciar planetas rocosos y gaseosos</li><li>Entender las órbitas</li></ul>'; }),
      s('two', (e) => { e[0].text = 'Tipos de planetas'; e[1].text = '<b>Rocosos</b><ul><li>Mercurio</li><li>Venus</li><li>Tierra</li><li>Marte</li></ul>'; e[2].text = '<b>Gaseosos</b><ul><li>Júpiter</li><li>Saturno</li><li>Urano</li><li>Neptuno</li></ul>'; }),
      s('section', (e) => { e[1].text = 'Actividad'; e[2].text = 'Construye tu propio modelo a escala'; }),
    ];
  }
  return [
    s('title', (e) => { e[0].text = 'Proyecto Órbita'; e[1].text = 'Plan de lanzamiento · Equipo de producto'; }),
    s('content', (e) => { e[0].text = 'Agenda'; e[1].text = '<ul><li>Contexto y objetivos</li><li>Hoja de ruta</li><li>Riesgos y próximos pasos</li></ul>'; }),
    s('two', (e) => { e[0].text = 'Objetivos'; e[1].text = '<b>Negocio</b><ul><li>+20 % de ingresos</li><li>Entrar en 2 mercados</li></ul>'; e[2].text = '<b>Producto</b><ul><li>App móvil 2.0</li><li>Nuevo panel de control</li></ul>'; }),
    s('section', (e) => { e[1].text = 'Hoja de ruta'; e[2].text = 'Del prototipo al lanzamiento en 12 semanas'; }),
    s('blank', (e) => {
      const steps = ['Descubrir', 'Diseñar', 'Construir', 'Lanzar'];
      e.push({ id: newId(), type: 'text', role: 'title', x: 90, y: 60, w: 1100, h: 100, rot: 0, text: 'Fases', style: { fontSize: 50, bold: true, valign: 'middle' } });
      steps.forEach((st, i) => e.push({ id: newId(), type: 'shape', shape: 'round', x: 90 + i * 285, y: 280, w: 250, h: 170, rot: 0, fill: 'accent' + (i % 4), stroke: null, strokeW: 0, radius: 14, text: `<b>${i + 1}</b><br>${st}`, style: { fontSize: 30, align: 'center', valign: 'middle', color: '#ffffff' } }));
    }),
    s('title', (e) => { e[0].text = '¿Preguntas?'; e[1].text = 'Gracias por vuestra atención'; }),
  ];
}
