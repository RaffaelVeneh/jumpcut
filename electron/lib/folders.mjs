import fs from 'node:fs';
import path from 'node:path';
import { isMediaExtension } from './util.mjs';

/** Natural order so episodes 1, 2, 10 stay in order. */
export function naturalCompare(a, b) {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/** Video and audio files directly inside one folder, naturally sorted. */
export function listFolderMedia(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && isMediaExtension(entry.name))
    .map((entry) => ({
      name: entry.name,
      path: path.join(dir, entry.name),
    }))
    .sort((a, b) => naturalCompare(a.name, b.name));
}

/** Async variant for startup refresh; never blocks the main event loop. */
export async function listFolderMediaAsync(dir) {
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.isFile() && isMediaExtension(entry.name))
    .map((entry) => ({
      name: entry.name,
      path: path.join(dir, entry.name),
    }))
    .sort((a, b) => naturalCompare(a.name, b.name));
}

/** Build the current file's position inside its folder queue. */
export function folderQueue(filePath) {
  const target = path.resolve(filePath);
  const dir = path.dirname(target);
  const files = listFolderMedia(dir);
  const index = files.findIndex((file) => file.path.toLowerCase() === target.toLowerCase());
  return {
    dir,
    files,
    index: index < 0 ? 0 : index,
  };
}

/** Async variant so opening a cold file does not block the event loop. */
export async function folderQueueAsync(filePath) {
  const target = path.resolve(filePath);
  const dir = path.dirname(target);
  const files = await listFolderMediaAsync(dir);
  const index = files.findIndex((file) => file.path.toLowerCase() === target.toLowerCase());
  return {
    dir,
    files,
    index: index < 0 ? 0 : index,
  };
}
