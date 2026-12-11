import './styles.css';
import './editor.css';
import { formatTime } from './format';
import type {
  EditorExportJob,
  EditorOpenPayload,
  MediaInfo,
  Playback,
  PrepareState,
  Visuals,
} from './types';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

interface Segment {
  id: number;
  start: number;
  end: number;
}

const ui = {
  app: byId('editor-app'),
  source: byId('editor-source'),
  video: byId<HTMLVideoElement>('editor-video'),
  empty: byId('editor-empty'),
  emptyOpen: byId<HTMLButtonElement>('editor-empty-open'),
  open: byId<HTMLButtonElement>('editor-open'),
  headerExport: byId<HTMLButtonElement>('editor-export'),
  prepare: byId('editor-prepare'),
  prepareLabel: byId('editor-prepare-label'),
  prepareProgress: byId('editor-prepare-progress'),
  time: byId('editor-time'),
  duration: byId('editor-duration'),
  play: byId<HTMLButtonElement>('editor-play'),
  speed: byId<HTMLSelectElement>('editor-speed'),
  setIn: byId<HTMLButtonElement>('editor-set-in'),
  setOut: byId<HTMLButtonElement>('editor-set-out'),
  selectionText: byId('editor-selection-text'),
  cutSelection: byId<HTMLButtonElement>('editor-cut-selection'),
  kept: byId('editor-kept'),
  segmentList: byId('editor-segment-list'),
  split: byId<HTMLButtonElement>('editor-split'),
  removeSegment: byId<HTMLButtonElement>('editor-remove-segment'),
  reset: byId<HTMLButtonElement>('editor-reset'),
  exportButton: byId<HTMLButtonElement>('editor-export-button'),
  exportProgress: byId('editor-export-progress'),
  exportFill: byId('editor-export-fill'),
  exportStatus: byId('editor-export-status'),
  exportPercent: byId('editor-export-percent'),
  exportDone: byId('editor-export-done'),
  exportPath: byId('editor-export-path'),
  reveal: byId<HTMLButtonElement>('editor-reveal'),
  cancelExport: byId<HTMLButtonElement>('editor-cancel-export'),
  ruler: byId('editor-ruler'),
  track: byId('editor-track'),
  filmstrip: byId('editor-filmstrip'),
  wave: byId('editor-wave'),
  timelineSegments: byId('editor-timeline-segments'),
  timelineSelection: byId('editor-timeline-selection'),
  playhead: byId('editor-playhead'),
  timelineNote: byId('editor-timeline-note'),
  toast: byId('editor-toast'),
};

let source: {
  media: MediaInfo;
  path: string;
  duration: number;
  visuals: Visuals | null;
} | null = null;
let segments: Segment[] = [];
let nextSegmentId = 1;
let selection: { in: number; out: number } | null = null;
let selectedId: number | null = null;
let playhead = 0;
let speed = 1;
let loading = false;
let dragging = false;
let exportJob: EditorExportJob | null = null;
let exportStarting = false;
let exportSucceeded = false;
let exportTimer = 0;
let toastTimer = 0;
let prepareTimer = 0;
let visualsTimer = 0;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fmt(value: number): string {
  return formatTime(Math.max(0, value), false);
}

function showToast(message: string, duration = 3200): void {
  window.clearTimeout(toastTimer);
  ui.toast.textContent = message;
  ui.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    ui.toast.hidden = true;
  }, duration);
}

function duration(): number {
  return source?.duration ?? 0;
}

function keptDuration(): number {
  return segments.reduce((sum, segment) => sum + (segment.end - segment.start), 0);
}

function currentSegment(): Segment | null {
  return segments.find((segment) => playhead >= segment.start && playhead <= segment.end) ?? null;
}

function segmentAt(time: number): Segment | null {
  return segments.find((segment) => time >= segment.start && time <= segment.end) ?? null;
}

function nextSegmentStart(time: number): number | null {
  const next = segments.find((segment) => segment.start > time + 0.03);
  return next ? next.start : null;
}

function normalizeSegments(items: Segment[]): Segment[] {
  const sorted = items
    .map((item) => ({ ...item, start: Math.max(0, item.start), end: Math.min(duration(), item.end) }))
    .filter((item) => item.end - item.start > 0.04)
    .sort((a, b) => a.start - b.start);
  const merged: Segment[] = [];
  for (const item of sorted) {
    const previous = merged.at(-1);
    if (previous && item.start < previous.end - 0.001) {
      previous.end = Math.max(previous.end, item.end);
    } else {
      merged.push({ ...item });
    }
  }
  return merged;
}

function resetSegments(): void {
  if (!source) return;
  segments = [{ id: nextSegmentId++, start: 0, end: source.duration }];
  selectedId = segments[0]?.id ?? null;
  selection = null;
  renderAll();
}

function updateEmpty(): void {
  ui.empty.hidden = Boolean(source);
  ui.open.disabled = loading;
  ui.emptyOpen.disabled = loading;
  ui.video.classList.toggle('has-source', Boolean(source));
}

function setPlayhead(time: number, seek = true): void {
  const target = clamp(time, 0, duration());
  playhead = target;
  if (seek && source) ui.video.currentTime = target;
  renderPlayhead();
  renderTime();
}

function renderTime(): void {
  ui.time.textContent = fmt(playhead);
  ui.duration.textContent = fmt(duration());
}

function renderPlayhead(): void {
  const total = duration();
  const percent = total > 0 ? (playhead / total) * 100 : 0;
  ui.playhead.style.left = `${clamp(percent, 0, 100)}%`;
}

function renderRuler(): void {
  ui.ruler.replaceChildren();
  const total = duration();
  for (let index = 0; index <= 4; index += 1) {
    const span = document.createElement('span');
    span.style.left = `${index * 25}%`;
    span.textContent = fmt((total * index) / 4);
    ui.ruler.append(span);
  }
}

function renderTimeline(): void {
  const total = duration();
  ui.timelineSegments.replaceChildren();
  if (!source || total <= 0) return;

  for (const segment of segments) {
    const block = document.createElement('div');
    block.className = 'editor-clip';
    block.classList.toggle('is-active', selectedId === segment.id);
    block.style.left = `${(segment.start / total) * 100}%`;
    block.style.width = `${((segment.end - segment.start) / total) * 100}%`;
    const label = document.createElement('span');
    label.className = 'editor-clip-label';
    label.textContent = `${fmt(segment.start)} – ${fmt(segment.end)}`;
    block.append(label);
    ui.timelineSegments.append(block);
  }

  if (selection && selection.out > selection.in) {
    ui.timelineSelection.hidden = false;
    ui.timelineSelection.style.left = `${(selection.in / total) * 100}%`;
    ui.timelineSelection.style.width = `${((selection.out - selection.in) / total) * 100}%`;
  } else {
    ui.timelineSelection.hidden = true;
  }

  ui.timelineNote.textContent = `${segments.length} section${segments.length === 1 ? '' : 's'} · ${fmt(keptDuration())} kept`;
  renderPlayhead();
}

function renderSegmentList(): void {
  ui.segmentList.replaceChildren();
  segments.forEach((segment) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'editor-segment-row';
    row.classList.toggle('is-active', selectedId === segment.id);
    const label = document.createElement('span');
    label.textContent = `${fmt(segment.start)} – ${fmt(segment.end)}`;
    const length = document.createElement('b');
    length.textContent = `${(segment.end - segment.start).toFixed(1)}s`;
    row.append(label, length);
    row.addEventListener('click', () => {
      selectedId = segment.id;
      setPlayhead(segment.start);
      renderAll();
    });
    ui.segmentList.append(row);
  });
}

function renderSelection(): void {
  const hasSelection = Boolean(selection && selection.out - selection.in > 0.04);
  ui.cutSelection.disabled = !hasSelection || !source || loading;
  if (!selection) {
    ui.selectionText.textContent = 'No selection';
  } else {
    ui.selectionText.textContent = `IN ${fmt(selection.in)}  ·  OUT ${fmt(selection.out)}  ·  ${(selection.out - selection.in).toFixed(1)}s`;
  }
}

function renderActions(): void {
  const segment = currentSegment();
  ui.split.disabled = !segment || loading || playhead <= segment.start + 0.04 || playhead >= segment.end - 0.04;
  ui.removeSegment.disabled = selectedId == null || segments.length <= 1 || loading;
  ui.exportButton.disabled = !source || segments.length === 0 || loading || Boolean(exportJob);
  ui.headerExport.disabled = ui.exportButton.disabled;
  ui.setIn.disabled = !source || loading;
  ui.setOut.disabled = !source || loading;
  ui.reset.disabled = !source || loading;
}

function renderAll(): void {
  updateEmpty();
  renderTime();
  renderRuler();
  renderTimeline();
  renderSegmentList();
  renderSelection();
  renderActions();
  ui.kept.textContent = source ? `${segments.length} / ${fmt(keptDuration())}` : '—';
}

function updatePlayButton(): void {
  ui.play.classList.toggle('is-playing', !ui.video.paused && Boolean(source));
  ui.play.setAttribute('aria-label', ui.video.paused ? 'Play' : 'Pause');
}

function togglePlay(): void {
  if (!source) return;
  if (ui.video.paused) void ui.video.play();
  else ui.video.pause();
}

function seekFromEvent(event: PointerEvent): void {
  const rect = ui.track.getBoundingClientRect();
  if (rect.width <= 0) return;
  const time = clamp(((event.clientX - rect.left) / rect.width) * duration(), 0, duration());
  setPlayhead(time);
  const segment = segmentAt(time);
  selectedId = segment?.id ?? null;
  renderAll();
}

function bindTimeline(): void {
  ui.track.addEventListener('pointerdown', (event) => {
    if (!source || event.button !== 0) return;
    event.preventDefault();
    dragging = true;
    ui.track.setPointerCapture(event.pointerId);
    seekFromEvent(event);
  });
  ui.track.addEventListener('pointermove', (event) => {
    if (!dragging || !source) return;
    seekFromEvent(event);
  });
  const stop = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (ui.track.hasPointerCapture(event.pointerId)) ui.track.releasePointerCapture(event.pointerId);
  };
  ui.track.addEventListener('pointerup', stop);
  ui.track.addEventListener('pointercancel', stop);
}

function setIn(): void {
  if (!source) return;
  const time = playhead;
  if (selection && time >= selection.out) {
    selection = { in: time, out: Math.min(duration(), time + 1) };
  } else {
    selection = { in: time, out: selection?.out ?? Math.min(duration(), time + 2) };
  }
  if (selection.out - selection.in < 0.05) selection = null;
  renderAll();
}

function setOut(): void {
  if (!source) return;
  const time = playhead;
  if (!selection) {
    selection = { in: Math.max(0, time - 2), out: time };
  } else if (time <= selection.in) {
    selection = { in: Math.max(0, time - 1), out: time };
  } else {
    selection = { in: selection.in, out: time };
  }
  if ((selection?.out ?? 0) - (selection?.in ?? 0) < 0.05) selection = null;
  renderAll();
}

function subtractRange(from: number, to: number): void {
  const next: Segment[] = [];
  for (const segment of segments) {
    if (to <= segment.start || from >= segment.end) {
      next.push(segment);
      continue;
    }
    if (from > segment.start) {
      next.push({ id: nextSegmentId++, start: segment.start, end: from });
    }
    if (to < segment.end) {
      next.push({ id: nextSegmentId++, start: to, end: segment.end });
    }
  }
  segments = normalizeSegments(next);
  selection = null;
  selectedId = segments[0]?.id ?? null;
  if (segments.length === 0) {
    showToast('All sections removed. Reset to start again.');
    ui.video.pause();
  } else {
    const nextStart = segments.find((segment) => segment.start >= to)?.start ?? segments[0].start;
    setPlayhead(nextStart);
  }
  renderAll();
}

function cutSelection(): void {
  if (!source || !selection || selection.out - selection.in < 0.05) return;
  const range = selection;
  subtractRange(range.in, range.out);
}

function splitAtPlayhead(): void {
  if (!source) return;
  const segment = currentSegment();
  if (!segment) {
    showToast('Move the playhead over a kept section first.');
    return;
  }
  if (playhead <= segment.start + 0.04 || playhead >= segment.end - 0.04) {
    showToast('Move the playhead inside the section.');
    return;
  }
  const right: Segment = { id: nextSegmentId++, start: playhead, end: segment.end };
  segment.end = playhead;
  segments = normalizeSegments([...segments, right]);
  selectedId = right.id;
  renderAll();
}

function removeSelectedSegment(): void {
  if (selectedId == null || segments.length <= 1) {
    showToast('Keep at least one section.');
    return;
  }
  const index = segments.findIndex((segment) => segment.id === selectedId);
  if (index < 0) return;
  const removed = segments[index];
  segments.splice(index, 1);
  selectedId = segments[Math.min(index, segments.length - 1)]?.id ?? null;
  const next = segments.find((segment) => segment.start >= removed.start);
  setPlayhead(next?.start ?? segments[0]?.start ?? 0);
  renderAll();
}

function loadWaveform(mediaId: string, initial: Visuals | null): void {
  window.clearTimeout(visualsTimer);
  let state = initial;
  const apply = (visuals: Visuals | null) => {
    if (!source || source.media.id !== mediaId) return;
    source.visuals = visuals;
    if (visuals?.thumbs?.length) {
      if (ui.filmstrip.childElementCount !== visuals.thumbs.length) {
        ui.filmstrip.replaceChildren();
        for (const thumb of visuals.thumbs) {
          const image = document.createElement('img');
          image.alt = '';
          image.src = thumb;
          ui.filmstrip.append(image);
        }
      }
      ui.wave.style.backgroundImage = '';
    } else if (visuals?.wave) {
      ui.filmstrip.replaceChildren();
      ui.wave.style.backgroundImage = `url("${visuals.wave.replace(/"/g, '%22')}")`;
    }
  };
  apply(state);
  const tick = async () => {
    if (!source || source.media.id !== mediaId) return;
    if (state?.status === 'done') return;
    const result = await window.jumpcut.visuals(mediaId);
    if (!source || source.media.id !== mediaId) return;
    if (result.ok) {
      state = result;
      apply(state);
      if (state.status !== 'done') visualsTimer = window.setTimeout(() => void tick(), 500);
    }
  };
  if (state?.status !== 'done') visualsTimer = window.setTimeout(() => void tick(), 400);
}

async function waitForPlayback(mediaId: string, prepare: PrepareState | null): Promise<Playback | null> {
  let state = prepare;
  let attempts = 0;
  while (state && (state.status === 'running' || state.status === 'idle')) {
    if (state.status === 'idle') {
      throw new Error('This video needs preparation in the player before the Editor can open it.');
    }
    await new Promise((resolve) => window.setTimeout(resolve, 300));
    if (++attempts > 600) throw new Error('Preparing the source took too long.');
    const result = await window.jumpcut.prepareStatus(mediaId);
    if (!result.ok) throw new Error(result.error);
    state = result.prepare;
    if (result.playback) return result.playback;
    if (state?.status === 'error' || state?.status === 'cancelled') {
      throw new Error(state.error || 'The source could not be prepared.');
    }
    ui.prepareProgress.style.width = `${Math.round(state?.progress ?? 0)}%`;
  }
  return null;
}

async function loadSource(filePath: string, payload: EditorOpenPayload | null = null): Promise<void> {
  if (loading) return;
  loading = true;
  window.clearTimeout(prepareTimer);
  ui.filmstrip.replaceChildren();
  ui.wave.style.backgroundImage = '';
  window.clearTimeout(exportTimer);
  exportJob = null;
  exportSucceeded = false;
  ui.exportPath.textContent = '';
  ui.exportDone.hidden = true;
  ui.exportProgress.hidden = true;
  ui.prepare.hidden = false;
  ui.prepareLabel.textContent = 'Preparing source…';
  ui.prepareProgress.style.width = '0%';
  updateEmpty();
  renderActions();

  try {
    const result = await window.jumpcut.editorOpenSource(filePath);
    if (!result.ok) throw new Error(result.error);
    if (result.media.kind !== 'video') throw new Error('The Editor supports video files only.');

    const playback = result.playback ?? (await waitForPlayback(result.media.id, result.prepare));
    if (!playback) throw new Error('This video is not ready to edit.');
    if (result.prepare?.status === 'error') throw new Error(result.prepare.error || 'Preparation failed.');

    source = {
      media: result.media,
      path: result.media.path,
      duration: result.media.duration,
      visuals: result.visuals ?? null,
    };
    ui.source.textContent = result.media.name;
    ui.source.title = result.media.path;
    const ready = new Promise<void>((resolve, reject) => {
      const done = () => resolve();
      ui.video.addEventListener('loadedmetadata', done, { once: true });
      ui.video.addEventListener('error', () => reject(new Error('This video could not be played.')), {
        once: true,
      });
    });
    ui.video.src = playback.url;
    ui.video.load();
    await ready;

    source.duration = Number(ui.video.duration) || result.media.duration;
    segments = [{ id: nextSegmentId++, start: 0, end: source.duration }];
    selectedId = segments[0].id;
    selection = null;
    speed = 1;
    ui.speed.value = '1';
    ui.video.playbackRate = 1;
    const wanted = clamp(Number(payload?.time) || 0, 0, source.duration);
    if (
      payload?.inPoint != null &&
      payload?.outPoint != null &&
      Number(payload.outPoint) > Number(payload.inPoint)
    ) {
      selection = {
        in: clamp(Number(payload.inPoint), 0, source.duration),
        out: clamp(Number(payload.outPoint), 0, source.duration),
      };
    }
    ui.video.currentTime = wanted;
    playhead = wanted;
    loadWaveform(result.media.id, result.visuals ?? null);
    renderAll();
    ui.video.focus();
  } catch (error) {
    showToast(String((error as Error)?.message ?? error), 5200);
    renderAll();
  } finally {
    loading = false;
    ui.prepare.hidden = true;
    updatePlayButton();
    renderAll();
  }
}

function applyPayload(payload: EditorOpenPayload): void {
  if (source && payload.path === source.path) {
    const time = clamp(Number(payload.time) || 0, 0, duration());
    if (payload.inPoint != null && payload.outPoint != null) {
      selection = {
        in: clamp(Number(payload.inPoint), 0, duration()),
        out: clamp(Number(payload.outPoint), 0, duration()),
      };
    }
    setPlayhead(time);
    renderAll();
    return;
  }
  void loadSource(payload.path, payload);
}

function startExportPolling(jobId: string): void {
  window.clearTimeout(exportTimer);
  const tick = async () => {
    const result = await window.jumpcut.editorExportStatus(jobId);
    if (!result.ok) {
      showToast(result.error, 4200);
      exportJob = null;
      renderExport();
      return;
    }
    exportJob = result.job;
    renderExport();
    if (result.job.status === 'running') {
      exportTimer = window.setTimeout(() => void tick(), 280);
    } else if (result.job.status === 'done') {
      ui.exportPath.textContent = result.job.outPath ?? '';
      exportSucceeded = true;
      exportJob = null;
      renderExport();
    } else {
      exportSucceeded = false;
      exportJob = null;
      renderExport();
      showToast(result.job.error || 'Export cancelled.', 4200);
    }
  };
  exportTimer = window.setTimeout(() => void tick(), 220);
}

function renderExport(): void {
  const running = exportJob?.status === 'running' || exportStarting;
  ui.exportProgress.hidden = !running;
  ui.exportFill.style.width = `${Math.round(exportJob?.progress ?? 0)}%`;
  ui.exportStatus.textContent = exportStarting
    ? 'Preparing export…'
    : exportJob?.speed
      ? `Encoding · ${exportJob.speed}`
      : 'Encoding MP4…';
  ui.exportPercent.textContent = `${Math.round(exportJob?.progress ?? 0)}%`;
  ui.exportDone.hidden = !exportSucceeded;
  ui.play.disabled = running;
  ui.exportButton.disabled = !source || segments.length === 0 || loading || running;
  ui.headerExport.disabled = ui.exportButton.disabled;
  ui.exportButton.textContent = running ? 'Exporting…' : 'Export MP4';
}

async function beginExport(): Promise<void> {
  if (!source || exportJob || exportStarting) return;
  if (segments.length === 0) {
    showToast('There are no sections left to export.');
    return;
  }
  exportStarting = true;
  renderExport();
  try {
    const defaultPath = source.path.replace(/\.[^.]+$/, '') + '-edited.mp4';
    const destination = await window.jumpcut.saveDialog(defaultPath, 'mp4');
    if (!destination.ok) {
      showToast(destination.error, 4200);
      return;
    }
    if (!destination.path) return;
    // Do not decode the preview while libx264 is working on the same media.
    ui.video.pause();
    const result = await window.jumpcut.editorExport({
      mediaId: source.media.id,
      segments: segments.map((segment) => ({ start: segment.start, end: segment.end })),
      speed,
      outputPath: destination.path,
    });
    if (!result.ok) {
      showToast(result.error, 5200);
      return;
    }
    exportJob = result.job;
    exportSucceeded = false;
    ui.exportPath.textContent = '';
    ui.exportDone.hidden = true;
    startExportPolling(result.job.id);
  } finally {
    exportStarting = false;
    renderExport();
  }
}

async function cancelExport(): Promise<void> {
  if (!exportJob) return;
  const result = await window.jumpcut.editorCancelExport(exportJob.id);
  if (!result.ok) showToast(result.error, 4200);
}

function setSpeed(value: number): void {
  if (!source) return;
  speed = value;
  ui.video.playbackRate = value;
  showToast(`Playback and export speed: ${value}×`);
}

function bindUi(): void {
  ui.emptyOpen.addEventListener('click', () => void openSourceDialog());
  ui.open.addEventListener('click', () => void openSourceDialog());
  ui.play.addEventListener('click', togglePlay);
  ui.speed.addEventListener('change', () => setSpeed(Number(ui.speed.value) || 1));
  ui.setIn.addEventListener('click', setIn);
  ui.setOut.addEventListener('click', setOut);
  ui.cutSelection.addEventListener('click', cutSelection);
  ui.split.addEventListener('click', splitAtPlayhead);
  ui.removeSegment.addEventListener('click', removeSelectedSegment);
  ui.reset.addEventListener('click', resetSegments);
  ui.exportButton.addEventListener('click', () => void beginExport());
  ui.headerExport.addEventListener('click', () => void beginExport());
  ui.cancelExport.addEventListener('click', () => void cancelExport());
  ui.reveal.addEventListener('click', () => {
    if (ui.exportPath.textContent) void window.jumpcut.reveal(ui.exportPath.textContent);
  });

  ui.video.addEventListener('play', updatePlayButton);
  ui.video.addEventListener('pause', updatePlayButton);
  ui.video.addEventListener('timeupdate', () => {
    if (!source) return;
    playhead = ui.video.currentTime;
    if (!ui.video.paused) {
      if (!segmentAt(playhead)) {
        const next = nextSegmentStart(playhead);
        if (next != null) {
          ui.video.currentTime = next;
          playhead = next;
        } else {
          ui.video.pause();
        }
      } else if (segments.length > 0 && playhead >= segments.at(-1)!.end - 0.03) {
        ui.video.pause();
      }
    }
    renderTime();
    renderPlayhead();
  });

  document.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
    if (event.key === ' ') {
      event.preventDefault();
      togglePlay();
    } else if (event.key === 'i' || event.key === 'I') {
      event.preventDefault();
      setIn();
    } else if (event.key === 'o' || event.key === 'O') {
      event.preventDefault();
      setOut();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selectedId == null) return;
      event.preventDefault();
      removeSelectedSegment();
    }
  });

  bindTimeline();
  window.jumpcut.onEditorOpen(applyPayload);
}

async function openSourceDialog(): Promise<void> {
  const result = await window.jumpcut.openDialog();
  if (!result.ok) {
    showToast(result.error, 4200);
    return;
  }
  if (!result.path) return;
  await loadSource(result.path);
}

async function start(): Promise<void> {
  bindUi();
  renderAll();
  updatePlayButton();
  const current = await window.jumpcut.editorCurrent();
  if (current.ok && current.payload) {
    await loadSource(current.payload.path, current.payload);
  }
  window.__editor = {
    getState: () => ({
      source: source?.path ?? null,
      mediaId: source?.media.id ?? null,
      duration: duration(),
      playhead,
      segments: segments.map((segment) => ({ start: segment.start, end: segment.end })),
      selection,
      speed,
      exporting: Boolean(exportJob),
      outPath: ui.exportPath.textContent || null,
    }),
    load: (filePath: string, payload?: EditorOpenPayload) =>
      loadSource(filePath, payload ?? { path: filePath }),
    cut: (from: number, to: number) => subtractRange(from, to),
    split: () => splitAtPlayhead(),
    setSelection: (from: number, to: number) => {
      selection = { in: from, out: to };
      renderAll();
    },
  };
  ui.app.dataset.ready = 'true';
}

void start();
