import { clamp } from './format';
import type { Settings } from './types';

const STORAGE_KEY = 'jumpcut.settings.v1';

const DEFAULTS: Settings = {
  skipBack: 5,
  skipForward: 15,
  volume: 0.85,
  muted: false,
  loopSelection: false,
  rememberSpeed: false,
  speed: 1,
  autoHideControls: true,
  autoCheckUpdates: true,
  resumePlayback: true,
  autoPlayNext: true,
  videoFit: 'fit',
  subtitleSize: 'medium',
  subtitleBackground: 'dim',
  subtitleOffset: 0,
  lastExportDir: '',
};

function normalizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return clamp(number, min, max);
}

function normalize(input: Partial<Settings> | null | undefined): Settings {
  return {
    skipBack: normalizeNumber(input?.skipBack, DEFAULTS.skipBack, 0.5, 120),
    skipForward: normalizeNumber(input?.skipForward, DEFAULTS.skipForward, 0.5, 120),
    volume: normalizeNumber(input?.volume, DEFAULTS.volume, 0, 1),
    muted: Boolean(input?.muted ?? DEFAULTS.muted),
    loopSelection: Boolean(input?.loopSelection ?? DEFAULTS.loopSelection),
    rememberSpeed: Boolean(input?.rememberSpeed ?? DEFAULTS.rememberSpeed),
    speed: normalizeNumber(input?.speed, DEFAULTS.speed, 0.25, 4),
    autoHideControls: Boolean(input?.autoHideControls ?? DEFAULTS.autoHideControls),
    autoCheckUpdates: Boolean(input?.autoCheckUpdates ?? DEFAULTS.autoCheckUpdates),
    resumePlayback: Boolean(input?.resumePlayback ?? DEFAULTS.resumePlayback),
    autoPlayNext: Boolean(input?.autoPlayNext ?? DEFAULTS.autoPlayNext),
    videoFit: input?.videoFit === 'actual' ? 'actual' : 'fit',
    subtitleSize: ['small', 'medium', 'large'].includes(input?.subtitleSize ?? '')
      ? (input?.subtitleSize as Settings['subtitleSize'])
      : DEFAULTS.subtitleSize,
    subtitleBackground: input?.subtitleBackground === 'none' ? 'none' : 'dim',
    subtitleOffset: Math.round(normalizeNumber(input?.subtitleOffset, DEFAULTS.subtitleOffset, -10, 10) * 10) / 10,
    lastExportDir: typeof input?.lastExportDir === 'string' ? input.lastExportDir : DEFAULTS.lastExportDir,
  };
}

export class SettingsStore {
  private value: Settings;
  private listeners = new Set<(settings: Settings) => void>();

  constructor() {
    let stored: Partial<Settings> | null = null;
    try {
      stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Settings> | null;
    } catch {
      stored = null;
    }
    this.value = normalize(stored);
  }

  get(): Settings {
    return { ...this.value };
  }

  update(patch: Partial<Settings>): Settings {
    this.value = normalize({ ...this.value, ...patch });
    this.persist();
    for (const listener of this.listeners) listener(this.get());
    return this.get();
  }

  reset(): Settings {
    this.value = { ...DEFAULTS };
    this.persist();
    for (const listener of this.listeners) listener(this.get());
    return this.get();
  }

  subscribe(listener: (settings: Settings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      /* storage can be disabled; preferences just won't persist */
    }
  }
}

export { DEFAULTS as DEFAULT_SETTINGS };
