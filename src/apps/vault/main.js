const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'vault',
  name: 'AstroVault',
  extensions: ['avault'],
  background: '#0d0e1c',
  customContextMenu: true,
  spellcheck: false, // nada de lo que se escribe aquí debe pasar por el corrector
});
