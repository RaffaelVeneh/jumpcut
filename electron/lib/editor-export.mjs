import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AbortError, runFfmpeg } from './ffmpeg.mjs';
import { logError } from './log.mjs';
import { commitPartialFile, uniquePath } from './util.mjs';

function cleanError(stderr = '', fallback = 'The export failed') {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const interesting = lines.filter((line) =>
    /error|invalid|failed|unable|unsupported|could not|no such|denied/i.test(line),
  );
  return (interesting.at(-1) ?? lines.at(-1) ?? fallback).slice(0, 500);
}

function normalizeSegments(segments, duration) {
  const normalized = (Array.isArray(segments) ? segments : [])
    .map((segment) => ({
      start: Math.max(0, Math.min(Number(segment.start) || 0, duration)),
      end: Math.max(0, Math.min(Number(segment.end) || 0, duration)),
    }))
    .filter((segment) => segment.end - segment.start >= 0.05)
    .sort((a, b) => a.start - b.start);
  const merged = [];
  for (const segment of normalized) {
    const previous = merged.at(-1);
    if (previous && segment.start <= previous.end + 0.001) {
      previous.end = Math.max(previous.end, segment.end);
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

function buildGraph(segments, speed, hasAudio) {
  // Do not build one trim branch per section and feed them into concat. The
  // concat filter can queue the later branches in memory while the first one is
  // still being encoded; on a 15-minute source that can consume the machine.
  // Select the kept source intervals in one pass, then rebuild timestamps.
  const expression = segments
    .map((segment) => `between(t,${segment.start.toFixed(3)},${segment.end.toFixed(3)})`)
    .join('+');
  const graph = [
    `[0:v]select='${expression}',setpts=N/FRAME_RATE/TB[vsel]`,
  ];
  if (hasAudio) {
    graph.push(`[0:a]aselect='${expression}',asetpts=N/SR/TB[asel]`);
  }

  let videoLabel = '[vsel]';
  let audioLabel = '[asel]';
  if (speed !== 1) {
    graph.push(`[vsel]setpts=PTS/${speed}[vout]`);
    videoLabel = '[vout]';
    if (hasAudio) {
      graph.push(`[asel]atempo=${speed}[aout]`);
      audioLabel = '[aout]';
    }
  }
  return { graph: graph.join(';'), videoLabel, audioLabel };
}

function jobView(job) {
  return {
    id: job.id,
    status: job.status,
    progress: Number(job.progress) || 0,
    speed: job.speed || '',
    error: job.error || null,
    outPath: job.outPath || null,
    size: job.size || 0,
    duration: job.duration,
  };
}

export class EditorExportService {
  constructor(mediaService) {
    this.media = mediaService;
    this.jobs = new Map();
    this.controllers = new Map();
  }

  start({ mediaId, segments, speed, outputPath } = {}) {
    for (const existing of this.jobs.values()) {
      if (existing.status === 'running') throw new Error('An editor export is already running');
    }
    const entry = this.media.getEntry(mediaId);
    if (!entry) throw new Error('Open a video in the editor before exporting');
    if (entry.info.kind === 'audio') throw new Error('The editor exports video files');

    const duration = entry.info.duration;
    const normalized = normalizeSegments(segments, duration);
    if (normalized.length === 0) throw new Error('There are no sections left to export');

    const rate = Number(speed);
    if (!Number.isFinite(rate) || rate < 0.5 || rate > 2) {
      throw new Error('Speed must be between 0.5× and 2×');
    }

    let destination = String(outputPath ?? '').trim();
    if (!destination) throw new Error('Choose an output file');
    destination = path.isAbsolute(destination)
      ? path.resolve(destination)
      : path.resolve(entry.info.dir, destination);
    if (path.extname(destination).toLowerCase() !== '.mp4') {
      destination = destination.slice(0, destination.length - path.extname(destination).length) + '.mp4';
    }
    if (path.resolve(destination) === path.resolve(entry.info.path)) {
      throw new Error('Choose a different output file');
    }
    const parent = path.dirname(destination);
    if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
      throw new Error('The output folder does not exist');
    }

    const finalDestination = uniquePath(destination);
    const partial = `${finalDestination}.jumpcut-part.mp4`;
    const outputDuration = normalized.reduce((sum, segment) => sum + (segment.end - segment.start), 0) / rate;
    const { graph, videoLabel, audioLabel } = buildGraph(normalized, rate, entry.info.hasAudio);
    // A 15-minute 1200p export with libx264's default thread count can saturate
    // every core and make the rest of the desktop unresponsive. Keep the editor
    // export deliberately modest; it is still a background task.
    const threads = Math.max(2, Math.min(4, Math.floor(os.cpus().length / 2)));
    const filterThreads = Math.min(2, threads);

    const args = [
      '-hide_banner',
      '-nostdin',
      '-y',
      '-progress', 'pipe:1',
      '-nostats',
      '-filter_threads', String(filterThreads),
      '-filter_complex_threads', String(filterThreads),
      '-i', entry.info.path,
      '-filter_complex', graph,
      '-map', videoLabel,
    ];
    if (entry.info.hasAudio) args.push('-map', audioLabel);
    args.push(
      '-threads', String(threads),
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
    );
    if (entry.info.hasAudio) args.push('-c:a', 'aac', '-b:a', '192k');
    else args.push('-an');
    args.push('-movflags', '+faststart', '-f', 'mp4', partial);

    const id = crypto.randomBytes(8).toString('hex');
    const job = {
      id,
      status: 'running',
      progress: 0,
      speed: '',
      error: null,
      outPath: finalDestination,
      size: 0,
      duration: outputDuration,
    };
    this.jobs.set(id, job);

    const controller = new AbortController();
    this.controllers.set(id, controller);
    logError(
      'editor-export:start',
      `${path.basename(entry.info.path)} · ${normalized.length} section(s) · ${rate}× · ${threads} threads`,
    );

    void runFfmpeg(args, {
      duration: outputDuration,
      signal: controller.signal,
      lowPriority: true,
      onProgress: ({ percent, speed: encodeSpeed }) => {
        job.progress = percent;
        job.speed = encodeSpeed;
      },
    })
      .then(() => {
        this.controllers.delete(id);
        const stat = fs.statSync(partial, { throwIfNoEntry: false });
        if (!stat || stat.size < 1024) throw new Error('The exported file is empty');
        job.outPath = commitPartialFile(partial, finalDestination);
        job.status = 'done';
        job.progress = 100;
        job.size = stat.size;
        logError('editor-export:done', `${path.basename(job.outPath)} · ${(stat.size / 1024 / 1024).toFixed(1)} MB`);
      })
      .catch((error) => {
        this.controllers.delete(id);
        try {
          fs.rmSync(partial, { force: true });
        } catch {
          /* ignore */
        }
        job.status = error instanceof AbortError ? 'cancelled' : 'error';
        job.progress = 0;
        job.error = error instanceof AbortError ? 'Export cancelled' : cleanError(error.stderr, error.message);
        if (job.status === 'error') logError('editor-export:error', job.error);
      });

    return jobView(job);
  }

  status(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Unknown editor export job');
    return jobView(job);
  }

  cancel(jobId) {
    const controller = this.controllers.get(jobId);
    if (!controller) return false;
    controller.abort();
    this.controllers.delete(jobId);
    return true;
  }

  close() {
    for (const controller of this.controllers.values()) controller.abort();
    this.controllers.clear();
  }
}
