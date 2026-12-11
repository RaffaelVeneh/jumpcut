import fs from 'node:fs';
import path from 'node:path';
import { probe, runFfmpeg, runProcessLines, AbortError } from './ffmpeg.mjs';
import { containerArgs } from './container.mjs';
import { mediaId, planPlayback, prepareKey } from './plan.mjs';
import { ffprobePath, mediaCacheDir, visualsCacheDir } from './paths.mjs';
import { exists } from './util.mjs';

const THUMB_COUNT = 12;
const VISUALS_MARKER = '.complete';

function cleanStderr(stderr = '') {
  const lines = stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const interesting = lines.filter(
    (line) =>
      /error|could not|invalid|failed|unable|unsupported|not found|no such|denied/i.test(line) &&
      !/^frame=|^\[.*@ 0x/i.test(line),
  );
  return (interesting.at(-1) ?? lines.at(-1) ?? '').slice(0, 500);
}

function mediaView(entry) {
  const { info } = entry;
  const plan = entry.playbackPlan ?? entry.plan;
  return {
    id: entry.id,
    kind: info.kind ?? 'video',
    hasVideo: info.hasVideo !== false,
    title: info.title ?? '',
    artist: info.artist ?? '',
    album: info.album ?? '',
    path: info.path,
    name: info.name,
    dir: info.dir,
    size: info.size,
    duration: info.duration,
    width: info.width,
    height: info.height,
    rotation: info.rotation,
    fps: Math.round(info.fps * 100) / 100,
    bitrate: info.bitrate,
    container: info.container,
    videoCodec: info.videoCodec,
    videoProfile: info.videoProfile,
    pixFmt: info.pixFmt,
    isHdr: ['smpte2084', 'arib-std-b67'].includes(info.colorTransfer),
    audioCodec: info.audioCodec,
    audioChannels: info.audioChannels,
    audioSampleRate: info.audioSampleRate,
    hasAudio: info.hasAudio,
    audioTracks: info.audioStreams ?? [],
    audioOrdinal: entry.audioOrdinal ?? 0,
    subtitleTracks: info.subtitleStreams ?? [],
    plan: {
      mode: entry.forceTranscode ? 'transcode' : plan.mode,
      target: entry.forceTranscode ? 'mp4' : plan.target,
      needsConsent: entry.forceTranscode ? false : plan.needsConsent,
      copyable: entry.forceTranscode ? false : plan.copyable,
      copyExt: entry.forceTranscode ? 'mp4' : plan.copyExt,
      copyAudio: entry.forceTranscode ? 'none' : plan.copyAudio,
      targetMime: entry.forceTranscode ? 'video/mp4' : plan.targetMime,
    },
  };
}

function prepareView(job) {
  if (!job) return null;
  return {
    status: job.status,
    progress: Number(job.progress) || 0,
    speed: job.speed || '',
    error: job.error || null,
    mediaUrl: job.mediaUrl || null,
    mode: job.mode,
    target: job.target,
    needsConsent: Boolean(job.needsConsent),
  };
}

export class MediaService {
  constructor(server) {
    this.server = server;
    this.entries = new Map();
    this.visuals = new Map();
    this.controllers = new Map();
    this.visualControllers = new Map();
    this.keyframeControllers = new Map();
    this.closed = false;
  }

  getEntry(id) {
    return this.entries.get(id) ?? null;
  }

  async open(filePath, { audioOrdinal = null } = {}) {
    const resolved = path.resolve(filePath);
    const info = await probe(resolved);
    const plan = planPlayback(info);
    const id = mediaId(info);
    const defaultAudio = info.audioStreams?.find((track) => track.default)?.ordinal ?? 0;
    const selectedAudio =
      Number.isInteger(audioOrdinal) && info.audioStreams?.[audioOrdinal] ? audioOrdinal : defaultAudio;
    const playbackPlan = planPlayback(info, selectedAudio);

    let entry = this.entries.get(id);
    if (!entry) {
      entry = {
        id,
        info,
        plan,
        playbackPlan,
        audioOrdinal: selectedAudio,
        playback: null,
        prepare: null,
        forceTranscode: false,
      };
      this.entries.set(id, entry);
    }
    entry.info = info;
    entry.plan = plan;
    entry.playbackPlan = playbackPlan;
    entry.audioOrdinal = selectedAudio;

    if (playbackPlan.mode === 'direct' && !entry.forceTranscode) {
      this.markDirect(entry);
      return this.openResult(entry);
    }

    const force = entry.forceTranscode;
    const mode = force ? 'transcode' : playbackPlan.mode;
    const target = force ? 'mp4' : playbackPlan.target;
    const cacheKey = prepareKey(id, playbackPlan, force, selectedAudio);
    const cachedPath = path.join(mediaCacheDir(), `${cacheKey}.${target}`);
    if (this.validCacheFile(cachedPath)) {
      this.markPrepared(entry, cachedPath, cacheKey, target, mode);
      return this.openResult(entry);
    }

    if (mode === 'transcode' && playbackPlan.target !== 'm4a') {
      if (!entry.prepare || entry.prepare.status === 'done') {
        entry.prepare = {
          status: 'idle',
          progress: 0,
          speed: '',
          error: null,
          mediaUrl: null,
          mode: 'transcode',
          target: 'mp4',
          needsConsent: true,
          outputPath: null,
        };
      }
    } else if (!entry.prepare || entry.prepare.status !== 'running') {
      this.startPrepare(entry, { forceTranscode: false });
    }

    return this.openResult(entry);
  }

  markDirect(entry) {
    const key = `d-${entry.id}`;
    const plan = entry.playbackPlan;
    this.server.registerFile(key, entry.info.path, plan.targetMime);
    entry.playback = {
      url: this.server.mediaUrl(key),
      mime: plan.targetMime,
      kind: 'direct',
    };
    entry.prepare = null;
  }

  async selectAudio(id, audioOrdinal) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Media is not open');
    const tracks = entry.info.audioStreams ?? [];
    if (!Number.isInteger(audioOrdinal) || audioOrdinal < 0 || audioOrdinal >= tracks.length) {
      throw new Error('That audio track is not available.');
    }
    if (entry.audioOrdinal === audioOrdinal && entry.playback) {
      return this.openResult(entry);
    }

    entry.audioOrdinal = audioOrdinal;
    entry.playbackPlan = entry.forceTranscode
      ? { ...planPlayback(entry.info, audioOrdinal), mode: 'transcode', target: 'mp4', targetMime: 'video/mp4' }
      : planPlayback(entry.info, audioOrdinal);

    if (entry.prepare?.status === 'running') {
      this.controllers.get(entry.id)?.abort();
      this.controllers.delete(entry.id);
      entry.prepare = null;
      entry.playback = null;
    }

    if (!entry.forceTranscode && entry.playbackPlan.mode === 'direct') {
      this.markDirect(entry);
      return this.openResult(entry);
    }

    const force = entry.forceTranscode;
    const mode = force ? 'transcode' : entry.playbackPlan.mode;
    const target = force ? 'mp4' : entry.playbackPlan.target;
    const cacheKey = prepareKey(id, entry.playbackPlan, force, audioOrdinal);
    const cachedPath = path.join(mediaCacheDir(), `${cacheKey}.${target}`);
    if (this.validCacheFile(cachedPath)) {
      this.markPrepared(entry, cachedPath, cacheKey, target, mode);
      return this.openResult(entry);
    }

    // Stop an in-flight preparation for the previous track. Leave the current
    // playback alone: the renderer keeps using it until the new stream is ready.
    this.controllers.get(entry.id)?.abort();
    this.controllers.delete(entry.id);
    entry.prepare = null;
    entry.playback = null;
    this.startPrepare(entry, { forceTranscode: false });
    return this.openResult(entry);
  }

  openResult(entry) {
    return {
      media: mediaView(entry),
      playback: entry.playback,
      prepare: prepareView(entry.prepare),
    };
  }

  validCacheFile(filePath) {
    try {
      const stat = fs.statSync(filePath);
      return stat.isFile() && stat.size > 4096;
    } catch {
      return false;
    }
  }

  markPrepared(entry, filePath, key, target, mode) {
    const mime =
      target === 'm4a'
        ? 'audio/mp4'
        : target === 'webm'
          ? 'video/webm'
          : 'video/mp4';
    this.server.registerFile(`p-${key}`, filePath, mime, { immutable: true });
    entry.playback = {
      url: this.server.mediaUrl(`p-${key}`),
      mime,
      kind: 'prepared',
    };
    entry.prepare = {
      status: 'done',
      progress: 100,
      speed: '',
      error: null,
      mediaUrl: entry.playback.url,
      mode,
      target,
      needsConsent: false,
      outputPath: filePath,
    };
    void this.ensureVisuals(entry);
  }

  buildPrepareArgs(entry, mode, target, outputPath) {
    const { info } = entry;
    const audioOrdinal = entry.audioOrdinal ?? 0;
    if (info.kind === 'audio') {
      return [
        '-hide_banner',
        '-nostdin',
        '-y',
        '-progress', 'pipe:1',
        '-nostats',
        '-i', info.path,
        '-map', `0:a:${audioOrdinal}?`,
        '-vn', '-sn',
        '-map_metadata', '0',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-f', 'ipod',
        '-movflags', '+faststart',
        outputPath,
      ];
    }
    const args = [
      '-hide_banner',
      '-nostdin',
      '-y',
      '-progress', 'pipe:1',
      '-nostats',
      '-i', info.path,
      '-map', '0:v:0',
      '-map', `0:a:${audioOrdinal}?`,
    ];

    if (mode === 'remux') {
      args.push('-c', 'copy');
    } else if (mode === 'remux-audio') {
      args.push('-c:v', 'copy');
      if (target === 'webm') args.push('-c:a', 'libopus', '-b:a', '160k');
      else args.push('-c:a', 'aac', '-b:a', '192k');
    } else {
      args.push(
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
      );
    }

    args.push(
      ...containerArgs(target, {
        videoCodec: mode === 'transcode' ? 'h264' : info.videoCodec,
      }),
    );
    args.push(outputPath);
    return args;
  }

  startPrepare(entry, { forceTranscode = false } = {}) {
    if (this.closed) return prepareView(entry.prepare);
    if (entry.prepare?.status === 'running') return prepareView(entry.prepare);
    if (entry.prepare?.status === 'done' && entry.playback) return prepareView(entry.prepare);

    const plan = entry.playbackPlan ?? entry.plan;
    const mode = forceTranscode ? 'transcode' : plan.mode;
    const target = forceTranscode ? 'mp4' : plan.target;
    if (mode === 'direct') return prepareView(entry.prepare);

    if (forceTranscode) entry.forceTranscode = true;

    const cacheKey = prepareKey(entry.id, plan, forceTranscode, entry.audioOrdinal ?? 0);
    const outputPath = path.join(mediaCacheDir(), `${cacheKey}.${target}`);
    if (this.validCacheFile(outputPath)) {
      this.markPrepared(entry, outputPath, cacheKey, target, mode);
      return prepareView(entry.prepare);
    }

    const partialPath = `${outputPath}.part`;
    try {
      fs.rmSync(partialPath, { force: true });
    } catch {
      /* ignore */
    }

    const job = {
      status: 'running',
      progress: 0,
      speed: '',
      error: null,
      mediaUrl: null,
      mode,
      target,
      needsConsent: false,
      outputPath,
      startedAt: Date.now(),
    };
    entry.prepare = job;
    entry.playback = null;

    const controller = new AbortController();
    this.controllers.set(entry.id, controller);
    const args = this.buildPrepareArgs(entry, mode, target, partialPath);
    void runFfmpeg(args, {
      duration: entry.info.duration,
      signal: controller.signal,
      onProgress: ({ percent, speed }) => {
        job.progress = percent;
        job.speed = speed;
      },
    })
      .then(() => {
        if (this.controllers.get(entry.id) === controller) this.controllers.delete(entry.id);
        if (this.closed) return;
        if (!this.validCacheFile(partialPath)) {
          throw new Error('The prepared file is empty');
        }
        fs.renameSync(partialPath, outputPath);
        this.markPrepared(entry, outputPath, cacheKey, target, mode);
      })
      .catch((err) => {
        if (this.controllers.get(entry.id) === controller) this.controllers.delete(entry.id);
        try {
          fs.rmSync(partialPath, { force: true });
        } catch {
          /* ignore */
        }
        if (this.closed) return;
        job.status = err instanceof AbortError ? 'cancelled' : 'error';
        job.progress = 0;
        job.error = err instanceof AbortError ? 'Cancelled' : cleanStderr(err.stderr) || err.message;
      });

    return prepareView(job);
  }

  async prepare(id, { forceTranscode = false } = {}) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Media is not open');
    const start = this.startPrepare(entry, {
      forceTranscode: forceTranscode || entry.forceTranscode,
    });
    return { prepare: start ?? prepareView(entry.prepare), playback: entry.playback };
  }

  infoFor(id) {
    return this.entries.get(id)?.info ?? null;
  }

  prepareStatus(id) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Media is not open');
    return {
      prepare: prepareView(entry.prepare),
      playback: entry.playback,
      media: mediaView(entry),
    };
  }

  cancelPrepare(id) {
    let cancelled = false;
    for (const map of [this.controllers, this.visualControllers, this.keyframeControllers]) {
      const controller = map.get(id);
      if (controller) {
        controller.abort();
        map.delete(id);
        cancelled = true;
      }
    }
    if (this.visuals.get(id)?.status === 'running') this.visuals.delete(id);
    const entry = this.entries.get(id);
    if (entry?.keyframes?.status === 'running') entry.keyframes = null;
    return cancelled;
  }

  async ensureVisuals(entry) {
    const id = entry.id;
    let state = this.visuals.get(id);
    if (state) return state;

    const dir = path.join(visualsCacheDir(), id);
    const complete = exists(path.join(dir, VISUALS_MARKER));
    state = {
      status: complete ? 'done' : 'running',
      dir,
      promise: null,
    };
    this.visuals.set(id, state);

    if (!complete) {
      fs.mkdirSync(dir, { recursive: true });
      const controller = new AbortController();
      this.visualControllers.set(id, controller);

      state.promise = this.buildVisuals(entry, dir, controller.signal)
        .then(() => {
          if (this.visualControllers.get(id) === controller) this.visualControllers.delete(id);
          if (controller.signal.aborted || this.closed || this.visuals.get(id) !== state) {
            if (this.visuals.get(id) === state) this.visuals.delete(id);
            return;
          }
          state.status = 'done';
          try {
            fs.writeFileSync(path.join(dir, VISUALS_MARKER), String(Date.now()));
          } catch {
            /* ignore */
          }
        })
        .catch((err) => {
          if (this.visualControllers.get(id) === controller) this.visualControllers.delete(id);
          if (
            err instanceof AbortError ||
            controller.signal.aborted ||
            this.closed ||
            this.visuals.get(id) !== state
          ) {
            if (this.visuals.get(id) === state) this.visuals.delete(id);
            return;
          }
          state.status = 'error';
        });
    }
    return state;
  }

  async buildVisuals(entry, dir, signal) {
    const { info } = entry;
    const duration = info.duration;
    const jobs = [];
    if (info.kind !== 'audio') {
      for (let i = 0; i < THUMB_COUNT; i += 1) {
        const time = Math.max(0, Math.min(duration - 0.05, (duration * (i + 0.5)) / THUMB_COUNT));
        const out = path.join(dir, `${i}.jpg`);
        if (!exists(out)) jobs.push({ t: time, out });
      }
    }

    const worker = async (job) => {
      if (signal?.aborted) return;
      const temp = `${job.out}.jumpcut-part.jpg`;
      try {
        fs.rmSync(temp, { force: true });
        await runFfmpeg(
          [
            '-hide_banner', '-nostdin', '-y',
            '-ss', t(job.t), '-i', info.path,
            '-frames:v', '1',
            '-an', '-sn',
            '-vf', 'scale=240:-2',
            '-q:v', '4',
            temp,
          ],
          { duration: 0, signal },
        );
        fs.renameSync(temp, job.out);
      } catch (err) {
        try {
          fs.rmSync(temp, { force: true });
        } catch {
          /* ignore */
        }
        if (err instanceof AbortError || signal?.aborted) throw new AbortError();
        /* A missing thumbnail is not fatal. */
      }
    };

    // Four at a time keeps seeking fast without starving the UI.
    let cursor = 0;
    const runners = Array.from({ length: 4 }, async () => {
      while (cursor < jobs.length && !signal?.aborted) {
        const job = jobs[cursor];
        cursor += 1;
        await worker(job);
      }
    });
    await Promise.all(runners);

    if (signal?.aborted) throw new AbortError();

    if (info.hasAudio) {
      const wavePath = path.join(dir, 'wave.png');
      if (!exists(wavePath)) {
        const temp = path.join(dir, 'wave.jumpcut-part.png');
        try {
          fs.rmSync(temp, { force: true });
          await runFfmpeg(
            [
              '-hide_banner', '-nostdin', '-y',
              '-i', info.path,
              '-filter_complex',
              'aformat=channel_layouts=mono,showwavespic=s=1800x180:colors=0xf26b4b:filter=peak',
              '-frames:v', '1',
              '-an',
              temp,
            ],
            { duration: 0, signal },
          );
          fs.renameSync(temp, wavePath);
        } catch (err) {
          try {
            fs.rmSync(temp, { force: true });
          } catch {
            /* ignore */
          }
          if (err instanceof AbortError || signal?.aborted) throw new AbortError();
          /* Waveform is optional. */
        }
      }
    }
  }

  visualsView(id) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Media is not open');
    const state = this.visuals.get(id);
    if (!state) {
      void this.ensureVisuals(entry);
      return { status: 'running', thumbs: [], wave: null };
    }
    const thumbs = [];
    for (let i = 0; i < THUMB_COUNT; i += 1) {
      if (exists(path.join(state.dir, `${i}.jpg`))) {
        thumbs.push(this.server.thumbUrl(id, i));
      }
    }
    const wavePath = path.join(state.dir, 'wave.png');
    return {
      status: state.status,
      thumbs,
      wave: exists(wavePath) ? this.server.waveUrl(id) : null,
    };
  }

  ensureKeyframes(entry) {
    if (entry.keyframes) return entry.keyframes;
    if (entry.info.kind === 'audio') {
      entry.keyframes = { status: 'done', times: [] };
      return entry.keyframes;
    }
    const state = { status: 'running', times: [] };
    entry.keyframes = state;

    const controller = new AbortController();
    this.keyframeControllers.set(entry.id, controller);
    const times = [];

    void runProcessLines(
      ffprobePath(),
      [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_packets',
        '-show_entries', 'packet=pts_time,flags',
        '-of', 'csv=p=0',
        entry.info.path,
      ],
      {
        signal: controller.signal,
        timeoutMs: 180_000,
        onLine: (line) => {
          const comma = line.lastIndexOf(',');
          if (comma < 0) return;
          const flags = line.slice(comma + 1).trim();
          if (!flags.includes('K')) return;
          const time = Number(line.slice(0, comma));
          if (Number.isFinite(time) && time >= 0) times.push(time);
        },
      },
    )
      .then(() => {
        if (this.keyframeControllers.get(entry.id) === controller) {
          this.keyframeControllers.delete(entry.id);
        }
        if (
          controller.signal.aborted ||
          this.closed ||
          entry.keyframes !== state
        ) {
          if (entry.keyframes === state) entry.keyframes = null;
          return;
        }
        times.sort((a, b) => a - b);
        state.times = times.filter((time, index) => index === 0 || time !== times[index - 1]);
        state.status = 'done';
      })
      .catch((err) => {
        if (this.keyframeControllers.get(entry.id) === controller) {
          this.keyframeControllers.delete(entry.id);
        }
        if (
          err instanceof AbortError ||
          controller.signal.aborted ||
          this.closed ||
          entry.keyframes !== state
        ) {
          if (entry.keyframes === state) entry.keyframes = null;
          return;
        }
        state.status = 'error';
      });

    return state;
  }

  keyframesView(id) {
    const entry = this.entries.get(id);
    if (!entry) throw new Error('Media is not open');
    const state = this.ensureKeyframes(entry);
    return { status: state.status, times: state.times };
  }

  async openAndWarm(filePath) {
    const result = await this.open(filePath);
    const entry = this.entries.get(result.media.id);
    if (entry) {
      void this.ensureVisuals(entry);
      void this.ensureKeyframes(entry);
    }
    return result;
  }

  async close() {
    this.closed = true;
    for (const map of [this.controllers, this.visualControllers, this.keyframeControllers]) {
      for (const controller of map.values()) controller.abort();
      map.clear();
    }
    this.visuals.clear();
  }
}

function t(seconds) {
  return Math.max(0, seconds).toFixed(3);
}

export { THUMB_COUNT };
export function pruneMediaCache(maxBytes = 6 * 1024 * 1024 * 1024) {
  const dir = mediaCacheDir();
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return;
  }
  const files = [];
  for (const name of names) {
    if (name.endsWith('.part') || name.includes('.part.')) continue;
    const filePath = path.join(dir, name);
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile()) files.push({ filePath, size: stat.size, mtimeMs: stat.mtimeMs });
    } catch {
      /* ignore */
    }
  }
  let total = files.reduce((sum, file) => sum + file.size, 0);
  if (total <= maxBytes) return;
  files.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const file of files) {
    if (total <= maxBytes) break;
    try {
      fs.rmSync(file.filePath, { force: true });
      total -= file.size;
    } catch {
      /* file may be in use */
    }
  }
}

export function pruneVisualsCache(maxBytes = 1024 * 1024 * 1024) {
  const root = visualsCacheDir();
  let dirs;
  try {
    dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return;
  }
  const entries = [];
  for (const dir of dirs) {
    const full = path.join(root, dir.name);
    let size = 0;
    let mtime = 0;
    try {
      for (const file of fs.readdirSync(full)) {
        const stat = fs.statSync(path.join(full, file));
        size += stat.size;
        mtime = Math.max(mtime, stat.mtimeMs);
      }
    } catch {
      continue;
    }
    entries.push({ full, size, mtime });
  }
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (total <= maxBytes) return;
  entries.sort((a, b) => a.mtime - b.mtime);
  for (const entry of entries) {
    if (total <= maxBytes) break;
    try {
      fs.rmSync(entry.full, { recursive: true, force: true });
      total -= entry.size;
    } catch {
      /* ignore */
    }
  }
}
