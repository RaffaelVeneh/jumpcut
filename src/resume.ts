export interface ResumePoint {
  time: number;
  duration: number;
  updatedAt: number;
}

const STORAGE_KEY = 'jumpcut.resume.v1';
const MAX_POINTS = 500;

/** Per-file playback positions, kept local to this machine. */
export class ResumeStore {
  private points: Record<string, ResumePoint> = {};

  constructor() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, ResumePoint>;
      if (stored && typeof stored === 'object') this.points = stored;
    } catch {
      this.points = {};
    }
  }

  get(filePath: string): ResumePoint | null {
    const point = this.points[filePath];
    if (!point) return null;
    if (
      !Number.isFinite(point.time) ||
      !Number.isFinite(point.duration) ||
      point.time < 5 ||
      point.duration <= 0 ||
      point.time > point.duration - 3
    ) {
      return null;
    }
    return point;
  }

  set(filePath: string, time: number, duration: number): void {
    if (
      !Number.isFinite(time) ||
      !Number.isFinite(duration) ||
      duration <= 0 ||
      time < 5 ||
      time > duration - 3
    ) {
      this.clear(filePath);
      return;
    }
    this.points[filePath] = {
      time: Math.round(time * 100) / 100,
      duration: Math.round(duration * 100) / 100,
      updatedAt: Date.now(),
    };
    const entries = Object.entries(this.points);
    if (entries.length > MAX_POINTS) {
      entries
        .sort((a, b) => a[1].updatedAt - b[1].updatedAt)
        .slice(0, entries.length - MAX_POINTS)
        .forEach(([key]) => delete this.points[key]);
    }
    this.save();
  }

  clear(filePath: string): void {
    if (!(filePath in this.points)) return;
    delete this.points[filePath];
    this.save();
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.points));
    } catch {
      /* resume positions are a convenience */
    }
  }
}
