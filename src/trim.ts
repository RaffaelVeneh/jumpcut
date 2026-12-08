import {
  estimateSize,
  formatBytes,
  formatCodec,
  formatDurationShort,
  formatPrecise,
  formatResolution,
} from './format';
import { toast } from './toast';
import type { MediaInfo, TrimJob } from './types';

type ExportMode = 'copy' | 'precise';

export interface TrimPanelDeps {
  getMedia(): MediaInfo | null;
  getRange(): { inPoint: number | null; outPoint: number | null };
  getKeyframes(): number[];
  getLastExportDir(): string;
  setInAtPlayhead(): void;
  setOutAtPlayhead(): void;
  setInAtTime(time: number): void;
  rememberExportDir(dir: string): void;
  clearRange(): void;
  onOpen?(): void;
  onClose?(): void;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function baseName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] ?? filePath;
}

function dirName(filePath: string): string {
  return filePath.replace(/[\\/][^\\/]*$/, '');
}

export class TrimPanel {
  private deps: TrimPanelDeps;
  private media: MediaInfo | null = null;
  private mode: ExportMode = 'copy';
  private rangeIn: number | null = null;
  private rangeOut: number | null = null;
  private keyframes: number[] = [];
  private outputTouched = false;
  private job: TrimJob | null = null;
  private pollTimer = 0;
  private suggestTimer = 0;
  private suggestSeq = 0;
  private openState = false;
  private cancelling = false;

  private els = {
    app: byId('app'),
    drawer: byId('trim-drawer'),
    scrim: byId('drawer-scrim'),
    close: byId('btn-close-trim'),
    setIn: byId('drawer-set-in'),
    setOut: byId('drawer-set-out'),
    clear: byId('drawer-clear'),
    inValue: byId('drawer-in'),
    outValue: byId('drawer-out'),
    lenValue: byId('drawer-len'),
    hint: byId('trim-hint'),
    keyframeNote: byId('keyframe-note'),
    keyframeTitle: byId('keyframe-note-title'),
    keyframeDetail: byId('keyframe-note-detail'),
    snapKeyframe: byId<HTMLButtonElement>('btn-snap-keyframe'),
    modeCopy: byId<HTMLInputElement>('mode-copy'),
    modePrecise: byId<HTMLInputElement>('mode-precise'),
    modeCopyLabel: byId('mode-copy-label'),
    path: byId<HTMLInputElement>('output-path'),
    browse: byId<HTMLButtonElement>('btn-browse'),
    meta: byId('output-meta'),
    state: byId('export-state'),
    status: byId('export-status'),
    percent: byId('export-percent'),
    progress: byId('export-progress'),
    speed: byId('export-speed'),
    cancel: byId<HTMLButtonElement>('btn-cancel-export'),
    success: byId('export-success'),
    doneTitle: byId('export-done-title'),
    donePath: byId('export-done-path'),
    reveal: byId('btn-reveal'),
    error: byId('export-error'),
    start: byId<HTMLButtonElement>('btn-start-export'),
    note: byId('drawer-note'),
    sourceCard: byId('source-card'),
    sourceName: byId('source-name'),
    sourceMeta: byId('source-meta'),
  };

  constructor(deps: TrimPanelDeps) {
    this.deps = deps;
    this.bind();
    this.refresh();
  }

  get isOpen(): boolean {
    return this.openState;
  }

  get isExporting(): boolean {
    return this.job?.status === 'running';
  }

  updateMedia(media: MediaInfo): void {
    this.media = media;
    this.updateSourceCard();
    this.updateModeAvailability();
    this.refresh();
  }

  setKeyframes(times: number[]): void {
    this.keyframes = Array.isArray(times) ? times : [];
    this.updateKeyframeNote();
  }

  open(): void {
    if (!this.media) {
      toast('Open a video first.');
      return;
    }
    this.refresh();
    this.openState = true;
    this.els.drawer.classList.add('is-open');
    this.els.drawer.setAttribute('aria-hidden', 'false');
    this.els.scrim.hidden = true;
    this.els.app.classList.add('drawer-open');
    this.deps.onOpen?.();
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.els.drawer.classList.remove('is-open');
    this.els.drawer.setAttribute('aria-hidden', 'true');
    this.els.scrim.hidden = true;
    this.els.app.classList.remove('drawer-open');
    if (this.els.drawer.contains(document.activeElement)) {
      (document.activeElement as HTMLElement | null)?.blur();
    }
    this.deps.onClose?.();
  }

  resetForMedia(media: MediaInfo | null): void {
    this.stopPolling();
    this.suggestSeq += 1;
    if (this.job?.status === 'running') void window.jumpcut.cancelTrim(this.job.id);
    this.job = null;
    this.cancelling = false;
    this.media = media;
    this.rangeIn = null;
    this.rangeOut = null;
    this.keyframes = [];
    this.els.keyframeNote.hidden = true;
    this.outputTouched = false;
    this.els.path.value = '';
    this.els.state.hidden = true;
    this.els.success.hidden = true;
    this.els.error.hidden = true;
    this.els.error.textContent = '';
    this.setBusy(false);
    if (media) {
      this.mode = media.plan.copyable ? 'copy' : 'precise';
      this.els.modeCopy.checked = this.mode === 'copy';
      this.els.modePrecise.checked = this.mode === 'precise';
      this.updateSourceCard();
      this.updateModeAvailability();
      this.refresh();
    } else {
      this.mode = 'copy';
      this.updateSourceCard();
      this.refresh();
    }
  }

  private updateSourceCard(): void {
    const media = this.media;
    this.els.sourceCard.hidden = !media;
    if (!media) return;
    this.els.sourceName.textContent = media.name;
    this.els.sourceName.title = media.path;
    this.els.sourceMeta.textContent = [
      formatResolution(media.width, media.height),
      formatCodec(media.videoCodec),
      formatDurationShort(media.duration),
      formatBytes(media.size),
    ].join(' · ');
  }

  setRange(inPoint: number | null, outPoint: number | null): void {
    this.rangeIn = inPoint;
    this.rangeOut = outPoint;
    this.refresh();
  }

  private bind(): void {
    this.els.close.addEventListener('click', () => this.close());
    this.els.scrim.addEventListener('click', () => this.close());
    this.els.setIn.addEventListener('click', () => this.deps.setInAtPlayhead());
    this.els.setOut.addEventListener('click', () => this.deps.setOutAtPlayhead());
    this.els.clear.addEventListener('click', () => this.deps.clearRange());
    this.els.snapKeyframe.addEventListener('click', () => {
      const { inPoint } = this.range();
      if (inPoint == null) return;
      const keyframe = this.keyframeBefore(inPoint);
      if (keyframe == null) return;
      this.deps.setInAtTime(keyframe);
      toast(`In point aligned to keyframe at ${formatPrecise(keyframe)}.`, 'success', 2200);
    });
    this.els.modeCopy.addEventListener('change', () => this.onModeChange('copy'));
    this.els.modePrecise.addEventListener('change', () => this.onModeChange('precise'));
    this.els.path.addEventListener('input', () => {
      this.outputTouched = true;
      this.updateMeta();
      this.updateStartState();
    });
    this.els.browse.addEventListener('click', () => void this.browse());
    this.els.start.addEventListener('click', () => void this.startExport());
    this.els.cancel.addEventListener('click', () => void this.cancelExport());
    this.els.reveal.addEventListener('click', () => {
      const target = this.job?.outPath ?? this.els.path.value.trim();
      if (target) void window.jumpcut.reveal(target);
    });
  }

  private onModeChange(mode: ExportMode): void {
    if (mode === 'copy' && !this.media?.plan.copyable) {
      this.els.modePrecise.checked = true;
      toast('Fast copy is not available for this video.');
      return;
    }
    this.mode = mode;
    this.updateModeAvailability();
    this.updateMeta();
    this.updateStartState();
    if (!this.outputTouched) this.scheduleSuggestion();
  }

  private updateModeAvailability(): void {
    const copyable = Boolean(this.media?.plan.copyable);
    this.els.modeCopy.disabled = !copyable;
    this.els.modeCopyLabel.classList.toggle('is-disabled', !copyable);
    this.els.modeCopyLabel.title = !copyable
      ? 'This codec cannot be stream-copied. Use precise mode.'
      : this.media?.plan.copyAudio === 'convert'
        ? 'Copy the video without re-encoding. Audio the container cannot hold is converted (fast).'
        : 'Copy the compressed streams without re-encoding';
    if (!copyable && this.mode === 'copy') {
      this.mode = 'precise';
      this.els.modePrecise.checked = true;
    }
  }

  private range(): { inPoint: number | null; outPoint: number | null } {
    const fromDeps = this.deps.getRange();
    if (fromDeps.inPoint != null || fromDeps.outPoint != null) {
      this.rangeIn = fromDeps.inPoint;
      this.rangeOut = fromDeps.outPoint;
    }
    return { inPoint: this.rangeIn, outPoint: this.rangeOut };
  }

  private selectionDuration(): number | null {
    const { inPoint, outPoint } = this.range();
    if (inPoint == null || outPoint == null || outPoint - inPoint < 0.05) return null;
    return outPoint - inPoint;
  }

  private refresh(): void {
    const { inPoint, outPoint } = this.range();
    this.els.inValue.textContent = inPoint != null ? formatPrecise(inPoint) : '—';
    this.els.outValue.textContent = outPoint != null ? formatPrecise(outPoint) : '—';
    const duration = this.selectionDuration();
    this.els.lenValue.textContent = duration != null ? formatPrecise(duration) : '—';

    this.els.hint.textContent = this.media
      ? 'Set points at the playhead, or drag the orange handles on the timeline.'
      : 'Open a video to set a trim range.';

    this.els.note.textContent = 'Exports go to the folder you choose. Existing files are never overwritten.';

    this.updateModeAvailability();
    this.updateKeyframeNote();
    this.updateMeta();
    this.updateStartState();
    if (!this.outputTouched && duration != null) this.scheduleSuggestion();
  }

  private keyframeBefore(time: number): number | null {
    let low = 0;
    let high = this.keyframes.length - 1;
    let found: number | null = null;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const value = this.keyframes[mid];
      if (value <= time) {
        found = value;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return found;
  }

  private updateKeyframeNote(): void {
    const inPoint = this.range().inPoint;
    if (this.mode !== 'copy' || inPoint == null || this.keyframes.length === 0) {
      this.els.keyframeNote.hidden = true;
      return;
    }
    const keyframe = this.keyframeBefore(inPoint);
    if (keyframe == null) {
      this.els.keyframeNote.hidden = true;
      return;
    }
    const delta = inPoint - keyframe;
    if (delta < 0.06) {
      this.els.keyframeNote.hidden = true;
      return;
    }
    this.els.keyframeNote.hidden = false;
    this.els.keyframeTitle.textContent = `Fast copy begins at ${formatPrecise(keyframe)}`;
    this.els.keyframeDetail.textContent = `${delta.toFixed(2)}s earlier than your in point — the previous keyframe.`;
  }

  private updateMeta(): void {
    const media = this.media;
    if (!media) {
      this.els.meta.textContent = '';
      return;
    }
    const ext = this.mode === 'copy' ? media.plan.copyExt : 'mp4';
    const name = this.els.path.value.trim() ? baseName(this.els.path.value.trim()) : `${ext.toUpperCase()} clip`;
    this.els.path.title = this.els.path.value;
    const duration = this.selectionDuration();
    if (duration == null) {
      this.els.meta.textContent = `${name} · source ${formatBytes(media.size)}`;
      return;
    }
    const size = estimateSize(media, this.mode, duration);
    this.els.meta.textContent = `${name} · ≈ ${formatBytes(size)}`;
  }

  private updateStartState(): void {
    const duration = this.selectionDuration();
    const busy = this.job?.status === 'running';
    this.els.start.disabled = busy || duration == null || !this.media;
    this.els.start.textContent = duration != null
      ? `Export ${formatDurationShort(duration)} clip`
      : 'Export clip';
  }

  private scheduleSuggestion(): void {
    window.clearTimeout(this.suggestTimer);
    this.suggestTimer = window.setTimeout(() => void this.updateSuggestion(), 160);
  }

  private async updateSuggestion(): Promise<void> {
    const media = this.media;
    const { inPoint, outPoint } = this.range();
    if (!media || inPoint == null || outPoint == null || this.outputTouched) return;
    const seq = ++this.suggestSeq;
    const result = await window.jumpcut.suggestOutput({
      mediaId: media.id,
      inPoint,
      outPoint,
      mode: this.mode,
      directory: this.deps.getLastExportDir(),
    });
    if (seq !== this.suggestSeq || this.outputTouched) return;
    if (result.ok) {
      this.els.path.value = result.path;
      this.updateMeta();
      this.updateStartState();
      this.els.path.title = result.path;
    }
  }

  private async browse(): Promise<void> {
    if (!this.media) return;
    const ext = this.mode === 'copy' ? this.media.plan.copyExt : 'mp4';
    const result = await window.jumpcut.saveDialog(this.els.path.value.trim(), ext);
    if (!result.ok) {
      toast(result.error, 'error');
      return;
    }
    if (result.path) {
      this.els.path.value = result.path;
      this.outputTouched = true;
      this.updateMeta();
      this.updateStartState();
    }
  }

  private setBusy(busy: boolean): void {
    this.els.modeCopy.disabled = busy || !this.media?.plan.copyable;
    this.els.modePrecise.disabled = busy;
    this.els.path.disabled = busy;
    this.els.browse.disabled = busy;
    this.els.start.disabled = busy;
  }

  private async startExport(): Promise<void> {
    const media = this.media;
    const duration = this.selectionDuration();
    if (!media || duration == null) {
      toast('Set both an in point and an out point first.', 'error');
      return;
    }
    const { inPoint, outPoint } = this.range();
    if (inPoint == null || outPoint == null) return;

    if (!this.els.path.value.trim()) {
      await this.updateSuggestion();
    }
    const outputPath = this.els.path.value.trim();
    if (!outputPath) {
      toast('Choose where to save the clip.', 'error');
      return;
    }

    this.els.error.hidden = true;
    this.els.success.hidden = true;
    this.cancelling = false;
    const result = await window.jumpcut.startTrim({
      mediaId: media.id,
      inPoint,
      outPoint,
      mode: this.mode,
      outputPath,
    });
    if (!result.ok) {
      this.els.error.hidden = false;
      this.els.error.textContent = result.error;
      toast(result.error, 'error', 4500);
      return;
    }

    this.job = result.job;
    this.els.path.value = result.job.outPath ?? outputPath;
    this.els.state.hidden = false;
    this.els.success.hidden = true;
    this.els.error.hidden = true;
    this.els.status.textContent = this.mode === 'copy' ? 'Copying streams…' : 'Re-encoding clip…';
    this.els.percent.textContent = '0%';
    this.els.progress.style.width = '0%';
    this.els.speed.textContent = '';
    this.setBusy(true);
    this.startPolling(result.job.id);
  }

  private startPolling(jobId: string): void {
    this.stopPolling();
    const poll = async (): Promise<void> => {
      if (!this.job || this.job.id !== jobId) return;
      const result = await window.jumpcut.trimStatus(jobId);
      if (!result.ok) {
        this.els.error.hidden = false;
        this.els.error.textContent = result.error;
        this.els.state.hidden = true;
        this.setBusy(false);
        this.updateStartState();
        toast(result.error, 'error');
        return;
      }
      const job = result.job;
      this.job = job;
      this.els.percent.textContent = `${Math.floor(job.progress)}%`;
      this.els.progress.style.width = `${job.progress}%`;
      this.els.speed.textContent = job.speed ? `speed ${job.speed}` : '';

      if (job.status === 'running') {
        this.pollTimer = window.setTimeout(() => void poll(), 280);
        return;
      }

      this.stopPolling();
      this.setBusy(false);
      this.updateStartState();
      if (job.status === 'done') {
        this.els.state.hidden = true;
        this.els.success.hidden = false;
        this.els.doneTitle.textContent = `Saved ${job.outPath ? job.outPath.split(/[\\/]/).pop() : 'clip'}`;
        this.els.donePath.textContent = `${formatBytes(job.size)} · ${formatDurationShort(job.duration)} · ${this.mode === 'copy' ? 'fast copy' : 'precise'}`;
        this.els.path.value = job.outPath ?? this.els.path.value;
        this.els.path.title = this.els.path.value;
        if (job.outPath) this.deps.rememberExportDir(dirName(job.outPath));
        this.updateMeta();
        this.els.percent.textContent = '100%';
        toast('Clip exported.', 'success');
      } else if (job.status === 'cancelled') {
        this.els.state.hidden = true;
        this.els.error.hidden = false;
        this.els.error.textContent = 'Export cancelled.';
        toast('Export cancelled.');
      } else {
        this.els.state.hidden = true;
        this.els.error.hidden = false;
        this.els.error.textContent = job.error || 'The export failed.';
        toast(job.error || 'The export failed.', 'error', 5000);
      }
    };
    this.pollTimer = window.setTimeout(() => void poll(), 220);
  }

  private async cancelExport(): Promise<void> {
    if (!this.job || this.job.status !== 'running' || this.cancelling) return;
    this.cancelling = true;
    this.els.cancel.disabled = true;
    const result = await window.jumpcut.cancelTrim(this.job.id);
    if (!result.ok) toast(result.error, 'error');
    window.setTimeout(() => {
      this.els.cancel.disabled = false;
    }, 1200);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = 0;
    }
  }
}
