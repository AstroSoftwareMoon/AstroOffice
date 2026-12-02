const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'pdf',
  name: 'AstroPDF',
  extensions: ['pdf'],
  dropExtensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp'],
  background: '#0d0e1c',
  customContextMenu: true,
});
