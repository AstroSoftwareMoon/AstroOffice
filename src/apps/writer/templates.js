import { locale, tc, translateHTML } from '../../shared/i18n.js';
// Plantillas de documentos de AstroWriter.
const today = () => new Date().toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

export const TEMPLATES = [
  {
    id: 'blank', name: 'Documento en blanco', desc: 'Empieza desde cero', theme: 'moderno',
    html: () => '<p><br></p>',
  },
  {
    id: 'report', name: 'Informe profesional', desc: 'Portada, índice y secciones', theme: 'moderno',
    html: () => `
<div class="cover"><div class="cover-kicker">INFORME · ${new Date().getFullYear()}</div>
<h1 class="title">Informe de resultados trimestrales</h1>
<p class="subtitle">Análisis del rendimiento, hallazgos clave y próximos pasos</p>
<p class="cover-meta">Preparado por el equipo de Estrategia · ${today()}</p></div>
<h1>Resumen ejecutivo</h1>
<p>Este trimestre el equipo alcanzó un <b>crecimiento del 18 %</b> en ingresos recurrentes, impulsado por la adopción de los nuevos planes y la expansión a dos mercados regionales. A continuación se detallan los indicadores principales.</p>
<div class="callout">💡 <b>Dato clave:</b> la retención de clientes subió al 94 %, la cifra más alta en tres años.</div>
<h2>Indicadores principales</h2>
<table class="doc-table"><thead><tr><th>Indicador</th><th>T2</th><th>T3</th><th>Variación</th></tr></thead>
<tbody><tr><td>Ingresos (M€)</td><td>4,2</td><td>4,96</td><td>+18 %</td></tr>
<tr><td>Clientes activos</td><td>12 400</td><td>14 150</td><td>+14 %</td></tr>
<tr><td>Retención</td><td>91 %</td><td>94 %</td><td>+3 pp</td></tr></tbody></table>
<h2>Hallazgos</h2>
<ul><li>La campaña de otoño superó el objetivo de captación en un 22 %.</li><li>El tiempo medio de respuesta de soporte bajó a 2 h 10 min.</li><li>Los costes de adquisición se mantuvieron estables.</li></ul>
<h1>Próximos pasos</h1>
<ol><li>Consolidar la expansión regional.</li><li>Lanzar el programa de fidelización.</li><li>Automatizar los informes mensuales.</li></ol>`,
  },
  {
    id: 'letter', name: 'Carta formal', desc: 'Remitente, destinatario y firma', theme: 'clasico',
    html: () => `
<p style="text-align:right"><b>Laura Martínez Ruiz</b><br>Calle de las Estrellas, 42<br>28001 Madrid<br>laura@ejemplo.com</p>
<p><br></p>
<p><b>Sr. Carlos Gómez</b><br>Director de Recursos Humanos<br>Constelación S.A.<br>Av. de la Luna, 7 · Barcelona</p>
<p style="text-align:right">Madrid, ${today()}</p>
<p><b>Asunto:</b> Solicitud de reunión</p>
<p>Estimado Sr. Gómez:</p>
<p>Me pongo en contacto con usted para solicitar una breve reunión en la que presentar nuestra propuesta de colaboración. Creemos que nuestra experiencia puede aportar un gran valor a los proyectos de su departamento.</p>
<p>Quedo a su disposición para acordar la fecha y hora que mejor le convenga. Agradezco de antemano su atención.</p>
<p>Atentamente,</p><p><br></p>
<p><b>Laura Martínez Ruiz</b></p>`,
  },
  {
    id: 'cv', name: 'Currículum', desc: 'Moderno y fácil de leer', theme: 'moderno',
    html: () => `
<h1 class="title" style="margin-bottom:2px">Andrea Solís</h1>
<p class="subtitle" style="margin-top:0">Diseñadora de producto · Madrid · andrea@ejemplo.com · +34 600 000 000</p>
<hr>
<h2>Perfil</h2>
<p>Diseñadora con 7 años de experiencia creando productos digitales centrados en las personas. Me apasiona convertir problemas complejos en experiencias sencillas.</p>
<h2>Experiencia</h2>
<h3>Diseñadora sénior — Nébula Labs</h3>
<p class="muted">2021 – actualidad</p>
<ul><li>Lideré el rediseño de la app móvil (+35 % en retención).</li><li>Creé el sistema de diseño usado por 6 equipos.</li></ul>
<h3>Diseñadora UX — Órbita Digital</h3>
<p class="muted">2018 – 2021</p>
<ul><li>Investigación con usuarios y prototipado de alta fidelidad.</li></ul>
<h2>Formación</h2>
<p><b>Grado en Diseño Multimedia</b> — Universidad Complutense, 2017</p>
<h2>Habilidades</h2>
<p>Figma · Investigación UX · Prototipado · HTML/CSS · Inglés C1</p>`,
  },
  {
    id: 'minutes', name: 'Acta de reunión', desc: 'Asistentes, acuerdos y tareas', theme: 'moderno',
    html: () => `
<h1>Acta de reunión</h1>
<table class="doc-table"><tbody>
<tr><th>Fecha</th><td>${today()}</td></tr><tr><th>Hora</th><td>10:00 – 11:00</td></tr>
<tr><th>Lugar</th><td>Sala Andrómeda / videollamada</td></tr><tr><th>Asistentes</th><td>Ana, Bruno, Carla, David</td></tr></tbody></table>
<h2>Orden del día</h2><ol><li>Revisión del sprint anterior</li><li>Planificación del lanzamiento</li><li>Ruegos y preguntas</li></ol>
<h2>Acuerdos</h2><ul><li>Se aprueba la fecha de lanzamiento: 15 de marzo.</li><li>Se asigna presupuesto adicional para pruebas.</li></ul>
<h2>Tareas</h2>
<ul class="checklist"><li>Preparar notas de la versión — Ana</li><li>Actualizar documentación — Bruno</li><li class="checked">Reservar sala para la demo — Carla</li></ul>`,
  },
  {
    id: 'essay', name: 'Trabajo académico', desc: 'Título, resumen y bibliografía', theme: 'elegante',
    html: () => `
<h1 class="title" style="text-align:center">La exploración espacial en el siglo XXI</h1>
<p style="text-align:center" class="muted">Nombre del estudiante · Asignatura · ${today()}</p>
<h2>${tc('Resumen', 'trabajo')}</h2>
<p><i>Este trabajo analiza los principales hitos de la exploración espacial reciente, el papel de las agencias públicas y privadas y los retos éticos de la colonización de otros mundos.</i></p>
<h2>1. Introducción</h2>
<p>Desde el lanzamiento del Sputnik en 1957, la humanidad ha mirado al cielo con una mezcla de curiosidad y ambición…</p>
<blockquote>«La Tierra es la cuna de la humanidad, pero no se puede vivir en la cuna para siempre.» — K. Tsiolkovski</blockquote>
<h2>2. Desarrollo</h2><p>Escribe aquí el desarrollo de tu trabajo.</p>
<h2>3. Conclusiones</h2><p>Resume tus conclusiones.</p>
<h2>Bibliografía</h2><p>Sagan, C. (1994). <i>Un punto azul pálido</i>. Planeta.</p>`,
  },
];

export const DOC_THEMES = {
  moderno: { name: 'Moderno', body: "'Inter Variable', 'Segoe UI', sans-serif", head: "'Montserrat Variable', sans-serif", accent: '#3b4fd8' },
  clasico: { name: 'Clásico', body: "'Merriweather Variable', Georgia, serif", head: "'Playfair Display Variable', Georgia, serif", accent: '#1f2937' },
  elegante: { name: 'Elegante', body: "'Lora Variable', Georgia, serif", head: "'Playfair Display Variable', serif", accent: '#7c3aed' },
  tecnico: { name: 'Técnico', body: "'Inter Variable', sans-serif", head: "'JetBrains Mono Variable', monospace", accent: '#0f766e' },
  calido: { name: 'Cálido', body: "'Lora Variable', serif", head: "'Montserrat Variable', sans-serif", accent: '#c2410c' },
};

// Plantillas en el idioma de la interfaz
for (const tp of TEMPLATES) { const f = tp.html; tp.html = (...a) => translateHTML(f(...a)); }
