// Genera el texto de la página de Releases con la tabla de descargas por app.
import { APPS } from '../src/shared/brand.js';

const v = process.argv[2] || '1.0.0';
// Novedades por versión (la 1.0.0 usa la presentación general).
const CHANGES = {
  '1.0.9': [
    '🚪 AstroWriter, AstroSheets y AstroSlides **ya no preguntan al abrir si quieres recuperar un archivo**. Si cerrabas con «Salir sin guardar», la copia automática se quedaba y el aviso salía en cada arranque. Ahora la app se abre directamente y la copia solo se ofrece tras un cierre inesperado, una vez y en una barra discreta que no bloquea nada. Aunque elijas «No guardar», la copia sigue en Archivo → Recientes por si acaso.',
    '💾 Al cerrar con cambios sin guardar ahora puedes elegir **Guardar**, No guardar o Cancelar (antes solo se podía salir sin guardar o cancelar).',
    '🗂️ AstroSheets: **varios libros abiertos a la vez en pestañas**, en la barra de título. Cada uno conserva su deshacer; al cerrar una pestaña con cambios te pregunta si quieres guardar; Ctrl+Tab cambia de pestaña y Ctrl+W la cierra. Con un solo libro todo se ve como siempre, y en Opciones se pueden desactivar.',
    '⚙️ Nueva ventana de **Opciones** (Archivo → Opciones) en AstroWriter, AstroSheets y AstroSlides: tema, idioma, empezar con las plantillas o con un documento en blanco, y la cinta de opciones visible o contraída para ganar espacio.',
    '🖱️ El **icono de la app** de la barra de título abre el menú Archivo.',
    '💡 Gracias a fadi123go por las ideas del [issue #3](https://github.com/AstroSoftwareMoon/AstroOffice/issues/3).',
  ],
  '1.0.8': [
    '📊 AstroSheets: nueva **tabla de datos** (una por hoja, opcional). Selecciona tus datos y pulsa «Convertir en tabla»: la cabecera tiene un menú para **ordenar y filtrar**, cada columna puede tener un **tipo** (número, moneda, porcentaje, fecha o **lista de opciones** con desplegable en la celda) y avisa de los valores que no encajan, **valores únicos**, columnas ocultas, filas alternas, columna resaltada, **fila de totales**, **fórmula de columna** y la fila activa como **formulario**. Al escribir justo debajo, la tabla crece sola.',
    '🧮 AstroSheets: fórmulas con el **nombre de la columna**, con la misma sintaxis que las tablas de Excel: `=SUMA(Ventas[Importe])` suma toda la columna y `=[@Precio]*[@Unidades]` usa la misma fila. Si cambias el nombre de una cabecera, las fórmulas se actualizan.',
    '🗂️ AstroSheets: **panel lateral** con un **gestor de hojas** (buscar, reordenar arrastrando, color de pestaña, ocultar y mostrar, duplicar), las opciones de la tabla y las de la hoja, incluido un **tamaño fijo de la hoja** opcional para plantillas y formularios. La cinta de opciones sigue igual.',
    '📗 AstroSheets y Excel: todo lo nuevo se guarda en el .xlsx con elementos propios de Excel (autofiltro, validación de datos, filas, columnas y hojas ocultas, color de pestaña y nombres definidos), y las fórmulas con nombres de columna se convierten en referencias normales. Además, al abrir un .xlsx ahora se conservan el autofiltro, las columnas y hojas ocultas, los colores de pestaña y los paneles inmovilizados, que antes se perdían.',
    '🛠️ AstroSheets: las fórmulas que contienen `#REF!` se exportan bien a Excel, las flechas saltan las filas filtradas y la suma de la barra de estado no cuenta las filas ocultas, como en Excel.',
    '💡 Gracias a fadi123go por las ideas del [issue #2](https://github.com/AstroSoftwareMoon/AstroOffice/issues/2).',
  ],
  '1.0.7': [
    '🤖 Nueva app: **AstroAI** — chat con inteligencia artificial **privado**. Descarga modelos abiertos (Qwen, Llama, Gemma, Mistral, DeepSeek, gpt-oss…) que funcionan **sin internet en tu propio equipo**: mira tu memoria, procesador y gráfica y te **recomienda los que mejor van en tu PC**. Puedes instalar **cualquier modelo GGUF de Hugging Face**, usar un archivo .gguf que ya tengas, o los modelos de **Ollama** y **LM Studio** si los tienes. También admite **APIs** con tu propia clave: Anthropic (Claude), OpenAI, Google Gemini, Mistral, Groq, OpenRouter, DeepSeek, xAI o cualquier servidor compatible con OpenAI. Las claves se guardan cifradas y las conversaciones solo en tu equipo. Respuestas en directo con Markdown, tablas y código, razonamiento plegable, adjuntar archivos de texto e instrucciones por conversación. Con Claude se activa el respaldo automático de Anthropic: si el modelo está saturado, responde otro equivalente en lugar de dar error.',
    '🔐 Nueva app: **AstroVault** — gestor de contraseñas **cifrado** (AES-256-GCM con una contraseña maestra; nada sale de tu equipo). Guarda inicios de sesión, tarjetas, redes Wi-Fi y notas seguras; **generador** de contraseñas y frases, **códigos 2FA** (TOTP), revisión de **contraseñas débiles, repetidas o antiguas**, historial de contraseñas, portapapeles que se borra solo, **bloqueo automático** e importación desde Chrome, Firefox, Bitwarden, 1Password y LastPass.',
    '✅ Nueva app: **AstroTasks** — tareas y proyectos: subtareas, fechas, prioridades, etiquetas, tareas que se repiten, recordatorios, vistas Hoy y Próximas, **tablero** estilo Kanban y entrada rápida que entiende «mañana», «el lunes» o «!1».',
    '📇 Nueva app: **AstroContacts** — libreta de contactos con teléfonos, correos, direcciones, cumpleaños (y aviso del próximo), grupos y favoritos, búsqueda por cualquier dato, detector de **duplicados** e importación/exportación **vCard (.vcf)** y **CSV** (Google, Outlook…).',
    '🚀 Launcher: «Actualizar todo» ya no vuelve a mostrar el botón de actualizar mientras se descargan las apps, y si entras en Novedades u otra sección durante una actualización ya no se queda bloqueado.',
    '🧹 Launcher: al desinstalar una app en Linux también se quita su icono del escritorio y del menú de aplicaciones.',
    '💶 AstroFinance y otras apps: arreglados textos que se salían de su sitio o se cortaban (leyenda de gráficos, tarjetas de categorías, barras de herramientas).',
  ],
  '1.0.6': [
    '🖥️ **Launcher sin parpadeos**: al actualizar o instalar apps, la ventana se redibujaba entera con cada dato de progreso (decenas de veces por segundo) y no paraba de parpadear. Ahora solo avanza la barra de progreso, la vista no vuelve arriba del todo y las apps que esperan su turno dicen «En cola».',
    '🌍 **Inglés más natural**: algunas palabras cambian de sentido según la app y se tomaba siempre el de AstroAudio. Ahora cada app usa el suyo: la herramienta Recortar de AstroPhoto es *Crop* (decía *Trim*), Tono es *Hue* (decía *Tone*), Invertir es *Invert* (decía *Reverse*), en AstroClip la pestaña Medios es *Media* (decía *Mids*) y Silenciar es *Mute*, y Subir es *Move up* en AstroDraw y AstroPhoto. AstroAudio sigue con *Trim*, *Silence*, *Fade in/out* y *Reverse*.',
    '🏠 La pestaña «Inicio» de AstroWriter, AstroSheets y AstroSlides es *Home* (decía *Start*), el menú «Ajustes» de AstroPhoto es *Adjustments* (decía *Settings*), el botón para actualizar una app en el launcher es *Update* (decía *Refresh*) y las letras de atajo de AstroBoard ya no cambian (el rombo es «D»).',
    '📊 AstroSheets en inglés: las fórmulas se muestran como en Excel (`=SUM(A1:A3,1.5)` en lugar de `=SUMA(A1:A3;1,5)`), y la barra de estado dice *Average · Count · Sum*.',
    '🔢 Textos que aún salían en español: los contadores de eventos de AstroAgenda, «Para:» e «Ir a…» en AstroMail, los presupuestos y movimientos periódicos de AstroFinance, el número de medios de AstroClip y la opción marcada en los menús de AstroWriter.',
    '📄 Plantillas en inglés revisadas: la factura (*INVOICE*, con *Quantity* y *Amount*), el trabajo académico (*Abstract*, *Discussion*, *Conclusions*), la retrospectiva de AstroBoard y la diapositiva *Agenda* de AstroSlides (decía *Calendar*).',
  ],
  '1.0.5': [
    '🌍 **Inglés más completo**: arreglados los textos que aún salían en español al usar AstroOffice en inglés: los días de la semana de AstroAgenda (salían mezclados: LUN, MAR, WED…), el nombre de los documentos nuevos de AstroSlides y AstroDraw, los contadores de palabras, caracteres, tareas y eventos, los avisos con números y varios textos del instalador y del launcher («Última versión», «Extrayendo archivos (n/m)»…).',
    '📊 AstroSheets: el relleno inteligente entiende también los meses y los días en inglés (January → February, Mon → Tue…).',
    '🗒️ AstroNotes y ✉️ AstroMail: la nota de bienvenida y la cuenta de demostración, en inglés cuando la interfaz está en inglés.',
    '📖 **README en inglés** ([README.en.md](https://github.com/AstroSoftwareMoon/AstroOffice/blob/v1.0.5/README.en.md)) con capturas de la versión en inglés, y selector de idioma al principio de los dos README.',
    '🛠️ Publicación más fiable: si GitHub no consigue un equipo para compilar algún sistema (como pasó con macOS al publicar la 1.0.4), la versión se publica igualmente con los demás y se completa después.',
  ],
  '1.0.4': [
    '🌍 **AstroOffice en inglés**: todas las apps, el instalador y el launcher están ahora también en inglés. El idioma se elige solo según tu sistema y se cambia en *Acerca de → Idioma*, en la paleta de comandos (Ctrl+Shift+P → «Idioma») o en *Ajustes* del launcher. Fechas, números, plantillas y nombres de funciones de AstroSheets (SUM, IF…) se adaptan al idioma.',
    '💶 Nueva app: **AstroFinance** — finanzas personales: cuentas, ingresos y gastos por categoría, **presupuestos** mensuales, movimientos **periódicos**, gráficos, búsqueda y filtros, e importación/exportación **CSV** y **Excel** (.xlsx) con copia de seguridad.',
    '🖌️ Nueva app: **AstroDraw** — diseño gráfico al estilo Canva: tamaños para redes sociales, pósters y tarjetas, **plantillas**, 13 tipografías, formas, iconos, imágenes con filtros y recorte, degradados, capas, guías inteligentes y exportación a **PNG, JPG y PDF**.',
    '🎙️ Nueva app: **AstroAudio** — grabadora y editor de audio: graba del micrófono, corta, copia, pega, recorta, fundidos, normalizar, **efectos** (ecualizador, eco, reverb, velocidad, reducción de ruido, quitar silencios) con escucha previa, y exporta a **WAV y MP3**.',
    '🖱️ Launcher: arreglados los botones «Abrir» y «Reparar» que en Windows no respondían en algunas apps (como AstroMail).',
    '✨ Launcher rediseñado: saludo, **buscador** (Ctrl+F), apps recientes, filtros (Instaladas, Oficina, Creatividad), tarjetas más grandes con el color de cada app, menú con «Mostrar en la carpeta» y «Reparar», y sección «Descubre más apps» para instalar las que te faltan con un clic.',
    '🛠️ Launcher: si una app no se puede abrir, ahora te lo dice y te ofrece repararla en lugar de no hacer nada.',
  ],
  '1.0.3': [
    '📕 Nueva app: **AstroPDF** — lee, busca, resalta, anota y **firma** PDF; reordena, gira, combina, extrae y divide páginas; crea PDF a partir de imágenes.',
    '🧩 Nueva app: **AstroBoard** — pizarra infinita con notas adhesivas, formas, conectores, dibujo libre, secciones, imágenes y plantillas; exporta a PNG, SVG y PDF.',
    '🚀 Nuevo **launcher AstroOffice**: se instala con la suite y desde él abres tus apps, instalas otras, las **actualizas** (también se actualiza a sí mismo), ves las novedades y **desinstalas**.',
    '🧹 Las apps arrancan vacías, sin ejemplos ya puestos (las plantillas siguen en «Nuevo»).',
    '✉️ AstroMail: arreglado el botón «Añadir cuenta».',
    '🖼️ AstroWriter: las imágenes de documentos .html/.md se cargan, y las de Word en formato EMF/WMF/TIFF muestran un aviso en lugar de un hueco.',
    '🎬 AstroClip: las imágenes ya no se animan solas (el zoom lento es opcional).',
    '🎞️ AstroSlides: ahora **abre archivos de PowerPoint (.pptx)**: textos con formato, viñetas, formas, imágenes, tablas, fondos y notas del orador.',
    '🎬 AstroClip: transiciones de entrada y salida (deslizar, subir, zoom, barrido, giro, desenfoque), velocidad 0,25×–4×, rotación y nuevos textos (emoji, cita, contador).',
    '🎨 AstroPhoto: tampón de clonar, varita mágica, transformar capa (Ctrl+T), sombra paralela y contorno, y recorte con proporción fija.',
    '📊 AstroSheets: entiende la coma decimal en las fórmulas (=A1*1,21) y las miniaturas de las plantillas muestran los resultados calculados.',
    '✅ Instalador: aceptar la licencia ahora es un botón grande de un solo clic (y «Aceptar y comenzar» acepta y avanza).',
    '🖱️ Instalador: ya se puede desplazar la lista de apps en «Elige tus aplicaciones».',
    '🖥️ Instalador: la ventana se adapta a pantallas pequeñas y con escalado de Windows (125–150 %) y se puede redimensionar.',
  ],
  '1.0.2': [
    '📅 Nueva app: **AstroAgenda**, agenda y calendario con recordatorios y archivos .ics.',
    '🧹 Sin compilaciones duplicadas al publicar (ya no aparecen avisos rojos falsos en GitHub).',
  ],
  '1.0.1': [
    '🎨 Nuevo logo de AstroOffice.',
    '🌐 El instalador ya no se queda en «sin conexión» cuando GitHub limita las consultas: usa una vía de respaldo y muestra el motivo exacto con un botón para reintentar.',
    '🛠️ Correcciones para compilar en Windows y macOS.',
  ],
};
// Resumen en inglés de las novedades (desde la 1.0.4).
const CHANGES_EN = {
  '1.0.9': [
    '🚪 AstroWriter, AstroSheets and AstroSlides **no longer ask to recover a file every time they open**. If you closed with “Exit without saving”, the automatic backup stayed behind and the prompt came back on every launch. Now the app opens straight away, and a backup is only offered after an unexpected close, once, in a small bar that doesn\'t block anything. Even if you choose “Don\'t save”, the backup is still in File → Recent, just in case.',
    '💾 Closing with unsaved changes now offers **Save**, Don\'t save or Cancel (before, you could only exit without saving or cancel).',
    '🗂️ AstroSheets: **several workbooks open at once in tabs**, in the title bar. Each keeps its own undo, closing a tab with changes asks whether to save, Ctrl+Tab switches tabs and Ctrl+W closes one. With a single workbook everything looks as before, and tabs can be turned off in Options.',
    '⚙️ A new **Options** window (File → Options) in AstroWriter, AstroSheets and AstroSlides: theme, language, start with the templates or a blank document, and the ribbon visible or collapsed for more room.',
    '🖱️ The **app icon** in the title bar opens the File menu.',
    '💡 Thanks to fadi123go for the ideas in [issue #3](https://github.com/AstroSoftwareMoon/AstroOffice/issues/3).',
  ],
  '1.0.8': [
    '📊 AstroSheets: a new **data table** (one per sheet, optional). Select your data and click “Convert to table”: the header has a menu to **sort and filter**, each column can have a **type** (number, currency, percent, date or an **option list** with an in-cell dropdown) and flags values that don\'t fit, **unique values**, hidden columns, banded rows, a highlighted column, a **totals row**, **column formulas** and the active row as a **form**. Typing right below the table extends it.',
    '🧮 AstroSheets: formulas with the **column name**, using the same syntax as Excel tables: `=SUM(Sales[Amount])` adds up the whole column and `=[@Price]*[@Units]` uses the same row. Renaming a header updates the formulas.',
    '🗂️ AstroSheets: a **side panel** with a **sheet manager** (search, drag to reorder, tab colors, hide and show, duplicate), the table options and the sheet options, including an optional **fixed sheet size** for templates and forms. The ribbon is unchanged.',
    '📗 AstroSheets and Excel: everything new is saved in .xlsx with Excel\'s own building blocks (AutoFilter, data validation, hidden rows, columns and sheets, tab color and defined names), and column-name formulas become normal references. Opening an .xlsx now also keeps the AutoFilter, hidden columns and sheets, tab colors and frozen panes, which used to be lost.',
    '🛠️ AstroSheets: formulas containing `#REF!` export correctly to Excel, the arrow keys skip filtered rows and the status bar sum leaves hidden rows out, as in Excel.',
    '💡 Thanks to fadi123go for the ideas in [issue #2](https://github.com/AstroSoftwareMoon/AstroOffice/issues/2).',
  ],
  '1.0.7': [
    '🤖 New app: **AstroAI** — a **private** AI chat. Download open models (Qwen, Llama, Gemma, Mistral, DeepSeek, gpt-oss…) that run **offline on your own computer**: it checks your memory, processor and graphics card and **recommends the ones that run best on your PC**. You can install **any GGUF model from Hugging Face**, use a .gguf file you already have, or the models from **Ollama** and **LM Studio** if you use them. It also supports **APIs** with your own key: Anthropic (Claude), OpenAI, Google Gemini, Mistral, Groq, OpenRouter, DeepSeek, xAI or any OpenAI-compatible server. Keys are stored encrypted and chats stay on your computer. Live answers with Markdown, tables and code, collapsible reasoning, text file attachments and per-chat instructions. With Claude, Anthropic\'s automatic fallback is on: if the model is overloaded, an equivalent one answers instead of failing.',
    '🔐 New app: **AstroVault** — an **encrypted** password manager (AES-256-GCM with a master password; nothing leaves your computer). Store logins, cards, Wi-Fi networks and secure notes; password and passphrase **generator**, **2FA codes** (TOTP), checks for **weak, reused or old passwords**, password history, a clipboard that clears itself, **auto-lock**, and import from Chrome, Firefox, Bitwarden, 1Password and LastPass.',
    '✅ New app: **AstroTasks** — tasks and projects: subtasks, due dates, priorities, tags, repeating tasks, reminders, Today and Upcoming views, a Kanban-style **board** and quick entry that understands "tomorrow", "next monday" or "!1".',
    '📇 New app: **AstroContacts** — an address book with phones, emails, addresses, birthdays (with a reminder of the next one), groups and favorites, search by any field, a **duplicate** finder and **vCard (.vcf)** and **CSV** import/export (Google, Outlook…).',
    '🚀 Launcher: "Update all" no longer shows the update button again while apps are downloading, and opening What\'s new or another section during an update no longer freezes it.',
    '🧹 Launcher: uninstalling an app on Linux now also removes its desktop and app menu icons.',
    '💶 AstroFinance and other apps: fixed texts that overflowed or were cut off (chart legend, category cards, toolbars).',
  ],
  '1.0.6': [
    '🖥️ **No more launcher flickering**: while updating or installing apps, the window was redrawn with every progress update (dozens of times per second) and kept flickering. Now only the progress bar moves, the view keeps its scroll position and apps waiting their turn say “Queued”.',
    '🌍 **More natural English**: some Spanish words mean different things in different apps, and the AstroAudio meaning was used everywhere. Now each app uses its own: AstroPhoto\'s crop tool is *Crop* (it said *Trim*), *Hue* (not *Tone*) and *Invert* (not *Reverse*); AstroClip\'s tab is *Media* (it said *Mids*) and *Mute*; *Move up* in AstroDraw and AstroPhoto. AstroAudio keeps *Trim*, *Silence*, *Fade in/out* and *Reverse*.',
    '🏠 The ribbon tab in AstroWriter, AstroSheets and AstroSlides is *Home* (it said *Start*), AstroPhoto\'s menu is *Adjustments* (it said *Settings*), the launcher button to update an app is *Update* (it said *Refresh*) and AstroBoard\'s shortcut letters are right (Diamond is “D”).',
    '📊 AstroSheets: formulas are shown like in Excel (`=SUM(A1:A3,1.5)`), and the status bar reads *Average · Count · Sum*.',
    '🔢 Labels that were still in Spanish: AstroAgenda event counters, “To:” and “Go to…” in AstroMail, AstroFinance budgets and recurring transactions, AstroClip media count and the checked option in AstroWriter menus.',
    '📄 English templates reviewed: invoice, academic paper, AstroBoard retrospective and AstroSlides\' *Agenda* slide (it said *Calendar*).',
  ],
  '1.0.5': [
    '🌍 **Better English**: fixed the texts that still appeared in Spanish: AstroAgenda weekdays, the names of new AstroSlides and AstroDraw documents, word, character, task and event counters, and several installer and launcher messages.',
    '📊 AstroSheets: smart fill also understands English months and days (January → February, Mon → Tue…).',
    '🗒️ AstroNotes welcome note and ✉️ AstroMail demo account in English.',
    '📖 **README in English**: [README.en.md](https://github.com/AstroSoftwareMoon/AstroOffice/blob/v1.0.5/README.en.md), with screenshots of the English version.',
    '🛠️ More reliable publishing: if GitHub cannot provide a machine for one system (as happened with macOS for 1.0.4), the release is still published with the others and completed later.',
  ],
  '1.0.4': [
    '🌍 **AstroOffice in English**: every app, the installer and the launcher. The language follows your system and can be changed in *About → Language*.',
    '💶 New app: **AstroFinance** — personal finance with accounts, budgets, recurring transactions, charts and CSV/Excel import and export.',
    '🖌️ New app: **AstroDraw** — Canva-style graphic design with templates, fonts, shapes, icons and images; exports to PNG, JPG and PDF.',
    '🎙️ New app: **AstroAudio** — audio recorder and editor with effects; exports to WAV and MP3.',
    '🖱️ Launcher: fixed the “Open” and “Repair” buttons that did not respond on Windows for some apps (such as AstroMail).',
    '✨ Redesigned launcher with search, recent apps, filters and one-click install of the apps you do not have yet.',
  ],
};
const base = `https://github.com/AstroSoftwareMoon/AstroOffice/releases/download/v${v}`;
// Desde la 1.0.4 la suite también está en inglés.
const atLeast = (a, b) => { const x = a.split(/[.-]/).map(Number); const y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== y[i]) return (x[i] || 0) > y[i]; return true; };
const english = atLeast(v, '1.0.4');
const EN = `## 🇬🇧 In English

AstroOffice is a free, open-source office and creative suite for Windows, macOS and Linux: word processor, spreadsheets, presentations, notes, email, contacts, calendar, tasks, passwords, private AI chat, PDF, whiteboard, finance, video, photo, graphic design and audio. **It is now available in English**: the language follows your system, and you can change it in *About → Language*, in the command palette (Ctrl+Shift+P → “Language”) or in the launcher *Settings*.

${CHANGES_EN[v] ? `**What's new in ${v}**\n\n${CHANGES_EN[v].map((c) => '- ' + c).join('\n')}\n\n` : ''}**Download:** get the full installer below (Windows: [AstroOffice-Setup-${v}-win-x64.exe](${base}/AstroOffice-Setup-${v}-win-x64.exe)) and choose the apps you want, or download each app separately from the table. Everything runs on your computer; your files are never uploaded.

${atLeast(v, '1.0.5') ? `📖 **[Read the full README in English](https://github.com/AstroSoftwareMoon/AstroOffice/blob/v${v}/README.en.md)**: every app, the installer and the launcher, with screenshots.\n\n` : ''}`;
const rows = Object.values(APPS).map((a) =>
  `| **${a.name}** — ${a.kind} | [Instalador .exe](${base}/${a.name}-Setup-${v}-win-x64.exe) · [.zip](${base}/${a.name}-${v}-win-x64.zip) | [Apple Silicon](${base}/${a.name}-${v}-mac-arm64.dmg) · [Intel](${base}/${a.name}-${v}-mac-x64.dmg) | [AppImage](${base}/${a.name}-${v}-linux-x86_64.AppImage) · [.zip](${base}/${a.name}-${v}-linux-x64.zip) |`);

console.log(`![AstroOffice](https://raw.githubusercontent.com/AstroSoftwareMoon/AstroOffice/v${v}/docs/images/banner.png)

${CHANGES[v] ? `## 🆕 Novedades de la ${v}\n\n${CHANGES[v].map((c) => '- ' + c).join('\n')}\n\n` : ''}${english ? EN : ''}**${v === '1.0.0' ? 'La primera versión de AstroOffice' : 'AstroOffice'}**: una suite ofimática y creativa gratuita, de código abierto, ${english ? 'en español e inglés' : 'en español'} y con modo claro y oscuro, para Windows, macOS y Linux.

## ✨ Qué incluye

- 📝 **AstroWriter**: procesador de textos con plantillas, tablas, imágenes, índice automático y exportación a Word (.docx), PDF, HTML y Markdown.
- 📊 **AstroSheets**: hojas de cálculo con 87 funciones en español e inglés, gráficos, formato condicional y compatibilidad con Excel (.xlsx).
- 🎞️ **AstroSlides**: presentaciones con 8 temas, transiciones, modo presentador y exportación a PowerPoint (.pptx) y PDF.
- 🗒️ **AstroNotes**: notas en Markdown con cuadernos, etiquetas, tareas y búsqueda instantánea.
- 📅 **AstroAgenda**: calendario con vistas de día, semana, mes y lista, eventos repetidos, recordatorios e importación/exportación .ics.
- ✅ **AstroTasks**: tareas y proyectos con subtareas, prioridades, etiquetas, tareas repetidas, recordatorios y tablero.
- 📇 **AstroContacts**: contactos con grupos, favoritos, cumpleaños, detector de duplicados e importación/exportación vCard y CSV.
- 🔐 **AstroVault**: gestor de contraseñas cifrado con AES-256, generador, códigos 2FA y avisos de contraseñas débiles o repetidas.
- 🤖 **AstroAI**: chat de IA privado con modelos que funcionan sin internet en tu equipo (te recomienda los adecuados para tu PC) o con tu clave de Claude, ChatGPT, Gemini y otros.
- ✉️ **AstroMail**: correo de Gmail, Yahoo, iCloud y cualquier servidor IMAP/SMTP, con bloqueo de rastreadores y contraseñas cifradas.
- 📕 **AstroPDF**: lector y editor de PDF para resaltar, anotar, firmar, combinar, dividir y reordenar páginas.
- 🧩 **AstroBoard**: pizarra infinita con notas adhesivas, formas, conectores, dibujo libre y plantillas.
- 🎬 **AstroClip**: editor de video con línea de tiempo multipista, textos animados, filtros, fundidos y música.
- 🎨 **AstroPhoto**: editor de fotos con capas, modos de fusión, selecciones, pinceles con presión, ajustes y filtros.
- 🖌️ **AstroDraw**: diseño gráfico al estilo Canva con plantillas, tipografías, formas, iconos e imágenes; exporta a PNG, JPG y PDF.
- 🎙️ **AstroAudio**: grabadora y editor de audio con efectos y exportación a WAV y MP3.
- 💶 **AstroFinance**: finanzas personales con cuentas, presupuestos, movimientos periódicos, gráficos e importación CSV/Excel.

Todo funciona en tu equipo: tus archivos nunca se suben a ningún servidor.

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
