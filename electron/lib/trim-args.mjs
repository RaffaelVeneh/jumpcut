import { containerArgs } from './container.mjs';
import { audioCopyAllowed } from './plan.mjs';

function aacBitrate(channels) {
  if (channels > 6) return '512k';
  if (channels > 2) return '384k';
  return '192k';
}

function opusBitrate(channels) {
  return channels > 2 ? '320k' : '160k';
}

function audioStreamsOf(info) {
  if (Array.isArray(info.audioStreams)) return info.audioStreams;
  if (!info.audioCodec) return [];
  return [{
    codec: info.audioCodec,
    channels: info.audioChannels || 0,
    language: '',
    title: '',
  }];
}

/** Per-stream audio arguments for every audio track that gets exported. */
function audioArgs(streams, { mode, target }) {
  const args = [];
  streams.forEach((stream, index) => {
    const channels = Number(stream.channels) || 2;
    if (mode === 'copy' && audioCopyAllowed(stream.codec, target)) {
      args.push(`-c:a:${index}`, 'copy');
    } else if (target === 'webm') {
      args.push(`-c:a:${index}`, 'libopus', `-b:a:${index}`, opusBitrate(channels));
    } else {
      args.push(`-c:a:${index}`, 'aac', `-b:a:${index}`, aacBitrate(channels));
    }
    if (stream.language) args.push(`-metadata:s:a:${index}`, `language=${stream.language}`);
    if (stream.title) args.push(`-metadata:s:a:${index}`, `title=${stream.title}`);
  });
  return args;
}

/**
 * ffmpeg arguments for one trim export.
 *
 * Every audio track is exported in order. Fast copy copies the video and each
 * audio track the container accepts; only incompatible audio is converted
 * (AAC for MP4, Opus for WebM). Precise mode re-encodes video to H.264 and all
 * audio to AAC. Subtitles are not exported yet.
 */
export function buildTrimArgs({ inputPath, outputPath, from, to, mode, target, info }) {
  const streams = audioStreamsOf(info);
  const args = [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-progress', 'pipe:1',
    '-nostats',
    '-ss', from.toFixed(3),
    '-i', inputPath,
    '-t', (to - from).toFixed(3),
    '-map', '0:v:0',
    '-map', '0:a?',
    '-map_metadata', '0',
  ];

  if (mode === 'copy') {
    args.push('-c:v', 'copy');
  } else {
    args.push(
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '18',
      '-pix_fmt', 'yuv420p',
    );
  }
  args.push(...audioArgs(streams, { mode, target }));
  if (mode === 'copy') args.push('-avoid_negative_ts', 'make_zero');

  args.push(...containerArgs(target, {
    videoCodec: mode === 'copy' ? info.videoCodec : 'h264',
  }));
  args.push(outputPath);
  return args;
}
