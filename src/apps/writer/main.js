const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'writer',
  name: 'AstroWriter',
  extensions: ['awd', 'docx', 'html', 'htm', 'md', 'txt'],
  background: '#0d0e1c',
  extraHandlers: ({ handle }) => {
    handle('convert:docx', async (_e, html, opts = {}) => {
      const HTMLtoDOCX = require('html-to-docx');
      const buf = await HTMLtoDOCX(String(html), null, {
        orientation: opts.orientation === 'landscape' ? 'landscape' : 'portrait',
        title: opts.title, creator: 'AstroWriter', lastModifiedBy: 'AstroWriter',
        font: opts.font || 'Calibri', fontSize: opts.fontSize || 22,
        margins: opts.margins, pageSize: opts.pageSize,
        table: { row: { cantSplit: true } }, footer: false, pageNumber: false,
      });
      return new Uint8Array(buf);
    });
  },
});
