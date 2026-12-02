const { app, BrowserWindow, dialog, ipcMain, Menu, net, screen, shell } = require("electron");
const { readFile, stat, writeFile } = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const { createCliBridgeServer } = require("./cli-bridge.cjs");
const { selectSystemLocale } = require("./locale.cjs");
const { isOpenableFile, isWritableFile, openFileFilters } = require("./file-policy.cjs");
const { desktopUpdate } = require("./updates.cjs");
const { readWindowState, restoreWindowState, rememberWindowState } = require("./window-state.cjs");
const { pathToFileURL } = require("node:url");
const { createSyncTransport } = require("./sync-transport.cjs");
const { registerSyncIpc } = require("./sync-ipc.cjs");
const syncTransport = createSyncTransport();
const APP_DOCUMENT = pathToFileURL(path.join(__dirname, "..", "dist", "index.html")).href;

const APP_ID = "com.ithread.desktop";
const APP_ORIGIN = "file://";
const RELEASES_URL = "https://github.com/KIDULTANK/iThread/releases";
const RELEASES_API = "https://api.github.com/repos/KIDULTANK/iThread/releases?per_page=20";
const MAX_OPEN_BYTES = 128 * 1024 * 1024;
const isMac = process.platform === "darwin";

app.setName("iThread");
if (process.platform === "win32") app.setAppUserModelId(APP_ID);

let mainWindow = null;
let loadedWindow = null;
let desktopReady = false;
const pendingOpenPaths = [];
let openingFiles = false;
let cliBridgeServer = null;
const boundFiles = new Map();

async function flushOpenFiles() {
  if (openingFiles) return;
  openingFiles = true;
  try {
    while (pendingOpenPaths.length && loadedWindow && !loadedWindow.isDestroyed()) {
      const window = loadedWindow;
      const filePath = pendingOpenPaths.shift();
      const payload = await bindFile(filePath);
      if (!payload) continue;
      if (loadedWindow !== window || window.isDestroyed()) {
        pendingOpenPaths.unshift(filePath);
        boundFiles.delete(payload.token);
      } else {
        window.webContents.send("ithread:open-file", payload);
      }
    }
  } finally {
    openingFiles = false;
  }
}

function showMainWindow() {
  if (!mainWindow && desktopReady) createWindow();
  if (mainWindow && mainWindow === loadedWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
}

function queueOpenFiles(paths) {
  const supported = paths.filter(isOpenableFile);
  if (supported.length === 0) return;
  pendingOpenPaths.push(...supported);
  showMainWindow();
  void flushOpenFiles();
}

async function pickOpenFiles(multiple = false) {
  const options = {
    properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
    filters: openFileFilters(selectSystemLocale(app.getPreferredSystemLanguages())),
  };
  const result = mainWindow
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  return result.canceled ? [] : result.filePaths;
}

function installMacMenu() {
  const zh = selectSystemLocale(app.getPreferredSystemLanguages()) === "zh-CN";
  const runCommand = (command) => {
    if (command !== "settings" && !loadedWindow) return;
    showMainWindow();
    const window = mainWindow;
    if (!window) return;
    const send = () => window.webContents.send("ithread:menu-command", command);
    if (window === loadedWindow) send();
    else window.webContents.once("did-finish-load", send);
  };
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: "iThread",
        submenu: [
          { role: "about" },
          {
            label: zh ? "设置…" : "Settings…",
            accelerator: "Command+,",
            click: () => runCommand("settings"),
          },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { role: "unhide" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: zh ? "文件" : "File",
        submenu: [
          {
            label: zh ? "打开…" : "Open…",
            accelerator: "Command+O",
            click: async () => {
              queueOpenFiles(await pickOpenFiles(true));
            },
          },
          {
            label: zh ? "保存" : "Save",
            accelerator: "Command+S",
            click: () => runCommand("save"),
          },
          {
            label: zh ? "另存为…" : "Save As…",
            accelerator: "Command+Shift+S",
            click: () => runCommand("save-as"),
          },
          { type: "separator" },
          { role: "close" },
        ],
      },
      { role: "editMenu" },
      { role: "windowMenu" },
    ]),
  );
}

async function bindFile(filePath) {
  try {
    if (!isOpenableFile(filePath)) {
      return null;
    }
    const info = await stat(filePath);
    if (!info.isFile() || info.size > MAX_OPEN_BYTES) return null;
    const bytes = await readFile(filePath);
    const token = randomUUID();
    boundFiles.set(token, filePath);
    return {
      name: path.basename(filePath),
      bytes,
      token,
      lastModified: info.mtimeMs,
      writable: isWritableFile(filePath),
    };
  } catch {
    return null;
  }
}

function createWindow() {
  const stateFile = path.join(app.getPath("userData"), "window-state.json");
  const state = restoreWindowState(
    readWindowState(stateFile),
    screen.getAllDisplays().map((display) => display.workArea),
    screen.getPrimaryDisplay().workArea,
  );
  const window = new BrowserWindow({
    ...state.bounds,
    minWidth: Math.min(960, state.bounds.width),
    minHeight: Math.min(640, state.bounds.height),
    show: false,
    title: "iThread",
    backgroundColor: "#faf9f5",
    icon: path.join(__dirname, "..", app.isPackaged ? "dist" : "public", "icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      additionalArguments: [
        `--ithread-system-locale=${selectSystemLocale(app.getPreferredSystemLanguages())}`,
      ],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });
  mainWindow = window;
  rememberWindowState(window, stateFile, state);
  if (state.maximized) window.maximize();

  window.once("ready-to-show", () => {
    window.show();
    window.focus();
  });
  window.webContents.on("did-finish-load", () => {
    if (mainWindow !== window) return;
    loadedWindow = window;
    void flushOpenFiles();
  });
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
    if (loadedWindow === window) loadedWindow = null;
  });
  const syncOwner = window.webContents.id;
  window.webContents.once("destroyed", () => syncTransport.closeOwner(syncOwner));
  window.webContents.on("render-process-gone", () => syncTransport.closeOwner(syncOwner));
  window.webContents.on("did-start-navigation", (_event, _url, inPlace, isMainFrame) => {
    if (isMainFrame && !inPlace) {
      if (loadedWindow === window) loadedWindow = null;
      syncTransport.closeOwner(syncOwner);
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(APP_ORIGIN)) void shell.openExternal(url);
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (url.startsWith(APP_ORIGIN)) return;
    event.preventDefault();
    void shell.openExternal(url);
  });

  void window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();
else {
  queueOpenFiles(process.argv.slice(1));
  app.on("second-instance", (_event, argv) => {
    queueOpenFiles(argv.slice(1));
    showMainWindow();
  });
  app.on("open-file", (event, filePath) => {
    event.preventDefault();
    queueOpenFiles([filePath]);
  });

  app.whenReady().then(async () => {
    registerSyncIpc({
      ipcMain,
      transport: syncTransport,
      getContents: () => mainWindow?.webContents,
      documentUrl: APP_DOCUMENT,
    });
    app.on("web-contents-created", (_event, contents) => {
      contents.session.setPermissionRequestHandler((_webContents, _permission, callback) => {
        callback(false);
      });
    });

    ipcMain.handle("ithread:check-for-updates", async () => {
      try {
        const response = await net.fetch(RELEASES_API, {
          headers: { Accept: "application/vnd.github+json", "User-Agent": "iThread-Desktop" },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
        const releases = await response.json();
        return desktopUpdate(releases, app.getVersion(), process.platform, process.arch);
      } catch {
        return { status: "unavailable", currentVersion: app.getVersion(), url: RELEASES_URL };
      }
    });
    ipcMain.handle("ithread:open-release-page", async (_event, url) => {
      const target = typeof url === "string" ? url : RELEASES_URL;
      const parsed = new URL(target);
      if (parsed.protocol !== "https:" || parsed.hostname !== "github.com") return false;
      if (!parsed.pathname.startsWith("/KIDULTANK/iThread/releases")) return false;
      await shell.openExternal(parsed.toString());
      return true;
    });
    ipcMain.handle("ithread:open-file-dialog", async () => {
      const [filePath] = await pickOpenFiles();
      return filePath ? bindFile(filePath) : null;
    });
    ipcMain.handle("ithread:save-file-dialog", async (_event, suggestedName, contents) => {
      if (typeof contents !== "string" || Buffer.byteLength(contents, "utf8") > MAX_OPEN_BYTES) {
        throw new Error("Invalid file contents");
      }
      const options = {
        defaultPath: typeof suggestedName === "string" ? suggestedName : "map.ithread",
        filters: [{ name: "iThread map", extensions: ["ithread"] }],
      };
      const result = mainWindow
        ? await dialog.showSaveDialog(mainWindow, options)
        : await dialog.showSaveDialog(options);
      if (result.canceled || !result.filePath) return null;
      const filePath = path.extname(result.filePath)
        ? result.filePath
        : `${result.filePath}.ithread`;
      await writeFile(filePath, contents, "utf8");
      return bindFile(filePath);
    });
    ipcMain.handle("ithread:read-bound-file", async (_event, token) => {
      const filePath = boundFiles.get(token);
      if (!filePath) throw new Error("This file is no longer bound to iThread");
      const info = await stat(filePath);
      if (!info.isFile() || info.size > MAX_OPEN_BYTES) throw new Error("File is too large");
      return {
        name: path.basename(filePath),
        bytes: await readFile(filePath),
        lastModified: info.mtimeMs,
      };
    });
    ipcMain.handle("ithread:write-bound-file", async (_event, token, contents) => {
      const filePath = boundFiles.get(token);
      if (!filePath || !isWritableFile(filePath)) {
        throw new Error("This file is not writable from iThread");
      }
      if (typeof contents !== "string" || Buffer.byteLength(contents, "utf8") > MAX_OPEN_BYTES) {
        throw new Error("Invalid file contents");
      }
      await writeFile(filePath, contents, "utf8");
      return true;
    });
    try {
      cliBridgeServer = await createCliBridgeServer({
        userDataPath: app.getPath("userData"),
        version: app.getVersion(),
      });
    } catch {
      // CLI automation is optional. A loopback-port failure must never stop the editor opening.
      cliBridgeServer = null;
    }
    ipcMain.handle("ithread:cli-next-command", () => cliBridgeServer?.nextCommand() ?? null);
    ipcMain.handle("ithread:cli-post-result", (_event, id, payload) => {
      if (!cliBridgeServer) throw new Error("CLI bridge is unavailable");
      cliBridgeServer.completeCommand(id, payload);
      return true;
    });

    if (isMac) installMacMenu();
    desktopReady = true;
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (!isMac) app.quit();
  });
  app.on("before-quit", () => {
    syncTransport.dispose();
    cliBridgeServer?.close();
  });
}
