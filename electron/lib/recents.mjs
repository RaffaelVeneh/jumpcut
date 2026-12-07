import fs from 'node:fs';
import { readJson, writeJsonAtomic } from './util.mjs';

const MAX_RECENTS = 12;

export class RecentStore {
  constructor(filePath) {
    this.filePath = filePath;
    const stored = readJson(filePath, []);
    this.items = Array.isArray(stored) ? stored.filter((item) => item && item.path) : [];
  }

  list() {
    const alive = this.items.filter((item) => {
      try {
        return fs.statSync(item.path).isFile();
      } catch {
        return false;
      }
    });
    if (alive.length !== this.items.length) {
      this.items = alive;
      this.save();
    }
    return this.items;
  }

  add(media) {
    const entry = {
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
      ...this.items.filter((item) => item.path !== media.path),
    ].slice(0, MAX_RECENTS);
    this.save();
  }

  remove(filePath) {
    this.items = this.items.filter((item) => item.path !== filePath);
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
