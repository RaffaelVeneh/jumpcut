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

function parseTimestamp(value: string): number | null {
  const match = /^(?:(\d{1,2}):)?(\d{2}):(\d{2})\.(\d{3})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number(match[4]);
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

function formatTimestamp(totalSeconds: number): string {
  const totalMs = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(totalMs / 3_600_000);
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000);
  const seconds = Math.floor((totalMs % 60_000) / 1000);
  const millis = totalMs % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Shift cue timings while preserving any WebVTT cue settings. */
export function shiftVttTimestamps(vtt: string, offset: number): string {
  if (!Number.isFinite(offset) || offset === 0) return vtt;
  const shift = (value: string): string => {
    const match = /((?:\d{1,2}:)?\d{2}:\d{2}\.\d{3})/.exec(value);
    if (!match) return value;
    const parsed = parseTimestamp(match[1]);
    if (parsed === null) return value;
    return value.replace(match[1], formatTimestamp(parsed + offset));
  };

  return vtt
    .split('\n')
    .map((line) => {
      if (!line.includes('-->')) return line;
      const [start, end] = line.split('-->');
      if (end === undefined) return line;
      return `${shift(start)} --> ${shift(end)}`;
    })
    .join('\n');
}
