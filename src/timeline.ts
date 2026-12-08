import { clamp, formatTime } from './format';

const FRAME_COUNT = 12;
const MIN_TRIM_GAP = 0.1;

export interface TimelineDeps {
  onSeek(time: number, commit: boolean): void;
  onTrimChange(inPoint: number | null, outPoint: number | null, commit: boolean): void;
}

interface TimelineElements {
  root: HTMLElement;
  strip: HTMLElement;
  wave: HTMLElement;
  buffer: HTMLElement;
  keyframes: HTMLElement;
  dimLeft: HTMLElement;
  dimRight: HTMLElement;
  range: HTMLElement;
  handleIn: HTMLElement;
  handleOut: HTMLElement;
  playhead: HTMLElement;
  hover: HTMLElement;
  hoverLabel: HTMLElement;
}

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

export class Timeline {
  private els: TimelineElements;
  private deps: TimelineDeps;
  private frames: HTMLImageElement[] = [];
  private keyframeTimes: number[] = [];
  private duration = 0;
  private inPoint: number | null = null;
  private outPoint: number | null = null;
  private time = 0;
  private drag: 'playhead' | 'in' | 'out' | null = null;

  constructor(deps: TimelineDeps) {
    this.deps = deps;
    this.els = {
      root: byId('timeline'),
      strip: byId('tl-strip'),
      wave: byId('tl-wave'),
      buffer: byId('tl-buffer'),
      keyframes: byId('tl-keyframes'),
      dimLeft: byId('tl-dim-left'),
      dimRight: byId('tl-dim-right'),
      range: byId('tl-range'),
      handleIn: byId('tl-handle-in'),
      handleOut: byId('tl-handle-out'),
      playhead: byId('tl-playhead'),
      hover: byId('tl-hover'),
      hoverLabel: byId('tl-hover-label'),
    };
    this.buildFrames();
    this.bind();
    this.render();
  }

  get hasSelection(): boolean {
    return this.inPoint != null && this.outPoint != null && this.outPoint > this.inPoint;
  }

  setDuration(duration: number): void {
    const next = Number.isFinite(duration) && duration > 0 ? duration : 0;
    this.duration = next;
    if (this.inPoint != null && this.inPoint > next) this.inPoint = null;
    if (this.outPoint != null && this.outPoint > next) this.outPoint = null;
    this.els.root.setAttribute('aria-valuemax', String(next));
    this.renderKeyframes();
    this.render();
  }

  setKeyframes(times: number[]): void {
    this.keyframeTimes = Array.isArray(times) ? times : [];
    this.renderKeyframes();
  }

  setSelection(inPoint: number | null, outPoint: number | null): void {
    this.inPoint = inPoint;
    this.outPoint = outPoint;
    this.render();
  }

  setTime(time: number): void {
    this.time = clamp(Number(time) || 0, 0, this.duration || 0);
    this.renderPlayhead();
    this.els.root.setAttribute('aria-valuenow', this.time.toFixed(2));
  }

  setBuffered(video: HTMLVideoElement): void {
    let end = 0;
    try {
      for (let i = 0; i < video.buffered.length; i += 1) {
        end = Math.max(end, video.buffered.end(i));
      }
    } catch {
      end = 0;
    }
    if (this.duration > 0 && end > 0) {
      this.els.buffer.style.width = `${Math.min(100, (end / this.duration) * 100)}%`;
    } else {
      this.els.buffer.style.width = '0%';
    }
  }

  setThumbs(urls: string[]): void {
    this.frames.forEach((img, index) => {
      const url = urls[index];
      if (!url) return;
      if (img.dataset.src === url) return;
      img.dataset.src = url;
      img.onload = () => img.classList.add('is-loaded');
      img.onerror = () => {
        img.removeAttribute('src');
        img.classList.remove('is-loaded');
      };
      img.src = url;
    });
  }

  setWave(url: string | null): void {
    if (url) {
      this.els.wave.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
      this.els.wave.hidden = false;
    } else {
      this.els.wave.hidden = true;
      this.els.wave.style.backgroundImage = '';
    }
  }

  clear(): void {
    this.duration = 0;
    this.inPoint = null;
    this.outPoint = null;
    this.time = 0;
    this.frames.forEach((img) => {
      img.removeAttribute('src');
      delete img.dataset.src;
      img.classList.remove('is-loaded');
      img.style.visibility = '';
    });
    this.setWave(null);
    this.keyframeTimes = [];
    this.els.keyframes.replaceChildren();
    this.els.buffer.style.width = '0%';
    this.els.hover.hidden = true;
    this.els.root.setAttribute('aria-valuemax', '0');
    this.els.root.setAttribute('aria-valuenow', '0');
    this.render();
  }

  private buildFrames(): void {
    for (let i = 0; i < FRAME_COUNT; i += 1) {
      const frame = document.createElement('div');
      frame.className = 'tl-frame';
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      frame.append(img);
      this.els.strip.append(frame);
      this.frames.push(img);
    }
  }

  private bind(): void {
    const root = this.els.root;
    root.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    root.addEventListener('pointermove', (event) => this.onPointerMove(event));
    root.addEventListener('pointerup', (event) => this.onPointerUp(event));
    root.addEventListener('pointercancel', (event) => this.onPointerUp(event));
    root.addEventListener('pointerleave', () => {
      if (!this.drag) this.hideHover();
    });
    root.addEventListener('pointerenter', (event) => this.showHoverAt(event));
    window.addEventListener('blur', () => {
      if (this.drag) this.finishDrag(true);
    });
  }

  private onPointerDown(event: PointerEvent): void {
    if (this.duration <= 0 || event.button !== 0) return;
    event.preventDefault();
    const target = event.target as HTMLElement | null;
    const handle = target?.closest<HTMLElement>('[data-handle]')?.dataset.handle;
    this.els.root.setPointerCapture(event.pointerId);
    this.els.root.classList.add('is-dragging');

    if (handle === 'in' && this.hasSelection) {
      this.drag = 'in';
      this.updateHandleDrag(this.timeAt(event));
    } else if (handle === 'out' && this.hasSelection) {
      this.drag = 'out';
      this.updateHandleDrag(this.timeAt(event));
    } else {
      this.drag = 'playhead';
      const time = this.timeAt(event);
      this.time = time;
      this.renderPlayhead();
      this.showHoverAt(event);
      this.deps.onSeek(time, false);
    }
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.duration <= 0) return;
    if (!this.drag) {
      this.showHoverAt(event);
      return;
    }
    if (this.drag === 'playhead') {
      const time = this.timeAt(event);
      this.time = time;
      this.renderPlayhead();
      this.showHoverAt(event);
      this.deps.onSeek(time, false);
    } else {
      this.updateHandleDrag(this.timeAt(event));
      this.showHoverAt(event);
    }
  }

  private onPointerUp(event: PointerEvent): void {
    if (!this.drag) return;
    const wasTrim = this.drag === 'in' || this.drag === 'out';
    const time = this.timeAt(event);
    this.drag = null;
    this.els.root.classList.remove('is-dragging');
    if (this.els.root.hasPointerCapture(event.pointerId)) {
      this.els.root.releasePointerCapture(event.pointerId);
    }
    if (wasTrim) {
      this.deps.onTrimChange(this.inPoint, this.outPoint, true);
    } else {
      this.els.root.setAttribute('aria-valuenow', time.toFixed(2));
      this.deps.onSeek(time, true);
    }
    this.showHoverAt(event);
  }

  private finishDrag(commit: boolean): void {
    if (!this.drag) return;
    const wasTrim = this.drag === 'in' || this.drag === 'out';
    this.drag = null;
    this.els.root.classList.remove('is-dragging');
    if (wasTrim) this.deps.onTrimChange(this.inPoint, this.outPoint, commit);
  }

  private updateHandleDrag(time: number): void {
    if (this.duration <= 0) return;
    if (this.drag === 'in') {
      const upper = (this.outPoint ?? this.duration) - MIN_TRIM_GAP;
      this.inPoint = clamp(time, 0, Math.max(0, upper));
    } else if (this.drag === 'out') {
      const lower = (this.inPoint ?? 0) + MIN_TRIM_GAP;
      this.outPoint = clamp(time, lower, this.duration);
    }
    this.time = clamp(time, 0, this.duration);
    this.render();
    this.deps.onTrimChange(this.inPoint, this.outPoint, false);
    this.deps.onSeek(this.time, false);
  }

  private timeAt(event: PointerEvent): number {
    const rect = this.els.root.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    return ratio * this.duration;
  }

  private showHoverAt(event: PointerEvent): void {
    if (this.duration <= 0) return;
    const time = this.timeAt(event);
    const rect = this.els.root.getBoundingClientRect();
    const left = clamp(event.clientX - rect.left, 0, rect.width);
    const pct = rect.width > 0 ? (left / rect.width) * 100 : 0;
    this.els.hover.style.left = `${pct}%`;
    this.els.hoverLabel.textContent = formatTime(time, false);
    this.els.hover.hidden = false;
  }

  private hideHover(): void {
    this.els.hover.hidden = true;
  }

  private renderKeyframes(): void {
    const container = this.els.keyframes;
    container.replaceChildren();
    if (this.duration <= 0 || this.keyframeTimes.length === 0) return;

    // A filmstrip of 3,000 ticks is both slow and useless visually. Keep the
    // markers meaningful, while the full list remains available to the trim UI.
    const step = Math.max(1, Math.ceil(this.keyframeTimes.length / 260));
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < this.keyframeTimes.length; i += step) {
      const time = this.keyframeTimes[i];
      if (!(time >= 0) || time > this.duration) continue;
      const marker = document.createElement('span');
      marker.className = 'tl-keyframe';
      marker.style.left = `${(time / this.duration) * 100}%`;
      fragment.append(marker);
    }
    container.append(fragment);
  }

  private render(): void {
    const duration = this.duration;
    const inPct = duration > 0 && this.inPoint != null ? (this.inPoint / duration) * 100 : 0;
    const outPct = duration > 0 && this.outPoint != null ? (this.outPoint / duration) * 100 : 100;
    const selected = this.hasSelection && duration > 0;

    this.els.range.hidden = !selected;
    this.els.dimLeft.hidden = !selected;
    this.els.dimRight.hidden = !selected;

    if (selected) {
      this.els.range.style.left = `${inPct}%`;
      this.els.range.style.width = `${Math.max(0, outPct - inPct)}%`;
      this.els.dimLeft.style.width = `${inPct}%`;
      this.els.dimRight.style.width = `${Math.max(0, 100 - outPct)}%`;
    }

    this.renderPlayhead();
  }

  private renderPlayhead(): void {
    if (this.duration <= 0) {
      this.els.playhead.style.left = '0%';
      return;
    }
    const pct = clamp((this.time / this.duration) * 100, 0, 100);
    this.els.playhead.style.left = `${pct}%`;
  }
}
