// Pixel como programa do Windows: fica na bandeja e mantém as luzes com a janela fechada.
const { app, BrowserWindow, Tray, Menu, nativeImage, session, desktopCapturer, shell } = require('electron');
const path = require('path');

const VENDOR_ID = 0x258a;
const PRODUCT_ID = 0x010c;
const hidden = process.argv.includes('--hidden');
let win, tray, paused = false, quitting = false;

// O "P" de pontos, desenhado aqui para não depender de arquivo de imagem.
function icon() {
  const size = 32;
  const pixels = Buffer.alloc(size * size * 4);
  ['111', '101', '111', '100', '100'].forEach((line, row) => [...line].forEach((dot, col) => {
    if (dot !== '1') return;
    for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
      pixels.fill(255, ((2 + row * 6 + y) * size + 8 + col * 6 + x) * 4, ((2 + row * 6 + y) * size + 8 + col * 6 + x) * 4 + 4);
    }
  }));
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

const run = code => win.webContents.executeJavaScript(code, true).catch(() => {});

function show() {
  win.show();
  win.focus();
}

function menu() {
  const startup = { path: process.execPath, args: app.isPackaged ? ['--hidden'] : [app.getAppPath(), '--hidden'] };
  return Menu.buildFromTemplate([
    { label: 'Abrir Pixel', click: show },
    { label: 'Pausar luzes', type: 'checkbox', checked: paused, click: async () => { paused = await run('window.pixel.togglePause()'); } },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: app.getLoginItemSettings(startup).openAtLogin,
      click: item => app.setLoginItemSettings({ openAtLogin: item.checked, ...startup }) },
    { type: 'separator' },
    { label: 'Sair', click: () => app.quit() },
  ]);
}

function allowKeyboard() {
  const isKeyboard = d => d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID;
  const ses = session.defaultSession;
  ses.setDevicePermissionHandler(details => details.deviceType === 'hid' && isKeyboard(details.device));
  ses.on('select-hid-device', (event, details, callback) => {
    event.preventDefault();
    const found = details.deviceList.find(d => isKeyboard(d) && d.collections.some(c => c.usagePage === 0xff00));
    callback(found ? found.deviceId : '');
  });
  // Modo música: ouve o som que sai do computador, sem gravar nada.
  ses.setDisplayMediaRequestHandler((request, callback) => {
    desktopCapturer.getSources({ types: ['screen'] }).then(sources => callback({ video: sources[0], audio: 'loopback' }));
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => { quitting = true; });
  app.whenReady().then(() => {
    allowKeyboard();
    win = new BrowserWindow({
      width: 1200, height: 760, minWidth: 940, minHeight: 620, show: false, title: 'Pixel', icon: icon(),
      backgroundColor: '#111214', autoHideMenuBar: true,
      webPreferences: { backgroundThrottling: false },
    });
    win.removeMenu();
    win.loadFile(path.join(__dirname, 'index.html'));
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://github.com/')) shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.once('did-finish-load', () => {
      if (!hidden) show();
      run('window.pixel.autoConnect()');
    });
    // Fechar a janela só esconde: as luzes continuam.
    win.on('close', event => {
      if (quitting) return;
      event.preventDefault();
      win.hide();
    });

    tray = new Tray(icon());
    tray.setToolTip('Pixel');
    tray.on('click', show);
    tray.on('right-click', () => tray.popUpContextMenu(menu()));
  });
}
