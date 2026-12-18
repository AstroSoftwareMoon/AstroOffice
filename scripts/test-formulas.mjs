// formula.js usa el diccionario de idiomas (src/shared/i18n-en.json), que se genera aquí si hace falta.
import { buildDict } from './i18n-build.mjs';
buildDict();
const { parse, evaluate, shiftFormula, toExcelFormula, transformRefs, replaceSrefs } = await import('../src/apps/sheets/formula.js');
const data = { 'A1': 10, 'A2': 20, 'A3': 30, 'B1': 'Ana', 'B2': 'Bruno', 'B3': 'Carla', 'C1': 1.5 };
const sheets = [data, { 'A1': 99 }];
// Tabla «Notas» en A1:B3 de la hoja 0 (sin cabecera en estos datos: basta para probar el motor)
const sref = (table, col, row, si, r) => {
  if ((table || 'Notas').toLowerCase() !== 'notas') return null;
  const c = { puntos: 0, nombre: 1 }[col.toLowerCase()];
  if (c == null) return null;
  return row ? (r >= 0 && r <= 2 ? { sheet: 0, r1: r, r2: r, c1: c, c2: c } : null) : { sheet: 0, r1: 0, r2: 2, c1: c, c2: c };
};
const ctx = { sheet: 0, r: 1, sref, sheetIndex: (n) => (n === 'Hoja2' ? 1 : -1), get: (s, r, c) => sheets[s][String.fromCharCode(65 + c) + (r + 1)] ?? '' };
const t = (f, exp) => { const v = evaluate(parse(f), ctx); const ok = String(v) === String(exp); if (!ok) process.exitCode = 1; console.log(ok ? '✔' : '✘', f, '=>', String(v), ok ? '' : '(esperado ' + exp + ')'); };
t('SUMA(A1:A3)', 60); t('SUM(A1:A3)*2', 120); t('PROMEDIO(A1:A3)', 20); t('SI(A1>5;"sí";"no")', 'sí');
t('IF(A1>50,"sí","no")', 'no'); t('-2^2', 4); t('2^3^2', 512); t('10%', 0.1); t('1+2*3', 7); t('(1+2)*3', 9);
t('"a"&"b"&A1', 'ab10'); t('BUSCARV("bruno";B1:B3;1;FALSO)', 'Bruno'); t('CONTAR.SI(A1:A3;">15")', 2); t('SUMAR.SI(A1:A3;">=20")', 50);
t('Hoja2!A1+1', 100); t('A1/0', '#DIV/0!'); t('FOO(1)', '#NAME?'); t('REDONDEAR(PI();2)', 3.14); t('MAYUSC(B1)', 'ANA');
t('SI.ERROR(1/0;"x")', 'x'); t('Y(VERDADERO;A1=10)', true); t('INDICE(A1:B3;2;2)', 'Bruno'); t('COINCIDIR(30;A1:A3;0)', 3);
t('SUMA(Notas[Puntos])', 60); t('[@Puntos]*2', 40); t('Notas[@Nombre]', 'Bruno'); t('CONTAR.SI(Notas[Puntos];">15")', 2);
t('Otra[Puntos]', '#REF!'); t('Notas[No existe]', '#REF!'); t('SUMA(#REF!)', '#REF!'); t('Notas[@[Puntos]]+1', 21);
t('AÑO(FECHA(2024;5;6))', 2024); t('TEXTO(1234.5;"#.##0,00")', '1.234,50'); t('MAX(A1:A3;100)', 100); t('A1>=10', true);
console.log(shiftFormula('=A1+$B$2+B$3+SUMA(C1:D2)', 2, 1));
console.log(toExcelFormula('=SUMA(A1:A3;SI(B1>2;1;0))'));
console.log(transformRefs('=A5+A2', (p) => p.r >= 3 ? { ...p, r: p.r + 1 } : p));
const eq = (got, exp) => { const ok = got === exp; if (!ok) process.exitCode = 1; console.log(ok ? '✔' : '✘', got, ok ? '' : '(esperado ' + exp + ')'); };
eq(replaceSrefs('=SUMA(Notas[Puntos])+[@Puntos]', (tk) => (tk.row ? 'A2' : '$A$1:$A$3')), '=SUMA($A$1:$A$3)+A2');
eq(toExcelFormula('=SUMA(#REF!;B2)'), 'SUM(#REF!,B2)');
eq(transformRefs('=Notas[@Puntos]+B2', (p) => ({ ...p, r: p.r + 1 })), '=Notas[@Puntos]+B3');
if (process.exitCode) console.error('Hay pruebas fallidas');
