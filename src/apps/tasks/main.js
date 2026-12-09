const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'tasks',
  name: 'AstroTasks',
  extensions: ['atask'],
  background: '#0d0e1c',
  customContextMenu: true,
});
