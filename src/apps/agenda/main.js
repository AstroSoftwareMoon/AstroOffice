const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'agenda',
  name: 'AstroAgenda',
  extensions: ['ics'],
  background: '#0d0e1c',
  customContextMenu: true,
});
