const {
  app,
  BrowserWindow,
  globalShortcut,
  desktopCapturer,
  screen,
  ipcMain,
  clipboard,
  Menu,
  session
} = require('electron');
const path = require('path');
const config = require('./config.json');

const MAX_QUEUED_IMAGES = 3;

let answerWin = null;
let selectWin = null;
let selectTimeout = null;
let frozenImage = null;
let frozenDisplayWidth = 0;
let queuedImages = [];
let lastBatchDataUrls = [];
let currentMode = 'mcq';
let ignoreMouse = true;
let isCollapsed = true;
let expandedWidth = 800;
let expandedHeight = 320;

function applyStealthWindowSettings(win) {
  win.setContentProtection(true);
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
}

function createAnswerWindow() {
  const primary = screen.getPrimaryDisplay();
  const dotSize = 32;
  const x = Math.round(primary.bounds.x + (primary.bounds.width - dotSize) / 2);
  const y = primary.bounds.y + 4;

  answerWin = new BrowserWindow({
    x,
    y,
    width: dotSize,
    height: dotSize,
    minWidth: dotSize,
    minHeight: dotSize,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  applyStealthWindowSettings(answerWin);
  answerWin.setIgnoreMouseEvents(true, { forward: true });
  answerWin.loadFile(path.join(__dirname, 'answer.html'));

  answerWin.once('ready-to-show', () => {
    answerWin.showInactive();
    answerWin.webContents.send('init-config', {
      apiBase: config.apiBase,
      model: config.model,
      apiKey: config.apiKey,
      autoCopy: Boolean(config.autoCopy),
      reasoningEffort: config.reasoningEffort || '',
      codeReasoningEffort: config.codeReasoningEffort || 'high',
      fallbacks: Array.isArray(config.fallbacks) ? config.fallbacks : [],
      interview: config.interview || null
    });
    answerWin.webContents.send('mode-changed', currentMode);
    answerWin.webContents.send('mouse-passthrough-changed', ignoreMouse);
    answerWin.webContents.send('collapse-state-changed', isCollapsed);
    answerWin.webContents.send('queue-changed', queuedImages.length);
  });

  answerWin.on('closed', () => {
    answerWin = null;
  });
}

function setCollapsed(collapsed) {
  if (!answerWin || answerWin.isDestroyed()) return;
  if (collapsed === isCollapsed) return;
  isCollapsed = collapsed;

  const [curX, curY] = answerWin.getPosition();
  if (isCollapsed) {
    const [w, h] = answerWin.getSize();
    if (w >= 360 && h >= 160) {
      expandedWidth = w;
      expandedHeight = h;
    }
    answerWin.setResizable(false);
    answerWin.setMinimumSize(32, 32);
    answerWin.setBounds({ x: curX, y: curY, width: 32, height: 32 });
  } else {
    const display = screen.getDisplayNearestPoint({ x: curX, y: curY });
    const x = Math.max(
      display.bounds.x,
      Math.min(curX, display.bounds.x + display.bounds.width - expandedWidth)
    );
    answerWin.setResizable(true);
    answerWin.setMinimumSize(360, 160);
    answerWin.setBounds({ x, y: curY, width: expandedWidth, height: expandedHeight });
  }

  answerWin.webContents.send('collapse-state-changed', isCollapsed);
}

function closeSelector() {
  if (selectTimeout) {
    clearTimeout(selectTimeout);
    selectTimeout = null;
  }
  if (selectWin && !selectWin.isDestroyed()) {
    selectWin.close();
  }
  selectWin = null;
  frozenImage = null;
  frozenDisplayWidth = 0;
}

async function captureDisplayImage() {
  const cursorPoint = screen.getCursorScreenPoint();
  const display = screen.getDisplayNearestPoint(cursorPoint);
  const scaleFactor = display.scaleFactor || 1;
  const targetWidth = Math.round(display.size.width * scaleFactor);
  const targetHeight = Math.round(display.size.height * scaleFactor);

  let sources;
  try {
    sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: targetWidth, height: targetHeight }
    });
  } catch (err) {
    sendErrorToAnswer(`Capture failed: ${err.message || String(err)}`);
    return null;
  }

  if (!sources || sources.length === 0) {
    sendErrorToAnswer('Capture failed: no screen sources returned.');
    return null;
  }

  const matched =
    sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];

  if (!matched || matched.thumbnail.isEmpty()) {
    sendErrorToAnswer('Capture failed: empty screen thumbnail.');
    return null;
  }

  return { image: matched.thumbnail, display };
}

function sendQueueUpdated() {
  if (!answerWin || answerWin.isDestroyed()) return;
  answerWin.webContents.send('queue-changed', queuedImages.length);
}

async function captureResizedDisplayDataUrl() {
  const result = await captureDisplayImage();
  if (!result) return null;

  let img = result.image;
  const maxWidth = Number(config.maxWidth) || 1600;
  if (img.getSize().width > maxWidth) {
    img = img.resize({ width: maxWidth });
  }

  return img.toDataURL();
}

async function queueCapture() {
  closeSelector();
  if (queuedImages.length >= MAX_QUEUED_IMAGES) {
    sendErrorToAnswer(
      `Queue full (max ${MAX_QUEUED_IMAGES} screenshots). Press Numpad - to send or Clear to reset.`
    );
    return;
  }

  const dataUrl = await captureResizedDisplayDataUrl();
  if (!dataUrl) return;

  queuedImages.push(dataUrl);
  sendQueueUpdated();
}

async function instantCapture() {
  closeSelector();
  const dataUrl = await captureResizedDisplayDataUrl();
  if (!dataUrl) return;

  sendWithQueuedImages(dataUrl);
}

async function startCapture() {
  closeSelector();
  const result = await captureDisplayImage();
  if (!result) return;

  const { image, display } = result;
  frozenImage = image;
  frozenDisplayWidth = display.bounds.width;

  selectWin = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.bounds.width,
    height: display.bounds.height,
    resizable: false,
    movable: false,
    focusable: process.platform === 'darwin',
    skipTaskbar: true,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  applyStealthWindowSettings(selectWin);
  selectWin.loadFile(path.join(__dirname, 'select.html'));

  selectWin.once('ready-to-show', () => {
    if (!selectWin || selectWin.isDestroyed()) return;
    selectWin.showInactive();
    selectWin.webContents.send('selector-image', frozenImage.toDataURL());
  });

  selectWin.on('closed', () => {
    if (selectTimeout) {
      clearTimeout(selectTimeout);
      selectTimeout = null;
    }
    selectWin = null;
  });

  selectTimeout = setTimeout(() => {
    closeSelector();
  }, 30000);
}

function sendErrorToAnswer(message) {
  if (!answerWin || answerWin.isDestroyed()) return;
  setCollapsed(false);
  if (!answerWin.isVisible()) {
    answerWin.showInactive();
  }
  answerWin.webContents.send('capture-error', message);
}

function sendBatchToAnswer(dataUrls) {
  if (!answerWin || answerWin.isDestroyed()) return;
  if (!Array.isArray(dataUrls) || dataUrls.length === 0) return;
  setCollapsed(false);
  if (!answerWin.isVisible()) {
    answerWin.showInactive();
  }
  answerWin.webContents.send('solve-image', {
    dataUrls,
    mode: currentMode
  });
}

function sendWithQueuedImages(newDataUrl) {
  const prefix = queuedImages.slice(-(MAX_QUEUED_IMAGES - 1));
  const batch = [...prefix, newDataUrl];
  queuedImages = [];
  lastBatchDataUrls = batch;
  sendQueueUpdated();
  sendBatchToAnswer(batch);
}

function registerShortcuts() {
  globalShortcut.register('num0', () => {
    instantCapture();
  });

  globalShortcut.register('numdec', () => {
    startCapture();
  });

  globalShortcut.register('numadd', () => {
    queueCapture();
  });

  globalShortcut.register('numsub', () => {
    if (queuedImages.length > 0) {
      const batch = [...queuedImages];
      queuedImages = [];
      lastBatchDataUrls = batch;
      sendQueueUpdated();
      sendBatchToAnswer(batch);
      return;
    }
    if (lastBatchDataUrls.length === 0) {
      sendErrorToAnswer('No previous capture in memory. Press Numpad 0 or Numpad . first.');
      return;
    }
    sendBatchToAnswer(lastBatchDataUrls);
  });

  globalShortcut.register('num1', () => {
    currentMode = 'mcq';
    if (answerWin && !answerWin.isDestroyed()) {
      answerWin.webContents.send('mode-changed', currentMode);
    }
  });

  globalShortcut.register('num2', () => {
    currentMode = 'code';
    if (answerWin && !answerWin.isDestroyed()) {
      answerWin.webContents.send('mode-changed', currentMode);
    }
  });

  globalShortcut.register('num3', () => {
    currentMode = 'answer';
    if (answerWin && !answerWin.isDestroyed()) {
      answerWin.webContents.send('mode-changed', currentMode);
    }
  });

  globalShortcut.register('num4', () => {
    currentMode = 'interview';
    if (answerWin && !answerWin.isDestroyed()) {
      answerWin.webContents.send('mode-changed', currentMode);
    }
  });

  globalShortcut.register('num5', () => {
    if (!answerWin || answerWin.isDestroyed()) return;
    currentMode = 'interview';
    if (!answerWin.isVisible()) {
      answerWin.showInactive();
    }
    answerWin.webContents.send('mode-changed', currentMode);
    answerWin.webContents.send('interview-toggle');
  });

  globalShortcut.register('num6', () => {
    if (!answerWin || answerWin.isDestroyed()) return;
    answerWin.webContents.send('interview-cancel');
  });

  globalShortcut.register('nummult', () => {
    if (!answerWin || answerWin.isDestroyed()) return;
    if (answerWin.isVisible()) {
      answerWin.hide();
    } else {
      answerWin.showInactive();
    }
  });

  globalShortcut.register('numdiv', () => {
    if (!answerWin || answerWin.isDestroyed()) return;
    ignoreMouse = !ignoreMouse;
    if (ignoreMouse) {
      answerWin.setIgnoreMouseEvents(true, { forward: true });
    } else {
      answerWin.setIgnoreMouseEvents(false);
    }
    answerWin.webContents.send('mouse-passthrough-changed', ignoreMouse);
  });
}

ipcMain.on('selection-complete', (_event, rect) => {
  if (!frozenImage || !frozenDisplayWidth) {
    closeSelector();
    return;
  }

  const imgSize = frozenImage.getSize();
  const scale = imgSize.width / frozenDisplayWidth;

  const rawX = Math.round(rect.x * scale);
  const rawY = Math.round(rect.y * scale);
  const rawW = Math.round(rect.width * scale);
  const rawH = Math.round(rect.height * scale);

  const x = Math.max(0, Math.min(rawX, imgSize.width - 1));
  const y = Math.max(0, Math.min(rawY, imgSize.height - 1));
  const width = Math.max(1, Math.min(rawW, imgSize.width - x));
  const height = Math.max(1, Math.min(rawH, imgSize.height - y));

  let cropped = frozenImage.crop({ x, y, width, height });
  const maxWidth = Number(config.maxWidth) || 1600;
  if (cropped.getSize().width > maxWidth) {
    cropped = cropped.resize({ width: maxWidth });
  }

  const dataUrl = cropped.toDataURL();

  closeSelector();
  sendWithQueuedImages(dataUrl);
});

ipcMain.on('selection-cancel', () => {
  closeSelector();
});

ipcMain.on('copy-text', (_event, text) => {
  if (typeof text === 'string' && text.length > 0) {
    clipboard.writeText(text);
  }
});

ipcMain.on('set-collapsed', (_event, collapsed) => {
  setCollapsed(Boolean(collapsed));
});

ipcMain.on('move-window', (_event, { dx, dy }) => {
  if (!answerWin || answerWin.isDestroyed()) return;
  const [x, y] = answerWin.getPosition();
  answerWin.setPosition(Math.round(x + dx), Math.round(y + dy));
});

ipcMain.on('clear-queue', () => {
  queuedImages = [];
  sendQueueUpdated();
});

ipcMain.on('expand-for-answer', () => {
  if (!answerWin || answerWin.isDestroyed()) return;
  setCollapsed(false);
  if (!answerWin.isVisible()) {
    answerWin.showInactive();
  }
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      if (sources && sources.length > 0) {
        callback({ video: sources[0], audio: 'loopback' });
      } else {
        callback({});
      }
    } catch (_err) {
      callback({});
    }
  });
  createAnswerWindow();
  registerShortcuts();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});
