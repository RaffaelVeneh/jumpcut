import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const releaseDir = path.join(root, 'release');

const installers = fs
  .readdirSync(releaseDir)
  .filter((name) => /^Jumpcut-Setup-\d[\w.-]*\.exe$/i.test(name))
  .map((name) => {
    const filePath = path.join(releaseDir, name);
    return { name, filePath, mtime: fs.statSync(filePath).mtimeMs };
  })
  .sort((a, b) => b.mtime - a.mtime);

if (installers.length === 0) {
  throw new Error('No versioned installer found in release/');
}

const newest = installers[0];
const stablePath = path.join(releaseDir, 'Jumpcut-Setup.exe');
fs.copyFileSync(newest.filePath, stablePath);
console.log(`Stable installer: ${stablePath} (from ${newest.name})`);
