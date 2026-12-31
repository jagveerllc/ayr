// The app for the desktop. It is the player for browsers in windows of its own: here is only what a browser would do for it.
// Files that a person opens come from strangers, so nothing here trusts what a page asks for.
import { once } from 'node:events';
import { stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  Menu,
  type MenuItemConstructorOptions,
  type WebContents,
  app,
  dialog,
  ipcMain,
  shell,
} from 'electron';
import { followPage } from './full-screen.js';
import { type PlayerSession, openSession } from './session.js';
import { lookForUpdates, looks, newer } from './updates.js';

const isMac = process.platform === 'darwin';

let player: PlayerSession;

/** Links go to the person's browser, and only addresses of websites (SEC-14). */
function openOutside(address: string) {
  if (/^https?:\/\//i.test(address)) void shell.openExternal(address);
}

/** The windows in which the player covers a work. */
const covered = new WeakSet<WebContents>();

/** A work can keep all keys for itself. These come before it (ACC-7). */
const KEYS = new Map<string, (window: BrowserWindow) => void>([
  [isMac ? 'Meta+[' : 'Alt+ArrowLeft', ({ webContents }) => webContents.send('back')],
  [isMac ? 'Control+Meta+f' : 'F11', (window) => window.setFullScreen(!window.isFullScreen())],
  [isMac ? 'Meta+w' : 'Control+w', (window) => window.close()],
  // Windows has Alt+F4 for this, which no program can keep.
  ...(process.platform === 'win32'
    ? []
    : [[isMac ? 'Meta+q' : 'Control+q', () => app.quit()] as const]),
]);

const isOurs = (address: string) => address.startsWith(`${player.origin}/`);

async function openWindow(address = `${player.origin}/`) {
  const window = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 360,
    minHeight: 420,
    backgroundColor: '#000000',
    title: app.name,
    show: false,
    webPreferences: {
      session: player.session,
      // Only for the page of the player: no frame gets it.
      preload: fileURLToPath(new URL('preload.cjs', import.meta.url)),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      disableHtmlFullscreenWindowResize: true, // followPage
      // It would get a dictionary from the internet.
      spellcheck: false,
    },
  });
  // Everything is in the page. The bar would come with the key Alt, which games use.
  if (!isMac) window.setMenuBarVisibility(false);
  window.once('ready-to-show', () => window.show());
  const { webContents: page } = window;
  followPage(window);
  page.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');
  page.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  page.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame || isOurs(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  });
  page.on('will-prevent-unload', (event) => event.preventDefault());
  page.on('render-process-gone', (_, { reason }) => {
    if (reason !== 'clean-exit') void window.loadURL(`${player.origin}/`);
  });
  page.on('did-navigate', () => covered.delete(page));
  page.on('before-input-event', (event, { type, key, isAutoRepeat, ...held }) => {
    // A work can take the focus while the player covers it, until the page takes it back. No key reaches it then.
    if (covered.has(page) && page.focusedFrame !== page.mainFrame) event.preventDefault();
    if (type !== 'keyDown') return;
    const keys = [
      held.control && 'Control',
      held.alt && 'Alt',
      held.shift && 'Shift',
      held.meta && 'Meta',
      // With Caps Lock, a letter is a capital.
      key.length === 1 ? key.toLowerCase() : key,
    ];
    const run = KEYS.get(keys.filter(Boolean).join('+'));
    if (!run) return;
    event.preventDefault();
    // Whoever holds it down means it once.
    if (!isAutoRepeat) run(window);
  });
  await window.loadURL(address);
}

let last: Promise<unknown> = Promise.resolve();
/** Does one thing after the other, so that two files never take the same window. */
const inTurn = (run: () => Promise<unknown>) =>
  // A window that is closed while it loads is no fault.
  (last = last.then(run).catch(() => {}));

const isFile = (path: string) =>
  stat(path).then(
    (found) => found.isFile(),
    () => false
  );

/** Opens a file in a window that shows nothing else, or in a new one. */
async function openFile(path: string) {
  if (!(await isFile(path))) return;
  const address = player.give(path);
  const free = BrowserWindow.getAllWindows().find(
    ({ webContents }) => webContents.getURL() === `${player.origin}/`
  );
  if (!free) return openWindow(address);
  if (free.isMinimized()) free.restore();
  free.focus();
  // It is another place on the same page, for which the answer of `loadURL` never comes.
  const there = Promise.race([
    once(free.webContents, 'did-navigate-in-page'),
    once(free, 'closed'),
  ]);
  void free.loadURL(address).catch(() => {});
  await there;
}

/** Opens the files among the words that the app was started with, or an empty window when there are none. */
async function openWords([, ...words]: string[], folder: string) {
  let isEmpty = true;
  for (const word of words) {
    const path = resolve(folder, word);
    if (word.startsWith('-') || !(await isFile(path))) continue;
    isEmpty = false;
    await openFile(path);
  }
  if (isEmpty) await openWindow();
}

async function choose() {
  const { filePaths } = await dialog.showOpenDialog({
    properties: ['openFile'],
    filters: [{ name: 'Ayrport format', extensions: ['ayr'] }],
  });
  for (const path of filePaths) void inTurn(() => openFile(path));
}

/** What the page of the player can ask for (preload.ts). Nobody else gets an answer. */
function answerThePage() {
  const isThePage = ({ senderFrame }: IpcMainEvent | IpcMainInvokeEvent) =>
    senderFrame?.parent === null && isOurs(senderFrame.url);
  ipcMain.handle('looks', (event, answer) =>
    isThePage(event) ? looks(typeof answer === 'boolean' ? answer : undefined) : null
  );
  ipcMain.handle('newer', (event) => (isThePage(event) ? newer : null));
  ipcMain.on('covers', (event, is) => {
    if (isThePage(event)) covered[is === true ? 'add' : 'delete'](event.sender);
  });
  ipcMain.on('licenses', (event) => {
    if (isThePage(event)) void shell.openPath(join(process.resourcesPath, 'licenses.html'));
  });
}

const MENU: MenuItemConstructorOptions[] = [
  ...(isMac ? [{ role: 'appMenu' } as const] : []),
  {
    label: 'File',
    submenu: [
      {
        label: 'New Window',
        accelerator: 'CommandOrControl+N',
        click: () => void inTurn(() => openWindow()),
      },
      { label: 'Open…', accelerator: 'CommandOrControl+O', click: () => void choose() },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'close', accelerator: 'Control+W' },
      ...(isMac ? [] : [{ role: 'quit' } as const]),
    ],
  },
  { role: 'editMenu' },
  {
    label: 'View',
    submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }],
  },
  { role: 'windowMenu' },
];

let hasFile = false;

async function start() {
  await app.whenReady();
  Menu.setApplicationMenu(Menu.buildFromTemplate(MENU));
  player = await openSession();
  answerThePage();
  if (!hasFile) await openWords(process.argv, process.cwd());
  lookForUpdates();
}

// One program has all windows, because two can't have the same store.
if (app.requestSingleInstanceLock()) {
  last = start().catch((error: Error) => {
    dialog.showErrorBox(app.name, `The player can’t start. ${error.message}`);
    app.exit(1);
  });
  // macOS tells about a file in this way, also before the app is ready.
  app.on('open-file', (event, path) => {
    event.preventDefault();
    hasFile = true;
    void inTurn(() => openFile(path));
  });
  app.on('second-instance', (_, words, folder) => void inTurn(() => openWords(words, folder)));
  app.on('activate', () =>
    inTurn(async () => BrowserWindow.getAllWindows().length || (await openWindow()))
  );
  app.on('window-all-closed', () => isMac || app.quit());
} else app.quit();
