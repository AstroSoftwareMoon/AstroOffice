const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'clip',
  name: 'AstroClip',
  extensions: ['acp'],
  dropExtensions: ['acp'],
  background: '#0d0e1c',
  media: true,
});
