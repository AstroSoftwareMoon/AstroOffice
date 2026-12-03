const { createAstroApp } = require('../../main/common.js');

createAstroApp({
  id: 'audio',
  name: 'AstroAudio',
  extensions: ['wav', 'mp3', 'ogg', 'oga', 'opus', 'flac', 'm4a', 'aac', 'webm'],
  background: '#0d0e1c',
  customContextMenu: true,
});
