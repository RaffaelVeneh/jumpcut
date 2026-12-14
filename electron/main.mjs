import { app, BrowserWindow, Menu, dialog, ipcMain, screen, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startMediaServer } from './lib/server.mjs';
import { MediaService, pruneMediaCache, pruneVisualsCache } from './lib/media.mjs';
import { TrimService } from './lib/trim.mjs';
import { RecentStore } from './lib/recents.mjs';
import { folderQueueAsync } from './lib/folders.mjs';
import { UpdateService } from './lib/updates.mjs';
import { listSubtitles, loadSubtitle } from './lib/subtitles.mjs';
import { EditorStore } from './lib/editor-state.mjs';
import { EditorExportService } from './lib/editor-export.mjs';
import { logError, logInfo } from './lib/log.mjs';
import { appRoot, recentFilePath, visualsCacheDir } from './lib/paths.mjs';
import { isMediaExtension, safeFileName, uniquePath } from './lib/util.mjs';

const VERSION = '0.5.3';

// Isolated profiles (tests, portable builds) must be applied before the
// single-instance lock, otherwise they would collide with an installed copy.
if (process.env.JUMPCUT_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.JUMPCUT_USER_DATA));
}
app.setName('Jumpcut');

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  run();
}

function run() {
  app.setAppUserModelId(
    process.argv.includes('--editor') ? 'app.jumpcut.editor' : 'app.jumpcut.player',
  );
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');

  /** @type {BrowserWindow | null} */
  let win = null;
  /** @type {BrowserWindow | null} */
  let editorWin = null;
  let media = null;
  let server = null;
  let trim = null;
  let recents = null;
  let updates = null;
  let editorState = null;
  let editorExports = null;
  let editorPayload = null;
  let editorReady = false;
  let recentsRefreshTimer = null;
  let pendingPath = findMediaArg(process.argv);
  const launchEditor = process.argv.includes('--editor');
  const processStartedAt = Date.now() - Math.round(process.uptime() * 1000);
  const startupElapsed = () => `${Date.now() - processStartedAt}ms`;
  let rendererReady = false;
  let quitting = false;

  process.on('uncaughtException', (error) => logError('uncaughtException', error));
  process.on('unhandledRejection', (error) => logError('unhandledRejection', error));

  app.on('second-instance', (_event, argv) => {
    const filePath = findMediaArg(argv);
    if (argv.includes('--editor')) {
      openEditorWindow(filePath ? { path: filePath } : null);
      return;
    }
    focusWindow();
    if (filePath) queueOpen(filePath);
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    queueOpen(filePath);
  });

  app.whenReady().then(bootstrap).catch((error) => {
    logError('startup', error);
    dialog.showErrorBox('Jumpcut could not start', String(error?.message ?? error));
    app.quit();
  });

  async function bootstrap() {
    logInfo('startup', `whenReady +${startupElapsed()}`);
    Menu.setApplicationMenu(null);

    server = await startMediaServer();
    logInfo('startup', `server-ready +${startupElapsed()}`);
    media = new MediaService(server);
    trim = new TrimService(media);
    editorExports = new EditorExportService(media);
    recents = new RecentStore(recentFilePath());
    editorState = new EditorStore(path.join(app.getPath('userData'), 'editor-state.json'));
    if (editorState.status().enabled) void createEditorShortcut();
    updates = new UpdateService({ getWindow: () => win });

    registerIpc();
    if (launchEditor) {
      editorPayload = pendingPath ? { path: pendingPath } : null;
      createEditorWindow();
    } else {
      createWindow();
    }

    setTimeout(() => {
      try {
        pruneMediaCache();
        pruneVisualsCache();
      } catch (error) {
        logError('cache-prune', error);
      }
    }, 5000).unref?.();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (launchEditor) createEditorWindow();
        else createWindow();
      }
    });
  }

  function createWindow() {
    const isWindows = process.platform === 'win32';
    const workArea = screen.getPrimaryDisplay().workAreaSize;
    const width = Math.min(1440, Math.max(1020, workArea.width - 80));
    const height = Math.min(900, Math.max(640, workArea.height - 80));
    win = new BrowserWindow({
      width,
      height,
      minWidth: 1020,
      minHeight: 640,
      center: true,
      show: false,
      backgroundColor: '#08090b',
      title: 'Jumpcut',
      autoHideMenuBar: true,
      icon: path.join(
        app.isPackaged ? process.resourcesPath : appRoot,
        app.isPackaged ? 'icon.ico' : 'build/icon.ico',
      ),
      ...(isWindows
        ? {
            titleBarStyle: 'hidden',
            titleBarOverlay: {
              color: '#08090b',
              symbolColor: '#c9c9cf',
              height: 46,
            },
          }
        : {}),
      webPreferences: {
        preload: path.join(appRoot, 'electron', 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });
    logInfo('startup', `window-created +${startupElapsed()}`);

    const devUrl = process.env.JUMPCUT_DEV_URL;
    if (devUrl) {
      win.loadURL(devUrl);
    } else {
      win.loadFile(path.join(appRoot, 'dist', 'index.html'));
    }

    win.once('ready-to-show', () => {
      logInfo('startup', `window-shown +${startupElapsed()}`);
      win?.show();
    });

    win.webContents.on('did-start-loading', () => {
      rendererReady = false;
    });

    win.webContents.on('did-fail-load', (_event, code, description, url) => {
      logError('did-fail-load', `${code} ${description} ${url}`);
    });

    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });

    win.webContents.on('will-navigate', (event, url) => {
      if (devUrl && url.startsWith(devUrl)) return;
      event.preventDefault();
    });

    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F12' && !app.isPackaged) {
        win?.webContents.toggleDevTools();
        event.preventDefault();
      }
    });

    win.on('closed', () => {
      win = null;
    });
  }

  async function createEditorShortcut() {
    if (process.platform !== 'win32' || !app.isPackaged) return;
    // Tests and docs run with isolated profile data; do not touch the real
    // Start Menu from those sessions.
    if (process.env.JUMPCUT_USER_DATA) return;

    const shortcutPath = path.join(
      app.getPath('appData'),
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Jumpcut Editor.lnk',
    );
    if (fs.existsSync(shortcutPath)) return;
    const target = process.execPath;
    const icon = path.join(process.resourcesPath, 'icon.ico');
    const script = [
      "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:JUMPCUT_LNK)",
      '$s.TargetPath=$env:JUMPCUT_TARGET',
      '$s.Arguments=$env:JUMPCUT_ARGS',
      '$s.WorkingDirectory=$env:JUMPCUT_CWD',
      '$s.IconLocation=$env:JUMPCUT_ICON',
      "$s.Description='Jumpcut Editor'",
      '$s.Save()',
    ].join(';');

    await new Promise((resolve) => {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
        {
          windowsHide: true,
          stdio: 'ignore',
          env: {
            ...process.env,
            JUMPCUT_LNK: shortcutPath,
            JUMPCUT_TARGET: target,
            JUMPCUT_ARGS: '--editor',
            JUMPCUT_CWD: path.dirname(target),
            JUMPCUT_ICON: icon,
          },
        },
      );
      const timer = setTimeout(() => {
        child.kill();
        resolve();
      }, 8000);
      child.once('error', () => {
        clearTimeout(timer);
        resolve();
      });
      child.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  function createEditorWindow() {
    const isWindows = process.platform === 'win32';
    const workArea = screen.getPrimaryDisplay().workAreaSize;
    const width = Math.min(1480, Math.max(1100, workArea.width - 60));
    const height = Math.min(940, Math.max(720, workArea.height - 60));
    editorReady = false;
    editorWin = new BrowserWindow({
      width,
      height,
      minWidth: 1100,
      minHeight: 720,
      center: true,
      show: false,
      backgroundColor: '#08090b',
      title: 'Jumpcut Editor',
      autoHideMenuBar: true,
      icon: path.join(
        app.isPackaged ? process.resourcesPath : appRoot,
        app.isPackaged ? 'icon.ico' : 'build/icon.ico',
      ),
      ...(isWindows
        ? {
            titleBarStyle: 'hidden',
            titleBarOverlay: {
              color: '#08090b',
              symbolColor: '#c9c9cf',
              height: 52,
            },
          }
        : {}),
      webPreferences: {
        preload: path.join(appRoot, 'electron', 'preload.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });

    const devUrl = process.env.JUMPCUT_DEV_URL;
    if (devUrl) {
      const base = devUrl.endsWith('/') ? devUrl : `${devUrl}/`;
      editorWin.loadURL(new URL('editor.html', base).toString());
    } else {
      editorWin.loadFile(path.join(appRoot, 'dist', 'editor.html'));
    }

    editorWin.once('ready-to-show', () => {
      editorWin?.show();
    });
    editorWin.webContents.on('did-start-loading', () => {
      editorReady = false;
    });
    editorWin.webContents.on('did-finish-load', () => {
      editorReady = true;
      if (editorPayload && editorWin && !editorWin.isDestroyed()) {
        editorWin.webContents.send('editor:open', editorPayload);
      }
    });
    editorWin.webContents.on('did-fail-load', (_event, code, description, url) => {
      logError('editor-did-fail-load', `${code} ${description} ${url}`);
    });
    editorWin.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    editorWin.webContents.on('will-navigate', (event, url) => {
      if (devUrl && url.startsWith(devUrl)) return;
      event.preventDefault();
    });
    editorWin.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F12' && !app.isPackaged) {
        editorWin?.webContents.toggleDevTools();
        event.preventDefault();
      }
    });
    editorWin.on('closed', () => {
      editorWin = null;
      editorReady = false;
      editorExports?.close();
    });
  }

  function openEditorWindow(payload = null) {
    if (payload) editorPayload = payload;
    if (editorWin && !editorWin.isDestroyed()) {
      if (editorWin.isMinimized()) editorWin.restore();
      editorWin.show();
      editorWin.focus();
      if (payload && editorReady) editorWin.webContents.send('editor:open', payload);
      return;
    }
    createEditorWindow();
  }

  function focusWindow() {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  function queueOpen(filePath) {
    if (!filePath) return;
    if (rendererReady && win && !win.isDestroyed()) {
      win.webContents.send('external-open', filePath);
    } else {
      pendingPath = filePath;
    }
  }

  function scheduleRecentsRefresh() {
    if (launchEditor) return;
    clearTimeout(recentsRefreshTimer);
    recentsRefreshTimer = setTimeout(() => {
      recents?.refresh()
        .then((changed) => {
          if (changed && win && !win.isDestroyed() && rendererReady) {
            win.webContents.send('recents:changed');
          }
        })
        .catch((error) => logError('recents-refresh', error));
    }, 1200);
    recentsRefreshTimer?.unref?.();
  }

  function friendlyError(error) {
    const message = String(error?.message ?? error ?? '');
    if (/file not found|enoent|no such file/i.test(message)) {
      return 'That file could not be found. It may have been moved or renamed.';
    }
    if (/no video track|no audio or video track/i.test(message)) {
      return 'This file does not contain a playable audio or video track.';
    }
    if (/duration/i.test(message)) {
      return 'Jumpcut could not determine the duration of this media.';
    }
    if (/not a file/i.test(message)) {
      return 'That path is not a file.';
    }
    if (/could not read|process exited|ffprobe/i.test(message)) {
      return 'Jumpcut could not read this video. It may be damaged or use an unsupported format.';
    }
    return message || 'Something went wrong.';
  }

  const handle = (channel, fn) => {
    ipcMain.handle(channel, async (_event, ...args) => {
      try {
        return await fn(...args);
      } catch (error) {
        logError(channel, error);
        return {
          ok: false,
          error: friendlyError(error),
          detail: String(error?.message ?? error),
        };
      }
    });
  };

  function registerIpc() {
    ipcMain.on('app:startup-mark', (_event, label) => {
      if (typeof label !== 'string' || !/^[a-z0-9-]{1,32}$/.test(label)) return;
      if (Date.now() - processStartedAt > 60_000) return;
      logInfo('startup', `${label} +${startupElapsed()}`);
    });

    handle('app:ready', () => {
      logInfo('startup', `renderer-ready +${startupElapsed()}`);
      rendererReady = true;
      scheduleRecentsRefresh();
      const filePath = pendingPath;
      pendingPath = null;
      return {
        ok: true,
        version: app.getVersion() || VERSION,
        pendingPath: filePath,
        platform: process.platform,
      };
    });

    handle('file:open-dialog', async () => {
      const parent = BrowserWindow.getFocusedWindow() ?? win ?? editorWin;
      if (!parent) return { ok: true, path: null };
      const result = await dialog.showOpenDialog(parent, {
        title: 'Open media',
        properties: ['openFile'],
        filters: [
          {
            name: 'Media',
            extensions: [
              'mp4', 'm4v', 'mkv', 'mov', 'webm', 'avi', 'wmv', 'flv',
              'mpg', 'mpeg', 'ts', 'm2ts', 'mts', '3gp', 'ogv',
              'mp3', 'm4a', 'm4b', 'aac', 'flac', 'wav', 'wave', 'ogg', 'oga', 'opus', 'wma',
              'aiff', 'aif', 'ape', 'mka', 'caf', 'alac',
            ],
          },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (result.canceled || result.filePaths.length === 0) return { ok: true, path: null };
      return { ok: true, path: result.filePaths[0] };
    });

    handle('file:save-dialog', async (defaultPath, ext) => {
      const parent = BrowserWindow.getFocusedWindow() ?? win ?? editorWin;
      if (!parent) return { ok: true, path: null };
      const extension = ext === 'webm' ? 'webm' : 'mp4';
      const result = await dialog.showSaveDialog(parent, {
        title: 'Export clip',
        defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined,
        filters: [
          {
            name: extension === 'webm' ? 'WebM video' : 'MP4 video',
            extensions: [extension],
          },
        ],
      });
      if (result.canceled || !result.filePath) return { ok: true, path: null };
      return { ok: true, path: result.filePath };
    });

    handle('file:open', async (filePath) => {
      if (typeof filePath !== 'string' || !filePath.trim()) {
        throw new Error('No file selected');
      }
      const resolved = path.resolve(filePath);
      let stat;
      try {
        stat = fs.statSync(resolved);
      } catch {
        throw new Error('File not found');
      }
      if (!stat.isFile()) throw new Error('Not a file');

      if (!media || !recents) throw new Error('Jumpcut is still starting');
      const [queue, result] = await Promise.all([
        folderQueueAsync(resolved),
        media.openAndWarm(resolved),
      ]);
      recents.add(result.media, queue);
      win?.setTitle(`${result.media.name} — Jumpcut`);
      return { ok: true, queue, ...result };
    });

    handle('media:prepare-status', (id) => {
      if (!media) throw new Error('Not ready');
      return { ok: true, ...media.prepareStatus(id) };
    });

    handle('media:prepare', async (id, options) => {
      if (!media) throw new Error('Not ready');
      const result = await media.prepare(id, {
        forceTranscode: Boolean(options?.forceTranscode),
      });
      return { ok: true, ...result };
    });

    handle('media:cancel-prepare', (id) => {
      if (!media) return { ok: true, cancelled: false };
      return { ok: true, cancelled: media.cancelPrepare(id) };
    });

    handle('media:select-audio', async (id, ordinal) => {
      if (!media) throw new Error('Not ready');
      return { ok: true, ...(await media.selectAudio(id, ordinal)) };
    });

    handle('media:subtitles', (id) => {
      const info = media?.infoFor(id);
      if (!info) throw new Error('Media is not open');
      return { ok: true, ...listSubtitles(info) };
    });

    handle('media:subtitle-load', async (id, trackId) => {
      const info = media?.infoFor(id);
      if (!info) throw new Error('Media is not open');
      return { ok: true, ...(await loadSubtitle(info, trackId)) };
    });

    handle('media:visuals', (id) => {
      if (!media) throw new Error('Not ready');
      return { ok: true, ...media.visualsView(id) };
    });

    handle('media:keyframes', (id) => {
      if (!media) throw new Error('Not ready');
      return { ok: true, ...media.keyframesView(id) };
    });

    handle('editor:status', () => {
      if (!editorState) throw new Error('Not ready');
      return { ok: true, ...editorState.status(), version: app.getVersion() || VERSION };
    });

    handle('editor:install', async () => {
      if (!editorState) throw new Error('Not ready');
      const status = editorState.enable();
      await createEditorShortcut().catch((error) => {
        logError('editor-shortcut', error);
      });
      return { ok: true, ...status, version: app.getVersion() || VERSION };
    });

    handle('editor:open', (payload) => {
      if (!payload || typeof payload.path !== 'string' || !payload.path.trim()) {
        throw new Error('Open a video first');
      }
      openEditorWindow({
        path: path.resolve(payload.path),
        time: Number(payload.time) || 0,
        inPoint: Number.isFinite(Number(payload.inPoint)) ? Number(payload.inPoint) : null,
        outPoint: Number.isFinite(Number(payload.outPoint)) ? Number(payload.outPoint) : null,
      });
      return { ok: true };
    });

    handle('editor:current', () => ({ ok: true, payload: editorPayload }));

    handle('editor:open-source', async (filePath) => {
      if (!media) throw new Error('Not ready');
      if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('No video selected');
      const result = await media.openAndWarm(filePath);
      if (result.media.kind !== 'video') {
        throw new Error('The Editor supports video files only');
      }
      const id = result.media.id;
      return {
        ok: true,
        ...result,
        visuals: media.visualsView(id),
        keyframes: media.keyframesView(id),
      };
    });

    handle('editor:export', (request) => {
      if (!editorExports) throw new Error('Not ready');
      return { ok: true, job: editorExports.start(request) };
    });

    handle('editor:export-status', (jobId) => {
      if (!editorExports) throw new Error('Not ready');
      return { ok: true, job: editorExports.status(jobId) };
    });

    handle('editor:export-cancel', (jobId) => {
      if (!editorExports) throw new Error('Not ready');
      return { ok: true, cancelled: editorExports.cancel(jobId) };
    });

    handle('recents:list', () => {
      if (!recents || !server) throw new Error('Not ready');
      const withThumb = (item) => {
        const thumbPath = path.join(visualsCacheDir(), item.id ?? '', '0.jpg');
        return {
          ...item,
          thumbUrl: item.id && fs.existsSync(thumbPath) ? server.thumbUrl(item.id, 0) : null,
        };
      };
      const current = recents.list();
      return {
        ok: true,
        files: current.files.map(withThumb),
        folders: current.folders.map(withThumb),
      };
    });

    handle('recents:remove-file', (filePath) => {
      recents?.removeFile(filePath);
      return { ok: true };
    });

    handle('recents:remove-folder', (dir) => {
      recents?.removeFolder(dir);
      return { ok: true };
    });

    handle('recents:clear', (kind) => {
      if (kind === 'folders') recents?.clearFolders();
      else if (kind === 'files') recents?.clearFiles();
      else {
        recents?.clearFiles();
        recents?.clearFolders();
      }
      return { ok: true };
    });

    handle('trim:suggest-output', ({ mediaId, inPoint, outPoint, mode, directory } = {}) => {
      if (!media) throw new Error('Not ready');
      const entry = media.getEntry(mediaId);
      if (!entry) throw new Error('Open a video first');
      const exportMode = mode === 'copy' ? 'copy' : 'precise';
      if (exportMode === 'copy' && !entry.plan.copyable) {
        throw new Error('This video needs precise mode');
      }
      const ext = exportMode === 'copy' ? entry.plan.copyExt : 'mp4';
      const from = Math.max(0, Number(inPoint) || 0);
      const to = Math.max(from, Number(outPoint) || 0);
      const base = path.basename(entry.info.path, path.extname(entry.info.path));
      const stamp = `${fileNameTime(from)}-${fileNameTime(to)}`;
      let targetDir = entry.info.dir;
      if (typeof directory === 'string' && directory.trim()) {
        try {
          const requested = path.resolve(directory);
          if (fs.statSync(requested).isDirectory()) targetDir = requested;
        } catch {
          /* fall back to the source folder */
        }
      }
      const desired = path.join(
        targetDir,
        `${safeFileName(base)}_trim_${stamp}.${ext}`,
      );
      return { ok: true, path: uniquePath(desired), ext };
    });

    handle('trim:start', (request) => {
      if (!trim) throw new Error('Not ready');
      return { ok: true, job: trim.start(request) };
    });

    handle('trim:status', (jobId) => {
      if (!trim) throw new Error('Not ready');
      return { ok: true, job: trim.status(jobId) };
    });

    handle('trim:cancel', (jobId) => {
      if (!trim) return { ok: true, cancelled: false };
      return { ok: true, cancelled: trim.cancel(jobId) };
    });

    handle('file:reveal', (filePath) => {
      if (typeof filePath !== 'string' || !fs.existsSync(filePath)) {
        throw new Error('That file no longer exists');
      }
      shell.showItemInFolder(filePath);
      return { ok: true };
    });

    handle('app:open-external', async (url) => {
      if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
        throw new Error('Only https links are allowed');
      }
      await shell.openExternal(url);
      return { ok: true };
    });

    handle('update:check', async () => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, release: await updates.check() };
    });

    handle('update:skip', (version) => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, ...updates.skip(version) };
    });

    handle('update:remind', (version) => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, ...updates.remind(version) };
    });

    handle('update:download', async () => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, ...(await updates.download()) };
    });

    handle('update:install', async () => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, ...(await updates.install()) };
    });

    handle('update:reinstall', async () => {
      if (!updates) throw new Error('Not ready');
      return { ok: true, ...(await updates.reinstall()) };
    });
  }

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', (event) => {
    if (quitting) return;
    quitting = true;
    event.preventDefault();
    try {
      trim?.cancelAll();
    } catch {
      /* ignore */
    }
    void media?.close();
    const finish = () => {
      try {
        server?.close();
      } catch {
        /* ignore */
      }
      app.exit(0);
    };
    setTimeout(finish, 500).unref?.();
  });
}

function findMediaArg(argv) {
  for (let i = 1; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || arg.startsWith('-') || arg === '.' || arg === '--') continue;
    try {
      const resolved = path.resolve(arg);
      const stat = fs.statSync(resolved);
      if (stat.isFile() && isMediaExtension(resolved)) {
        return resolved;
      }
    } catch {
      /* not a path */
    }
  }
  return null;
}

function fileNameTime(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}h${mm}m${ss}s` : `${mm}m${ss}s`;
}
