import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const electronDir = path.join(root, 'node_modules', 'electron');
const marker = path.join(electronDir, 'path.txt');
const installScript = path.join(electronDir, 'install.js');

if (!fs.existsSync(installScript)) {
  process.exit(0);
}

let installed = false;
try {
  const relative = fs.readFileSync(marker, 'utf8').trim();
  installed = fs.existsSync(path.join(electronDir, 'dist', relative));
} catch {
  installed = false;
}

if (installed) process.exit(0);

console.log('Downloading the Electron runtime (one-time setup)…');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
execFileSync(process.execPath, [installScript], { stdio: 'inherit', env });
