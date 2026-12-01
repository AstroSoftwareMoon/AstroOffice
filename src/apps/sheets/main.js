const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'sheets',
  name: 'AstroSheets',
  extensions: ['asx', 'xlsx', 'csv', 'tsv'],
  dropExtensions: ['asx', 'xlsx', 'csv', 'tsv', 'txt'],
  background: '#0d0e1c',
  customContextMenu: true,
});
