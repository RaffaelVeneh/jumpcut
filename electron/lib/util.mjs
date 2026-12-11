import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function sha1(value, length = 20) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, length);
}

export function clamp(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function exists(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch {
    return false;
  }
}

/** Return a path that does not collide with an existing file: "clip (1).mp4". */
export function uniquePath(filePath) {
  if (!exists(filePath)) return filePath;
  const dir = path.dirname(filePath);
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext);
  for (let i = 1; i < 10_000; i += 1) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    if (!exists(candidate)) return candidate;
  }
  return path.join(dir, `${base} (${Date.now()})${ext}`);
}

/**
 * Commit a finished temporary export without ever replacing an existing file.
 * A hard link is atomic and fails with EEXIST if another process won the race.
 * On filesystems without hard links, fall back to COPYFILE_EXCL and try again
 * with a fresh suffix.
 */
export function commitPartialFile(partialPath, desiredPath) {
  let candidate = uniquePath(desiredPath);
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    try {
      fs.linkSync(partialPath, candidate);
      try {
        fs.unlinkSync(partialPath);
      } catch {
        /* the committed file exists; the partial can be cleaned up later */
      }
      return candidate;
    } catch (err) {
      if (err.code === 'EEXIST') {
        candidate = uniquePath(desiredPath);
        continue;
      }
      if (['EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'EACCES'].includes(err.code)) {
        try {
          fs.copyFileSync(partialPath, candidate, fs.constants.COPYFILE_EXCL);
          try {
            fs.unlinkSync(partialPath);
          } catch {
            /* the committed file exists */
          }
          return candidate;
        } catch (copyErr) {
          if (copyErr.code === 'EEXIST') {
            candidate = uniquePath(desiredPath);
            continue;
          }
          try {
            fs.rmSync(candidate, { force: true });
          } catch {
            /* best-effort cleanup */
          }
          throw copyErr;
        }
      }
      throw err;
    }
  }
  throw new Error('Could not choose an output file name');
}

export function readJson(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJsonAtomic(filePath, value) {
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const power = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** power).toFixed(power === 0 ? 0 : 1)} ${units[power]}`;
}

export function isVideoExtension(filePath) {
  return /\.(mp4|m4v|mkv|mov|webm|avi|wmv|flv|mpg|mpeg|m2ts|mts|ts|ogv|3gp)$/i.test(filePath);
}

export function isAudioExtension(filePath) {
  return /\.(mp3|m4a|m4b|aac|flac|wav|wave|ogg|oga|opus|wma|aiff|aif|ape|mka|caf|alac)$/i.test(filePath);
}

export function isMediaExtension(filePath) {
  return isVideoExtension(filePath) || isAudioExtension(filePath);
}

/** Splits "30000/1001" into a number, with a sane fallback. */
export function parseRate(value, fallback = 30) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  if (typeof value === 'string' && value.includes('/')) {
    const [a, b] = value.split('/').map(Number);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return a / b;
  }
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function safeFileName(name) {
  return String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 180);
}

export function siblingOutput(inputPath, suffix, ext) {
  const dir = path.dirname(inputPath);
  const base = path.basename(inputPath, path.extname(inputPath));
  return path.join(dir, `${safeFileName(base)}${suffix}${ext}`);
}
