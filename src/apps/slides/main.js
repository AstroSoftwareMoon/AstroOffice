const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'slides',
  name: 'AstroSlides',
  extensions: ['asl', 'pptx'],
  background: '#0d0e1c',
});
