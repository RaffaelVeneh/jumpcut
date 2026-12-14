import fs from 'node:fs';
import { logFilePath } from './paths.mjs';

let checked = false;

function rotateIfNeeded(filePath) {
  if (checked) return;
  checked = true;
  try {
    const stat = fs.statSync(filePath);
    if (stat.size > 1_000_000) fs.renameSync(filePath, `${filePath}.old`);
  } catch {
    /* no log yet */
  }
}

export function logError(label, error) {
  const message = error?.stack || error?.message || String(error ?? '');
  const line = `[${new Date().toISOString()}] ${label}: ${message}\n`;
  console.error(line.trimEnd());
  try {
    const filePath = logFilePath();
    rotateIfNeeded(filePath);
    fs.appendFileSync(filePath, line, 'utf8');
  } catch {
    /* logging must never break playback */
  }
}

export function logInfo(label, message = '') {
  const line = `[${new Date().toISOString()}] ${label}${message ? `: ${message}` : ''}\n`;
  try {
    const filePath = logFilePath();
    rotateIfNeeded(filePath);
    fs.appendFileSync(filePath, line, 'utf8');
  } catch {
    /* logging must never break playback */
  }
}
