import { sha1 } from './util.mjs';

const MP4_EXTS = new Set(['mp4', 'm4v', 'mov', '3gp', '3g2']);
const WEBM_EXTS = new Set(['webm']);

const BROWSER_VIDEO_CODECS = new Set(['h264', 'hevc', 'av1', 'vp9', 'vp8']);
const BROWSER_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);
const MP4_VIDEO_CODECS = new Set(['h264', 'hevc', 'av1']);
const WEBM_VIDEO_CODECS = new Set(['vp8', 'vp9', 'av1']);

const MP4_AUDIO_COPY = new Set(['aac', 'mp3']);
const WEBM_AUDIO_COPY = new Set(['opus', 'vorbis']);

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
export function planPlayback(info) {
  const ext = info.ext;
  const video = info.videoCodec;
  const audio = info.audioCodec;
  const inMp4 = MP4_EXTS.has(ext) || /mp4|mov/.test(info.container);
  const inWebm = WEBM_EXTS.has(ext) || (info.container === 'matroska' && ext === 'webm');
  const audioDirect = !audio || BROWSER_AUDIO_CODECS.has(audio);

  const directVideo =
    BROWSER_VIDEO_CODECS.has(video) &&
    ((inMp4 && MP4_VIDEO_CODECS.has(video)) || (inWebm && WEBM_VIDEO_CODECS.has(video)));

  if (directVideo && audioDirect) {
    return {
      mode: 'direct',
      target: ext,
      targetMime: inWebm ? 'video/webm' : 'video/mp4',
      needsConsent: false,
      copyable: isCopyTrimFriendly(video, audio),
      copyExt: copyExtension(video, audio),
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
      copyable: isCopyTrimFriendly(video, audio),
      copyExt: copyExtension(video, audio),
    };
  }

  if (target === 'webm') {
    const canCopyAudio = !audio || WEBM_AUDIO_COPY.has(audio);
    return {
      mode: canCopyAudio ? 'remux' : 'remux-audio',
      target,
      targetMime: 'video/webm',
      needsConsent: false,
      copyable: isCopyTrimFriendly(video, audio),
      copyExt: copyExtension(video, audio),
    };
  }

  return {
    mode: 'transcode',
    target: 'mp4',
    targetMime: 'video/mp4',
    needsConsent: true,
    copyable: false,
    copyExt: 'mp4',
  };
}

export function isCopyTrimFriendly(videoCodec, audioCodec) {
  const audio = audioCodec || null;
  if (['h264', 'hevc'].includes(videoCodec)) {
    return !audio || ['aac', 'mp3'].includes(audio);
  }
  if (['vp8', 'vp9', 'av1'].includes(videoCodec)) {
    return !audio || ['opus', 'vorbis'].includes(audio);
  }
  return false;
}

function copyExtension(videoCodec, audioCodec) {
  if (['vp8', 'vp9', 'av1'].includes(videoCodec)) {
    return ['opus', 'vorbis', null].includes(audioCodec || null) ? 'webm' : 'mp4';
  }
  return 'mp4';
}

export function prepareKey(id, plan, forceTranscode = false) {
  if (forceTranscode) return `${id}-transcode-mp4`;
  return `${id}-${plan.mode}-${plan.target}`;
}

export function isBrowserPlayable(info) {
  return planPlayback(info).mode === 'direct';
}
