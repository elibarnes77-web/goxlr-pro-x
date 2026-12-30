'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('prox', {
  bootstrap: () => ipcRenderer.invoke('prox:bootstrap'),
  openSetupLink: () => ipcRenderer.invoke('prox:open-setup-link'),
  systemCheck: () => ipcRenderer.invoke('prox:system-check'),
  openDownload: (id) => ipcRenderer.invoke('prox:open-download', id),
  onFocus: (handler) => {
    const listener = () => handler();
    ipcRenderer.on('prox:focus', listener);
    return () => ipcRenderer.removeListener('prox:focus', listener);
  },
  refresh: () => ipcRenderer.invoke('prox:refresh'),
  command: (payload) => ipcRenderer.invoke('prox:command', payload),
  micLevel: () => ipcRenderer.invoke('prox:mic-level'),
  saveSettings: (settings) => ipcRenderer.invoke('prox:save-settings', settings),
  importProfiles: () => ipcRenderer.invoke('prox:import-profiles'),
  openDataFolder: () => ipcRenderer.invoke('prox:open-data-folder'),
  exportProfile: () => ipcRenderer.invoke('prox:export-profile'),
  setDemoDevice: (deviceType) => ipcRenderer.invoke('prox:set-demo-device', deviceType),
  windowControl: (action) => ipcRenderer.invoke('prox:window', action),
  windowDrag: (point) => ipcRenderer.invoke('prox:window-drag', point),
  sampleCatalog: () => ipcRenderer.invoke('prox:sample-catalog'),
  logPlayback: (entry) => ipcRenderer.invoke('prox:log-playback', entry),
  chooseSample: (bank, pad) => ipcRenderer.invoke('prox:choose-sample', { bank, pad }),
  assignSample: (bank, pad, filePath) => ipcRenderer.invoke('prox:assign-sample', { bank, pad, filePath }),
  meters: () => ipcRenderer.invoke('prox:meters'),
  loadDeck: () => ipcRenderer.invoke('prox:deck-load'),
  detectDeck: () => ipcRenderer.invoke('prox:deck-detect'),
  saveDeck: (deck) => ipcRenderer.invoke('prox:deck-save', deck),
  hotkey: (combo) => ipcRenderer.invoke('prox:hotkey', combo),
  openTarget: (target) => ipcRenderer.invoke('prox:open-target', target),
  clearSample: (bank, pad) => ipcRenderer.invoke('prox:clear-sample', { bank, pad }),
  saveRecording: (bank, pad, bytes) => ipcRenderer.invoke('prox:save-recording', { bank, pad, bytes }),
  log: (message) => ipcRenderer.invoke('prox:log', message),
  toggleControl: () => ipcRenderer.invoke('prox:toggle-control'),
  trayItems: () => ipcRenderer.invoke('prox:tray-items'),
  trayActivate: (id) => ipcRenderer.invoke('prox:tray-activate', id),
  restoreOfficial: (reason) => ipcRenderer.invoke('prox:restore-official', reason),
  cancelLaunchTakeover: () => ipcRenderer.invoke('prox:cancel-launch-takeover'),
  answerAsk: (answer) => ipcRenderer.invoke('prox:ask-answer', answer),
  askReady: () => ipcRenderer.invoke('prox:ask-ready'),
  onAsk: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('prox:ask', listener);
    return () => ipcRenderer.removeListener('prox:ask', listener);
  },
  onStatus: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('prox:status', listener);
    return () => ipcRenderer.removeListener('prox:status', listener);
  },
  onMeters: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('prox:meters', listener);
    return () => ipcRenderer.removeListener('prox:meters', listener);
  },
  onClientSize: (handler) => {
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('prox:client-size', listener);
    return () => ipcRenderer.removeListener('prox:client-size', listener);
  },
});
