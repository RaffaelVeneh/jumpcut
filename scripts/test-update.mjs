import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-update-'));
const notes = [
  '## What’s new',
  '',
  '- Auto-hide controls',
  '- Right-click jump editor',
  '- **Built-in update checker**',
  '- About and creator links',
].join('\n');

const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(
    JSON.stringify({
      tag_name: 'v9.9.9',
      name: 'Jumpcut 9.9.9',
      body: notes,
      published_at: new Date().toISOString(),
      html_url: 'https://github.com/RaffaelVeneh/jumpcut/releases/tag/v9.9.9',
      assets: [
        {
          name: 'Jumpcut-Setup.exe',
          browser_download_url:
            'https://github.com/RaffaelVeneh/jumpcut/releases/download/v9.9.9/Jumpcut-Setup.exe',
          size: 166031987,
          digest: 'sha256:0000000000000000000000000000000000000000000000000000000000000000',
        },
      ],
    }),
  );
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

const env = {
  ...process.env,
  JUMPCUT_USER_DATA: userData,
  JUMPCUT_UPDATE_API: `http://127.0.0.1:${port}/latest`,
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.JUMPCUT_DEV_URL;

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  console.log(`  ✓ ${message}`);
}

const app = await electron.launch({ args: [root], cwd: root, env });
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.waitForSelector('#app[data-ready="true"]');
  await page.waitForSelector('#update-scrim:not([hidden])', { timeout: 15_000 });
  assert((await page.locator('#update-title').textContent()) === 'Jumpcut 9.9.9', 'auto-check shows the new version');
  assert((await page.locator('#update-notes').textContent()).includes('Built-in update checker'), 'release notes are shown');

  await page.click('#btn-remind-update');
  await page.waitForTimeout(300);
  assert(await page.locator('#update-scrim').isHidden(), 'remind later closes the prompt');

  await page.click('#btn-about-home');
  await page.waitForTimeout(300);
  assert((await page.locator('#about-update-status').textContent()) === 'Reminder set', 'reminder is persisted');

  await page.click('#btn-check-updates');
  await page.waitForSelector('#update-scrim:not([hidden])', { timeout: 10_000 });
  await page.click('#btn-skip-update');
  await page.waitForTimeout(300);
  assert(await page.locator('#update-scrim').isHidden(), 'skip this version closes the prompt');

  assert(errors.length === 0, 'no renderer errors');
  console.log('\nUpdate checker test passed.');
} finally {
  await app.evaluate(async ({ app }) => app.exit(0)).catch(() => {});
  await app.close().catch(() => {});
  server.close();
  fs.rmSync(userData, { recursive: true, force: true });
}
