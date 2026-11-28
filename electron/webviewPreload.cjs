const { contextBridge } = require('electron');

// Ponte esperada por https://tv90.com.br/ quando carregado com User-Agent TV90Cel/
contextBridge.exposeInMainWorld('TV90Cel', {
  orient: (_mode) => {
    // No desktop não há trava física de rotação; hook mantido para compatibilidade
  },
});
