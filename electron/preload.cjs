const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('jumpcut', {
  platform: process.platform,
  startupMark: (label) => ipcRenderer.send('app:startup-mark', String(label)),
  ready: () => ipcRenderer.invoke('app:ready'),
  openDialog: () => ipcRenderer.invoke('file:open-dialog'),
  saveDialog: (defaultPath, ext) => ipcRenderer.invoke('file:save-dialog', defaultPath, ext),
  openPath: (filePath) => ipcRenderer.invoke('file:open', filePath),
  editorStatus: () => ipcRenderer.invoke('editor:status'),
  installEditor: () => ipcRenderer.invoke('editor:install'),
  openEditor: (payload) => ipcRenderer.invoke('editor:open', payload),
  editorCurrent: () => ipcRenderer.invoke('editor:current'),
  editorOpenSource: (filePath) => ipcRenderer.invoke('editor:open-source', filePath),
  editorExport: (request) => ipcRenderer.invoke('editor:export', request),
  editorExportStatus: (jobId) => ipcRenderer.invoke('editor:export-status', jobId),
  editorCancelExport: (jobId) => ipcRenderer.invoke('editor:export-cancel', jobId),
  onEditorOpen: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('editor:open', listener);
    return () => ipcRenderer.removeListener('editor:open', listener);
  },
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  prepareStatus: (id) => ipcRenderer.invoke('media:prepare-status', id),
  prepare: (id, options) => ipcRenderer.invoke('media:prepare', id, options),
  cancelPrepare: (id) => ipcRenderer.invoke('media:cancel-prepare', id),
  selectAudio: (id, ordinal) => ipcRenderer.invoke('media:select-audio', id, ordinal),
  subtitleTracks: (id) => ipcRenderer.invoke('media:subtitles', id),
  loadSubtitle: (id, trackId) => ipcRenderer.invoke('media:subtitle-load', id, trackId),
  visuals: (id) => ipcRenderer.invoke('media:visuals', id),
  keyframes: (id) => ipcRenderer.invoke('media:keyframes', id),
  recents: () => ipcRenderer.invoke('recents:list'),
  removeRecentFile: (filePath) => ipcRenderer.invoke('recents:remove-file', filePath),
  removeRecentFolder: (dir) => ipcRenderer.invoke('recents:remove-folder', dir),
  clearRecents: (kind) => ipcRenderer.invoke('recents:clear', kind),
  onRecentsChanged: (callback) => {
    const listener = () => callback();
    ipcRenderer.on('recents:changed', listener);
    return () => ipcRenderer.removeListener('recents:changed', listener);
  },
  suggestOutput: (request) => ipcRenderer.invoke('trim:suggest-output', request),
  startTrim: (request) => ipcRenderer.invoke('trim:start', request),
  trimStatus: (jobId) => ipcRenderer.invoke('trim:status', jobId),
  cancelTrim: (jobId) => ipcRenderer.invoke('trim:cancel', jobId),
  reveal: (filePath) => ipcRenderer.invoke('file:reveal', filePath),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  skipUpdate: (version) => ipcRenderer.invoke('update:skip', version),
  remindUpdate: (version) => ipcRenderer.invoke('update:remind', version),
  downloadUpdate: () => ipcRenderer.invoke('update:download'),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  reinstall: () => ipcRenderer.invoke('update:reinstall'),
  onUpdateProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('update:progress', listener);
    return () => ipcRenderer.removeListener('update:progress', listener);
  },
  onExternalOpen: (callback) => {
    const listener = (_event, filePath) => callback(filePath);
    ipcRenderer.on('external-open', listener);
    return () => ipcRenderer.removeListener('external-open', listener);
  },
});
