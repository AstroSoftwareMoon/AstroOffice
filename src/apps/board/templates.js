import { translateDeep } from '../../shared/i18n.js';
// Plantillas de AstroBoard (se insertan solo cuando el usuario las elige).
const line = (uid, a, b, extra = {}) => ({ id: uid(), type: 'line', a: { id: a }, b: { id: b }, color: '#475569', width: 2.5, curve: true, arrowEnd: true, arrowStart: false, dash: false, label: '', ...extra });

export const TEMPLATES = [
  {
    name: 'Kanban', desc: 'Pendiente, en curso y hecho',
    build({ newNote, newFrame }) {
      const out = [];
      [['Pendiente', '#64748b'], ['En curso', '#f59e0b'], ['Hecho', '#10b981']].forEach(([t, c], i) => {
        const f = newFrame(i * 340, 0, 310, 620); f.title = t; f.color = c; out.push(f);
        for (let k = 0; k < 2; k++) { const n = newNote(i * 340 + 30, 56 + k * 190, 250, 160); n.color = ['#fef08a', '#fed7aa', '#bbf7d0'][i]; n.text = k ? '' : 'Tarea'; out.push(n); }
      });
      return out;
    },
  },
  {
    name: 'Lluvia de ideas', desc: 'Idea central con ramas',
    build({ uid, newNote, newShape }) {
      const c = newShape('ellipse', 0, 0, 240, 130); c.text = 'Tema central'; c.solid = true; c.color = '#6366f1'; c.size = 22;
      const out = [c];
      const cols = ['#fef08a', '#fbcfe8', '#bfdbfe', '#bbf7d0', '#fed7aa', '#ddd6fe'];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const n = newNote(120 + Math.cos(a) * 380 - 90, 65 + Math.sin(a) * 280 - 75, 180, 150); n.color = cols[i]; n.text = `Idea ${i + 1}`;
        out.push(n, line(uid, c.id, n.id, { arrowEnd: false, color: '#94a3b8' }));
      }
      return out;
    },
  },
  {
    name: 'Diagrama de flujo', desc: 'Inicio, pasos y decisión',
    build({ uid, newShape }) {
      const s1 = newShape('ellipse', 60, 0, 200, 80); s1.text = 'Inicio'; s1.color = '#10b981'; s1.solid = true;
      const s2 = newShape('rect', 60, 150, 200, 90); s2.text = 'Paso 1';
      const s3 = newShape('diamond', 40, 310, 240, 150); s3.text = '¿Correcto?'; s3.color = '#f59e0b';
      const s4 = newShape('rect', 380, 345, 200, 80); s4.text = 'Corregir'; s4.color = '#ef4444';
      const s5 = newShape('ellipse', 60, 540, 200, 80); s5.text = 'Fin'; s5.color = '#10b981'; s5.solid = true;
      return [s1, s2, s3, s4, s5, line(uid, s1.id, s2.id, { curve: false }), line(uid, s2.id, s3.id, { curve: false }),
        line(uid, s3.id, s5.id, { curve: false, label: 'Sí' }), line(uid, s3.id, s4.id, { curve: false, label: 'No' }), line(uid, s4.id, s2.id)];
    },
  },
  {
    name: 'Retrospectiva', desc: 'Qué fue bien, qué mejorar, acciones',
    build({ newNote, newFrame, newText }) {
      const t = newText(0, -90); t.text = 'Retrospectiva del sprint'; t.size = 36; t.bold = true; t.w = 600;
      const out = [t];
      [['😀 Qué fue bien', '#10b981', '#bbf7d0'], ['🤔 Qué mejorar', '#f59e0b', '#fed7aa'], ['🚀 Acciones', '#6366f1', '#ddd6fe']].forEach(([title, c, nc], i) => {
        const f = newFrame(i * 360, 0, 330, 460); f.title = title; f.color = c; out.push(f);
        const n = newNote(i * 360 + 40, 60, 250, 160); n.color = nc; out.push(n);
      });
      return out;
    },
  },
  {
    name: 'Mapa de proyecto', desc: 'Objetivo, fases y entregables',
    build({ uid, newShape, newNote }) {
      const goal = newShape('rect', 300, 0, 260, 100); goal.text = 'Objetivo del proyecto'; goal.solid = true; goal.color = '#8b5cf6'; goal.size = 20;
      const out = [goal];
      ['Fase 1 · Investigación', 'Fase 2 · Diseño', 'Fase 3 · Lanzamiento'].forEach((t, i) => {
        const p = newShape('rect', i * 300, 200, 240, 80); p.text = t; p.color = ['#0ea5e9', '#ec4899', '#10b981'][i];
        const n = newNote(i * 300 + 20, 340, 200, 150); n.color = ['#bfdbfe', '#fbcfe8', '#bbf7d0'][i]; n.text = 'Entregables';
        out.push(p, n, line(uid, goal.id, p.id), line(uid, p.id, n.id, { dash: true, arrowEnd: false, color: '#94a3b8' }));
      });
      return out;
    },
  },
];

// Plantillas en el idioma de la interfaz
for (const tp of TEMPLATES) { const f = tp.build; tp.build = (...a) => translateDeep(f(...a)); }
