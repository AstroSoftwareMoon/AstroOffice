const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'finance',
  name: 'AstroFinance',
  extensions: ['afin', 'csv'],
  background: '#0d0e1c',
  customContextMenu: true,
});
