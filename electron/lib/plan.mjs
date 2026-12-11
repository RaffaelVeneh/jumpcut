import { sha1 } from './util.mjs';

const MP4_EXTS = new Set(['mp4', 'm4v', 'mov', '3gp', '3g2']);
const WEBM_EXTS = new Set(['webm']);

const BROWSER_VIDEO_CODECS = new Set(['h264', 'hevc', 'av1', 'vp9', 'vp8']);
const BROWSER_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);
const MP4_VIDEO_CODECS = new Set(['h264', 'hevc', 'av1']);
const WEBM_VIDEO_CODECS = new Set(['vp8', 'vp9', 'av1']);

const MP4_AUDIO_COPY = new Set(['aac', 'mp3']);
const WEBM_AUDIO_COPY = new Set(['opus', 'vorbis']);

const AUDIO_DIRECT_EXT = new Map([
  ['mp3', 'audio/mpeg'],
  ['m4a', 'audio/mp4'],
  ['m4b', 'audio/mp4'],
  ['aac', 'audio/aac'],
  ['flac', 'audio/flac'],
  ['wav', 'audio/wav'],
  ['wave', 'audio/wav'],
  ['ogg', 'audio/ogg'],
  ['oga', 'audio/ogg'],
  ['opus', 'audio/ogg'],
]);
const AUDIO_DIRECT_CODECS = new Set([
  'mp3',
  'aac',
  'flac',
  'vorbis',
  'opus',
  'pcm_s16le',
  'pcm_s24le',
  'pcm_f32le',
  'pcm_u8',
]);

// Video codecs that can be stream-copied into an export. Audio is handled
// separately; a file must not need a full video re-encode just because its
// audio codec is incompatible with the export container.
const COPY_VIDEO_CODECS = new Set(['h264', 'hevc', 'vp8', 'vp9', 'av1']);

/** Can this audio codec be stream-copied into the given export container? */
export function audioCopyAllowed(codec, target) {
  return (target === 'webm' ? WEBM_AUDIO_COPY : MP4_AUDIO_COPY).has(codec);
}

/** Reduce ffprobe's stream list to the audio streams, in file order. */
export function summarizeAudioStreams(streams = []) {
  return streams
    .filter((s) => s.codec_type === 'audio')
    .map((s, ordinal) => ({
      ordinal,
      index: Number(s.index) || 0,
      codec: String(s.codec_name ?? 'unknown'),
      channels: Number(s.channels) || 0,
      language: String(s.tags?.language ?? ''),
      title: String(s.tags?.title ?? ''),
      default: Number(s.disposition?.default) === 1,
    }));
}

/** Text subtitle streams, in file order. */
export function summarizeSubtitleStreams(streams = []) {
  return streams
    .filter((s) => s.codec_type === 'subtitle')
    .map((s, ordinal) => ({
      ordinal,
      index: Number(s.index) || 0,
      codec: String(s.codec_name ?? 'unknown'),
      language: String(s.tags?.language ?? ''),
      title: String(s.tags?.title ?? ''),
      default: Number(s.disposition?.default) === 1,
    }));
}

function audioCodecsOf(info) {
  if (Array.isArray(info.audioStreams)) return info.audioStreams.map((s) => s.codec);
  return info.audioCodec ? [info.audioCodec] : [];
}

/** What a fast-copy export of this file looks like. */
function copyPlan(info) {
  const video = info.videoCodec;
  if (!COPY_VIDEO_CODECS.has(video)) {
    return { copyable: false, copyExt: 'mp4', copyAudio: 'none' };
  }
  // Keep the container tied to the video codec. This avoids odd combinations
  // such as VP9-in-MP4 and gives a predictable WebM/MP4 output.
  const copyExt = ['h264', 'hevc'].includes(video) ? 'mp4' : 'webm';
  const audio = audioCodecsOf(info);
  let copyAudio = 'none';
  if (audio.length > 0) {
    copyAudio = audio.every((codec) => audioCopyAllowed(codec, copyExt)) ? 'copy' : 'convert';
  }
  return { copyable: true, copyExt, copyAudio };
}

export function mediaId(info) {
  return sha1(`${info.path}|${info.size}|${info.mtimeMs}`, 16);
}

/**
 * Decide how the file gets into Chromium:
 *  - direct: the browser can play the original file as-is
 *  - remux: copy the compressed streams into MP4/WebM (fast, lossless)
 *  - remux-audio: copy video, re-encode only the audio
 *  - transcode: decode and re-encode video (slow, last resort)
 */
function planAudioPlayback(info, audioOrdinal) {
  const ext = String(info.ext ?? '').toLowerCase();
  const selected = Array.isArray(info.audioStreams) ? info.audioStreams[audioOrdinal] : null;
  const codec = selected?.codec ?? info.audioCodec ?? '';
  const mime = AUDIO_DIRECT_EXT.get(ext);
  if (audioOrdinal === 0 && mime && AUDIO_DIRECT_CODECS.has(codec)) {
    return {
      mode: 'direct',
      target: ext,
      targetMime: mime,
      needsConsent: false,
      copyable: false,
      copyExt: 'm4a',
      copyAudio: 'none',
    };
  }
  return {
    mode: 'transcode',
    target: 'm4a',
    targetMime: 'audio/mp4',
    needsConsent: false,
    copyable: false,
    copyExt: 'm4a',
    copyAudio: 'none',
  };
}

export function planPlayback(info, audioOrdinal = 0) {
  if (info.kind === 'audio') return planAudioPlayback(info, audioOrdinal);
  const ext = info.ext;
  const video = info.videoCodec;
  const selected = Array.isArray(info.audioStreams) ? info.audioStreams[audioOrdinal] : null;
  const audio = selected?.codec ?? info.audioCodec;
  const inMp4 = MP4_EXTS.has(ext) || /mp4|mov/.test(info.container);
  const inWebm = WEBM_EXTS.has(ext) || (info.container === 'matroska' && ext === 'webm');
  const audioDirect = !audio || BROWSER_AUDIO_CODECS.has(audio);

  const directVideo =
    BROWSER_VIDEO_CODECS.has(video) &&
    ((inMp4 && MP4_VIDEO_CODECS.has(video)) || (inWebm && WEBM_VIDEO_CODECS.has(video)));

  // Chromium only plays the first audio track. Any other selection has to be
  // remuxed/transcoded into a stream where the chosen track is first.
  if (directVideo && audioDirect && audioOrdinal === 0) {
    return {
      mode: 'direct',
      target: ext,
      targetMime: inWebm ? 'video/webm' : 'video/mp4',
      needsConsent: false,
      ...copyPlan(info),
    };
  }

  let target = null;
  if (MP4_VIDEO_CODECS.has(video)) target = 'mp4';
  else if (WEBM_VIDEO_CODECS.has(video)) target = 'webm';

  if (target === 'mp4') {
    const canCopyAudio = !audio || MP4_AUDIO_COPY.has(audio);
    return {
      mode: canCopyAudio ? 'remux' : 'remux-audio',
      target,
      targetMime: 'video/mp4',
      needsConsent: false,
      ...copyPlan(info),
    };
  }

  if (target === 'webm') {
    const canCopyAudio = !audio || WEBM_AUDIO_COPY.has(audio);
    return {
      mode: canCopyAudio ? 'remux' : 'remux-audio',
      target,
      targetMime: 'video/webm',
      needsConsent: false,
      ...copyPlan(info),
    };
  }

  return {
    mode: 'transcode',
    target: 'mp4',
    targetMime: 'video/mp4',
    needsConsent: true,
    copyable: false,
    copyExt: 'mp4',
    copyAudio: 'none',
  };
}

export function prepareKey(id, plan, forceTranscode = false, audioOrdinal = 0) {
  const audio = audioOrdinal > 0 ? `-a${audioOrdinal}` : '';
  if (forceTranscode) return `${id}-transcode-mp4${audio}`;
  return `${id}-${plan.mode}-${plan.target}${audio}`;
}

export function isBrowserPlayable(info) {
  return planPlayback(info).mode === 'direct';
}
