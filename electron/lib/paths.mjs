import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const exe = process.platform === 'win32' ? '.exe' : '';

/** Absolute path to the app source root (or app.asar root when packaged). */
export const appRoot = app.getAppPath();

/** Where bundled third-party binaries live in a packaged build. */
const packagedBinDir = path.join(process.resourcesPath, 'ffmpeg');

function devBin(name) {
  const root = appRoot;
  if (name === 'ffmpeg') {
    return path.join(
      root,
      'node_modules',
      'ffmpeg-static',
      process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
    );
  }
  const platform = process.platform === 'win32' ? 'win32' : process.platform;
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const candidates = [
    path.join(root, 'node_modules', '@ffprobe-installer', `${platform}-${arch}`, `ffprobe${exe}`),
    path.join(root, 'node_modules', '@ffprobe-installer', `${platform}-x64`, `ffprobe${exe}`),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0];
}

export function ffmpegPath() {
  return app.isPackaged ? path.join(packagedBinDir, `ffmpeg${exe}`) : devBin('ffmpeg');
}

export function ffprobePath() {
  return app.isPackaged ? path.join(packagedBinDir, `ffprobe${exe}`) : devBin('ffprobe');
}

export function cacheRoot() {
  const dir = path.join(app.getPath('userData'), 'cache');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function mediaCacheDir() {
  const dir = path.join(cacheRoot(), 'media');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function visualsCacheDir() {
  const dir = path.join(cacheRoot(), 'visuals');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function recentFilePath() {
  return path.join(app.getPath('userData'), 'recent.json');
}

export function logFilePath() {
  return path.join(app.getPath('userData'), 'jumpcut.log');
}
