import type { MediaInfo } from './types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** 01:23.4 or 1:01:23.4 */
export function formatTime(seconds: number, tenths = true): string {
  const value = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = value % 60;
  const secText = tenths
    ? secs.toFixed(1).padStart(4, '0')
    : String(Math.floor(secs)).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secText}`;
  }
  return `${String(minutes).padStart(2, '0')}:${secText}`;
}

/** 01:23.45 — used for trim points. */
export function formatPrecise(seconds: number): string {
  const value = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const secs = value % 60;
  const secText = secs.toFixed(2).padStart(5, '0');
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${secText}`;
  }
  return `${String(minutes).padStart(2, '0')}:${secText}`;
}

export function formatBytes(bytes: number): string {
  const value = Number(bytes) || 0;
  if (value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const power = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const amount = value / 1024 ** power;
  return `${amount.toFixed(power === 0 ? 0 : amount >= 10 ? 0 : 1)} ${units[power]}`;
}

export function formatDurationShort(seconds: number): string {
  const value = Math.max(0, Number(seconds) || 0);
  if (value < 60) return `${value.toFixed(value < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(value / 60);
  const secs = Math.round(value % 60);
  if (minutes < 60) return secs > 0 ? `${minutes}m ${secs}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

const CODEC_LABELS: Record<string, string> = {
  h264: 'H.264',
  hevc: 'H.265',
  h265: 'H.265',
  av1: 'AV1',
  vp9: 'VP9',
  vp8: 'VP8',
  avc1: 'H.264',
  prores: 'ProRes',
  mpeg4: 'MPEG-4',
  mpeg2video: 'MPEG-2',
  theora: 'Theora',
  aac: 'AAC',
  mp3: 'MP3',
  opus: 'Opus',
  vorbis: 'Vorbis',
  flac: 'FLAC',
  ac3: 'AC-3',
  eac3: 'E-AC-3',
  pcm_s16le: 'PCM',
};

export function formatCodec(codec: string | null | undefined): string {
  if (!codec) return '—';
  return CODEC_LABELS[codec.toLowerCase()] ?? codec.toUpperCase();
}

export function formatResolution(width: number, height: number): string {
  if (!height) return '—';
  if (height >= 2000) return '4K';
  if (height >= 1400) return '1440p';
  if (height >= 1000) return '1080p';
  if (height >= 700) return '720p';
  if (height >= 460) return '480p';
  return `${width}×${height}`;
}

export function formatFps(fps: number): string {
  if (!Number.isFinite(fps) || fps <= 0) return '—';
  const rounded = Math.round(fps * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)} fps`;
}

export function shortName(filePath: string, max = 44): string {
  const name = filePath.split(/[\\/]/).pop() ?? filePath;
  if (name.length <= max) return name;
  const extIndex = name.lastIndexOf('.');
  const ext = extIndex > 0 ? name.slice(extIndex) : '';
  return `${name.slice(0, Math.max(4, max - ext.length - 1))}…${ext}`;
}

export function skipLabel(seconds: number): string {
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

export function estimateSize(media: MediaInfo, mode: 'copy' | 'precise', duration: number): number {
  if (mode === 'copy') {
    const bitrate = media.bitrate > 0 ? media.bitrate : 8_000_000;
    return (bitrate * duration) / 8;
  }
  const height = media.height || 1080;
  const mbps = height >= 1600 ? 20 : height >= 1000 ? 8 : height >= 700 ? 5 : 3;
  return ((mbps * 1_000_000 + 192_000) * duration) / 8;
}
