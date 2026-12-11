// Run with: npm run test:unit
//
// Export planning and real ffmpeg arguments for fast copy and precise trims.
// Needs no Electron; real-ffmpeg cases are skipped when the binaries are absent.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildTrimArgs } from '../electron/lib/trim-args.mjs';
import {
  audioCopyAllowed,
  planPlayback,
  summarizeAudioStreams,
} from '../electron/lib/plan.mjs';
import { commitPartialFile } from '../electron/lib/util.mjs';

const require = createRequire(import.meta.url);

function resolveBinary(envName, packageName, fallback, pick) {
  if (process.env[envName]) return process.env[envName];
  try {
    const mod = require(packageName);
    const found = pick ? pick(mod) : mod;
    if (typeof found === 'string' && fs.existsSync(found)) return found;
  } catch {
    /* not installed */
  }
  return fallback;
}

const FFMPEG = resolveBinary('JUMPCUT_FFMPEG', 'ffmpeg-static', 'ffmpeg');
const FFPROBE = resolveBinary('JUMPCUT_FFPROBE', '@ffprobe-installer/ffprobe', 'ffprobe', (m) => m.path);

function has(bin) {
  try {
    execFileSync(bin, ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const haveFfmpeg = has(FFMPEG) && has(FFPROBE);

// ---------------------------------------------------------------------------
// Planning (pure)
// ---------------------------------------------------------------------------

function audioOf(entry) {
  if (typeof entry === 'string') {
    return { ordinal: 0, index: 1, codec: entry, channels: 2, language: '', title: '', default: false };
  }
  return {
    ordinal: entry.ordinal ?? 0,
    index: entry.index ?? 1,
    codec: entry.codec,
    channels: entry.channels ?? 2,
    language: entry.language ?? '',
    title: entry.title ?? '',
    default: entry.default ?? false,
  };
}

function infoOf({ ext = 'mkv', container = 'matroska', videoCodec, audio = [] }) {
  const audioStreams = audio.map(audioOf);
  return {
    ext,
    container,
    videoCodec,
    audioCodec: audioStreams[0]?.codec ?? null,
    audioStreams,
  };
}

test('H.264 + AC-3 can fast-copy; only audio is converted', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'h264', audio: ['ac3'] }));
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyExt, 'mp4');
  assert.equal(plan.copyAudio, 'convert');
});

test('H.264 + AAC copies everything', () => {
  const plan = planPlayback(infoOf({ ext: 'mp4', container: 'mov', videoCodec: 'h264', audio: ['aac'] }));
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyAudio, 'copy');
});

test('one unsupported track among several converts audio only', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'h264', audio: ['aac', 'dts'] }));
  assert.equal(plan.copyAudio, 'convert');
});

test('no audio is reported as none', () => {
  const plan = planPlayback(infoOf({ ext: 'mp4', container: 'mov', videoCodec: 'h264', audio: [] }));
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyAudio, 'none');
});

test('VP9 + Opus stays WebM and copies', () => {
  const plan = planPlayback(infoOf({ ext: 'webm', container: 'matroska', videoCodec: 'vp9', audio: ['opus'] }));
  assert.equal(plan.copyExt, 'webm');
  assert.equal(plan.copyAudio, 'copy');
});

test('VP9 + AC-3 exports as WebM with converted audio', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'vp9', audio: ['ac3'] }));
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyExt, 'webm');
  assert.equal(plan.copyAudio, 'convert');
});

test('VP9 + AAC stays WebM and converts audio', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'vp9', audio: ['aac'] }));
  assert.equal(plan.copyExt, 'webm');
  assert.equal(plan.copyAudio, 'convert');
});

test('VP8 never goes into MP4', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'vp8', audio: ['aac'] }));
  assert.equal(plan.copyExt, 'webm');
  assert.equal(plan.copyAudio, 'convert');
});

test('H.265 + Opus uses MP4 and converts the audio', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'hevc', audio: ['opus'] }));
  assert.equal(plan.copyExt, 'mp4');
  assert.equal(plan.copyAudio, 'convert');
});

test('codecs that need conversion are still not copyable', () => {
  const plan = planPlayback(infoOf({ videoCodec: 'ffv1', audio: ['pcm_s16le'] }));
  assert.equal(plan.mode, 'transcode');
  assert.equal(plan.copyable, false);
  assert.equal(plan.copyAudio, 'none');
});

test('audioCopyAllowed is container-specific', () => {
  assert.equal(audioCopyAllowed('aac', 'mp4'), true);
  assert.equal(audioCopyAllowed('ac3', 'mp4'), false);
  assert.equal(audioCopyAllowed('opus', 'webm'), true);
  assert.equal(audioCopyAllowed('aac', 'webm'), false);
});

test('summarizeAudioStreams keeps file order, channels, language and title', () => {
  const streams = [
    { codec_type: 'video', codec_name: 'h264' },
    { codec_type: 'audio', codec_name: 'ac3', channels: 6, tags: { language: 'eng', title: 'English 5.1' } },
    { codec_type: 'subtitle', codec_name: 'subrip' },
    { codec_type: 'audio', codec_name: 'aac', channels: 2 },
  ];
  assert.deepEqual(summarizeAudioStreams(streams), [
    { ordinal: 0, index: 0, codec: 'ac3', channels: 6, language: 'eng', title: 'English 5.1', default: false },
    { ordinal: 1, index: 0, codec: 'aac', channels: 2, language: '', title: '', default: false },
  ]);
});

test('browser-supported audio-only files play directly', () => {
  const info = {
    kind: 'audio',
    ext: 'mp3',
    container: 'mp3',
    videoCodec: '',
    audioCodec: 'mp3',
    audioStreams: [{ ordinal: 0, index: 0, codec: 'mp3', channels: 2 }],
  };
  const plan = planPlayback(info);
  assert.equal(plan.mode, 'direct');
  assert.equal(plan.targetMime, 'audio/mpeg');
});

test('unsupported audio-only files convert to AAC in M4A', () => {
  const info = {
    kind: 'audio',
    ext: 'wma',
    container: 'asf',
    videoCodec: '',
    audioCodec: 'wmav2',
    audioStreams: [{ ordinal: 0, index: 0, codec: 'wmav2', channels: 2 }],
  };
  const plan = planPlayback(info);
  assert.equal(plan.mode, 'transcode');
  assert.equal(plan.target, 'm4a');
  assert.equal(plan.targetMime, 'audio/mp4');
  assert.equal(plan.needsConsent, false);
});

test('a non-first audio track is remuxed instead of played directly', () => {
  const info = infoOf({ ext: 'mp4', container: 'mov', videoCodec: 'h264', audio: ['aac', 'aac'] });
  const first = planPlayback(info, 0);
  const second = planPlayback(info, 1);
  assert.equal(first.mode, 'direct');
  assert.equal(second.mode, 'remux');
  assert.equal(second.target, 'mp4');
});

test('a non-first incompatible audio track only re-encodes audio', () => {
  const info = infoOf({ ext: 'mp4', container: 'mov', videoCodec: 'h264', audio: ['aac', 'ac3'] });
  const second = planPlayback(info, 1);
  assert.equal(second.mode, 'remux-audio');
  assert.equal(second.target, 'mp4');
});

// ---------------------------------------------------------------------------
// Argument construction (pure)
// ---------------------------------------------------------------------------

test('copy args map every audio track and choose copy/convert per track', () => {
  const info = infoOf({
    videoCodec: 'h264',
    audio: [
      { codec: 'ac3', channels: 6, language: 'eng', title: 'English' },
      { codec: 'aac', channels: 2, language: 'jpn' },
    ],
  });
  const args = buildTrimArgs({
    inputPath: 'in.mkv',
    outputPath: 'out.mp4.part',
    from: 1,
    to: 4,
    mode: 'copy',
    target: 'mp4',
    info,
  });
  const joined = args.join(' ');
  assert.match(joined, /-map 0:v:0 -map 0:a\?/);
  assert.match(joined, /-c:v copy/);
  assert.match(joined, /-c:a:0 aac -b:a:0 384k/);
  assert.match(joined, /-c:a:1 copy/);
  assert.match(joined, /-metadata:s:a:0 language=eng/);
  assert.match(joined, /-metadata:s:a:0 title=English/);
  assert.match(joined, /-metadata:s:a:1 language=jpn/);
  assert.doesNotMatch(joined, /libx264/);
  assert.equal(args.at(-1), 'out.mp4.part');
});

test('precise args re-encode video and every audio track', () => {
  const info = infoOf({ videoCodec: 'hevc', audio: ['aac', 'aac'] });
  const joined = buildTrimArgs({
    inputPath: 'in.mkv',
    outputPath: 'out.part',
    from: 0,
    to: 2,
    mode: 'precise',
    target: 'mp4',
    info,
  }).join(' ');
  assert.match(joined, /-c:v libx264/);
  assert.match(joined, /-c:a:0 aac/);
  assert.match(joined, /-c:a:1 aac/);
  assert.doesNotMatch(joined, /-c:v copy/);
  assert.doesNotMatch(joined, /hvc1/);
});

test('webm copy args convert incompatible audio to Opus', () => {
  const info = infoOf({ videoCodec: 'vp9', audio: ['aac', 'opus'] });
  const joined = buildTrimArgs({
    inputPath: 'in.mkv',
    outputPath: 'out.webm.part',
    from: 0,
    to: 2,
    mode: 'copy',
    target: 'webm',
    info,
  }).join(' ');
  assert.match(joined, /-c:v copy/);
  assert.match(joined, /-c:a:0 libopus/);
  assert.match(joined, /-c:a:1 copy/);
  assert.match(joined, /-f webm/);
});

// ---------------------------------------------------------------------------
// No-clobber commit
// ---------------------------------------------------------------------------

test('commitPartialFile never replaces an existing destination', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-commit-'));
  try {
    const desired = path.join(dir, 'clip.mp4');
    const partial = `${desired}.jumpcut-part`;
    fs.writeFileSync(desired, 'existing');
    fs.writeFileSync(partial, 'new export');

    const committed = commitPartialFile(partial, desired);
    assert.notEqual(committed, desired);
    assert.equal(fs.readFileSync(desired, 'utf8'), 'existing');
    assert.equal(fs.readFileSync(committed, 'utf8'), 'new export');
    assert.equal(fs.existsSync(partial), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Real ffmpeg
// ---------------------------------------------------------------------------

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-trim-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function ffmpeg(args) {
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'pipe' });
}

function probe(file) {
  const out = execFileSync(
    FFPROBE,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
    { encoding: 'utf8' },
  );
  return JSON.parse(out);
}

function infoFromFile(file) {
  const data = probe(file);
  const streams = data.streams;
  const video = streams.find((s) => s.codec_type === 'video');
  const audioStreams = summarizeAudioStreams(streams);
  return {
    path: file,
    ext: path.extname(file).slice(1).toLowerCase(),
    container: String(data.format.format_name).split(',')[0],
    videoCodec: video.codec_name,
    audioCodec: audioStreams[0]?.codec ?? null,
    audioStreams,
  };
}

const SRC_VIDEO = ['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=6'];
const SRC_TONE = (freq) => ['-f', 'lavfi', '-i', `sine=frequency=${freq}:sample_rate=48000:duration=6`];
const H264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-keyint_min', '30', '-pix_fmt', 'yuv420p'];

function runExport({ file, mode, from = 1, to = 4 }) {
  const info = infoFromFile(file);
  const plan = planPlayback(info);
  const target = mode === 'copy' ? plan.copyExt : 'mp4';
  const outputPath = path.join(tmp, `out-${path.basename(file)}-${mode}.${target}`);
  const args = buildTrimArgs({ inputPath: file, outputPath, from, to, mode, target, info });
  execFileSync(FFMPEG, args, { stdio: 'pipe' });
  return { plan, info, out: probe(outputPath), outputPath };
}

const maybe = haveFfmpeg ? test : test.skip;

maybe('MKV with 5.1 AC-3 + stereo AAC: fast copy keeps both tracks and the video stream', () => {
  const file = path.join(tmp, 'two-audio.mkv');
  ffmpeg([
    ...SRC_VIDEO, ...SRC_TONE(440), ...SRC_TONE(660),
    '-map', '0:v', '-map', '1:a', '-map', '2:a',
    ...H264,
    '-c:a:0', 'ac3', '-ac:a:0', '6', '-c:a:1', 'aac',
    '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=jpn',
    file,
  ]);

  const { plan, out } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyAudio, 'convert');

  const video = out.streams.filter((s) => s.codec_type === 'video');
  const audio = out.streams.filter((s) => s.codec_type === 'audio');
  assert.equal(video.length, 1);
  assert.equal(video[0].codec_name, 'h264');
  assert.equal(audio.length, 2, 'both audio tracks are exported');
  assert.deepEqual(audio.map((s) => s.codec_name), ['aac', 'aac']);
  assert.equal(audio[0].channels, 6, '5.1 is not downmixed');
  assert.deepEqual(audio.map((s) => s.tags?.language), ['eng', 'jpn'], 'language tags survive');
  const duration = Number(out.format.duration);
  assert.ok(duration > 2.5 && duration < 4.5, `plausible duration, got ${duration}`);
});

maybe('MKV with Opus audio no longer needs a video re-encode for fast copy', () => {
  const file = path.join(tmp, 'opus.mkv');
  ffmpeg([...SRC_VIDEO, ...SRC_TONE(440), ...H264, '-c:a', 'libopus', file]);
  const { plan, out } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyable, true);
  assert.equal(plan.copyAudio, 'convert');
  assert.equal(out.streams.find((s) => s.codec_type === 'video').codec_name, 'h264');
  assert.equal(out.streams.find((s) => s.codec_type === 'audio').codec_name, 'aac');
});

maybe('MP4 H.264 + AAC: fast copy copies the audio untouched', () => {
  const file = path.join(tmp, 'plain.mp4');
  ffmpeg([...SRC_VIDEO, ...SRC_TONE(440), ...H264, '-c:a', 'aac', file]);
  const { plan, out } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyAudio, 'copy');
  assert.equal(out.streams.filter((s) => s.codec_type === 'audio').length, 1);
});

maybe('video without audio exports cleanly', () => {
  const file = path.join(tmp, 'silent.mp4');
  ffmpeg([...SRC_VIDEO, ...H264, file]);
  const { plan, out } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyAudio, 'none');
  assert.equal(out.streams.filter((s) => s.codec_type === 'audio').length, 0);
});

maybe('VP9 + AC-3 MKV fast-copies to WebM with Opus audio', () => {
  const file = path.join(tmp, 'vp9-ac3.mkv');
  ffmpeg([
    ...SRC_VIDEO, ...SRC_TONE(440),
    '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-g', '30',
    '-c:a', 'ac3',
    file,
  ]);
  const { plan, out, outputPath } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyExt, 'webm');
  assert.ok(outputPath.endsWith('.webm'));
  assert.equal(out.streams.find((s) => s.codec_type === 'video').codec_name, 'vp9');
  assert.equal(out.streams.find((s) => s.codec_type === 'audio').codec_name, 'opus');
});

maybe('VP9 + AAC MKV fast-copies to WebM with Opus audio', () => {
  const file = path.join(tmp, 'vp9-aac.mkv');
  ffmpeg([
    ...SRC_VIDEO, ...SRC_TONE(440),
    '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-g', '30',
    '-c:a', 'aac',
    file,
  ]);
  const { plan, out } = runExport({ file, mode: 'copy' });
  assert.equal(plan.copyExt, 'webm');
  assert.equal(plan.copyAudio, 'convert');
  assert.equal(out.streams.find((s) => s.codec_type === 'video').codec_name, 'vp9');
  assert.equal(out.streams.find((s) => s.codec_type === 'audio').codec_name, 'opus');
});

maybe('precise mode exports every audio track too', () => {
  const file = path.join(tmp, 'two-audio-precise.mkv');
  ffmpeg([
    ...SRC_VIDEO, ...SRC_TONE(440), ...SRC_TONE(660),
    '-map', '0:v', '-map', '1:a', '-map', '2:a',
    ...H264,
    '-c:a:0', 'ac3', '-c:a:1', 'aac',
    file,
  ]);
  const { out } = runExport({ file, mode: 'precise', from: 1.5, to: 3.5 });
  const audio = out.streams.filter((s) => s.codec_type === 'audio');
  assert.equal(audio.length, 2);
  assert.ok(audio.every((s) => s.codec_name === 'aac'));
  assert.equal(out.streams.find((s) => s.codec_type === 'video').codec_name, 'h264');
  const duration = Number(out.format.duration);
  assert.ok(Math.abs(duration - 2) < 0.3, `frame-accurate duration, got ${duration}`);
});
