const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('overlayAPI', {
  onInitConfig: (cb) => ipcRenderer.on('init-config', (_e, cfg) => cb(cfg)),
  onModeChanged: (cb) => ipcRenderer.on('mode-changed', (_e, mode) => cb(mode)),
  onMousePassthroughChanged: (cb) =>
    ipcRenderer.on('mouse-passthrough-changed', (_e, ignored) => cb(ignored)),
  onSolveImage: (cb) => ipcRenderer.on('solve-image', (_e, payload) => cb(payload)),
  onCaptureError: (cb) => ipcRenderer.on('capture-error', (_e, msg) => cb(msg)),
  onSelectorImage: (cb) => ipcRenderer.on('selector-image', (_e, dataUrl) => cb(dataUrl)),
  onCollapseStateChanged: (cb) =>
    ipcRenderer.on('collapse-state-changed', (_e, collapsed) => cb(collapsed)),
  onQueueChanged: (cb) => ipcRenderer.on('queue-changed', (_e, count) => cb(count)),
  onInterviewToggle: (cb) => ipcRenderer.on('interview-toggle', () => cb()),
  onInterviewCancel: (cb) => ipcRenderer.on('interview-cancel', () => cb()),
  sendSelectionComplete: (rect) => ipcRenderer.send('selection-complete', rect),
  sendSelectionCancel: () => ipcRenderer.send('selection-cancel'),
  copyText: (text) => ipcRenderer.send('copy-text', text),
  toggleCollapse: (collapsed) => ipcRenderer.send('set-collapsed', collapsed),
  expandForAnswer: () => ipcRenderer.send('expand-for-answer'),
  moveWindow: (dx, dy) => ipcRenderer.send('move-window', { dx, dy }),
  clearQueue: () => ipcRenderer.send('clear-queue')
});
