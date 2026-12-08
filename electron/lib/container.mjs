/**
 * Muxer arguments for a target container. Kept free of Electron imports so it
 * can be unit-tested with plain Node.
 */
export function containerArgs(target, { videoCodec = '' } = {}) {
  if (target === 'webm') return ['-f', 'webm'];
  const args = ['-movflags', '+faststart', '-f', 'mp4'];
  if (videoCodec === 'hevc') args.push('-tag:v', 'hvc1');
  return args;
}
