import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static');
const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'test-media');
fs.mkdirSync(outDir, { recursive: true });

const mp4 = path.join(outDir, 'clip.mp4');
const mkv = path.join(outDir, 'clip.mkv');
const ffv1 = path.join(outDir, 'clip-ffv1.mkv');
const force = process.argv.includes('--force');

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      stdio: 'inherit',
      windowsHide: true,
    });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

if (force || !fs.existsSync(mp4)) {
  console.log('Rendering 24s test clip (H.264 / AAC)…');
  await run([
    '-f', 'lavfi',
    '-i', 'testsrc2=size=1280x720:rate=30:duration=24',
    '-f', 'lavfi',
    '-i', 'sine=frequency=440:sample_rate=48000:duration=24',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '22',
    '-g', '60',
    '-keyint_min', '60',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '160k',
    '-shortest',
    '-movflags', '+faststart',
    mp4,
  ]);
}

if (force || !fs.existsSync(mkv)) {
  console.log('Remuxing a Matroska test clip…');
  await run(['-i', mp4, '-c', 'copy', mkv]);
}

if (force || !fs.existsSync(ffv1)) {
  console.log('Rendering a codec that needs conversion (FFV1 / PCM)…');
  await run([
    '-f', 'lavfi',
    '-i', 'testsrc2=size=640x360:rate=30:duration=6',
    '-f', 'lavfi',
    '-i', 'sine=frequency=330:sample_rate=48000:duration=6',
    '-c:v', 'ffv1',
    '-level', '3',
    '-c:a', 'pcm_s16le',
    '-shortest',
    ffv1,
  ]);
}

console.log(`Test media ready:\n  ${mp4}\n  ${mkv}\n  ${ffv1}`);
