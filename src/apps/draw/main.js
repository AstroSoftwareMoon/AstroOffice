const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'draw',
  name: 'AstroDraw',
  extensions: ['adraw'],
  dropExtensions: ['adraw', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'],
  background: '#0d0e1c',
  customContextMenu: true,
});
