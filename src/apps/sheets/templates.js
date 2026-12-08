import { t, translateDeep } from '../../shared/i18n.js';
// Plantillas de libros de AstroSheets.
export function newSheet(name = t('Hoja 1')) {
  return { name, cells: {}, rows: 100, cols: 26, colW: {}, rowH: {}, charts: [], cf: [], freezeRow: false, freezeCol: false, grid: true };
}
const k = (a) => { const m = /^([A-Z]+)(\d+)$/.exec(a); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return `${+m[2] - 1},${c - 1}`; };
function fill(sheet, data) {
  for (const [a, v, s] of data) sheet.cells[k(a)] = s ? { v: String(v), s } : { v: String(v) };
  return sheet;
}
const H = (extra = {}) => ({ b: true, bg: '#0f9d76', color: '#ffffff', align: 'center', ...extra });

export const SHEET_TEMPLATES = [
  { id: 'blank', name: 'Libro en blanco', desc: 'Empieza desde cero', build: () => ({ sheets: [newSheet('Hoja 1')], active: 0 }) },
  {
    id: 'budget', name: 'Presupuesto mensual', desc: 'Ingresos, gastos y gráfico',
    build: () => {
      const s = newSheet('Presupuesto');
      s.colW = { 0: 190, 1: 120, 2: 120, 3: 120 };
      fill(s, [
        ['A1', 'Presupuesto mensual', { b: true, fs: 16, color: '#0f766e' }],
        ['A3', 'Concepto', H({ align: 'left' })], ['B3', 'Previsto', H()], ['C3', 'Real', H()], ['D3', 'Diferencia', H()],
        ['A4', 'Alquiler'], ['B4', 850, { fmt: 'eur' }], ['C4', 850, { fmt: 'eur' }],
        ['A5', 'Supermercado'], ['B5', 320, { fmt: 'eur' }], ['C5', 365.4, { fmt: 'eur' }],
        ['A6', 'Transporte'], ['B6', 90, { fmt: 'eur' }], ['C6', 74.2, { fmt: 'eur' }],
        ['A7', 'Ocio'], ['B7', 150, { fmt: 'eur' }], ['C7', 198, { fmt: 'eur' }],
        ['A8', 'Suministros'], ['B8', 120, { fmt: 'eur' }], ['C8', 109.9, { fmt: 'eur' }],
        ['A9', 'Ahorro'], ['B9', 300, { fmt: 'eur' }], ['C9', 300, { fmt: 'eur' }],
        ['A10', 'Total', { b: true, bt: 1 }], ['B10', '=SUMA(B4:B9)', { b: true, fmt: 'eur', bt: 1 }], ['C10', '=SUMA(C4:C9)', { b: true, fmt: 'eur', bt: 1 }], ['D10', '=SUMA(D4:D9)', { b: true, fmt: 'eur', bt: 1 }],
        ['A12', 'Ingresos'], ['B12', 2400, { fmt: 'eur' }],
        ['A13', 'Saldo disponible', { b: true }], ['B13', '=B12-C10', { b: true, fmt: 'eur', color: '#0f766e' }],
      ]);
      for (let r = 4; r <= 9; r++) s.cells[k('D' + r)] = { v: `=B${r}-C${r}`, s: { fmt: 'eur' } };
      s.cf = [{ range: 'D4:D9', type: 'scale' }];
      s.charts = [{ id: 'c1', type: 'bar', range: 'A3:C9', title: 'Previsto vs. real', x: 720, y: 30, w: 460, h: 300 }];
      return { sheets: [s], active: 0 };
    },
  },
  {
    id: 'invoice', name: 'Factura', desc: 'Conceptos, IVA y total',
    build: () => {
      const s = newSheet('Factura');
      s.colW = { 0: 260, 1: 90, 2: 110, 3: 120 };
      fill(s, [
        ['A1', 'FACTURA', { b: true, fs: 22, color: '#0f766e' }], ['D1', 'Nº 2026-014', { align: 'right', b: true }],
        ['A2', 'Estudio Nébula S.L. · CIF B12345678', { color: '#64748b' }], ['D2', '=HOY()', { align: 'right', fmt: 'date' }],
        ['A4', 'Cliente: Constelación S.A.', { b: true }],
        ['A6', 'Descripción', H({ align: 'left' })], ['B6', 'Cantidad', H()], ['C6', 'Precio', H()], ['D6', 'Importe', H()],
        ['A7', 'Diseño de identidad visual'], ['B7', 1], ['C7', 1200, { fmt: 'eur' }],
        ['A8', 'Desarrollo web (horas)'], ['B8', 32], ['C8', 45, { fmt: 'eur' }],
        ['A9', 'Mantenimiento mensual'], ['B9', 3], ['C9', 80, { fmt: 'eur' }],
        ['C11', 'Base imponible', { align: 'right' }], ['D11', '=SUMA(D7:D9)', { fmt: 'eur' }],
        ['C12', 'IVA (21 %)', { align: 'right' }], ['D12', '=D11*21%', { fmt: 'eur' }],
        ['C13', 'TOTAL', { align: 'right', b: true, fs: 13 }], ['D13', '=D11+D12', { fmt: 'eur', b: true, fs: 13, bg: '#d1fae5' }],
      ]);
      for (let r = 7; r <= 9; r++) s.cells[k('D' + r)] = { v: `=B${r}*C${r}`, s: { fmt: 'eur' } };
      return { sheets: [s], active: 0 };
    },
  },
  {
    id: 'grades', name: 'Calificaciones', desc: 'Notas, medias y aprobados',
    build: () => {
      const s = newSheet('Notas');
      s.colW = { 0: 170, 5: 110 };
      const names = ['Ana García', 'Bruno Díaz', 'Carla Ruiz', 'David López', 'Elena Sanz', 'Fernando Gil', 'Gabriela Mora'];
      const rows = [
        ['A1', 'Alumno', H({ align: 'left' })], ['B1', 'Examen 1', H()], ['C1', 'Examen 2', H()], ['D1', 'Proyecto', H()], ['E1', 'Nota media', H()], ['F1', 'Resultado', H()],
      ];
      names.forEach((n, i) => {
        const r = i + 2;
        rows.push(['A' + r, n], ['B' + r, [7.5, 5, 9, 4.2, 8, 6.5, 3.8][i]], ['C' + r, [8, 6.2, 9.5, 5, 7, 5.5, 4.5][i]], ['D' + r, [9, 5.5, 10, 4, 8.5, 7, 5][i]],
          ['E' + r, `=REDONDEAR(PROMEDIO(B${r}:D${r});1)`, { b: true }], ['F' + r, `=SI(E${r}>=5;"Aprobado";"Suspenso")`, { align: 'center' }]);
      });
      rows.push(['A10', 'Media de la clase', { b: true }], ['E10', '=REDONDEAR(PROMEDIO(E2:E8);2)', { b: true }],
        ['A11', 'Aprobados', { b: true }], ['E11', '=CONTAR.SI(F2:F8;"Aprobado")', { b: true }]);
      fill(s, rows);
      s.cf = [{ range: 'E2:E8', type: 'bars' }];
      s.freezeRow = true;
      s.charts = [{ id: 'c1', type: 'line', range: 'A1:D8', title: 'Evolución por alumno', x: 760, y: 20, w: 440, h: 280 }];
      return { sheets: [s], active: 0 };
    },
  },
  {
    id: 'tracker', name: 'Seguimiento de tareas', desc: 'Estado, responsable y progreso',
    build: () => {
      const s = newSheet('Tareas');
      s.colW = { 0: 240, 1: 120, 2: 110, 3: 110, 4: 100 };
      fill(s, [
        ['A1', 'Tarea', H({ align: 'left' })], ['B1', 'Responsable', H()], ['C1', 'Estado', H()], ['D1', 'Fecha límite', H()], ['E1', 'Progreso', H()],
        ['A2', 'Investigación de usuarios'], ['B2', 'Ana'], ['C2', 'Hecho'], ['D2', '2026-11-20'], ['E2', '1', { fmt: 'percent' }],
        ['A3', 'Prototipo navegable'], ['B3', 'Bruno'], ['C3', 'En curso'], ['D3', '2026-12-05'], ['E3', '0.6', { fmt: 'percent' }],
        ['A4', 'Pruebas de usabilidad'], ['B4', 'Carla'], ['C4', 'Pendiente'], ['D4', '2026-12-12'], ['E4', '0.1', { fmt: 'percent' }],
        ['A5', 'Lanzamiento beta'], ['B5', 'David'], ['C5', 'Pendiente'], ['D5', '2026-12-20'], ['E5', '0', { fmt: 'percent' }],
        ['A7', 'Progreso total', { b: true }], ['E7', '=PROMEDIO(E2:E5)', { b: true, fmt: 'percent' }],
        ['A8', 'Tareas pendientes', { b: true }], ['E8', '=CONTAR.SI(C2:C5;"Pendiente")', { b: true }],
      ]);
      s.cf = [{ range: 'E2:E5', type: 'bars' }];
      // Etiquetas de la columna A y valores de la columna E.
      s.charts = [{ id: 'c1', type: 'doughnut', range: 'A1:A5', valueRange: 'E1:E5', title: 'Progreso por tarea', x: 760, y: 20, w: 360, h: 280 }];
      return { sheets: [s], active: 0 };
    },
  },
];

// Plantillas en el idioma de la interfaz
for (const tp of SHEET_TEMPLATES) { const f = tp.build; tp.build = (...a) => translateDeep(f(...a)); }
