const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  on: f => ipcRenderer.on('open', (_, d) => f(d)),
  go: (t, n) => ipcRenderer.send('go', t, n),
  tab: i => ipcRenderer.send('tab', i),
  suggest: t => ipcRenderer.invoke('suggest', t),
  history: t => ipcRenderer.invoke('suggest-list', t),
  hist: (op, ...a) => ipcRenderer.invoke('hist:' + op, ...a),
  size: h => ipcRenderer.send('size', h),
  onState: f => ipcRenderer.on('state', (_, d) => f(d)),
  send: (c, ...a) => ipcRenderer.send('ui:' + c, ...a),
});
