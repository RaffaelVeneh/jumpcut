import { spawnSync } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const ffmpeg = require('ffmpeg-static');
const demo = path.join(root, 'test-media', 'demo.mp4');
const shots = path.join(root, 'docs', 'screenshots');

fs.mkdirSync(shots, { recursive: true });
fs.mkdirSync(path.join(root, 'test-media'), { recursive: true });

if (!fs.existsSync(demo)) {
  console.log('Generating demo footage…');
  const result = spawnSync(
    ffmpeg,
    [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi',
      '-i',
      'gradients=s=1280x720:r=30:d=24:c0=0x090c12:c1=0x123047:c2=0xff6542:c3=0x34162c:n=4:type=spiral:speed=0.018',
      '-f', 'lavfi',
      '-i', 'aevalsrc=0.09*sin(2*PI*196*t)+0.045*sin(2*PI*294*t):s=48000:d=24',
      '-vf',
      "drawtext=fontfile='C\\:/Windows/Fonts/segoeuib.ttf':text='CUT THE WAIT':fontcolor=white@0.92:fontsize=86:x=(w-text_w)/2:y=(h-text_h)/2-34,drawtext=fontfile='C\\:/Windows/Fonts/segoeui.ttf':text='a five-second edit':fontcolor=white@0.55:fontsize=30:x=(w-text_w)/2:y=(h-text_h)/2+62,vignette=PI/5",
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
      '-g', '60', '-keyint_min', '60', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-shortest',
      '-movflags', '+faststart',
      demo,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// Keep the docs About screenshot deterministic and avoid GitHub API rate limits.
const feed = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(
    JSON.stringify({
      tag_name: 'v0.3.1',
      name: 'Jumpcut 0.3.1',
      body: 'Resume playback and auto-play the next episode.',
      published_at: new Date().toISOString(),
      html_url: 'https://github.com/RaffaelVeneh/jumpcut/releases/tag/v0.3.1',
      assets: [],
    }),
  );
});
await new Promise((resolve) => feed.listen(0, '127.0.0.1', resolve));

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-docs-'));
const env = {
  ...process.env,
  JUMPCUT_USER_DATA: userData,
  JUMPCUT_UPDATE_API: `http://127.0.0.1:${feed.address().port}/latest`,
};
delete env.ELECTRON_RUN_AS_NODE;
delete env.JUMPCUT_DEV_URL;

const app = await electron.launch({
  args: [root, demo],
  cwd: root,
  env,
});

try {
  const page = await app.firstWindow();
  await page.waitForSelector('#app[data-ready="true"]', { timeout: 30_000 });
  await page.waitForFunction(
    () => document.querySelectorAll('#tl-strip img.is-loaded').length >= 12,
    undefined,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(500);
  await page.mouse.move(900, 880);
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = 7.4;
  });
  await page.waitForTimeout(350);
  await page.click('#btn-play');
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'workspace.png') });
  await page.evaluate(() => {
    const video = document.querySelector('video');
    video?.pause();
    if (video) video.currentTime = 7.4;
  });
  await page.waitForTimeout(250);

  await page.click('#btn-edit');
  await page.waitForSelector('#trim-drawer.is-open');
  await page.waitForTimeout(450);
  await page.evaluate(() => window.__jumpcut?.setRange(4.6, 12.4));
  await page.waitForTimeout(350);
  await page.locator('#deck').screenshot({ path: path.join(shots, 'selection.png') });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, 'trim.png') });
  await page.click('#btn-close-trim');
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const video = document.querySelector('video');
    video?.pause();
    if (video) video.currentTime = 12;
  });
  await page.waitForTimeout(300);

  await page.click('#btn-home');
  await page.waitForSelector('#home-screen:not([hidden])');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shots, 'home.png') });

  await page.click('#btn-settings');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shots, 'settings.png') });
  await page.click('#btn-about-settings');
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(shots, 'about.png') });
  await page.click('#btn-done-about');
  console.log('Docs screenshots written to', shots);
} finally {
  await app.evaluate(async ({ app }) => app.exit(0)).catch(() => {});
  await app.close().catch(() => {});
  feed.close();
  fs.rmSync(userData, { recursive: true, force: true });
}
