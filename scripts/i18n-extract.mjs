// Lista los textos en español del código (literales y plantillas) para el diccionario de inglés.
// Uso: node scripts/i18n-extract.mjs [--missing]  → imprime JSON { "texto": "" } de los que faltan.
import fs from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = [];
(function scan(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) scan(p); else if (/\.(js|mjs|html)$/.test(f.name)) files.push(p); } })(path.join(ROOT, 'src'));

const SPANISH = /[áéíóúñ¿¡ÁÉÍÓÚÑ]|\b(el|la|los|las|de|del|un|una|y|o|con|sin|para|por|en|al|que|no|se|es|tu|tus|su|sus|más|nuevo|nueva|abrir|guardar|cerrar|cancelar|aceptar|borrar|eliminar|añadir|copiar|pegar|cortar|deshacer|rehacer|buscar|reemplazar|archivo|carpeta|ninguno|ninguna|todo|todos|todas|hoy|ayer|mañana|insertar|imagen|texto|tabla|color|fondo|tamaño|fuente|estilo|ajustes|ayuda|salir|ver|editar|formato|herramientas|página|hoja|celda|fila|columna|cuenta|correo|evento|nota|notas|capa|capas|pincel|recortar|girar|exportar|importar|descargar|instalar|actualizar|desinstalar|reparar|inicio|fin|semana|mes|año|día|lista|ahora|sí|vacío|izquierda|derecha|arriba|abajo|centro|negrita|cursiva|subrayado|presentación|diapositiva|plantilla|plantillas|tema|claro|oscuro|automático|sistema|duplicar|seleccionar|selección|enviar|responder|reenviar|bandeja|entrada|enviados|borradores|papelera|categoría|presupuesto|ingresos|gastos|saldo|movimientos|grabar|detener|reproducir|pausa|silencio|volumen|efectos|filtros|ajustar|forma|formas|línea|flecha|rectángulo|elipse|estrella|degradado|sombra|contorno|opacidad|bloquear|ocultar|mostrar|alinear|ordenar|delante|detrás|agrupar|zoom|ampliar|reducir|lápiz|borrador|sección|conector|tarjeta|tarjetas|diseño|tamaños|elementos|imágenes|plantilla|minutos|segundos|horas|calendario|recordatorio|repetir|cada|nunca|siempre|lunes|martes|miércoles|jueves|viernes|sábado|domingo|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre|titulo|título|subtítulo|cita|código|enlace|vídeo|video|audio|música|clip|pista|transición|velocidad|rotación|recorte|lienzo|pinceles|varita|lazo|tampón|clonar|niveles|brillo|contraste|saturación|tono|exposición|temperatura|desenfoque|enfocar|ruido|viñeta|umbral|relieve|bordes|voltear|historial|propiedades|miniaturas|marcadores|resaltar|subrayar|tachar|firma|firmas|combinar|dividir|extraer|rotar|imprimir|optimizar|contraseña|páginas|documento|documentos|guardado|guardados|cambios|abrir|reciente|recientes|limpiar|vista|previa|dividida|etiquetas|favoritas|fijadas|cuaderno|cuadernos|tareas|progreso|sin|título|hace|aquí|este|esta|esto|ese|esa|como|cuando|donde|desde|hasta|entre|sobre|también|ya|solo|muy|pero|si|puedes|quieres|puede|hay|son|está|están|ser|tiene|tienes|haz|pulsa|elige|escribe|usa|meses|días|horas|semanas|años|nada|otro|otra|otros|veces|vez|antes|después|mientras|aún|todavía|primero|último|siguiente|anterior|guardar|copia|nombre|fecha|hora|lugar|descripción|importe|cuentas|apps|instaladas|instalada|versión|novedades|actualizaciones|conexión|error|listo|lista|hecho|abriendo|cargando|guardando|exportando|procesando|descargando|instalando|ninguna)\b/i;
const looksUI = (s) => {
  const t = s.trim();
  if (t.length < 2 || !/[a-záéíóúñ]/i.test(t)) return false;
  if (/^[\w-]+$/.test(t) && !/[áéíóúñ]/i.test(t) && !/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+$/.test(t)) return false; // ids/clases
  if (/^[\w.-]+\.(js|css|png|svg|json|html)$/.test(t) || /^(https?:|mailto:|data:|#|\.|\/)/.test(t)) return false;
  if (/^[a-z-]+(\s[a-z-]+)*$/.test(t) && !SPANISH.test(t)) return false; // clases css
  if (/[{};]\s*$/.test(t) && /:/.test(t)) return false; // css
  if (/^[A-Z][A-Z-]*[:;=]/.test(t) || /^[a-z]+\/[\w.+-]+$/.test(t) || (/^[a-z0-9 _-]+$/.test(t) && /-/.test(t))) return false;
  return SPANISH.test(t) || /^[A-ZÁÉÍÓÚÑ¿¡]/.test(t);
};
const out = new Map();
const add = (s, f) => { s = s.replace(/\s+/g, ' ').trim(); if (looksUI(s) && !out.has(s)) out.set(s, path.relative(ROOT, f)); };
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  if (f.endsWith('.html')) { for (const m of src.matchAll(/>([^<>]+)</g)) add(m[1], f); for (const m of src.matchAll(/(?:title|placeholder|aria-label|alt)="([^"]+)"/g)) add(m[1], f); continue; }
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true }); } catch (e) { console.error('No se pudo analizar', f, e.message); continue; }
  // Concatenaciones 'texto ' + x + ' más texto' → "texto {0} más texto"
  const inner = new Set();
  walk.full(ast, (n) => { if (n.type === 'BinaryExpression' && n.operator === '+') { if (n.left.type === 'BinaryExpression' && n.left.operator === '+') inner.add(n.left); if (n.right.type === 'BinaryExpression' && n.right.operator === '+') inner.add(n.right); } });
  const flat = (n, parts) => { if (n.type === 'BinaryExpression' && n.operator === '+') { flat(n.left, parts); flat(n.right, parts); } else parts.push(n); return parts; };
  walk.full(ast, (n) => {
    if (n.type === 'BinaryExpression' && n.operator === '+' && !inner.has(n)) {
      const parts = flat(n, []);
      if (parts.some((p) => p.type === 'Literal' && typeof p.value === 'string' && /[a-záéíóúñ]/i.test(p.value))) {
        let k = 0; const s = parts.map((p) => (p.type === 'Literal' && typeof p.value === 'string' ? p.value : p.type === 'TemplateLiteral' ? p.quasis.map((q, i) => (q.value.cooked ?? '') + (i < p.expressions.length ? `{${k++}}` : '')).join('') : `{${k++}}`)).join('');
        if (/\{\d+\}/.test(s) && !/<\w/.test(s)) add(s, f);
      }
    }
    if (n.type === 'Literal' && typeof n.value === 'string') { if (/<\w/.test(n.value)) { for (const m of n.value.matchAll(/>([^<>]+)</g)) add(m[1], f); } else for (const part of n.value.split('\n')) add(part, f); }
    if (n.type === 'TemplateLiteral') {
      let s = ''; n.quasis.forEach((q, i) => { s += q.value.cooked ?? ''; if (i < n.expressions.length) s += `{${i}}`; });
      if (/<\w/.test(s)) { for (const m of s.matchAll(/>([^<>]+)</g)) add(m[1], f); } else for (const part of s.split('\n')) add(part, f);
    }
  });
}
const dictPath = path.join(ROOT, 'src/shared/i18n-en.json');
const dict = fs.existsSync(dictPath) ? JSON.parse(fs.readFileSync(dictPath, 'utf8')) : {};
const missing = process.argv.includes('--missing');
const res = {};
for (const [s, f] of out) if (!missing || !(s in dict)) res[s] = missing ? '' : f;
process.stdout.write(JSON.stringify(res, null, 1));
console.error(`\n${out.size} textos · ${Object.keys(res).length} ${missing ? 'sin traducir' : 'en total'}`);
