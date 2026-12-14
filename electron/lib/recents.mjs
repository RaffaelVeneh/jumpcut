import fs from 'node:fs';
import path from 'node:path';
import { listFolderMedia, listFolderMediaAsync, naturalCompare } from './folders.mjs';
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
    count: Number(item.count) || 0,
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

function makeFolderItem(seed, files) {
  if (files.length === 0) return null;
  const last =
    files.find((file) => file.path.toLowerCase() === String(seed.path ?? '').toLowerCase()) ??
    files[0];
  const isSame = last.path.toLowerCase() === String(seed.path ?? '').toLowerCase();
  return {
    dir: seed.dir,
    folderName: folderName(seed.dir),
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
    this.revision = 0;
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
    // Never touch the filesystem here. Recent folders can live on spun-down
    // HDDs or network drives; scanning them made the window wait 10+ seconds
    // on a cold start. The cached records render immediately; refresh() checks
    // them asynchronously after the window is up.
    this.folders = [...seedByDir.values()]
      .sort((a, b) => b.lastOpened - a.lastOpened)
      .slice(0, MAX_FOLDERS)
      .map((seed) => ({ ...seed }));
    if (legacy || !stored || typeof stored !== 'object' || stored.version !== 2) this.save();
  }

  list() {
    return { files: this.files, folders: this.folders };
  }

  async refresh() {
    if (this.files.length === 0 && this.folders.length === 0) return false;
    const revision = this.revision;
    const [fileResults, folderResults] = await Promise.all([
      Promise.all(
        this.files.map(async (item) => {
          try {
            const stat = await fs.promises.stat(item.path);
            return stat.isFile() ? item : null;
          } catch {
            return null;
          }
        }),
      ),
      Promise.all(
        this.folders.map(async (item) => {
          const files = await listFolderMediaAsync(item.dir);
          return makeFolderItem(item, files);
        }),
      ),
    ]);
    // If the user opened or removed an item while this scan was in flight, do
    // not overwrite the newer list.
    if (revision !== this.revision) return false;
    const files = fileResults.filter(Boolean);
    const folders = folderResults.filter(Boolean);
    const changed = JSON.stringify(files) !== JSON.stringify(this.files) ||
      JSON.stringify(folders) !== JSON.stringify(this.folders);
    if (changed) {
      this.files = files;
      this.folders = folders;
      this.revision += 1;
      this.save();
    }
    return changed;
  }

  add(media, queue) {
    const dir = path.resolve(queue?.dir ?? path.dirname(media.path));
    const files = queue?.files ?? listFolderMedia(dir);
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
    this.revision += 1;
    this.save();
  }

  removeFile(filePath) {
    const target = path.resolve(filePath).toLowerCase();
    this.files = this.files.filter((item) => item.path.toLowerCase() !== target);
    this.revision += 1;
    this.save();
  }

  removeFolder(dir) {
    const target = path.resolve(dir);
    this.folders = this.folders.filter((item) => item.dir !== target);
    this.revision += 1;
    this.save();
  }

  clearFiles() {
    this.files = [];
    this.revision += 1;
    this.save();
  }

  clearFolders() {
    this.folders = [];
    this.revision += 1;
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
