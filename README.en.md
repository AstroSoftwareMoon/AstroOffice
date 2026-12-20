<p align="center">
  <img src="docs/images/en/banner.png" alt="AstroOffice — Your productivity universe" width="100%">
</p>

<p align="center">
  <a href="README.md">🇪🇸 Español</a> · <b>🇬🇧 English</b>
</p>

<p align="center">
  <b>A modern, free and open-source office and creative suite.</b><br>
  Word processor · Spreadsheets · Presentations · Notes · Email · Contacts · Calendar · Tasks · Passwords · AI chat · PDF · Whiteboard · Video · Photos · Graphic design · Audio · Finance<br>
  For <b>Windows</b>, <b>macOS</b> and <b>Linux</b> · <b>Light and dark</b> mode · In <b>English</b> and <b>Spanish</b>
</p>

<p align="center">
  <a href="https://github.com/AstroSoftwareMoon/AstroOffice/releases/latest"><b>⬇️ Download AstroOffice</b></a> ·
  <a href="#-the-installer">The installer</a> ·
  <a href="#-the-apps">The apps</a> ·
  <a href="#-development">Development</a>
</p>

---

## ⬇️ Download

Everything is published on **[GitHub Releases](https://github.com/AstroSoftwareMoon/AstroOffice/releases/latest)**. You have two options:

| | Windows | macOS | Linux |
| --- | --- | --- | --- |
| **🚀 Full installer** (you choose which apps to install) | `AstroOffice-Setup-<version>-win-x64.exe` | `AstroOffice-Setup-<version>-mac-arm64.dmg` / `-x64.dmg` | `AstroOffice-Setup-<version>-linux-x86_64.AppImage` |
| **📦 Each app separately** | `AstroWriter-Setup-<version>-win-x64.exe`, … | `AstroWriter-<version>-mac-arm64.dmg`, … | `AstroWriter-<version>-linux-x86_64.AppImage`, … |

Every release includes `SHA256SUMS.txt`; the installer automatically verifies the integrity of everything it downloads.

> ⏳ The files of a new release are built after it is published and take **about 20 minutes** to appear. If a link returns a 404 error right after a release, wait a few minutes and try again (the release page says so in the meantime).

> The binaries are not digitally signed yet. On **Windows**, if SmartScreen warns you, click *More info → Run anyway*. On **macOS**, open the app the first time with *right-click → Open*.

## 🚀 The installer

A wizard in the style of the big creative suites: you choose exactly what you want to install, and it downloads, verifies and integrates it into your system.

<p align="center">
  <img src="docs/images/en/installer-welcome.png" width="49%" alt="Installer welcome screen">
  <img src="docs/images/en/installer.png" width="49%" alt="Choosing the apps to install">
</p>

- **Component selection** with cards, download sizes and disk space, plus *All / Office / Creative* shortcuts.
- **Downloads from GitHub Releases** for the version you choose (stable or pre-release), with retries and **SHA-256 verification**.
- **Offline mode**: if there is a `packages/` folder with the apps' `.zip` files next to the installer, it uses them directly.
- **No administrator rights needed**: it installs for your user (`%LOCALAPPDATA%\Programs\AstroOffice`, `~/Applications/AstroOffice` or `~/.local/share/AstroOffice`).
- **System integration**: shortcuts on the desktop and in the Start/applications menu, file type associations and an entry in Windows *Add or remove programs*.
- **The “AstroOffice” launcher**: the installer stays installed as a launcher. From it you open your apps, install others, see what's new, **update** (the launcher itself too) and **uninstall** single apps or the whole of AstroOffice.
- Each card has a **“Download separately”** link to that app's standalone installer.

<p align="center">
  <img src="docs/images/en/launcher.png" width="49%" alt="AstroOffice launcher">
  <img src="docs/images/en/launcher-dark.png" width="49%" alt="AstroOffice launcher in dark mode">
</p>

The **launcher** greets you with your recent apps, a **search box** (Ctrl+F; Enter opens the first result), *Installed / Office / Creativity* filters, cards in each app's color and a menu (also on right-click) to **open, show in folder, repair or uninstall**. Below, *Discover more apps* lets you install the ones you don't have yet with one click.

## ✨ The apps

<p align="center"><img src="docs/images/icons.png" alt="App icons" width="90%"></p>

### 📝 AstroWriter — word processor
<img src="docs/images/en/writer.png" alt="AstroWriter" width="100%">

Real pages (A4, Letter, Legal; portrait or landscape), **templates** (report, letter, résumé, minutes, academic paper), document themes, heading styles, tables with a contextual toolbar, resizable images, task lists, quotes, code blocks, **automatic table of contents**, page breaks, find and replace with highlighting, side outline, word count, **read aloud**, focus mode, spell checking, automatic recovery and a command palette.
**Opens** `.awd`, `.docx`, `.html`, `.md`, `.txt` · **Exports** to **Word (.docx)**, **PDF**, HTML, Markdown and plain text.

### 📊 AstroSheets — spreadsheets
<img src="docs/images/en/sheets.png" alt="AstroSheets" width="100%">

Its own formula engine with **more than 80 functions in English and Spanish** (`SUM`/`SUMA`, `IF`/`SI`, `VLOOKUP`/`BUSCARV`, `XLOOKUP`, `SUMIFS`, `PMT`, dates, text…), `,` or `;` separators, absolute and cross-sheet references, function autocomplete, picking references with the mouse, **smart fill** (series, days, months), multiple sheets, number formats (currency, %, date…), borders, **conditional formatting** (color scales, data bars), **charts** (column, bar, line, pie, doughnut, radar, polar), sorting, removing duplicates, freezing panes, and the sum/average of the selection in the status bar.
**Data table** (one per sheet): header with filters, type and validation per column (number, currency, date, option list, unique values), banded rows, a totals row, column formulas, the active row as a form, and formulas that use the column name (`=SUM(Sales[Amount])`, `=[@Price]*[@Units]`, the same syntax as Excel tables). **Several workbooks open at once in tabs** (in the title bar). A **side panel** with a sheet manager (search, drag to reorder, colors, hide), table options and an optional **fixed sheet size**.
**Opens and exports** `.asx`, **Excel (.xlsx, with formulas and styles)** and CSV · exports to PDF. The new features are saved in .xlsx with Excel's own building blocks (AutoFilter, data validation, hidden columns and sheets, tab color, defined names), so compatibility is kept.

### 🎞️ AstroSlides — presentations
<img src="docs/images/en/slides.png" alt="AstroSlides" width="100%">

8 themes, slide layouts, text boxes, shapes, images, icons and tables; move, resize and **rotate** with smart guides; a properties panel; color, gradient or image backgrounds; 6 **transitions**; speaker notes; full-screen **presentation mode** and **presenter view** with a timer.
**Opens** **PowerPoint (.pptx)** files and **exports** to PowerPoint with notes and transitions, and to **PDF**.

### 🗒️ AstroNotes — Markdown notes
<img src="docs/images/en/notes.png" alt="AstroNotes" width="100%">

Color-coded notebooks, automatic **#tags**, favorites, pinned notes, trash, instant search with highlighting, tasks with a progress bar, **edit / split / preview** views, automatic list continuation, export to Markdown, HTML and PDF, and backups.

### ✉️ AstroMail — email
<img src="docs/images/en/mail.png" alt="AstroMail" width="100%">

Connect **Gmail, Yahoo, iCloud, Zoho, GMX, Fastmail** or any **IMAP/SMTP** server. Multiple accounts, folders with unread counts, server-side search, filters (unread, starred, with attachments), safe reading in an isolated frame that **blocks the remote images used to track you**, attachments, rich-text composing, signatures, reply / reply all / forward with the right thread, dragging messages to folders, keyboard shortcuts (R, A, F, E, S…) and new mail notifications. Passwords are stored **encrypted with the system keychain**. It includes a demo inbox so you can try it without an account.

> For Gmail, Yahoo and iCloud you need an **app password** (the app explains how to create one). Personal Outlook/Hotmail accounts require Microsoft sign-in (OAuth), which is not supported yet.

### 📅 AstroAgenda — planner and calendar
<img src="docs/images/en/agenda.png" alt="AstroAgenda" width="100%">

**Day, week, month and list** views, a mini calendar, several **color-coded calendars** you can show or hide, **all-day** and timed events, **recurring events** (daily, weekly, monthly and yearly, with an end date and the option to delete a single occurrence), **reminders** with system notifications, creating events by **dragging** on the grid and moving or resizing them with the mouse, search, a current-time line, shortcuts (T, D, W, M, L) and **.ics import/export** compatible with Google Calendar, Outlook and Apple Calendar.

### ✅ AstroTasks — tasks and projects
<img src="docs/images/en/tasks.png" alt="AstroTasks" width="100%">

**Today**, **Upcoming**, **Important** and per-**project** views (with colors), **subtasks** with progress, due dates and times, **priorities**, **#tags**, notes, **repeating** tasks (daily, weekdays, weekly, monthly…), **reminders** with system notifications and a Kanban-style **board** to drag tasks between columns. **Quick entry** understands natural language: "Call the dentist tomorrow at 10 !1 #health". Undo, search, keyboard shortcuts and list import/export.

### 📇 AstroContacts — contacts
<img src="docs/images/en/contacts.png" alt="AstroContacts" width="100%">

An address book with **photos**, several phones, emails and addresses (with a map link), company and job title, website, **birthdays** with age and a reminder of the next one, notes, **favorites** and color **groups** (drag a contact onto a group). Search by name, company, email or part of a number, an alphabetical index, buttons to **call, email or open the website**, a **duplicate** finder with merge, undo and **vCard (.vcf)** and **CSV** import/export compatible with Google Contacts, Outlook, iPhone and Android.

### 🔐 AstroVault — password manager
<img src="docs/images/en/vault.png" alt="AstroVault" width="100%">

Your passwords, **cards**, **Wi-Fi** networks and **secure notes**, encrypted with **AES-256-GCM** and a **master password** (derived with 600,000 PBKDF2 iterations). Nothing leaves your computer and nobody can recover it for you, not even us. Password and memorable passphrase **generator**, **2FA codes** (TOTP) with a countdown, a **health** panel that flags **weak, reused or old** passwords, password history, a clipboard that **clears itself**, **auto-lock** when idle, encrypted backups and **import** from Chrome, Firefox, Edge, Bitwarden, 1Password and LastPass.

### 🤖 AstroAI — private AI chat
<img src="docs/images/en/ai.png" alt="AstroAI" width="100%">

Chat with AI **offline, without anything leaving your computer**. AstroAI checks your memory, processor and graphics card and **recommends the models that run best on your PC** (Qwen, Llama, Gemma, Mistral, DeepSeek, gpt-oss…); they download in one click together with the [llama.cpp](https://github.com/ggml-org/llama.cpp) engine, which uses your graphics card if you have one. You can install **any GGUF model from Hugging Face**, add a `.gguf` file you already have, or use the models from **Ollama** and **LM Studio**. If you prefer the cloud, connect your own key for **Anthropic (Claude), OpenAI, Google Gemini, Mistral, Groq, OpenRouter, DeepSeek, xAI** or any OpenAI-compatible server: keys are stored **encrypted with the system keychain**. Live answers with Markdown, tables and code, collapsible reasoning, text file attachments, per-chat instructions, searchable history and Markdown export.

### 📕 AstroPDF — PDF reader and editor
<img src="docs/images/en/pdf.png" alt="AstroPDF" width="100%">

Smooth reading with **thumbnails**, an outline (bookmarks), zoom and **night mode**; **search** across the whole document with a list of results; selectable text you can copy. **Annotate**: highlight (by dragging or over the selected text), underline, strikethrough, text boxes, freehand drawing, rectangles, ellipses, arrows, a whiteout tool to cover content, images and **signatures** (drawn or typed, stored only on your computer). **Organize pages**: drag to reorder, rotate, duplicate, delete, insert blank pages, **merge** several PDFs, create a PDF **from images**, **extract** page ranges and **split** into several files. Export pages to PNG and the text to .txt, print, optimize the file size and edit the properties (title, author…). Opens password-protected PDFs.

### 🧩 AstroBoard — infinite whiteboard and diagrams
<img src="docs/images/en/board-dark.png" alt="AstroBoard" width="100%">

An **infinite** canvas with smooth zooming and panning: colored **sticky notes**, shapes (rectangle, ellipse, diamond) with text, free text, straight or curved **connectors** that follow the elements when you move them (with arrows, dashed lines and labels), a **pen** and an eraser, **sections** that carry their content along, and **images** (paste, drag or insert). Marquee multiple selection, duplicate, copy and paste, layer ordering, keyboard shortcuts and **templates** (Kanban, brainstorm, flowchart, retrospective, project map). It saves as `.aboard` and exports to **PNG** (also with a transparent background or just the selection), **SVG** and **PDF**.

### 🎬 AstroClip — video editor
<img src="docs/images/en/clip-dark.png" alt="AstroClip" width="100%">

A **multitrack timeline** (video, overlay, text, audio and music), trimming by dragging the edges, **splitting** at the playhead, snapping, timeline zoom, **animated text** (title, subtitle, lower third, neon, typewriter…), **filters** and color adjustments, an optional Ken Burns effect, **in and out transitions** (slide, zoom, wipe, spin, blur), **speed** from 0.25× to 4×, rotation, fades, per-clip volume, **16:9, 9:16, 1:1 and 4:5** formats, and video export (**WebM/MP4**) and PNG frame export. Everything is processed on your computer: nothing is uploaded to the internet.

### 🎨 AstroPhoto — photo editor (your own “Photoshop”)
<img src="docs/images/en/photo-dark.png" alt="AstroPhoto" width="100%">

**Layers** with 16 **blend modes**, opacity, locking and thumbnails; **rectangular, elliptical, lasso and magic wand** selections (invert, layer via copy, crop); a **clone stamp**; **transform layer** (scale, rotate, flip); **drop shadow** and **stroke** effects; a **brush and eraser** with hardness, flow and **pen pressure**; a paint bucket with tolerance; linear and radial **gradients**; shapes; text; an eyedropper; a crop tool with rule-of-thirds guides; **adjustments** (brightness/contrast, hue/saturation, exposure and temperature, levels, vibrance…) with a live preview; **filters** (blur, sharpen, pixelate, noise, vignette, threshold, posterize, emboss, edges); rotate, flip, image size and canvas size; a browsable **history**; pasting images from the clipboard; export to **PNG, JPG and WebP**, and layered projects (`.aph`).

### 🖌️ AstroDraw — graphic design (your own “Canva”)
<img src="docs/images/en/draw.png" alt="AstroDraw" width="100%">

Pick a **size** (Instagram post and story, YouTube thumbnail, poster, business card, presentation, A4…) or start from a **template** (thumbnail, quote, event poster, business card, invitation, sale, story). Text with **13 fonts**, outline, shadow, background and spacing; **shapes** (rectangle, circle, star, heart, arrows, blobs…) with a color or a **gradient**; **icons**; **images** with filters (B&W, sepia, vivid, warm, cool…), brightness, contrast and blur, and circular cropping; color, gradient or image backgrounds; **layers** you reorder by dragging, lock and hide; smart guides, rotation, alignment, marquee multiple selection, copy and paste (images from the clipboard too) and undo. Change the size of your design at any time, save it as `.adraw` and **download it as PNG** (with a transparent background), **JPG** or **PDF** at 1×, 2× or 3×.

### 🎙️ AstroAudio — audio recorder and editor
<img src="docs/images/en/audio-dark.png" alt="AstroAudio" width="100%">

**Record** from the microphone (you choose which one) while watching the live waveform, or open **MP3, WAV, OGG, M4A, FLAC, WebM**… A waveform with a ruler, **zoom** (Ctrl+wheel) and an overview; select by dragging and **cut, copy, paste, delete, trim** or silence. **Effects** you can preview before applying them: fade in and fade out, normalize, volume, **equalizer**, **echo**, **reverb**, speed, reverse, **noise reduction**, hum removal and **silence removal**. Generate tones or silence, insert other files, play in a loop and export to **WAV** or **MP3** (the whole audio or just the selection).

### 💶 AstroFinance — personal finance
<img src="docs/images/en/finance.png" alt="AstroFinance" width="100%">

A **monthly overview** with income, expenses, savings and your total balance, and charts of **expenses by category** and of the **last 12 months**. Multiple **accounts** (bank, cash, card… each with its own color and icon) and transfers between them, **categories** with an icon and color, monthly **budgets** with a progress bar and an alert when you go over, **recurring transactions** (salary, rent, subscriptions) that are added automatically, search and filters. **Import** your bank's CSV (it detects the columns, the dates and the decimal comma), **export** to CSV and **Excel (.xlsx)**, and make backups (`.afin`). It starts empty: only your data, only on your computer.

## 🌍 Languages

All the apps, the installer and the launcher are available in **English** and **Spanish**. The first time, your system language is used (Spanish if your system is in Spanish; English otherwise), and you can change it whenever you like:

- in any app: **About → Language**, or the command palette (`Ctrl+Shift+P` → “Language”);
- in the launcher: **Settings → Language**; in the installer, the language button on the first screen.

The language is shared by the whole suite (it is saved in the AstroOffice data folder), and the app restarts to apply it. Dates, numbers, templates and AstroSheets function names adapt too (in English you write `=SUM(A1:A3)`, `=IF(…)`, etc.; the Spanish names keep working). Your documents are never translated.

## 🌗 Light and dark mode

All the apps follow the system theme, and you can switch it with the ☀️/🌙 button in the title bar (automatic → light → dark).

<p align="center">
  <img src="docs/images/en/writer-dark.png" width="49%" alt="AstroWriter in dark mode">
  <img src="docs/images/en/sheets-dark.png" width="49%" alt="AstroSheets in dark mode">
  <img src="docs/images/en/slides-dark.png" width="49%" alt="AstroSlides in dark mode">
  <img src="docs/images/en/notes-dark.png" width="49%" alt="AstroNotes in dark mode">
  <img src="docs/images/en/mail-dark.png" width="49%" alt="AstroMail in dark mode">
  <img src="docs/images/en/agenda-dark.png" width="49%" alt="AstroAgenda in dark mode">
  <img src="docs/images/en/tasks-dark.png" width="49%" alt="AstroTasks in dark mode">
  <img src="docs/images/en/contacts-dark.png" width="49%" alt="AstroContacts in dark mode">
  <img src="docs/images/en/vault-dark.png" width="49%" alt="AstroVault in dark mode">
  <img src="docs/images/en/ai-dark.png" width="49%" alt="AstroAI in dark mode">
  <img src="docs/images/en/pdf-dark.png" width="49%" alt="AstroPDF in dark mode">
  <img src="docs/images/en/board.png" width="49%" alt="AstroBoard in light mode">
  <img src="docs/images/en/photo.png" width="49%" alt="AstroPhoto in light mode">
  <img src="docs/images/en/clip.png" width="49%" alt="AstroClip in light mode">
  <img src="docs/images/en/draw-dark.png" width="49%" alt="AstroDraw in dark mode">
  <img src="docs/images/en/audio.png" width="49%" alt="AstroAudio in light mode">
  <img src="docs/images/en/finance-dark.png" width="49%" alt="AstroFinance in dark mode">
  <img src="docs/images/en/launcher-dark.png" width="49%" alt="The launcher in dark mode">
</p>

## ⌨️ Common shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+P` / `Ctrl+K` | Command palette (search for any action) |
| `Ctrl+N` · `Ctrl+O` · `Ctrl+S` | New · Open · Save |
| `Ctrl+Z` · `Ctrl+Y` | Undo · Redo |
| `Ctrl+F` · `Ctrl+H` | Find · Replace |
| `F5` (Slides) · `Space` (Clip) | Present · Play |
| `B` `E` `M` `L` `G` `T` (Photo) | Brush, eraser, selection, lasso, bucket, text… |

On macOS, use `⌘` instead of `Ctrl`.

## 🔒 Privacy and security

- Everything works **offline**, and your documents never leave your computer. The only connections are the installer's, to GitHub Releases, AstroMail's, to your own email provider, and, in AstroAI, model downloads (Hugging Face and GitHub) and the cloud APIs you connect. AstroAI's local models only listen on `127.0.0.1`.
- AstroVault encrypts everything with AES-256-GCM before saving it; without your master password the data can't be read.
- The windows use `contextIsolation`, `sandbox` and a strict CSP policy; pasted or imported content is sanitized with DOMPurify.
- The installer extracts the packages safely (it blocks malicious paths and symbolic links) and verifies their SHA-256.

## 🛠️ Development

Requirements: **Node.js 22** and npm.

```bash
npm install
npm run start:writer     # also: start:sheets, start:slides, start:notes, start:mail, start:contacts, start:agenda, start:tasks, start:vault, start:ai, start:pdf, start:board, start:clip, start:photo, start:draw, start:audio, start:finance, start:installer
npm test                 # formula engine tests + end-to-end tests (on Linux: xvfb-run -a npm test)
npm run dist             # builds and packages all the apps and the installer for your operating system
```

Structure:

```
src/
  shared/      design system, brand icons, components (ribbon, menus, dialogs…)
  main/        shared main process (windows, files, PDF, security) and preload
  apps/        writer · sheets · slides · notes · mail · contacts · agenda · tasks · vault · ai · pdf · board · clip · photo · draw · audio · finance
  installer/   modular installer (downloads, verification, extraction, shortcuts)
scripts/       build (esbuild), package (electron-builder), icons, screenshots, tests, release notes
.github/       publishing workflow for GitHub Releases (Windows, macOS and Linux)
```

### Languages

The interface is written in Spanish, and the English translation lives in `src/shared/i18n/*.tsv` (one line per text: `spanish<TAB>english`, with `{0}`, `{1}`… placeholders for the values). `npm run build` compiles them into `src/shared/i18n-en.json`. To find interface texts that don't have a translation yet:

```bash
node scripts/i18n-extract.mjs --missing
ASTRO_LANG=en npm run start:writer   # forces a language while testing (es | en)
```

User content is never translated: editable areas and those marked with `data-i18n-skip` are left as they are. The README screenshots are generated with `xvfb-run -a node scripts/screenshots.cjs` (with `ASTRO_LANG=en`, the English ones in `docs/images/en`).

### Automatic builds

Every change pushed to the repository is built automatically on **Windows, macOS and Linux** with GitHub Actions; the resulting installers can be downloaded for 14 days from the **Actions** tab (the *Artifacts* section of each run).

### Publishing a release

```bash
git tag v1.0.0
git push origin v1.0.0
```

GitHub Actions builds on **Windows, macOS (Intel and Apple Silicon) and Linux**, generates each app's own installer and `.zip`, creates the full `AstroOffice-Setup` installer, computes `SHA256SUMS.txt` and publishes everything to Releases with a download table. If one system fails to build (for example, when GitHub has no Mac runners available), the files for the other systems are published anyway and the release page says which ones are missing; *Re-run failed jobs* in the Actions tab adds them afterwards. And if publishing doesn't happen at all, *Actions → Publicar archivos ya compilados* uploads the files of another run of the same commit to an existing release, without building again.

## 📄 License

[MIT](LICENSE) © 2026 AstroSoftwareMoon
