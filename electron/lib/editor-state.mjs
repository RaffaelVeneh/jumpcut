import { readJson, writeJsonAtomic } from './util.mjs';

/**
 * The editor is bundled with the player, but the workspace is opt-in.
 * "Install editor" is a local activation: no download, no second runtime.
 */
export class EditorStore {
  constructor(filePath) {
    this.filePath = filePath;
    const stored = readJson(filePath, {});
    this.enabled = Boolean(stored?.enabled);
  }

  status() {
    return { enabled: this.enabled };
  }

  enable() {
    this.enabled = true;
    this.save();
    return this.status();
  }

  save() {
    try {
      writeJsonAtomic(this.filePath, { enabled: this.enabled });
    } catch {
      /* activation is a convenience; do not fail the app */
    }
  }
}
