const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'notes',
  name: 'AstroNotes',
  extensions: ['md', 'markdown', 'txt'],
  dropExtensions: ['md', 'markdown', 'txt', 'json'],
  background: '#0d0e1c',
});
