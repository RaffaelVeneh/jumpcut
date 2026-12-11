import { spawn, spawnSync } from 'node:child_process';
import { _electron as electron } from 'playwright-core';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const ffprobe = require('@ffprobe-installer/ffprobe').path;
const ffmpeg = require('ffmpeg-static');
const electronPath = require('electron');
const mp4 = path.join(root, 'test-media', 'clip.mp4');
const mkv = path.join(root, 'test-media', 'clip.mkv');
const ffv1 = path.join(root, 'test-media', 'clip-ffv1.mkv');
const outDir = path.join(root, 'test-output');
const shots = path.join(root, 'screenshots');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-smoke-'));
const tracksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-tracks-'));
const multiAudio = path.join(tracksDir, 'two-audio.mp4');
const multiSubtitle = path.join(tracksDir, 'two-audio.en.srt');
const audioFile = path.join(tracksDir, 'tone.mp3');
const wmaFile = path.join(tracksDir, 'tone.wma');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(shots, { recursive: true });

for (const file of [mp4, mkv, ffv1]) {
  if (!fs.existsSync(file)) {
    console.error(`Missing ${file}. Run: npm run test:media`);
    process.exit(1);
  }
}

fs.writeFileSync(
  multiSubtitle,
  '1\n00:00:00,500 --> 00:00:03,500\nFirst subtitle line\n\n2\n00:00:04,000 --> 00:00:06,500\nSecond subtitle line\n',
);
const generated = spawnSync(
  ffmpeg,
  [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=8',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=8',
    '-f', 'lavfi', '-i', 'sine=frequency=880:sample_rate=48000:duration=8',
    '-map', '0:v', '-map', '1:a', '-map', '2:a',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=jpn',
    '-movflags', '+faststart', multiAudio,
  ],
  { stdio: 'ignore' },
);
if (generated.status !== 0) {
  console.error('Could not generate the multi-track smoke fixture.');
  process.exit(1);
}
const generatedAudio = spawnSync(
  ffmpeg,
  [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=6',
    '-c:a', 'libmp3lame', '-b:a', '192k',
    '-metadata', 'title=Smoke Tone', '-metadata', 'artist=Jumpcut',
    audioFile,
  ],
  { stdio: 'ignore' },
);
if (generatedAudio.status !== 0) {
  console.error('Could not generate the audio smoke fixture.');
  process.exit(1);
}
const generatedWma = spawnSync(
  ffmpeg,
  [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'sine=frequency=330:sample_rate=44100:duration=6',
    '-c:a', 'wmav2', '-b:a', '128k',
    wmaFile,
  ],
  { stdio: 'ignore' },
);
if (generatedWma.status !== 0) {
  console.error('Could not generate the WMA smoke fixture.');
  process.exit(1);
}

function durationOf(file) {
  const result = spawnSync(
    ffprobe,
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file],
    { encoding: 'utf8' },
  );
  if (result.status !== 0) throw new Error(result.stderr);
  return Number(result.stdout.trim());
}

function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
  console.log(`  ✓ ${message}`);
}

async function waitForState(page, predicate, timeout = 60_000) {
  await page.waitForFunction(predicate, undefined, { timeout });
}

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.JUMPCUT_DEV_URL;
env.JUMPCUT_USER_DATA = userData;

const packaged = process.argv.includes('--packaged');
const executablePath = path.join(root, 'release', 'win-unpacked', 'Jumpcut.exe');
if (packaged && !fs.existsSync(executablePath)) {
  console.error('Packaged app not found. Run: npm run dist:dir');
  process.exit(1);
}

console.log(`Launching Jumpcut${packaged ? ' (packaged)' : ''}…`);
const app = await electron.launch({
  ...(packaged ? { executablePath } : {}),
  args: packaged ? [mp4] : [root, mp4],
  cwd: root,
  env,
});
const page = await app.firstWindow();
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(String(error)));
page.on('console', (message) => {
  if (message.type() === 'error') pageErrors.push(message.text());
});

try {
  await page.waitForSelector('#app[data-ready="true"]', { timeout: 30_000 });
  await page.waitForSelector('#workspace:not([hidden])', { timeout: 30_000 });
  await waitForState(
    page,
    () => Boolean(window.__jumpcut?.getState().playback) && window.__jumpcut?.getState().playerReady,
  );
  let state = await page.evaluate(() => window.__jumpcut.getState());
  console.log('Opened:', state.media?.name, state.media?.videoCodec, state.media?.duration);
  assert(state.media?.name === 'clip.mp4', 'CLI file opens in the player');
  assert(Math.abs((state.media?.duration ?? 0) - 24) < 0.5, 'duration metadata is read');
  assert(state.media?.plan.mode === 'direct', 'MP4/H.264 opens directly');
  assert(
    (await page.evaluate(() => document.querySelector('#workspace')?.dataset.videoFit)) === 'fit',
    'video defaults to fit-to-window',
  );
  assert(state.queueLength >= 3, 'sibling videos form a folder queue');
  assert(state.queueIndex >= 0, 'the current video has a queue position');
  assert(!(await page.locator('#title-queue').isHidden()), 'queue position is visible');
  assert(await page.locator('#btn-next-file').isEnabled(), 'next-video button is enabled');
  assert((await page.locator('#edit-label').textContent()) === 'Edit', 'player mode shows Edit');
  assert((await page.locator('#btn-set-in').count()) === 0, 'player mode has no Set in control');

  await page
    .waitForFunction(() => document.querySelectorAll('#tl-strip img.is-loaded').length >= 12, undefined, {
      timeout: 30_000,
    })
    .catch(() => {});

  // Auto-hide only applies while playing. Paused controls stay visible.
  await page.waitForFunction(() => document.querySelector('video')?.paused === true);
  await page.mouse.move(720, 400);
  await page.waitForTimeout(1200);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === false, 'paused controls do not auto-hide');

  await page.click('#btn-play');
  await page.mouse.move(720, 400);
  await page.waitForTimeout(150);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === true, 'controls hide immediately during playback away from the deck');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(120);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === true, 'arrow-key seek does not reveal the deck');
  assert((await page.locator('#stage-pill').textContent())?.includes('»'), 'forward seek direction is shown on the video');
  await page.screenshot({ path: path.join(shots, '14-hidden-seek.png') });
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(100);
  assert((await page.locator('#stage-pill').textContent())?.includes('«'), 'backward seek direction is shown on the video');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === false, 'pausing brings the controls back');

  await page.mouse.move(720, 860);
  await page.waitForTimeout(500);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === false, 'moving to the bottom edge keeps the controls visible');
  await page.click('#btn-auto-hide');
  await page.waitForTimeout(300);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.controlsHidden === false, 'auto-hide toggle leaves the controls visible');
  await page.waitForTimeout(2200);

  await page.screenshot({ path: path.join(shots, '01-workspace.png') });

  await page.click('#btn-skip-fwd', { button: 'right' });
  await page.waitForTimeout(250);
  assert(await page.locator('#skip-menu').isVisible(), 'right-click opens the jump menu');
  await page.screenshot({ path: path.join(shots, '12-jump-menu.png') });
  await page.click('[data-skip-action="edit"]');
  await page.waitForSelector('#jump-scrim:not([hidden])');
  await page.fill('#jump-value', '10');
  await page.click('#btn-save-jump');
  await page.waitForTimeout(250);
  assert((await page.locator('#skip-fwd-label').textContent()) === '10s', 'mini jump editor updates the skip label');

  await page.click('#btn-speed');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, '10-speed-menu.png') });
  await page.keyboard.press('Escape');

  await page.keyboard.down('Shift');
  await page.keyboard.press('/');
  await page.keyboard.up('Shift');
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, '11-shortcuts.png') });
  await page.keyboard.press('Escape');

  await page.click('#btn-play');
  await page.waitForTimeout(900);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert((state.currentTime ?? 0) > 0.4, 'playback advances');
  await page.click('#btn-play');

  // Editor mode: edit furniture lives in the drawer, not the player transport.
  await page.click('#btn-edit');
  await page.waitForSelector('#trim-drawer.is-open');
  assert(
    await page.evaluate(() => document.querySelector('#workspace')?.classList.contains('is-editor')),
    'Edit opens editor mode',
  );
  assert((await page.locator('#edit-label').textContent()) === 'Done', 'Edit becomes Done in editor mode');
  assert(!(await page.locator('#btn-loop').isHidden()), 'Loop is available in editor mode');

  // Set a trim range around 5.5s → 10.5s using the editor controls.
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = 5.5;
  });
  await page.waitForTimeout(350);
  await page.click('#drawer-set-in');
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = 10.5;
  });
  await page.waitForTimeout(350);
  await page.click('#drawer-set-out');
  await page.waitForTimeout(250);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.inPoint != null && state.outPoint != null, 'in/out points are set');
  assert(!(await page.locator('#chip-len').isHidden()), 'selection length chip is visible');

  await page.waitForFunction(() => (window.__jumpcut?.getState().keyframeCount ?? 0) > 0);
  assert((await page.locator('#tl-keyframes .tl-keyframe').count()) > 0, 'keyframe markers render');
  await page.screenshot({ path: path.join(shots, '02-selection.png') });

  await page.waitForTimeout(450);
  assert(!(await page.locator('#keyframe-note').isHidden()), 'fast-copy keyframe warning is shown');
  await page.screenshot({ path: path.join(shots, '03-trim-panel.png') });
  await page.click('#btn-snap-keyframe');
  await page.waitForTimeout(250);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(Math.abs((state.inPoint ?? 0) - 4) < 0.15, 'snap in aligns the in point to the keyframe');
  await page.evaluate(() => window.__jumpcut.setRange(5.5, 10.5));

  const fastPath = path.join(outDir, 'fast-cut.mp4');
  await page.fill('#output-path', fastPath);
  await page.click('#btn-start-export');
  await page.waitForSelector('#export-success:not([hidden])', { timeout: 120_000 });
  assert(fs.existsSync(fastPath), 'fast export creates a file');
  const fastDuration = durationOf(fastPath);
  console.log(`  fast clip duration: ${fastDuration.toFixed(2)}s`);
  assert(fastDuration > 4 && fastDuration < 9, 'fast export duration is plausible');
  await page.screenshot({ path: path.join(shots, '04-export-done.png') });

  const rememberedDir = await page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem('jumpcut.settings.v1') ?? '{}').lastExportDir ?? '';
    } catch {
      return '';
    }
  });
  assert(rememberedDir === outDir, 'the export folder is remembered');
  const nextSuggestion = await page.evaluate(async (directory) => {
    const current = window.__jumpcut.getState();
    return window.jumpcut.suggestOutput({
      mediaId: current.media.id,
      inPoint: 2,
      outPoint: 3,
      mode: 'precise',
      directory,
    });
  }, rememberedDir);
  assert(
    nextSuggestion.ok && path.dirname(nextSuggestion.path) === outDir,
    'the remembered folder is used for the next suggestion',
  );

  // Precise export, frame-accurate duration.
  await page.evaluate(() => window.__jumpcut.setRange(2, 7));
  await page.click('#mode-precise-label');
  await page.click('#btn-close-trim');
  await page.waitForTimeout(200);
  assert(
    !(await page.evaluate(() => document.querySelector('#workspace')?.classList.contains('is-editor'))),
    'closing the drawer returns to player mode',
  );
  await page.click('#btn-edit');
  const precisePath = path.join(outDir, 'precise-cut.mp4');
  await page.fill('#output-path', precisePath);
  await page.click('#btn-start-export');
  await page.waitForSelector('#export-success:not([hidden])', { timeout: 180_000 });
  assert(fs.existsSync(precisePath), 'precise export creates a file');
  const preciseDuration = durationOf(precisePath);
  console.log(`  precise clip duration: ${preciseDuration.toFixed(2)}s`);
  assert(Math.abs(preciseDuration - 5) < 0.25, 'precise export is frame-accurate (±0.25s)');
  await page.click('#btn-close-trim');
  await page.waitForTimeout(380);

  // Settings + configurable arrow-key jump.
  await page.click('#btn-settings');
  await page.waitForSelector('#settings-scrim:not([hidden])');
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(shots, '05-settings.png') });
  assert(await page.isChecked('#setting-resume'), 'resume playback is on by default');
  assert(await page.isChecked('#setting-autoplay-next'), 'auto-play next is on by default');
  await page.selectOption('#setting-video-fit', 'actual');
  assert(
    (await page.evaluate(() => document.querySelector('#workspace')?.dataset.videoFit)) === 'actual',
    'actual-size display mode applies live',
  );
  await page.selectOption('#setting-video-fit', 'fit');
  assert(
    (await page.evaluate(() => document.querySelector('#workspace')?.dataset.videoFit)) === 'fit',
    'fit-to-window display mode applies live',
  );
  await page.fill('#setting-forward', '10');
  await page.click('#btn-save-settings');
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = 0;
  });
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert((state.currentTime ?? 0) >= 9.5, 'customized forward jump is applied');
  assert((await page.locator('#skip-fwd-label').textContent()) === '10s', 'skip label updates');

  // Home screen + recents.
  await page.click('#btn-home');
  await page.waitForSelector('#home-screen:not([hidden])');
  await page.waitForTimeout(300);
  assert(!(await page.locator('#recents-section').isHidden()), 'recents are listed');
  assert((await page.locator('#tab-files').getAttribute('aria-selected')) === 'true', 'Files is the default recents tab');
  assert((await page.locator('#recents-list .recent-file').count()) > 0, 'file history is listed');
  await page.click('#tab-folders');
  assert((await page.locator('#recents-list .recent-folder').count()) > 0, 'folder history is listed');
  assert(
    (await page.locator('#recents-list .recent-meta').first().textContent())?.includes('files'),
    'folder cards show a file count',
  );
  await page.screenshot({ path: path.join(shots, '06-home-folders.png') });
  await page.click('#tab-files');
  await page.screenshot({ path: path.join(shots, '06-home.png') });

  await page.click('#btn-about-home');
  await page.waitForSelector('#about-scrim:not([hidden])');
  assert((await page.locator('#about-version').textContent()) === 'v0.5.0', 'About shows the app version');
  assert((await page.locator('#about-release-notes li').count()) > 0, 'About includes release notes');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(shots, '13-about.png') });
  await page.click('#btn-done-about');

  // MKV: must be remuxed for playback, then playable.
  await page.evaluate((file) => window.__jumpcut.openPath(file), mkv);
  await page.waitForSelector('#workspace:not([hidden])', { timeout: 30_000 });
  await waitForState(
    page,
    () => Boolean(window.__jumpcut?.getState().media?.name.endsWith('.mkv')),
    30_000,
  );
  await waitForState(
    page,
    () => {
      const state = window.__jumpcut?.getState();
      return state?.playback === true && state?.playerReady === true;
    },
    120_000,
  );
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.media?.plan.mode === 'remux', 'MKV is remuxed instead of re-encoded');
  assert(state.playback === true, 'remuxed MKV is playable');
  await page.waitForFunction(() => (window.__jumpcut?.getState().keyframeCount ?? 0) > 0);
  assert((await page.locator('#tl-keyframes .tl-keyframe').count()) > 0, 'keyframes reload after switching videos');
  await page.click('#btn-play');
  await page.waitForTimeout(700);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert((state.currentTime ?? 0) > 0.3, 'MKV playback advances');
  await page.click('#btn-play');
  await page.screenshot({ path: path.join(shots, '07-mkv.png') });

  // Seeking on the remuxed stream.
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = 15;
  });
  await page.waitForTimeout(600);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(Math.abs((state.currentTime ?? 0) - 15) < 1.5, 'seeking works in the remuxed MKV');

  // Fast copy directly from the Matroska source.
  await page.evaluate(() => window.__jumpcut.setRange(3, 6));
  await page.click('#btn-edit');
  await page.waitForSelector('#trim-drawer.is-open');
  const mkvCut = path.join(outDir, 'mkv-cut.mp4');
  await page.fill('#output-path', mkvCut);
  await page.click('#btn-start-export');
  await page.waitForSelector('#export-success:not([hidden])', { timeout: 120_000 });
  assert(fs.existsSync(mkvCut), 'fast copy from MKV creates a file');
  const mkvDuration = durationOf(mkvCut);
  assert(mkvDuration > 2 && mkvDuration < 7, 'MKV copy duration is plausible');
  await page.click('#btn-close-trim');
  await page.waitForTimeout(350);
  await page.click('#btn-play');

  // Codec that Chromium cannot decode: conversion consent → transcode → playback.
  await page.evaluate((file) => window.__jumpcut.openPath(file), ffv1);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'clip-ffv1.mkv',
    30_000,
  );
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.media?.plan.mode === 'transcode', 'FFV1 is flagged for conversion');
  await page.waitForSelector('#prepare-actions:not([hidden])', { timeout: 10_000 });
  await page.screenshot({ path: path.join(shots, '08-convert.png') });
  await page.click('#btn-convert');
  await waitForState(
    page,
    () => {
      const state = window.__jumpcut?.getState();
      return state?.playback === true && state?.playerReady === true;
    },
    180_000,
  );
  await page.click('#btn-play');
  await page.waitForTimeout(600);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert((state.currentTime ?? 0) > 0.2, 'converted video plays');
  await page.click('#btn-play');

  // A second launch should hand its file to the already-running instance.
  const secondArgs = packaged ? [mp4] : [root, mp4];
  const second = spawn(packaged ? executablePath : electronPath, secondArgs, {
    cwd: root,
    env,
    stdio: 'ignore',
    detached: false,
  });
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'clip.mp4',
    30_000,
  );
  assert(true, 'second launch hands the file to the running app');
  second.unref();
  await waitForState(
    page,
    () => Boolean(window.__jumpcut?.getState().playback) && window.__jumpcut?.getState().playerReady,
    30_000,
  );

  // Selection looping lives in the editor.
  await page.evaluate(() => {
    window.__jumpcut.setRange(2, 3);
    const video = document.querySelector('video');
    if (video) video.currentTime = 2.5;
  });
  await page.click('#btn-edit');
  await page.waitForSelector('#trim-drawer.is-open');
  await page.click('#btn-loop');
  await page.click('#btn-play');
  await page.waitForTimeout(1300);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert((state.currentTime ?? 0) >= 2 && (state.currentTime ?? 0) < 3.2, 'selection loop wraps at the out point');
  await page.click('#btn-play');
  await page.click('#btn-loop');
  await page.click('#btn-close-trim');

  // Fullscreen uses the HTML Fullscreen API so the whole layout can adapt.
  await page.click('#btn-fullscreen');
  await page.waitForTimeout(400);
  assert(
    await page.evaluate(() => Boolean(document.fullscreenElement)),
    'fullscreen can be entered',
  );
  await page.screenshot({ path: path.join(shots, '09-fullscreen.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // The converted FFV1 file is cached; reopening it should not need a new
  // conversion and should become playable immediately.
  await page.evaluate((file) => window.__jumpcut.openPath(file), ffv1);
  await waitForState(
    page,
    () => {
      const state = window.__jumpcut?.getState();
      return state?.media?.name === 'clip-ffv1.mkv' && state?.playback === true;
    },
    30_000,
  );
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.prepare?.status === 'done', 'converted result is served from cache');

  // Resume position + auto-play next in the folder queue.
  await page.evaluate((file) => window.__jumpcut.openPath(file), mp4);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'clip.mp4' && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) {
      video.currentTime = 12;
      video.pause();
    }
  });
  await page.waitForTimeout(250);
  await page.click('#btn-home');
  await page.waitForSelector('#home-screen:not([hidden])');
  await page.waitForTimeout(300);
  assert(
    (await page.locator('#recents-list .recent-meta').first().textContent())?.includes('Resume 00:12'),
    'recents show the resume position',
  );
  await page.evaluate((file) => window.__jumpcut.openPath(file), mp4);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'clip.mp4' && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  await page.waitForTimeout(300);
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(Math.abs((state.currentTime ?? 0) - 12) < 1, 'reopened video resumes at the saved position');

  await page.evaluate(() => {
    const video = document.querySelector('video');
    if (video) video.currentTime = video.duration - 0.4;
  });
  await page.waitForTimeout(200);
  await page.click('#btn-play');
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'demo.mp4' && window.__jumpcut?.getState().currentTime > 0.2,
    15_000,
  );
  assert(true, 'auto-play advances and plays the next video');

  // Multi-track fixture: two audio streams plus an automatic sidecar subtitle.
  await page.evaluate((file) => window.__jumpcut.openPath(file), multiAudio);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.name === 'two-audio.mp4' && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  await page.waitForFunction(() => document.querySelector('video')?.textTracks.length > 0, undefined, {
    timeout: 15_000,
  });
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(state.media?.audioTracks === 2, 'both audio tracks are exposed');
  assert(
    await page.evaluate(() => document.querySelector('video')?.textTracks[0]?.mode === 'showing'),
    'sidecar subtitles auto-load',
  );

  await page.click('#btn-tracks');
  await page.waitForSelector('#tracks-menu:not([hidden])');
  assert((await page.locator('#tracks-audio .tracks-item').count()) === 2, 'the audio menu lists both tracks');
  assert(await page.locator('#tracks-subtitle-style').isVisible(), 'subtitle style controls are available');
  await page.locator('button[data-subtitle-size="large"]').click();
  assert(
    (await page.evaluate(() => document.querySelector('#app')?.dataset.subtitleSize)) === 'large',
    'subtitle size can be changed',
  );
  await page.click('#subtitle-background');
  assert(
    (await page.evaluate(() => document.querySelector('#app')?.dataset.subtitleBg)) === 'none',
    'subtitle background can be removed',
  );
  await page.click('#subtitle-delay-plus');
  await page.waitForFunction(
    () => Number(document.querySelector('video')?.textTracks[0]?.cues?.[0]?.startTime ?? 0) > 0.9,
    undefined,
    { timeout: 5_000 },
  );
  assert(
    (await page.locator('#subtitle-delay-value').textContent()) === '+0.5s',
    'subtitle delay shifts cue timing',
  );
  await page.click('#subtitle-delay-value');
  await page.waitForFunction(
    () => Math.abs(Number(document.querySelector('video')?.textTracks[0]?.cues?.[0]?.startTime ?? 0) - 0.5) < 0.05,
    undefined,
    { timeout: 5_000 },
  );
  assert(true, 'subtitle delay can be reset');
  await page.locator('#tracks-audio .tracks-item').nth(1).click();
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.audioOrdinal === 1 && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  assert(true, 'the second audio track can be selected');
  await page.waitForFunction(() => document.querySelector('video')?.textTracks.length > 0, undefined, {
    timeout: 15_000,
  });
  assert(
    await page.evaluate(() => document.querySelector('video')?.textTracks[0]?.mode === 'showing'),
    'subtitles survive an audio switch',
  );

  await page.click('#btn-tracks');
  await page.waitForSelector('#tracks-menu:not([hidden])');
  await page.locator('#tracks-audio .tracks-item').first().click();
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.audioOrdinal === 0 && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  assert(true, 'switching back to the first audio track uses the direct stream');

  await page.click('#btn-tracks');
  await page.waitForSelector('#tracks-menu:not([hidden])');
  await page.locator('#tracks-subtitles .tracks-item').first().click();
  await page.waitForTimeout(250);
  assert(
    (await page.evaluate(() => document.querySelector('video')?.textTracks.length)) === 0,
    'subtitles can be turned off',
  );

  // Dedicated editor workspace.
  assert((await page.locator('#editor-launch-label').textContent()) === 'Install editor', 'editor starts uninstalled');
  await page.click('#btn-editor');
  let editorPage = null;
  for (let index = 0; index < 60 && !editorPage; index += 1) {
    await page.waitForTimeout(200);
    editorPage = app.windows().find((window) => window !== page) ?? null;
  }
  assert(Boolean(editorPage), 'Open editor launches a second window');
  editorPage.on('pageerror', (error) => pageErrors.push(String(error)));
  await editorPage.waitForSelector('#editor-app[data-ready="true"]', { timeout: 30_000 });
  await editorPage.waitForFunction(() => window.__editor?.getState().source !== null, undefined, {
    timeout: 30_000,
  });
  assert(
    (await page.locator('#editor-launch-label').textContent()) === 'Open editor',
    'editor activation updates the player button',
  );
  await editorPage.evaluate(() => {
    window.__editor?.setSelection(2, 4);
    window.__editor?.cut(2, 4);
  });
  await editorPage.evaluate(() => {
    const video = document.querySelector('#editor-video');
    if (video) video.currentTime = 6;
  });
  await editorPage.waitForTimeout(350);
  await editorPage.evaluate(() => window.__editor?.split());
  const editorState = await editorPage.evaluate(() => window.__editor?.getState());
  assert(editorState?.segments.length === 3, 'editor cut and split update the section list');
  const editorOut = path.join(tracksDir, 'editor-export.mp4');
  const editorExport = await editorPage.evaluate(
    (outputPath) =>
      window.jumpcut.editorExport({
        mediaId: window.__editor?.getState().mediaId ?? '',
        segments: window.__editor?.getState().segments ?? [],
        speed: 1,
        outputPath,
      }),
    editorOut,
  );
  assert(editorExport.ok, 'editor export starts');
  let editorJob = editorExport.job;
  for (let index = 0; index < 120 && editorJob.status === 'running'; index += 1) {
    await page.waitForTimeout(300);
    const status = await editorPage.evaluate(
      (jobId) => window.jumpcut.editorExportStatus(jobId),
      editorJob.id,
    );
    if (!status.ok) throw new Error(status.error);
    editorJob = status.job;
  }
  assert(editorJob.status === 'done', 'editor export completes');
  assert(fs.existsSync(editorOut) && fs.statSync(editorOut).size > 1024, 'editor exports an MP4');
  assert(Math.abs(durationOf(editorOut) - 6) < 0.4, 'editor export duration matches the kept sections');
  await editorPage.close();
  await page.waitForTimeout(300);

  // Audio-only playback.
  await page.evaluate((file) => window.__jumpcut.openPath(file), audioFile);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.kind === 'audio' && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  assert(await page.locator('#btn-edit').isHidden(), 'Editor is hidden for audio');
  assert(await page.locator('#audio-stage').isVisible(), 'audio stage is visible');
  assert(
    (await page.locator('#audio-title').textContent()) === 'Smoke Tone',
    'audio metadata is shown',
  );
  await page.waitForFunction(
    () => !document.querySelector('#tl-wave')?.hidden,
    undefined,
    { timeout: 30_000 },
  );
  await page.click('#btn-play');
  await page.waitForTimeout(700);
  assert(
    ((await page.evaluate(() => window.__jumpcut.getState().currentTime)) ?? 0) > 0.2,
    'audio playback advances',
  );

  await page.evaluate((file) => window.__jumpcut.openPath(file), wmaFile);
  await waitForState(
    page,
    () => window.__jumpcut?.getState().media?.kind === 'audio' && window.__jumpcut?.getState().playerReady,
    30_000,
  );
  state = await page.evaluate(() => window.__jumpcut.getState());
  assert(
    state.media?.plan?.mode === 'transcode' && state.media?.plan?.target === 'm4a',
    'unsupported audio converts to a cached M4A',
  );
  assert(await page.locator('#audio-stage').isVisible(), 'converted audio still uses the audio stage');

  if (pageErrors.length) {
    console.log('Page errors:', pageErrors);
  }
  console.log('\nSmoke test passed.');
} finally {
  await app.evaluate(async ({ app }) => {
    app.exit(0);
  }).catch(() => {});
  await app.close().catch(() => {});
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(tracksDir, { recursive: true, force: true });
}
