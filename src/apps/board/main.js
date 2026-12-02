const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'board',
  name: 'AstroBoard',
  extensions: ['aboard'],
  dropExtensions: ['aboard', 'png', 'jpg', 'jpeg', 'webp', 'gif'],
  background: '#0d0e1c',
  customContextMenu: true,
});
