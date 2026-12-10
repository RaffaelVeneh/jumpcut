/** Convert SubRip to WebVTT so Chromium can render it as a native text track. */
export function toVtt(text: string, format: 'srt' | 'vtt'): string {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return 'WEBVTT\n';
  if (format === 'vtt' || /^WEBVTT\b/i.test(normalized)) {
    return normalized.startsWith('WEBVTT') ? normalized : `WEBVTT\n\n${normalized}`;
  }

  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      if (/^\d+$/.test(lines[0]?.trim() ?? '')) lines.shift();
      if (lines[0]) lines[0] = lines[0].replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      return lines.join('\n').trim();
    })
    .filter(Boolean);

  return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}
