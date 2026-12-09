const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'contacts',
  name: 'AstroContacts',
  extensions: ['vcf', 'acontacts'],
  background: '#0d0e1c',
  customContextMenu: true,
});
