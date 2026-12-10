import fs from 'node:fs';
import path from 'node:path';
import { runProcess } from './ffmpeg.mjs';
import { ffmpegPath } from './paths.mjs';

const TEXT_SUBTITLE_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'mov_text',
  'webvtt',
  'text',
]);
const SIDECAR_EXT = new Set(['.srt', '.vtt']);

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const LANGUAGE_NAMES = new Map([
  ['en', 'English'],
  ['eng', 'English'],
  ['ja', 'Japanese'],
  ['jpn', 'Japanese'],
  ['es', 'Spanish'],
  ['spa', 'Spanish'],
  ['fr', 'French'],
  ['fre', 'French'],
  ['de', 'German'],
  ['ger', 'German'],
  ['it', 'Italian'],
  ['ita', 'Italian'],
  ['pt', 'Portuguese'],
  ['por', 'Portuguese'],
  ['ru', 'Russian'],
  ['rus', 'Russian'],
  ['zh', 'Chinese'],
  ['chi', 'Chinese'],
  ['ko', 'Korean'],
  ['kor', 'Korean'],
  ['ar', 'Arabic'],
  ['ara', 'Arabic'],
  ['hi', 'Hindi'],
  ['hin', 'Hindi'],
]);

function languageLabel(language, fallback) {
  if (!language || language === 'und') return fallback;
  return LANGUAGE_NAMES.get(language) ?? language.toUpperCase();
}

function labelForSidecar(language, codec, index) {
  const base = languageLabel(language, 'Subtitles');
  if (codec === 'vtt') return `${base} (VTT)`;
  return index > 0 ? `${base} ${index + 1}` : base;
}

function sidecarTracks(info) {
  let files = [];
  try {
    files = fs.readdirSync(info.dir);
  } catch {
    return [];
  }
  const base = path.basename(info.path, path.extname(info.path));
  const pattern = new RegExp(
    `^${escapeRegExp(base)}(?:[._ -]([A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?))?\\.(srt|vtt)$`,
    'i',
  );
  const tracks = [];
  for (const file of files) {
    const match = pattern.exec(file);
    if (!match) continue;
    const codec = match[2].toLowerCase();
    if (!SIDECAR_EXT.has(`.${codec}`)) continue;
    const language = (match[1] ?? '').toLowerCase();
    const fullPath = path.join(info.dir, file);
    tracks.push({
      id: `sidecar:${fullPath}`,
      kind: 'sidecar',
      label: labelForSidecar(language, codec, tracks.length),
      language,
      codec,
      path: fullPath,
    });
  }
  tracks.sort((a, b) => a.label.localeCompare(b.label));
  return tracks;
}

function embeddedTracks(info) {
  return (info.subtitleStreams ?? [])
    .filter((stream) => TEXT_SUBTITLE_CODECS.has(stream.codec))
    .map((stream) => {
      const language = (stream.language || '').toLowerCase();
      const title = stream.title || languageLabel(language, '');
      return {
        id: `embedded:${stream.ordinal}`,
        kind: 'embedded',
        label: title || `Subtitle ${stream.ordinal + 1}`,
        language,
        codec: stream.codec,
        ordinal: stream.ordinal,
      };
    });
}

export function listSubtitles(info) {
  const sidecar = sidecarTracks(info);
  const embedded = embeddedTracks(info);
  const tracks = [...sidecar, ...embedded].map(({ path: _path, ordinal: _ordinal, ...track }) => track);
  const auto = tracks.find((track) => track.kind === 'sidecar') ?? null;
  return { tracks, auto };
}

export async function loadSubtitle(info, trackId) {
  const allTracks = [...sidecarTracks(info), ...embeddedTracks(info)];
  const track = allTracks.find((entry) => entry.id === trackId);
  if (!track) throw new Error('That subtitle track is no longer available.');

  if (track.kind === 'sidecar') {
    const text = fs.readFileSync(track.path, 'utf8');
    return {
      text,
      label: track.label,
      format: path.extname(track.path).toLowerCase() === '.vtt' ? 'vtt' : 'srt',
    };
  }

  const ordinal = Number(trackId.slice('embedded:'.length));
  const { stdout } = await runProcess(
    ffmpegPath(),
    [
      '-hide_banner',
      '-v', 'error',
      '-nostdin',
      '-i', info.path,
      '-map', `0:s:${ordinal}`,
      '-c:s', 'webvtt',
      '-f', 'webvtt',
      'pipe:1',
    ],
    { timeoutMs: 45_000, maxStdout: 16_000_000 },
  );
  let text = stdout.trim();
  if (!text) throw new Error('This subtitle track has no text.');
  if (!text.startsWith('WEBVTT')) text = `WEBVTT\n\n${text}`;
  return { text, label: track.label, format: 'vtt' };
}
