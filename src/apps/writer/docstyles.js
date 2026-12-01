// Estilos del contenido del documento. Se usan en el editor y se incrustan
// en las exportaciones HTML/DOCX para que el resultado sea idéntico.
export const DOC_CSS = `
.doc { font-family: var(--doc-body, 'Inter Variable', sans-serif); font-size: 11pt; line-height: 1.55; color: #1d2030; word-wrap: break-word; }
.doc p { margin: 0 0 8pt; }
.doc h1, .doc h2, .doc h3, .doc h4 { font-family: var(--doc-head, inherit); color: var(--doc-accent, #3b4fd8); line-height: 1.25; margin: 16pt 0 6pt; font-weight: 700; }
.doc h1 { font-size: 20pt; }
.doc h2 { font-size: 15pt; }
.doc h3 { font-size: 12.5pt; color: #2a2e45; }
.doc h4 { font-size: 11pt; color: #2a2e45; }
.doc .title { font-size: 28pt; color: #111427; margin-top: 0; letter-spacing: -0.01em; }
.doc .subtitle { font-size: 13pt; color: #5b6078; margin-top: 0; }
.doc .muted { color: #7a7f98; font-size: 10pt; }
.doc a { color: var(--doc-accent, #3b4fd8); }
.doc blockquote { margin: 10pt 0; padding: 8pt 14pt; border-left: 4px solid var(--doc-accent, #3b4fd8); background: #f4f5fb; color: #3c4058; font-style: italic; border-radius: 0 8px 8px 0; }
.doc pre { font-family: 'JetBrains Mono Variable', Consolas, monospace; font-size: 9.5pt; background: #151829; color: #e6e8f5; padding: 10pt 12pt; border-radius: 8px; white-space: pre-wrap; }
.doc code { font-family: 'JetBrains Mono Variable', Consolas, monospace; background: #eef0f8; padding: 1px 4px; border-radius: 4px; font-size: .92em; }
.doc hr { border: 0; border-top: 2px solid #e3e5ef; margin: 14pt 0; }
.doc ul, .doc ol { margin: 0 0 8pt; padding-left: 22pt; }
.doc li { margin: 2pt 0; }
.doc ul.checklist { list-style: none; padding-left: 4pt; }
.doc ul.checklist li { position: relative; padding-left: 22pt; }
.doc ul.checklist li::before { content: ''; position: absolute; left: 0; top: .22em; width: 12pt; height: 12pt; border: 1.6px solid #9aa0bb; border-radius: 4px; background: #fff; }
.doc ul.checklist li.checked { color: #8b90a8; text-decoration: line-through; }
.doc ul.checklist li.checked::before { background: var(--doc-accent, #3b4fd8); border-color: var(--doc-accent, #3b4fd8); box-shadow: inset 0 0 0 2px #fff; }
.doc table { border-collapse: collapse; width: 100%; margin: 8pt 0 12pt; font-size: 10pt; }
.doc th, .doc td { border: 1px solid #d9dcea; padding: 6pt 8pt; text-align: left; vertical-align: top; min-width: 30px; }
.doc th { background: color-mix(in srgb, var(--doc-accent, #3b4fd8) 10%, #fff); color: #1d2030; font-weight: 700; }
.doc tbody tr:nth-child(even) td { background: #fafbfe; }
.doc img { max-width: 100%; height: auto; border-radius: 4px; }
.doc img.float-left { float: left; margin: 4pt 12pt 6pt 0; }
.doc img.float-right { float: right; margin: 4pt 0 6pt 12pt; }
.doc img.center { display: block; margin: 8pt auto; }
.doc .callout { background: linear-gradient(135deg, #eef1ff, #f6efff); border: 1px solid #dcdff7; border-radius: 10px; padding: 10pt 14pt; margin: 10pt 0; }
.doc .cover { padding: 30pt 0 40pt; border-bottom: 3px solid var(--doc-accent, #3b4fd8); margin-bottom: 20pt; }
.doc .cover-kicker { font-size: 9pt; letter-spacing: .2em; color: var(--doc-accent, #3b4fd8); font-weight: 700; }
.doc .cover-meta { color: #7a7f98; font-size: 10pt; }
.doc .toc { background: #f7f8fc; border: 1px solid #e3e5ef; border-radius: 10px; padding: 10pt 16pt; margin: 10pt 0 14pt; }
.doc .toc-title { font-weight: 700; font-family: var(--doc-head, inherit); color: var(--doc-accent, #3b4fd8); margin-bottom: 4pt; }
.doc .toc a { display: block; text-decoration: none; color: #2a2e45; padding: 1.5pt 0; }
.doc .toc .lvl2 { padding-left: 14pt; } .doc .toc .lvl3 { padding-left: 28pt; font-size: .95em; }
.doc .page-break { height: 0; border-top: 2px dashed #c9cde0; margin: 18pt 0; position: relative; break-after: page; page-break-after: always; }
.doc .page-break::after { content: 'Salto de página'; position: absolute; left: 50%; top: -9px; transform: translateX(-50%); background: #fff; color: #9aa0bb; font: 600 9px 'Inter Variable', sans-serif; padding: 0 8px; letter-spacing: .08em; text-transform: uppercase; }
@media print { .doc .page-break { border: 0; margin: 0; } .doc .page-break::after { display: none; } }
`;
