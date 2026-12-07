import { clamp } from './format';

export interface PlayerHooks {
  onTime(time: number): void;
  onDuration(duration: number): void;
  onPlayState(playing: boolean): void;
  onReady(): void;
  onError(message: string): void;
  onEnded(): void;
}

function mediaErrorMessage(video: HTMLVideoElement): string {
  const error = video.error;
  if (!error) return 'Playback failed.';
  switch (error.code) {
    case 1:
      return 'Playback was interrupted.';
    case 2:
      return 'A network error interrupted playback.';
    case 3:
      return 'The video data is damaged or this decoder is unavailable.';
    case 4:
      return 'This video format or codec is not supported by the built-in player.';
    default:
      return error.message || 'Playback failed.';
  }
}

export class Player {
  readonly video: HTMLVideoElement;
  private hooks: PlayerHooks;
  private raf = 0;
  private loopEnabled = false;
  private loopIn: number | null = null;
  private loopOut: number | null = null;
  private lastEmitted = -1;
  fps = 30;

  constructor(video: HTMLVideoElement, hooks: PlayerHooks) {
    this.video = video;
    this.hooks = hooks;
    this.bind();
  }

  get duration(): number {
    const duration = this.video.duration;
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
  }

  get currentTime(): number {
    return Number.isFinite(this.video.currentTime) ? this.video.currentTime : 0;
  }

  get paused(): boolean {
    return this.video.paused;
  }

  get playing(): boolean {
    return !this.video.paused && !this.video.ended;
  }

  load(url: string, mime: string): void {
    this.video.pause();
    this.video.src = url;
    this.video.load();
    this.lastEmitted = -1;
    void mime;
  }

  clear(): void {
    this.stopClock();
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
    this.video.classList.remove('has-media');
    this.lastEmitted = -1;
    this.hooks.onPlayState(false);
    this.hooks.onTime(0);
    this.hooks.onDuration(0);
  }

  async play(): Promise<void> {
    try {
      await this.video.play();
    } catch (error) {
      if ((error as DOMException)?.name === 'AbortError') return;
      this.hooks.onError('Playback could not start. Try pressing play again.');
    }
  }

  pause(): void {
    this.video.pause();
  }

  toggle(): void {
    if (this.video.paused) void this.play();
    else this.pause();
  }

  seek(seconds: number): void {
    const duration = this.duration;
    const target = clamp(seconds, 0, duration > 0 ? duration : 0);
    try {
      this.video.currentTime = target;
    } catch {
      /* seeking before metadata is harmless */
    }
    this.emitTime(true);
  }

  skip(delta: number): void {
    this.seek(this.currentTime + delta);
  }

  stepFrame(direction: -1 | 1): void {
    this.pause();
    const step = 1 / (Number.isFinite(this.fps) && this.fps > 0 ? this.fps : 30);
    this.seek(this.currentTime + direction * step);
  }

  setVolume(value: number): void {
    const volume = clamp(value, 0, 1);
    this.video.volume = volume;
    if (volume > 0 && this.video.muted) this.video.muted = false;
  }

  setMuted(muted: boolean): void {
    this.video.muted = muted;
  }

  setSpeed(rate: number): void {
    this.video.playbackRate = clamp(rate, 0.25, 4);
    this.video.preservesPitch = true;
  }

  setLoop(enabled: boolean, inPoint: number | null, outPoint: number | null): void {
    this.loopEnabled = enabled;
    this.loopIn = inPoint;
    this.loopOut = outPoint;
  }

  private bind(): void {
    const video = this.video;
    video.addEventListener('loadedmetadata', () => {
      this.hooks.onDuration(this.duration);
      this.video.classList.add('has-media');
    });
    video.addEventListener('loadeddata', () => {
      this.hooks.onReady();
    });
    video.addEventListener('canplay', () => {
      this.hooks.onReady();
    });
    video.addEventListener('durationchange', () => {
      this.hooks.onDuration(this.duration);
    });
    video.addEventListener('timeupdate', () => {
      this.emitTime();
    });
    video.addEventListener('seeking', () => {
      this.emitTime(true);
    });
    video.addEventListener('seeked', () => {
      this.emitTime(true);
    });
    video.addEventListener('play', () => {
      this.hooks.onPlayState(true);
      this.startClock();
    });
    video.addEventListener('pause', () => {
      this.hooks.onPlayState(false);
      this.stopClock();
      this.emitTime(true);
    });
    video.addEventListener('ended', () => {
      this.stopClock();
      this.hooks.onPlayState(false);
      this.emitTime(true);
      if (this.loopEnabled && this.loopIn != null && this.loopOut != null) {
        this.video.currentTime = this.loopIn;
        void this.play();
      } else {
        this.hooks.onEnded();
      }
    });
    video.addEventListener('error', () => {
      if (!video.currentSrc && !video.src) return;
      this.hooks.onError(mediaErrorMessage(video));
    });
    video.addEventListener('volumechange', () => {
      /* volume UI is owned by the app */
    });
  }

  private startClock(): void {
    if (this.raf) return;
    const tick = (): void => {
      if (this.video.paused) {
        this.raf = 0;
        return;
      }
      if (
        this.loopEnabled &&
        this.loopIn != null &&
        this.loopOut != null &&
        this.loopOut > this.loopIn &&
        this.video.currentTime >= this.loopOut - 0.03
      ) {
        this.video.currentTime = this.loopIn;
      }
      this.emitTime();
      this.raf = window.requestAnimationFrame(tick);
    };
    this.raf = window.requestAnimationFrame(tick);
  }

  private stopClock(): void {
    if (!this.raf) return;
    window.cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private emitTime(force = false): void {
    const time = this.currentTime;
    if (!force && Math.abs(time - this.lastEmitted) < 0.012) return;
    this.lastEmitted = time;
    this.hooks.onTime(time);
  }
}
