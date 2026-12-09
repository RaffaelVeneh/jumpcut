import fs from 'node:fs';
import path from 'node:path';
import { listFolderVideos, naturalCompare } from './folders.mjs';
import { readJson, writeJsonAtomic } from './util.mjs';

const MAX_RECENTS = 12;

function folderName(dir) {
  return path.basename(dir) || dir;
}

function makeFolderItem(item, dir, files) {
  const last = files.find((file) => file.path.toLowerCase() === String(item.path ?? '').toLowerCase())
    ?? files[0]
    ?? null;
  return {
    dir,
    folderName: folderName(dir),
    count: files.length,
    path: last?.path ?? String(item.path ?? ''),
    name: last?.name ?? String(item.name ?? path.basename(String(item.path ?? ''))),
    id: last && last.path === item.path ? String(item.id ?? '') : '',
    duration: last && last.path === item.path ? Number(item.duration) || 0 : 0,
    width: last && last.path === item.path ? Number(item.width) || 0 : 0,
    height: last && last.path === item.path ? Number(item.height) || 0 : 0,
    size: last && last.path === item.path ? Number(item.size) || 0 : 0,
    lastOpened: Number(item.lastOpened) || 0,
  };
}

/** One recents entry per folder, resuming the last watched file in it. */
export class RecentStore {
  constructor(filePath) {
    this.filePath = filePath;
    const stored = readJson(filePath, []);
    const byDir = new Map();
    if (Array.isArray(stored)) {
      for (const item of stored) {
        if (!item || !item.path) continue;
        const dir = path.resolve(item.dir ?? path.dirname(String(item.path)));
        const existing = byDir.get(dir);
        if (!existing || Number(item.lastOpened) > existing.lastOpened) {
          byDir.set(dir, { ...item, dir });
        }
      }
    }
    this.items = [...byDir.values()]
      .sort((a, b) => Number(b.lastOpened) - Number(a.lastOpened))
      .slice(0, MAX_RECENTS)
      .map((item) => makeFolderItem(item, item.dir, listFolderVideos(item.dir)))
      .filter((item) => item.count > 0);
  }

  list() {
    let changed = false;
    const alive = [];
    for (const item of this.items) {
      const files = listFolderVideos(item.dir);
      if (files.length === 0) {
        changed = true;
        continue;
      }
      const lastExists = files.some(
        (file) => file.path.toLowerCase() === item.path.toLowerCase(),
      );
      if (!lastExists || item.count !== files.length) {
        alive.push(makeFolderItem(item, item.dir, files));
        changed = true;
      } else {
        alive.push(item);
      }
    }
    // Keep folders ordered by recency even if an older file list is stale.
    alive.sort((a, b) => b.lastOpened - a.lastOpened);
    if (changed || alive.length !== this.items.length) {
      this.items = alive;
      this.save();
    }
    return this.items;
  }

  add(media, queue) {
    const dir = path.resolve(queue?.dir ?? path.dirname(media.path));
    const files = queue?.files ?? listFolderVideos(dir);
    const entry = {
      dir,
      folderName: folderName(dir),
      count: files.length,
      path: media.path,
      name: media.name,
      id: media.id,
      duration: media.duration,
      width: media.width,
      height: media.height,
      size: media.size,
      lastOpened: Date.now(),
    };
    this.items = [
      entry,
      ...this.items.filter((item) => item.dir !== dir),
    ]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX_RECENTS);
    this.save();
  }

  remove(dir) {
    const target = path.resolve(dir);
    this.items = this.items.filter((item) => item.dir !== target);
    this.save();
  }

  clear() {
    this.items = [];
    this.save();
  }

  save() {
    try {
      writeJsonAtomic(this.filePath, this.items);
    } catch {
      /* recents are a convenience; never fail the app for them */
    }
  }
}

export { naturalCompare };
