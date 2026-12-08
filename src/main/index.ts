import { app, BrowserWindow, ipcMain, session } from 'electron';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { employeeInput } from '../shared/schema';
import { employees, openDb } from './db';
import { developmentOrigin } from './policy';

let window: BrowserWindow | null = null;

function start() {
  const directory = join(app.getPath('userData'), 'database');
  mkdirSync(directory, { recursive: true });
  const { db, raw } = openDb(join(directory, 'baroju.db'));
  app.on('will-quit', () => raw.close());

  const devURL = !app.isPackaged && process.env.ELECTRON_RENDERER_URL;
  const origin = devURL ? developmentOrigin(devURL) : undefined;
  const documentURL = origin ? origin + '/' : pathToFileURL(join(__dirname, '../renderer/index.html')).href;

  function authorize(event: Electron.IpcMainInvokeEvent) {
    if (!window || event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame || event.senderFrame.url !== documentURL) {
      throw new Error('Unauthorized sender');
    }
  }

  const empty = z.tuple([]);
  const registration = z.tuple([employeeInput]);
  ipcMain.handle('employees:list', (event, ...args) => {
    authorize(event);
    if (!empty.safeParse(args).success) throw new Error('Invalid arguments');
    return db.select().from(employees).all();
  });
  ipcMain.handle('employees:add', (event, ...args) => {
    authorize(event);
    const result = registration.safeParse(args);
    if (!result.success) throw new Error('Invalid employee details');
    try {
      return db.insert(employees).values(result.data[0]).returning().get();
    } catch {
      throw new Error('Employee could not be saved. Check the employee number.');
    }
  });
  ipcMain.handle('branding:get', (event, ...args) => {
    authorize(event);
    if (!empty.safeParse(args).success) throw new Error('Invalid arguments');
    const folder = app.isPackaged ? join(process.resourcesPath, 'branding') :
      join(app.getAppPath(), 'resources/branding');
    return 'data:image/svg+xml;base64,' + readFileSync(join(folder, 'letterhead.svg')).toString('base64');
  });

  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
    (request, callback) => {
      const requestOrigin = new URL(request.url).origin;
      callback({ cancel: !origin || (requestOrigin !== origin && requestOrigin !== origin.replace('http:', 'ws:')) });
    }
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window = new BrowserWindow({
    width: 1200, height: 800, minWidth: 850, minHeight: 600,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'), contextIsolation: true,
      nodeIntegration: false, sandbox: true, devTools: Boolean(origin)
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('will-redirect', event => event.preventDefault());
  window.on('closed', () => { window = null; });
  return window.loadURL(documentURL);
}

if (app.requestSingleInstanceLock()) {
  app.on('second-instance', () => { window?.restore(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start).catch(() => {
    console.error('Baroju HRMS could not open the local workspace.');
    app.exit(1);
  });
} else {
  app.quit();
}
