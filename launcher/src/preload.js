'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('tekkapi', {
  state: () => ipcRenderer.invoke('state'),
  play: (request) => ipcRenderer.invoke('play', request),
  pickExe: (game) => ipcRenderer.invoke('pick-exe', game),
  discordLogin: () => ipcRenderer.invoke('discord-login'),
  copyCode: () => ipcRenderer.invoke('copy-code'),
  setHideConnect: (value) => ipcRenderer.invoke('set-hide-connect', value),
  progress: (serverId) => ipcRenderer.invoke('progress', serverId),
  cancel: (request) => ipcRenderer.invoke('cancel', request),
  copyAddress: (serverId) => ipcRenderer.invoke('copy-address', serverId),
  retry: () => ipcRenderer.invoke('retry'),
  minimize: () => ipcRenderer.invoke('minimize'),
  close: () => ipcRenderer.invoke('close'),
  openLink: (url) => ipcRenderer.invoke('open-link', url),
});
