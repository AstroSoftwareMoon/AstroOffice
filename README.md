<p align="center">
  <img src="docs/images/banner.png" alt="AstroOffice — Tu universo de productividad" width="100%">
</p>

<p align="center">
  <b>🇪🇸 Español</b> · <a href="README.en.md">🇬🇧 English</a>
</p>

<p align="center">
  <b>Suite ofimática y creativa, moderna, gratuita y de código abierto.</b><br>
  Procesador de textos · Hojas de cálculo · Presentaciones · Notas · Correo · Contactos · Agenda · Tareas · Contraseñas · Chat de IA · PDF · Pizarra · Video · Fotos · Diseño gráfico · Audio · Finanzas<br>
  Para <b>Windows</b>, <b>macOS</b> y <b>Linux</b> · Modo <b>claro y oscuro</b> · En <b>español</b> e <b>inglés</b>
</p>

<p align="center">
  <a href="https://github.com/AstroSoftwareMoon/AstroOffice/releases/latest"><b>⬇️ Descargar AstroOffice</b></a> ·
  <a href="#-el-instalador">El instalador</a> ·
  <a href="#-las-aplicaciones">Las apps</a> ·
  <a href="#-desarrollo">Desarrollo</a> ·
  <a href="README.en.md">🇬🇧 English</a>
</p>

---

## ⬇️ Descarga

Todo se publica en **[GitHub Releases](https://github.com/AstroSoftwareMoon/AstroOffice/releases/latest)**. Tienes dos opciones:

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| **🚀 Instalador completo** (eliges qué apps instalar) | `AstroOffice-Setup-<versión>-win-x64.exe` | `AstroOffice-Setup-<versión>-mac-arm64.dmg` / `-x64.dmg` | `AstroOffice-Setup-<versión>-linux-x86_64.AppImage` |
| **📦 Cada app por separado** | `AstroWriter-Setup-<versión>-win-x64.exe`, … | `AstroWriter-<versión>-mac-arm64.dmg`, … | `AstroWriter-<versión>-linux-x86_64.AppImage`, … |

Cada versión incluye `SHA256SUMS.txt`; el instalador comprueba automáticamente la integridad de todo lo que descarga.

> ⏳ Los archivos de una versión nueva se compilan después de publicarla y tardan **unos 20 minutos** en aparecer. Si un enlace da error 404 justo tras una publicación, espera unos minutos y vuelve a intentarlo (la página de la versión lo indica mientras tanto).

> Los binarios aún no están firmados digitalmente. En **Windows**, si SmartScreen avisa, pulsa *Más información → Ejecutar de todas formas*. En **macOS**, la primera vez abre la app con *clic derecho → Abrir*.

## 🚀 El instalador

Un asistente al estilo de los grandes paquetes creativos: eliges exactamente qué quieres instalar y él se encarga de descargarlo, verificarlo e integrarlo en tu sistema.

<p align="center">
  <img src="docs/images/installer-welcome.png" width="49%" alt="Bienvenida del instalador">
  <img src="docs/images/installer.png" width="49%" alt="Selección de componentes">
</p>

- **Selección por componentes** con tarjetas, tamaños de descarga y espacio en disco, y atajos *Todo / Oficina / Creativo*.
- **Descarga desde GitHub Releases** de la versión que elijas (estable o preliminar), con reintentos y **verificación SHA-256**.
- **Modo sin conexión**: si junto al instalador hay una carpeta `packages/` con los `.zip` de las apps, los usa directamente.
- **Sin permisos de administrador**: instala para tu usuario (`%LOCALAPPDATA%\Programs\AstroOffice`, `~/Applications/AstroOffice` o `~/.local/share/AstroOffice`).
- **Integración con el sistema**: accesos directos en el escritorio y en el menú Inicio/aplicaciones, asociación de tipos de archivo y entrada en *Agregar o quitar programas* de Windows.
- **Launcher «AstroOffice»**: el instalador se queda instalado como launcher. Desde él abres tus apps, instalas otras, ves las novedades, **actualizas** (también el propio launcher) y **desinstalas** apps sueltas o todo AstroOffice.
- Cada tarjeta tiene un enlace **«Descargar por separado»** al instalador independiente de esa app.

<p align="center">
  <img src="docs/images/launcher.png" width="49%" alt="Launcher de AstroOffice">
  <img src="docs/images/launcher-dark.png" width="49%" alt="Launcher de AstroOffice en modo oscuro">
</p>

El **launcher** te saluda con tus apps recientes, un **buscador** (Ctrl+F, Intro abre la primera), filtros *Instaladas / Oficina / Creatividad*, tarjetas con el color de cada app y un menú (también con clic derecho) para **abrir, mostrar en la carpeta, reparar o desinstalar**. Abajo, *Descubre más apps* te deja instalar con un clic las que todavía no tienes.

## ✨ Las aplicaciones

<p align="center"><img src="docs/images/icons.png" alt="Iconos de las apps" width="90%"></p>

### 📝 AstroWriter — procesador de textos
<img src="docs/images/writer.png" alt="AstroWriter" width="100%">

Página real (A4, Carta, Oficio; vertical u horizontal), **plantillas** (informe, carta, currículum, acta, trabajo académico), temas de documento, estilos de título, tablas con barra contextual, imágenes ajustables, listas de tareas, citas, bloques de código, **índice automático**, saltos de página, buscar y reemplazar con resaltado, esquema lateral, contador de palabras, **lectura en voz alta**, modo enfoque, corrección ortográfica, recuperación automática y paleta de comandos.
**Abre** `.awd`, `.docx`, `.html`, `.md`, `.txt` · **Exporta** a **Word (.docx)**, **PDF**, HTML, Markdown y texto.

### 📊 AstroSheets — hojas de cálculo
<img src="docs/images/sheets.png" alt="AstroSheets" width="100%">

Motor de fórmulas propio con **más de 80 funciones en español y en inglés** (`SUMA`/`SUM`, `SI`/`IF`, `BUSCARV`/`VLOOKUP`, `BUSCARX`, `SUMAR.SI.CONJUNTO`, `PAGO`, fechas, texto…), separadores `;` o `,`, referencias absolutas y entre hojas, autocompletado de funciones, selección de referencias con el ratón, **relleno inteligente** (series, días, meses), varias hojas, formatos de número (moneda, %, fecha…), bordes, **formato condicional** (escalas de color, barras de datos), **gráficos** (columnas, barras, líneas, circular, anillo, radar, polar), ordenar, quitar duplicados, inmovilizar paneles, suma/promedio de la selección en la barra de estado.
**Tabla de datos** (una por hoja): cabecera con filtros, tipo y validación por columna (número, moneda, fecha, lista de opciones, valores únicos), filas alternas, fila de totales, fórmula de columna, la fila activa como formulario y fórmulas con el nombre de la columna (`=SUMA(Ventas[Importe])`, `=[@Precio]*[@Unidades]`, la misma sintaxis que las tablas de Excel). **Varios libros abiertos a la vez en pestañas** (en la barra de título). **Panel lateral** con gestor de hojas (buscar, reordenar arrastrando, colores, ocultar), opciones de la tabla y **tamaño fijo de la hoja** opcional.
**Abre y exporta** `.asx`, **Excel (.xlsx, con fórmulas y estilos)** y CSV · exporta a PDF. Lo nuevo se guarda en el .xlsx con elementos propios de Excel (autofiltro, validación de datos, columnas y hojas ocultas, color de pestaña, nombres definidos), así que no se pierde compatibilidad.

### 🎞️ AstroSlides — presentaciones
<img src="docs/images/slides.png" alt="AstroSlides" width="100%">

8 temas, diseños de diapositiva, cuadros de texto, formas, imágenes, iconos y tablas; mover, redimensionar y **girar** con guías inteligentes; panel de propiedades; fondos de color, degradado o imagen; 6 **transiciones**; notas del orador; **modo presentación** a pantalla completa y **vista del moderador** con cronómetro.
**Abre** archivos de **PowerPoint (.pptx)** y **exporta** a PowerPoint con notas y transiciones, y a **PDF**.

### 🗒️ AstroNotes — notas en Markdown
<img src="docs/images/notes.png" alt="AstroNotes" width="100%">

Cuadernos con colores, **#etiquetas** automáticas, favoritas, notas fijadas, papelera, búsqueda instantánea con resaltado, tareas con barra de progreso, vista **editar / dividida / previa**, continuación automática de listas, exportación a Markdown, HTML y PDF y copias de seguridad.

### ✉️ AstroMail — correo electrónico
<img src="docs/images/mail.png" alt="AstroMail" width="100%">

Conecta **Gmail, Yahoo, iCloud, Zoho, GMX, Fastmail** o cualquier servidor **IMAP/SMTP**. Varias cuentas, carpetas con contadores de no leídos, búsqueda en el servidor, filtros (no leídos, destacados, con adjuntos), lectura segura en un marco aislado con **bloqueo de imágenes remotas que se usan para rastrearte**, adjuntos, redacción con formato, firmas, responder / responder a todos / reenviar con el hilo correcto, arrastrar correos a carpetas, atajos de teclado (R, A, F, E, S…) y avisos de correo nuevo. Las contraseñas se guardan **cifradas con el llavero del sistema**. Incluye una bandeja de demostración para probarlo sin cuenta.

> Para Gmail, Yahoo e iCloud necesitas una **contraseña de aplicación** (la app te explica cómo crearla). Las cuentas personales de Outlook/Hotmail exigen inicio de sesión de Microsoft (OAuth), que todavía no está soportado.

### 📅 AstroAgenda — agenda y calendario
<img src="docs/images/agenda.png" alt="AstroAgenda" width="100%">

Vistas de **día, semana, mes y lista**, mini calendario, varios **calendarios de colores** que puedes mostrar u ocultar, eventos de **día completo** y con hora, **repeticiones** (diarias, semanales, mensuales y anuales, con fecha de fin y opción de eliminar solo una), **recordatorios** con aviso del sistema, crear eventos **arrastrando** en la cuadrícula y moverlos o alargarlos con el ratón, búsqueda, línea de la hora actual, atajos (T, D, W, M, L) e **importación/exportación .ics** compatible con Google Calendar, Outlook y Apple Calendar.

### ✅ AstroTasks — tareas y proyectos
<img src="docs/images/tasks.png" alt="AstroTasks" width="100%">

Vistas **Hoy**, **Próximas**, **Importantes** y por **proyecto** (con color), **subtareas** con progreso, fechas y horas de vencimiento, **prioridades**, **#etiquetas**, notas, tareas que **se repiten** (cada día, laborables, semanal, mensual…), **recordatorios** con aviso del sistema y vista de **tablero** tipo Kanban para arrastrar tareas entre columnas. La **entrada rápida** entiende lenguaje natural: «Llamar al dentista mañana a las 10 !1 #salud». Deshacer, búsqueda, atajos de teclado e importación/exportación de listas.

### 📇 AstroContacts — contactos
<img src="docs/images/contacts.png" alt="AstroContacts" width="100%">

Libreta de contactos con **foto**, varios teléfonos, correos y direcciones (con enlace al mapa), empresa y cargo, web, **cumpleaños** con edad y aviso del próximo, notas, **favoritos** y **grupos** de colores (arrastra un contacto a un grupo). Búsqueda por nombre, empresa, correo o parte del número, índice alfabético, botones para **llamar, escribir o abrir la web**, detector y fusión de **duplicados**, deshacer e **importación/exportación vCard (.vcf)** y **CSV** compatible con Google Contacts, Outlook, iPhone y Android.

### 🔐 AstroVault — gestor de contraseñas
<img src="docs/images/vault.png" alt="AstroVault" width="100%">

Tus contraseñas, **tarjetas**, redes **Wi-Fi** y **notas seguras**, cifradas con **AES-256-GCM** y una **contraseña maestra** (derivada con PBKDF2 de 600 000 iteraciones). Nada sale de tu equipo y nadie puede recuperarla por ti, ni siquiera nosotros. **Generador** de contraseñas y de frases fáciles de recordar, **códigos 2FA** (TOTP) con cuenta atrás, panel de **salud** que avisa de contraseñas **débiles, repetidas o antiguas**, historial de contraseñas, el portapapeles **se borra solo**, **bloqueo automático** por inactividad, copias de seguridad cifradas e **importación** desde Chrome, Firefox, Edge, Bitwarden, 1Password y LastPass.

### 🤖 AstroAI — chat de IA privado
<img src="docs/images/ai.png" alt="AstroAI" width="100%">

Chatea con inteligencia artificial **sin internet y sin que nada salga de tu equipo**. AstroAI mira tu memoria, procesador y gráfica y te **recomienda los modelos que mejor van en tu PC** (Qwen, Llama, Gemma, Mistral, DeepSeek, gpt-oss…); se descargan con un clic junto con el motor [llama.cpp](https://github.com/ggml-org/llama.cpp), que usa tu gráfica si la tienes. Puedes instalar **cualquier modelo GGUF de Hugging Face**, añadir un archivo `.gguf` que ya tengas o usar los modelos de **Ollama** y **LM Studio**. Si prefieres la nube, conecta tu propia clave de **Anthropic (Claude), OpenAI, Google Gemini, Mistral, Groq, OpenRouter, DeepSeek, xAI** o cualquier servidor compatible con OpenAI: las claves se guardan **cifradas con el llavero del sistema**. Respuestas en directo con Markdown, tablas y código, razonamiento plegable, adjuntar archivos de texto, instrucciones por conversación, historial con búsqueda y exportación a Markdown.

### 📕 AstroPDF — lector y editor de PDF
<img src="docs/images/pdf.png" alt="AstroPDF" width="100%">

Lectura fluida con **miniaturas**, índice (marcadores), zoom y **modo nocturno**; **búsqueda** en todo el documento con lista de resultados; texto seleccionable para copiar. **Anota**: resaltar (arrastrando o sobre el texto seleccionado), subrayar, tachar, cuadros de texto, dibujo a mano alzada, rectángulos, elipses, flechas, corrector para tapar contenido, imágenes y **firmas** (dibujadas o escritas, guardadas solo en tu equipo). **Organiza páginas**: arrastra para reordenar, gira, duplica, elimina, inserta páginas en blanco, **combina** varios PDF, crea un PDF **a partir de imágenes**, **extrae** rangos y **divide** en varios archivos. Exporta páginas a PNG, el texto a .txt, imprime, optimiza el tamaño y edita las propiedades (título, autor…). Abre PDF protegidos con contraseña.

### 🧩 AstroBoard — pizarra infinita y diagramas
<img src="docs/images/board-dark.png" alt="AstroBoard" width="100%">

Lienzo **infinito** con zoom y desplazamiento suaves: **notas adhesivas** de colores, formas (rectángulo, elipse, rombo) con texto, textos libres, **conectores** rectos o curvos que siguen a los elementos al moverlos (con flechas, línea discontinua y etiquetas), **lápiz** y borrador, **secciones** que arrastran su contenido e **imágenes** (pegar, arrastrar o insertar). Selección múltiple con recuadro, duplicar, copiar y pegar, ordenar capas, atajos de teclado y **plantillas** (Kanban, lluvia de ideas, diagrama de flujo, retrospectiva, mapa de proyecto). Guarda en `.aboard` y exporta a **PNG** (también con fondo transparente o solo la selección), **SVG** y **PDF**.

### 🎬 AstroClip — editor de video
<img src="docs/images/clip-dark.png" alt="AstroClip" width="100%">

**Línea de tiempo multipista** (video, superposición, texto, audio y música), recortar arrastrando los bordes, **dividir** en el cabezal, imán de ajuste, zoom de la línea de tiempo, **textos animados** (título, subtítulo, tercio inferior, neón, máquina de escribir…), **filtros** y ajustes de color, efecto Ken Burns opcional, **transiciones de entrada y salida** (deslizar, zoom, barrido, giro, desenfoque), **velocidad** de 0,25× a 4×, rotación, fundidos, volumen por clip, formatos **16:9, 9:16, 1:1 y 4:5** y exportación de video (**WebM/MP4**) y de fotogramas en PNG. Todo se procesa en tu equipo: nada se sube a internet.

### 🎨 AstroPhoto — editor de fotos (tu «Photoshop»)
<img src="docs/images/photo-dark.png" alt="AstroPhoto" width="100%">

**Capas** con 16 **modos de fusión**, opacidad, bloqueo y miniaturas; selecciones **rectangular, elíptica, lazo y varita mágica** (invertir, capa vía copiar, recortar); **tampón de clonar**; **transformar capa** (escala, rotación, volteo); efectos de **sombra paralela** y **contorno**; **pincel y borrador** con dureza, flujo y **presión del lápiz**; bote de pintura con tolerancia; **degradados** lineales y radiales; formas; texto; cuentagotas; herramienta de recorte con guías de tercios; **ajustes** (brillo/contraste, tono/saturación, exposición y temperatura, niveles, intensidad…) con vista previa en directo; **filtros** (desenfoque, enfocar, pixelar, ruido, viñeta, umbral, posterizar, relieve, bordes); rotar, voltear, tamaño de imagen y de lienzo; **historial** navegable; pegar imágenes del portapapeles; exporta a **PNG, JPG y WebP** y guarda proyectos con capas (`.aph`).

### 🖌️ AstroDraw — diseño gráfico (tu «Canva»)
<img src="docs/images/draw.png" alt="AstroDraw" width="100%">

Elige un **tamaño** (publicación y historia de Instagram, miniatura de YouTube, póster, tarjeta de visita, presentación, A4…) o empieza desde una **plantilla** (miniatura, cita, póster de evento, tarjeta de visita, invitación, oferta, historia). Textos con **13 tipografías**, contorno, sombra, fondo y espaciado; **formas** (rectángulo, círculo, estrella, corazón, flechas, manchas…) con color o **degradado**; **iconos**; **imágenes** con filtros (B/N, sepia, vívido, cálido, frío…), brillo, contraste y desenfoque, y recorte circular; fondos de color, degradado o imagen; **capas** que se reordenan arrastrando, bloquear y ocultar; guías inteligentes, girar, alinear, selección múltiple con recuadro, copiar y pegar (también imágenes del portapapeles) y deshacer. Cambia el tamaño del diseño cuando quieras, guarda en `.adraw` y **descarga en PNG** (con fondo transparente), **JPG** o **PDF** a 1×, 2× o 3×.

### 🎙️ AstroAudio — grabadora y editor de audio
<img src="docs/images/audio-dark.png" alt="AstroAudio" width="100%">

**Graba** del micrófono (eliges cuál) viendo la onda en directo, o abre **MP3, WAV, OGG, M4A, FLAC, WebM**… Forma de onda con regla, **zoom** (Ctrl+rueda) y vista general; selecciona arrastrando y **corta, copia, pega, borra, recorta** o silencia. **Efectos** con escucha previa antes de aplicarlos: fundido de entrada y salida, normalizar, volumen, **ecualizador**, **eco**, **reverb**, velocidad, invertir, **reducción de ruido**, quitar zumbido y **quitar silencios**. Genera tonos o silencio, inserta otros archivos, reproduce en bucle y exporta a **WAV** o **MP3** (todo el audio o solo la selección).

### 💶 AstroFinance — finanzas personales
<img src="docs/images/finance.png" alt="AstroFinance" width="100%">

**Resumen del mes** con ingresos, gastos, ahorro y saldo total, gráfico de **gastos por categoría** y de los **últimos 12 meses**. Varias **cuentas** (banco, efectivo, tarjeta… con su color e icono) y transferencias entre ellas, **categorías** con icono y color, **presupuestos** mensuales con barra de progreso y aviso al pasarte, **movimientos periódicos** (nómina, alquiler, suscripciones) que se añaden solos, búsqueda y filtros. **Importa** el CSV de tu banco (detecta columnas, fechas y la coma decimal), **exporta** a CSV y **Excel (.xlsx)** y haz copias de seguridad (`.afin`). Empieza vacía: solo tus datos, solo en tu equipo.

## 🌍 Idiomas

Todas las apps, el instalador y el launcher están en **español** y en **inglés**. La primera vez se usa el idioma de tu sistema (español si tu sistema está en español; inglés en cualquier otro caso), y puedes cambiarlo cuando quieras:

- en cualquier app: **Acerca de → Idioma**, o la paleta de comandos (`Ctrl+Shift+P` → «Idioma»);
- en el launcher: **Ajustes → Idioma**; en el instalador, el botón de idioma de la primera pantalla.

El idioma es común a toda la suite (se guarda en la carpeta de datos de AstroOffice) y la app se reinicia para aplicarlo. Se adaptan también las fechas, los números, las plantillas y los nombres de las funciones de AstroSheets (en inglés se escriben `=SUM(A1:A3)`, `=IF(…)`, etc.; los nombres en español siguen funcionando). Tus documentos nunca se traducen.

## 🌗 Modo claro y oscuro

Todas las apps siguen el tema del sistema y se pueden cambiar con el botón ☀️/🌙 de la barra de título (automático → claro → oscuro).

<p align="center">
  <img src="docs/images/writer-dark.png" width="49%" alt="AstroWriter en modo oscuro">
  <img src="docs/images/sheets-dark.png" width="49%" alt="AstroSheets en modo oscuro">
  <img src="docs/images/slides-dark.png" width="49%" alt="AstroSlides en modo oscuro">
  <img src="docs/images/notes-dark.png" width="49%" alt="AstroNotes en modo oscuro">
  <img src="docs/images/mail-dark.png" width="49%" alt="AstroMail en modo oscuro">
  <img src="docs/images/agenda-dark.png" width="49%" alt="AstroAgenda en modo oscuro">
  <img src="docs/images/tasks-dark.png" width="49%" alt="AstroTasks en modo oscuro">
  <img src="docs/images/contacts-dark.png" width="49%" alt="AstroContacts en modo oscuro">
  <img src="docs/images/vault-dark.png" width="49%" alt="AstroVault en modo oscuro">
  <img src="docs/images/ai-dark.png" width="49%" alt="AstroAI en modo oscuro">
  <img src="docs/images/pdf-dark.png" width="49%" alt="AstroPDF en modo oscuro">
  <img src="docs/images/board.png" width="49%" alt="AstroBoard en modo claro">
  <img src="docs/images/photo.png" width="49%" alt="AstroPhoto en modo claro">
  <img src="docs/images/clip.png" width="49%" alt="AstroClip en modo claro">
  <img src="docs/images/draw-dark.png" width="49%" alt="AstroDraw en modo oscuro">
  <img src="docs/images/audio.png" width="49%" alt="AstroAudio en modo claro">
  <img src="docs/images/finance-dark.png" width="49%" alt="AstroFinance en modo oscuro">
  <img src="docs/images/launcher-dark.png" width="49%" alt="Launcher en modo oscuro">
</p>

## ⌨️ Atajos comunes

| Atajo | Acción |
| --- | --- |
| `Ctrl+Shift+P` / `Ctrl+K` | Paleta de comandos (busca cualquier acción) |
| `Ctrl+N` · `Ctrl+O` · `Ctrl+S` | Nuevo · Abrir · Guardar |
| `Ctrl+Z` · `Ctrl+Y` | Deshacer · Rehacer |
| `Ctrl+F` · `Ctrl+H` | Buscar · Reemplazar |
| `F5` (Slides) · `Espacio` (Clip) | Presentar · Reproducir |
| `B` `E` `M` `L` `G` `T` (Photo) | Pincel, borrador, selección, lazo, bote, texto… |

En macOS usa `⌘` en lugar de `Ctrl`.

## 🔒 Privacidad y seguridad

- Todo funciona **sin conexión** y tus documentos nunca salen de tu equipo. Las únicas conexiones son las del instalador a GitHub Releases, las de AstroMail a tu propio proveedor de correo y, en AstroAI, la descarga de modelos (Hugging Face y GitHub) y las APIs en la nube que tú conectes. Los modelos locales de AstroAI funcionan solo en `127.0.0.1`.
- AstroVault cifra todo con AES-256-GCM antes de guardarlo; sin tu contraseña maestra los datos no se pueden leer.
- Las ventanas usan `contextIsolation`, `sandbox` y una política CSP estricta; el contenido pegado o importado se sanea con DOMPurify.
- El instalador extrae los paquetes de forma segura (bloquea rutas y enlaces simbólicos maliciosos) y verifica SHA-256.

## 🛠️ Desarrollo

Requisitos: **Node.js 22** y npm.

```bash
npm install
npm run start:writer     # también: start:sheets, start:slides, start:notes, start:mail, start:contacts, start:agenda, start:tasks, start:vault, start:ai, start:pdf, start:board, start:clip, start:photo, start:draw, start:audio, start:finance, start:installer
npm test                 # pruebas del motor de fórmulas + pruebas de extremo a extremo (en Linux: xvfb-run -a npm test)
npm run dist             # compila y empaqueta todas las apps y el instalador para tu sistema operativo
```

Estructura:

```
src/
  shared/      sistema de diseño, iconos de marca, componentes (cinta, menús, diálogos…)
  main/        proceso principal común (ventanas, archivos, PDF, seguridad) y preload
  apps/        writer · sheets · slides · notes · mail · contacts · agenda · tasks · vault · ai · pdf · board · clip · photo · draw · audio · finance
  installer/   instalador modular (descargas, verificación, extracción, accesos directos)
scripts/       build (esbuild), package (electron-builder), iconos, capturas, pruebas, notas de versión
.github/       flujo de publicación en GitHub Releases (Windows, macOS y Linux)
```

### Idiomas

La interfaz se escribe en español y la traducción al inglés vive en `src/shared/i18n/*.tsv` (una línea por texto: `español<TAB>inglés`, con huecos `{0}`, `{1}`… para los valores). `npm run build` los compila en `src/shared/i18n-en.json`. Para buscar textos de la interfaz que aún no tienen traducción:

```bash
node scripts/i18n-extract.mjs --missing
ASTRO_LANG=en npm run start:writer   # fuerza un idioma al probar (es | en)
```

El contenido del usuario no se traduce: las zonas editables y las marcadas con `data-i18n-skip` se dejan tal cual. Las capturas del README se generan con `xvfb-run -a node scripts/screenshots.cjs` (con `ASTRO_LANG=en`, las de inglés, en `docs/images/en`).

### Compilación automática

Cada cambio que se sube al repositorio se compila automáticamente en **Windows, macOS y Linux** con GitHub Actions; los instaladores resultantes se pueden descargar durante 14 días desde la pestaña **Actions** (sección *Artifacts* de cada ejecución).

### Publicar una versión

```bash
git tag v1.0.0
git push origin v1.0.0
```

GitHub Actions compila en **Windows, macOS (Intel y Apple Silicon) y Linux**, genera para cada app su instalador propio y su `.zip`, crea el instalador completo `AstroOffice-Setup`, calcula `SHA256SUMS.txt` y lo publica todo en Releases con una tabla de descargas. Si un sistema no llega a compilarse (por ejemplo, porque GitHub no tiene equipos Mac libres), se publican igualmente los archivos de los demás y la página de la versión avisa de cuáles faltan; con *Re-run failed jobs* en la pestaña Actions se añaden después. Y si la publicación no llega a hacerse, *Actions → Publicar archivos ya compilados* sube a una versión ya creada los archivos de otra ejecución del mismo commit, sin volver a compilar.

## 🇬🇧 In English

📖 **[Read the full README in English](README.en.md)**

**AstroOffice** is a free, open-source office and creative suite for **Windows, macOS and Linux**, with light and dark mode, and it is **fully available in English**: word processor, spreadsheets, presentations, Markdown notes, email, contacts, calendar, tasks, password manager, private AI chat, PDF editor, infinite whiteboard, personal finance, video editor, photo editor, graphic design and audio editor.

- **Download** the latest version from **[GitHub Releases](https://github.com/AstroSoftwareMoon/AstroOffice/releases/latest)**. On Windows, get `AstroOffice-Setup-<version>-win-x64.exe`: it lets you pick which apps to install and stays installed as the *AstroOffice* launcher (open, update, repair or uninstall your apps). Every app can also be downloaded on its own.
- **Language:** the apps follow your system language. To switch, use *About → Language* or the command palette (`Ctrl+Shift+P` → “Language”) in any app, *Settings → Language* in the launcher, or the language button on the installer's first screen.
- **Just released?** The files of a new version are built after it is published and take **about 20 minutes** to appear. If a download link returns a 404 error right after a release, wait a few minutes and try again.
- The binaries are not code-signed yet: on Windows, if SmartScreen warns you, click *More info → Run anyway*; on macOS, open the app the first time with *right-click → Open*.
- Everything runs on your computer: your files are never uploaded anywhere.

## 📄 Licencia

[MIT](LICENSE) © 2026 AstroSoftwareMoon
