import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ffmpegPath, ffprobePath } from './paths.mjs';
import { parseRate } from './util.mjs';
import { summarizeAudioStreams, summarizeSubtitleStreams } from './plan.mjs';

export { containerArgs } from './container.mjs';

export class CommandError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'CommandError';
    this.stderr = details.stderr ?? '';
    this.code = details.code ?? null;
  }
}

export class AbortError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'AbortError';
  }
}

function spawnProcess(bin, args, { signal, windowsHide = true } = {}) {
  if (signal?.aborted) throw new AbortError();
  return spawn(bin, args, {
    windowsHide,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function killProcess(child) {
  // child.killed only means a signal was sent, not that the process exited.
  // Rely on exitCode/signalCode so the hard-kill fallback is actually reachable.
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    child.kill('SIGTERM');
  } catch {
    /* already gone */
  }
  // ffmpeg normally exits promptly on SIGTERM. A delayed hard kill covers
  // encoders that are stuck inside a blocking IO call.
  setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) {
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }
  }, 2500).unref?.();
}

/** Run a process to completion, collecting its output. */
export function runProcess(bin, args, { signal, timeoutMs = 0, maxStdout = 4_000_000 } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnProcess(bin, args, { signal });
    } catch (err) {
      reject(err);
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer = null;

    const onAbort = () => {
      killProcess(child);
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        killProcess(child);
        finish(new CommandError('Timed out', { stderr }));
      }, timeoutMs);
    }

    const finish = (err, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve(value);
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      if (stdout.length > maxStdout) stdout = stdout.slice(-Math.floor(maxStdout / 2));
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > 32_000) stderr = stderr.slice(-16_000);
    });
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      if (signal?.aborted) {
        finish(new AbortError());
        return;
      }
      if (code === 0) finish(null, { stdout, stderr });
      else finish(new CommandError(`Process exited with code ${code}`, { stderr, code }));
    });
  });
}

/**
 * Run a process and invoke `onLine` for each stdout line without buffering all
 * output. Used for keyframe packet scans, which can be large on long videos.
 */
export function runProcessLines(bin, args, { signal, timeoutMs = 0, onLine } = {}) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnProcess(bin, args, { signal });
    } catch (err) {
      reject(err);
      return;
    }

    let pending = '';
    let stderr = '';
    let settled = false;
    let timer = null;

    function finish(err) {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve({ stderr });
    }

    function emit(line) {
      if (!onLine || settled) return;
      try {
        onLine(line);
      } catch (err) {
        killProcess(child);
        finish(err);
      }
    }

    const onAbort = () => killProcess(child);
    signal?.addEventListener('abort', onAbort, { once: true });

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        killProcess(child);
        finish(new CommandError('Timed out', { stderr }));
      }, timeoutMs);
    }

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop() ?? '';
      for (const line of lines) emit(line);
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > 32_000) stderr = stderr.slice(-16_000);
    });
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      if (pending && !signal?.aborted) emit(pending);
      if (settled) return;
      if (signal?.aborted) {
        finish(new AbortError());
        return;
      }
      if (code === 0) finish(null);
      else finish(new CommandError(`Process exited with code ${code}`, { stderr, code }));
    });
  });
}

/** Quickly read a media file's stream and format information. */
export async function probe(filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    throw new CommandError('File not found');
  }
  if (!stat.isFile()) throw new CommandError('Not a file');

  const { stdout } = await runProcess(
    ffprobePath(),
    [
      '-v', 'error',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath,
    ],
    { timeoutMs: 30_000 },
  );

  let data;
  try {
    data = JSON.parse(stdout);
  } catch {
    throw new CommandError('Could not read media information');
  }

  const streams = Array.isArray(data.streams) ? data.streams : [];
  const video =
    streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic) ?? null;
  const audio = streams.find((s) => s.codec_type === 'audio') ?? null;
  if (!video && !audio) throw new CommandError('This file has no audio or video track');

  const audioStreams = summarizeAudioStreams(streams);
  const subtitleStreams = summarizeSubtitleStreams(streams);
  const format = data.format ?? {};
  const duration = Number(format.duration) || Number(video?.duration) || Number(audio?.duration) || 0;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new CommandError('Could not determine the media duration');
  }

  const rotation = video
    ? Math.abs(
        Number(
          video.tags?.rotate ??
            video.side_data_list?.find((entry) => entry.rotation !== undefined)?.rotation ??
            0,
        ) || 0,
      )
    : 0;
  const tags = { ...(format.tags ?? {}), ...(audio?.tags ?? {}) };

  return {
    path: filePath,
    name: path.basename(filePath),
    dir: path.dirname(filePath),
    ext: path.extname(filePath).slice(1).toLowerCase(),
    container: String(format.format_name ?? '').split(',')[0] || '',
    size: stat.size,
    mtimeMs: Math.round(stat.mtimeMs),
    duration,
    kind: video ? 'video' : 'audio',
    hasVideo: Boolean(video),
    width: video ? Number(video.width) || 0 : 0,
    height: video ? Number(video.height) || 0 : 0,
    rotation,
    fps: video ? parseRate(video.avg_frame_rate, parseRate(video.r_frame_rate, 30)) : 0,
    videoCodec: video ? String(video.codec_name ?? 'unknown') : '',
    videoProfile: video ? String(video.profile ?? '') : '',
    pixFmt: video ? String(video.pix_fmt ?? '') : '',
    colorTransfer: video ? String(video.color_transfer ?? '') : '',
    bitrate:
      Number(format.bit_rate) || Number(video?.bit_rate) || Number(audio?.bit_rate) || 0,
    title: String(tags.title ?? ''),
    artist: String(tags.artist ?? tags.album_artist ?? ''),
    album: String(tags.album ?? ''),
    hasAudio: Boolean(audio),
    audioCodec: audio ? String(audio.codec_name ?? 'unknown') : null,
    audioStreams,
    subtitleStreams,
    audioChannels: audio ? Number(audio.channels) || 0 : 0,
    audioSampleRate: audio ? Number(audio.sample_rate) || 0 : 0,
  };
}

function parseProgressTime(key, value) {
  if (key === 'out_time_us' || key === 'out_time_ms') {
    const us = Number(value);
    return Number.isFinite(us) && us > 0 ? us / 1_000_000 : 0;
  }
  if (key === 'out_time') {
    const parts = String(value).split(':').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    }
  }
  return 0;
}

/**
 * Run ffmpeg while reporting progress. ffmpeg's `-progress pipe:1` output is
 * parsed into { seconds, percent, speed }.
 */
export function runFfmpeg(
  args,
  { duration = 0, signal, onProgress, lowPriority = false } = {},
) {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawnProcess(ffmpegPath(), args, { signal });
      if (lowPriority && child.pid) {
        try {
          os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL);
        } catch {
          /* priority is best-effort */
        }
      }
    } catch (err) {
      reject(err);
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;
    let seconds = 0;
    let speed = '';

    const onAbort = () => killProcess(child);
    signal?.addEventListener('abort', onAbort, { once: true });

    const finish = (err) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve({ seconds, stderr });
    };

    const report = (force = false) => {
      if (!onProgress) return;
      const percent = duration > 0 ? Math.max(0, Math.min(99.9, (seconds / duration) * 100)) : 0;
      onProgress({
        seconds,
        percent,
        speed,
        done: force,
      });
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
      const lines = stdout.split(/\r?\n/);
      stdout = lines.pop() ?? '';
      for (const line of lines) {
        const eq = line.indexOf('=');
        if (eq < 0) continue;
        const key = line.slice(0, eq).trim();
        const value = line.slice(eq + 1).trim();
        if (key === 'out_time_us' || key === 'out_time_ms') {
          seconds = parseProgressTime(key, value);
        } else if (key === 'out_time') {
          const parsed = parseProgressTime(key, value);
          if (parsed > 0) seconds = parsed;
        } else if (key === 'speed') {
          speed = value;
          report();
        } else if (key === 'progress') {
          report(value === 'end');
        }
      }
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
      if (stderr.length > 32_000) stderr = stderr.slice(-16_000);
    });
    child.on('error', (err) => finish(err));
    child.on('close', (code) => {
      if (signal?.aborted) {
        finish(new AbortError());
        return;
      }
      if (code === 0) finish(null);
      else finish(new CommandError(`ffmpeg failed (${code})`, { stderr, code }));
    });
  });
}


