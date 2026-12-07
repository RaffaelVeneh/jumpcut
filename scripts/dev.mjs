import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const electronExe = path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
const env = { ...process.env, JUMPCUT_DEV_URL: 'http://127.0.0.1:5173' };
delete env.ELECTRON_RUN_AS_NODE;

if (!fs.existsSync(electronExe)) {
  console.error('Electron binary is missing. Run: node node_modules/electron/install.js');
  process.exit(1);
}

const vite = spawn(process.execPath, [viteBin, '--port', '5173', '--strictPort'], {
  cwd: root,
  stdio: 'inherit',
  env,
});
let electron = null;
let closing = false;

const shutdown = (code = 0) => {
  if (closing) return;
  closing = true;
  electron?.kill();
  vite.kill();
  setTimeout(() => process.exit(code), 150);
};

vite.on('exit', (code) => shutdown(code ?? 0));

async function waitForServer() {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(env.JUMPCUT_DEV_URL);
      if (response.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Vite dev server did not start');
}

try {
  await waitForServer();
  console.log('Renderer ready at', env.JUMPCUT_DEV_URL);
  electron = spawn(electronExe, ['.'], {
    cwd: root,
    stdio: 'inherit',
    env,
  });
  electron.on('exit', (code) => shutdown(code ?? 0));
} catch (error) {
  console.error(error);
  shutdown(1);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
