import fs from 'node:fs';
import path from 'node:path';
import { listFolderVideos, naturalCompare } from './folders.mjs';
import { readJson, writeJsonAtomic } from './util.mjs';

const MAX_FILES = 48;
const MAX_FOLDERS = 12;

function folderName(dir) {
  return path.basename(dir) || dir;
}

function fileItem(item, dir) {
  return {
    path: path.resolve(String(item.path)),
    name: String(item.name ?? path.basename(String(item.path))),
    dir,
    folderName: folderName(dir),
    id: String(item.id ?? ''),
    duration: Number(item.duration) || 0,
    width: Number(item.width) || 0,
    height: Number(item.height) || 0,
    size: Number(item.size) || 0,
    lastOpened: Number(item.lastOpened) || 0,
  };
}

function folderSeed(item, dir) {
  return {
    dir,
    folderName: folderName(dir),
    path: String(item.path ?? ''),
    name: String(item.name ?? path.basename(String(item.path ?? ''))),
    id: String(item.id ?? ''),
    duration: Number(item.duration) || 0,
    width: Number(item.width) || 0,
    height: Number(item.height) || 0,
    size: Number(item.size) || 0,
    lastOpened: Number(item.lastOpened) || 0,
  };
}

function dedupeBy(items, key) {
  const map = new Map();
  for (const item of items) {
    const id = key(item);
    const existing = map.get(id);
    if (!existing || Number(item.lastOpened) > Number(existing.lastOpened)) map.set(id, item);
  }
  return [...map.values()].sort((a, b) => Number(b.lastOpened) - Number(a.lastOpened));
}

function makeFolderItem(seed, dir) {
  const files = listFolderVideos(dir);
  if (files.length === 0) return null;
  const last =
    files.find((file) => file.path.toLowerCase() === String(seed.path ?? '').toLowerCase()) ??
    files[0];
  const isSame = last.path.toLowerCase() === String(seed.path ?? '').toLowerCase();
  return {
    dir,
    folderName: folderName(dir),
    count: files.length,
    path: last.path,
    name: last.name,
    id: isSame ? String(seed.id ?? '') : '',
    duration: isSame ? Number(seed.duration) || 0 : 0,
    width: isSame ? Number(seed.width) || 0 : 0,
    height: isSame ? Number(seed.height) || 0 : 0,
    size: isSame ? Number(seed.size) || 0 : 0,
    lastOpened: Number(seed.lastOpened) || 0,
  };
}

export class RecentStore {
  constructor(filePath) {
    this.filePath = filePath;
    const stored = readJson(filePath, null);
    const legacy = Array.isArray(stored);
    const fileSeeds = [];
    const folderSeeds = [];

    if (legacy) {
      for (const item of stored) {
        if (!item || !item.path) continue;
        const dir = path.resolve(item.dir ?? path.dirname(String(item.path)));
        fileSeeds.push(fileItem(item, dir));
        folderSeeds.push(folderSeed(item, dir));
      }
    } else if (stored && typeof stored === 'object') {
      for (const item of Array.isArray(stored.files) ? stored.files : []) {
        if (!item?.path) continue;
        const dir = path.resolve(item.dir ?? path.dirname(String(item.path)));
        fileSeeds.push(fileItem(item, dir));
      }
      for (const item of Array.isArray(stored.folders) ? stored.folders : []) {
        if (!item?.dir) continue;
        folderSeeds.push(folderSeed(item, path.resolve(item.dir)));
      }
    }

    this.files = dedupeBy(fileSeeds, (item) => item.path.toLowerCase()).slice(0, MAX_FILES);
    const seedByDir = new Map();
    for (const seed of folderSeeds) {
      const existing = seedByDir.get(seed.dir);
      if (!existing || seed.lastOpened > existing.lastOpened) seedByDir.set(seed.dir, seed);
    }
    // Older file-only recents had no folder records; rebuilding folders here
    // keeps upgrading users from losing their "resume folder" cards.
    if (legacy) {
      for (const file of this.files) {
        if (!seedByDir.has(file.dir)) seedByDir.set(file.dir, folderSeed(file, file.dir));
      }
    }
    this.folders = [...seedByDir.values()]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX_FOLDERS)
      .map((seed) => makeFolderItem(seed, seed.dir))
      .filter(Boolean);
    if (legacy || !stored || typeof stored !== 'object' || stored.version !== 2) this.save();
  }

  list() {
    let changed = false;
    const files = [];
    for (const item of this.files) {
      let exists = false;
      try {
        exists = fs.statSync(item.path).isFile();
      } catch {
        exists = false;
      }
      if (!exists) {
        changed = true;
        continue;
      }
      files.push(item);
    }

    const folders = [];
    for (const item of this.folders) {
      const rebuilt = makeFolderItem(item, item.dir);
      if (!rebuilt) {
        changed = true;
        continue;
      }
      if (
        rebuilt.count !== item.count ||
        rebuilt.path !== item.path ||
        rebuilt.id !== item.id ||
        rebuilt.lastOpened !== item.lastOpened
      ) {
        changed = true;
      }
      folders.push(rebuilt);
    }
    if (changed) {
      this.files = files;
      this.folders = folders;
      this.save();
    }
    return { files: this.files, folders: this.folders };
  }

  add(media, queue) {
    const dir = path.resolve(queue?.dir ?? path.dirname(media.path));
    const files = queue?.files ?? listFolderVideos(dir);
    const now = Date.now();
    const file = fileItem({ ...media, lastOpened: now }, dir);
    this.files = [file, ...this.files.filter((item) => item.path.toLowerCase() !== file.path.toLowerCase())]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX_FILES);

    const folder = {
      ...folderSeed(
        {
          ...media,
          lastOpened: now,
        },
        dir,
      ),
      count: files.length,
      folderName: folderName(dir),
    };
    this.folders = [folder, ...this.folders.filter((item) => item.dir !== dir)]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX_FOLDERS);
    this.save();
  }

  removeFile(filePath) {
    const target = path.resolve(filePath).toLowerCase();
    this.files = this.files.filter((item) => item.path.toLowerCase() !== target);
    this.save();
  }

  removeFolder(dir) {
    const target = path.resolve(dir);
    this.folders = this.folders.filter((item) => item.dir !== target);
    this.save();
  }

  clearFiles() {
    this.files = [];
    this.save();
  }

  clearFolders() {
    this.folders = [];
    this.save();
  }

  save() {
    try {
      writeJsonAtomic(this.filePath, {
        version: 2,
        files: this.files,
        folders: this.folders,
      });
    } catch {
      /* recents are a convenience; never fail the app for them */
    }
  }
}

export { naturalCompare };
