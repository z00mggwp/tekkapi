'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tekkapi', {
  state: () => ipcRenderer.invoke('state'),
  play: (request) => ipcRenderer.invoke('play', request),
  pickExe: (game) => ipcRenderer.invoke('pick-exe', game),
  openLink: (url) => ipcRenderer.invoke('open-link', url),
});
