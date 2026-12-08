import { translateDeep } from '../../shared/i18n.js';
// Plantillas de AstroDraw. Cada una devuelve un diseño completo (tamaño, fondo y elementos).
// Son puntos de partida que el usuario elige: la app siempre arranca con el lienzo en blanco.
let n = 0;
const id = () => 't' + (++n).toString(36) + Math.random().toString(36).slice(2, 6);
const T = (o) => ({ id: id(), type: 'text', rot: 0, opacity: 1, font: 'Inter Variable', weight: 700, italic: false, color: '#111827', align: 'center', lh: 1.15, ls: 0, upper: false, pad: 0, h: 10, ...o });
const S = (o) => ({ id: id(), type: 'shape', rot: 0, opacity: 1, shape: 'rect', fill: '#6366f1', fill2: null, gAngle: 135, stroke: null, sw: 0, radius: 0, ...o });
const I = (o) => ({ id: id(), type: 'icon', rot: 0, opacity: 1, color: '#ffffff', sw: 2, ...o });

export const TEMPLATES = [
  {
    name: 'Miniatura de YouTube', size: 'Miniatura de YouTube', make: () => ({
      w: 1280, h: 720, bg: { type: 'gradient', c1: '#1e1b4b', c2: '#db2777', angle: 135 },
      els: [
        S({ shape: 'ellipse', x: 820, y: -160, w: 640, h: 640, fill: '#f472b6', opacity: 0.35 }),
        S({ shape: 'star', x: 1080, y: 520, w: 120, h: 120, fill: '#fde047', rot: 12 }),
        S({ shape: 'star', x: 70, y: 70, w: 70, h: 70, fill: '#fde047', rot: -10 }),
        T({ x: 80, y: 190, w: 820, text: 'CÓMO EMPEZAR', font: 'Bebas Neue', weight: 400, size: 150, color: '#ffffff', align: 'left', strokeW: 6, strokeC: '#1e1b4b', shadow: true }),
        T({ x: 80, y: 360, w: 520, text: 'en solo 10 minutos', font: 'Montserrat Variable', weight: 800, size: 46, color: '#1e1b4b', align: 'left', bg: '#fde047', pad: 18, radius: 14 }),
        S({ shape: 'ellipse', x: 900, y: 230, w: 260, h: 260, fill: '#ffffff' }),
        I({ x: 960, y: 290, w: 140, h: 140, name: 'play', color: '#db2777', sw: 2.4 }),
      ],
    }),
  },
  {
    name: 'Cita inspiradora', size: 'Publicación de Instagram', make: () => ({
      w: 1080, h: 1080, bg: { type: 'gradient', c1: '#fdf2f8', c2: '#e0e7ff', angle: 160 },
      els: [
        S({ x: 90, y: 90, w: 900, h: 900, fill: '#ffffff', radius: 48, shadow: true }),
        I({ x: 470, y: 180, w: 140, h: 140, name: 'quote', color: '#a855f7', sw: 1.6 }),
        T({ x: 170, y: 370, w: 740, text: 'La creatividad es la inteligencia divirtiéndose.', font: 'Playfair Display Variable', weight: 600, italic: true, size: 72, color: '#1f2937', lh: 1.2 }),
        S({ shape: 'line', x: 440, y: 760, w: 200, h: 6, stroke: '#a855f7', sw: 6 }),
        T({ x: 190, y: 800, w: 700, text: 'TU NOMBRE', font: 'Montserrat Variable', weight: 700, size: 30, color: '#6b7280', ls: 8 }),
      ],
    }),
  },
  {
    name: 'Póster de evento', size: 'Póster vertical', make: () => ({
      w: 1080, h: 1350, bg: { type: 'color', color: '#0f172a' },
      els: [
        S({ shape: 'ellipse', x: -200, y: -200, w: 760, h: 760, fill: '#f97316', fill2: '#ec4899', gAngle: 45 }),
        S({ shape: 'ellipse', x: 620, y: 720, w: 640, h: 640, fill: '#22d3ee', fill2: '#6366f1', gAngle: 200, opacity: 0.9 }),
        T({ x: 80, y: 420, w: 920, text: 'FESTIVAL\nDE VERANO', font: 'Anton', weight: 400, size: 170, color: '#ffffff', align: 'left', lh: 1 }),
        T({ x: 80, y: 820, w: 600, text: '24 · 25 · 26 JULIO', font: 'Oswald Variable', weight: 600, size: 54, color: '#fde047', align: 'left', ls: 4 }),
        T({ x: 80, y: 900, w: 560, text: 'Música en directo, comida y actividades para toda la familia.', font: 'Inter Variable', weight: 500, size: 32, color: '#cbd5e1', align: 'left', lh: 1.4 }),
        I({ x: 80, y: 1170, w: 56, h: 56, name: 'map-pin', color: '#ffffff', sw: 2 }),
        T({ x: 150, y: 1176, w: 600, text: 'Parque Central', font: 'Inter Variable', weight: 700, size: 36, color: '#ffffff', align: 'left' }),
      ],
    }),
  },
  {
    name: 'Tarjeta de visita', size: 'Tarjeta de visita', make: () => ({
      w: 1050, h: 600, bg: { type: 'color', color: '#ffffff' },
      els: [
        S({ x: 0, y: 0, w: 360, h: 600, fill: '#4f46e5', fill2: '#06b6d4', gAngle: 160 }),
        I({ x: 110, y: 200, w: 140, h: 140, name: 'sparkles', color: '#ffffff', sw: 1.6 }),
        T({ x: 420, y: 110, w: 580, text: 'Nombre Apellido', font: 'Montserrat Variable', weight: 800, size: 54, color: '#111827', align: 'left' }),
        T({ x: 420, y: 186, w: 580, text: 'Diseñadora gráfica', font: 'Inter Variable', weight: 500, size: 30, color: '#4f46e5', align: 'left' }),
        S({ shape: 'line', x: 420, y: 258, w: 120, h: 4, stroke: '#06b6d4', sw: 4 }),
        I({ x: 420, y: 318, w: 34, h: 34, name: 'phone', color: '#4f46e5' }),
        T({ x: 472, y: 318, w: 520, text: '+34 600 000 000', font: 'Inter Variable', weight: 500, size: 26, color: '#374151', align: 'left' }),
        I({ x: 420, y: 378, w: 34, h: 34, name: 'mail', color: '#4f46e5' }),
        T({ x: 472, y: 378, w: 520, text: 'hola@tuweb.com', font: 'Inter Variable', weight: 500, size: 26, color: '#374151', align: 'left' }),
        I({ x: 420, y: 438, w: 34, h: 34, name: 'globe', color: '#4f46e5' }),
        T({ x: 472, y: 438, w: 520, text: 'www.tuweb.com', font: 'Inter Variable', weight: 500, size: 26, color: '#374151', align: 'left' }),
      ],
    }),
  },
  {
    name: 'Invitación de cumpleaños', size: 'Póster vertical', make: () => {
      const conf = [];
      const cols = ['#f43f5e', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ec4899'];
      let s = 3; const r = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
      for (let i = 0; i < 26; i++) {
        const top = i % 2 === 0; const sz = 18 + r() * 34;
        conf.push(S({ shape: r() > 0.5 ? 'ellipse' : 'star', x: r() * 1040, y: top ? r() * 300 : 1050 + r() * 280, w: sz, h: sz, fill: cols[i % cols.length], rot: r() * 90 }));
      }
      return {
        w: 1080, h: 1350, bg: { type: 'gradient', c1: '#fff7ed', c2: '#fce7f3', angle: 180 },
        els: [...conf,
          I({ x: 440, y: 330, w: 200, h: 200, name: 'cake', color: '#ec4899', sw: 1.5 }),
          T({ x: 90, y: 560, w: 900, text: '¡Feliz cumpleaños!', font: 'Pacifico', weight: 400, size: 104, color: '#be185d', lh: 1.3 }),
          T({ x: 140, y: 740, w: 800, text: 'TE INVITO A CELEBRAR MIS 30', font: 'Montserrat Variable', weight: 800, size: 40, color: '#1f2937', ls: 3 }),
          T({ x: 140, y: 820, w: 800, text: 'Sábado 14 de junio · 20:00\nCalle Mayor 12', font: 'Inter Variable', weight: 500, size: 34, color: '#4b5563', lh: 1.5 }),
        ],
      };
    },
  },
  {
    name: 'Oferta especial', size: 'Publicación de Instagram', make: () => ({
      w: 1080, h: 1080, bg: { type: 'color', color: '#fde047' },
      els: [
        S({ shape: 'ellipse', x: 190, y: 190, w: 700, h: 700, fill: '#111827' }),
        T({ x: 190, y: 300, w: 700, text: 'REBAJAS', font: 'Anton', weight: 400, size: 120, color: '#fde047', ls: 4 }),
        T({ x: 190, y: 440, w: 700, text: '-50%', font: 'Anton', weight: 400, size: 230, color: '#ffffff' }),
        T({ x: 290, y: 720, w: 500, text: 'SOLO ESTE FIN DE SEMANA', font: 'Montserrat Variable', weight: 700, size: 26, color: '#fde047', ls: 3 }),
        S({ shape: 'star', x: 830, y: 120, w: 160, h: 160, fill: '#f43f5e', rot: 15 }),
        I({ x: 875, y: 165, w: 70, h: 70, name: 'tag', color: '#ffffff', sw: 2.2, rot: 15 }),
      ],
    }),
  },
  {
    name: 'Historia: nuevo post', size: 'Historia de Instagram', make: () => ({
      w: 1080, h: 1920, bg: { type: 'gradient', c1: '#0ea5e9', c2: '#6d28d9', angle: 170 },
      els: [
        S({ x: 120, y: 520, w: 840, h: 840, fill: '#ffffff', opacity: 0.18, radius: 60, rot: -4 }),
        S({ x: 160, y: 560, w: 760, h: 760, fill: '#ffffff', radius: 50 }),
        I({ x: 400, y: 800, w: 280, h: 280, name: 'image', color: '#a5b4fc', sw: 1.2 }),
        T({ x: 100, y: 230, w: 880, text: 'NUEVO POST', font: 'Bebas Neue', weight: 400, size: 190, color: '#ffffff', ls: 6 }),
        T({ x: 100, y: 1460, w: 880, text: 'Desliza para ver más', font: 'Montserrat Variable', weight: 700, size: 46, color: '#ffffff' }),
        I({ x: 500, y: 1560, w: 80, h: 80, name: 'chevrons-up', color: '#ffffff', sw: 2.4 }),
      ],
    }),
  },
];

// Plantillas en el idioma de la interfaz
for (const tp of TEMPLATES) { const f = tp.make; tp.make = (...a) => translateDeep(f(...a)); }
