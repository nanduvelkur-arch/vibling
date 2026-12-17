// The only things the page can ask the desktop app for: a notification, and Mac Calendar read / update.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('viblingDesktop', {
  platform: process.platform,
  notify: (title, body) => ipcRenderer.invoke('vb:notify', { title, body }),
  macPull: (from, to) => ipcRenderer.invoke('vb:macPull', { from, to }),
  macPush: list => ipcRenderer.invoke('vb:macPush', list)
});
