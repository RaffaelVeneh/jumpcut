import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AbortError, containerArgs, runFfmpeg } from './ffmpeg.mjs';
import { uniquePath } from './util.mjs';

function cleanError(stderr = '', fallback = 'The export failed') {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const interesting = lines.filter(
    (line) => /error|invalid|failed|unable|unsupported|could not|no such|denied/i.test(line),
  );
  return (interesting.at(-1) ?? lines.at(-1) ?? fallback).slice(0, 500);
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
    mode: job.mode,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt || null,
  };
}

export class TrimService {
  constructor(mediaService) {
    this.media = mediaService;
    this.jobs = new Map();
    this.controllers = new Map();
  }

  start(request) {
    const { mediaId, inPoint, outPoint, mode, outputPath } = request ?? {};
    const entry = this.media.getEntry(mediaId);
    if (!entry) throw new Error('Open a video before exporting');

    const start = Number(inPoint);
    const end = Number(outPoint);
    if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error('Invalid trim range');
    const duration = entry.info.duration;
    const from = Math.max(0, Math.min(start, duration - 0.05));
    const to = Math.max(from + 0.05, Math.min(end, duration));
    if (to - from < 0.05) throw new Error('Choose a longer trim range');

    if (mode !== 'copy' && mode !== 'precise') throw new Error('Unknown export mode');
    if (mode === 'copy' && !entry.plan.copyable) {
      throw new Error('This video needs precise mode to export');
    }

    const target = mode === 'copy' ? entry.plan.copyExt : 'mp4';
    if (!['mp4', 'webm'].includes(target)) throw new Error('Unsupported output format');

    let destination = String(outputPath ?? '').trim();
    if (!destination) throw new Error('Choose an output file');
    destination = path.isAbsolute(destination)
      ? path.resolve(destination)
      : path.resolve(entry.info.dir, destination);
    if (path.extname(destination).toLowerCase() !== `.${target}`) {
      destination = destination.slice(0, destination.length - path.extname(destination).length) + `.${target}`;
    }
    const parent = path.dirname(destination);
    if (!fs.existsSync(parent) || !fs.statSync(parent).isDirectory()) {
      throw new Error('The output folder does not exist');
    }
    if (path.resolve(destination) === path.resolve(entry.info.path)) {
      throw new Error('Choose a different output file');
    }
    const finalDestination = uniquePath(destination);
    const partial = `${finalDestination}.jumpcut-part`;

    const id = crypto.randomBytes(8).toString('hex');
    const job = {
      id,
      status: 'running',
      progress: 0,
      speed: '',
      error: null,
      outPath: finalDestination,
      size: 0,
      duration: to - from,
      mode,
      startedAt: Date.now(),
      finishedAt: null,
      partial,
    };
    this.jobs.set(id, job);

    const videoCodec = entry.info.videoCodec;
    const args = [
      '-hide_banner',
      '-nostdin',
      '-y',
      '-progress', 'pipe:1',
      '-nostats',
      '-ss', from.toFixed(3),
      '-i', entry.info.path,
      '-t', (to - from).toFixed(3),
      '-map', '0:v:0',
      '-map', '0:a:0?',
    ];
    if (mode === 'copy') {
      args.push('-c', 'copy', '-avoid_negative_ts', 'make_zero');
    } else {
      args.push(
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
      );
    }
    args.push(...containerArgs(target, { videoCodec: mode === 'copy' ? videoCodec : 'h264' }));
    args.push(partial);

    const controller = new AbortController();
    this.controllers.set(id, controller);

    void runFfmpeg(args, {
      duration: to - from,
      signal: controller.signal,
      onProgress: ({ percent, speed }) => {
        job.progress = percent;
        job.speed = speed;
      },
    })
      .then(() => {
        this.controllers.delete(id);
        const stat = fs.statSync(partial, { throwIfNoEntry: false });
        if (!stat || stat.size < 1024) throw new Error('The exported file is empty');
        fs.rmSync(finalDestination, { force: true });
        fs.renameSync(partial, finalDestination);
        job.status = 'done';
        job.progress = 100;
        job.size = stat.size;
        job.finishedAt = Date.now();
      })
      .catch((err) => {
        this.controllers.delete(id);
        try {
          fs.rmSync(partial, { force: true });
        } catch {
          /* ignore */
        }
        job.status = err instanceof AbortError ? 'cancelled' : 'error';
        job.progress = 0;
        job.finishedAt = Date.now();
        job.error = err instanceof AbortError ? 'Export cancelled' : cleanError(err.stderr, err.message);
      });

    return jobView(job);
  }

  status(jobId) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Unknown export job');
    return jobView(job);
  }

  cancel(jobId) {
    const controller = this.controllers.get(jobId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  cancelAll() {
    for (const controller of this.controllers.values()) controller.abort();
    this.controllers.clear();
  }

  recent() {
    return [...this.jobs.values()]
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 10)
      .map(jobView);
  }
}
