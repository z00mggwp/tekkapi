'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tekkapi', {
  state: () => ipcRenderer.invoke('state'),
  play: (request) => ipcRenderer.invoke('play', request),
  pickExe: (game) => ipcRenderer.invoke('pick-exe', game),
  copyCode: () => ipcRenderer.invoke('copy-code'),
  openLink: (url) => ipcRenderer.invoke('open-link', url),
});
