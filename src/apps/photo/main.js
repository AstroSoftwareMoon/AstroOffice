const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'photo',
  name: 'AstroPhoto',
  extensions: ['aph', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
  background: '#0d0e1c',
  customContextMenu: true,
});
