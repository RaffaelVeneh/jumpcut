import './styles.css';
import {
  clamp,
  formatBytes,
  formatCodec,
  formatDurationShort,
  formatFps,
  formatPrecise,
  formatResolution,
  formatTime,
  skipLabel,
} from './format';
import { Player } from './player';
import { SettingsStore } from './settings';
import { Timeline } from './timeline';
import { TrimPanel } from './trim';
import { toast } from './toast';
import type {
  MediaInfo,
  OpenData,
  Playback,
  PrepareState,
  RecentItem,
  Settings,
} from './types';

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

const ui = {
  app: byId('app'),
  home: byId('home-screen'),
  workspace: byId('workspace'),
  titleDivider: byId('title-divider'),
  titleFile: byId('title-file'),
  titleFileName: byId('title-file-name'),
  titleFileMeta: byId('title-file-meta'),
  openTop: byId<HTMLButtonElement>('btn-open-top'),
  openHero: byId<HTMLButtonElement>('btn-open-hero'),
  homeButton: byId<HTMLButtonElement>('btn-home'),
  settingsButton: byId<HTMLButtonElement>('btn-settings'),
  version: byId('version-label'),
  homeSkipBack: byId('home-skip-back'),
  homeSkipForward: byId('home-skip-fwd'),
  recentsSection: byId('recents-section'),
  recentsList: byId('recents-list'),
  clearRecents: byId<HTMLButtonElement>('btn-clear-recents'),
  shortcutsHome: byId<HTMLButtonElement>('btn-shortcuts-home'),

  stage: byId('stage'),
  stageFrame: byId('stage-frame'),
  stagePlaceholder: byId('stage-placeholder'),
  video: byId<HTMLVideoElement>('video'),
  bigPlay: byId<HTMLButtonElement>('big-play'),
  stagePill: byId('stage-pill'),

  prepareOverlay: byId('prepare-overlay'),
  prepareSpinner: byId('prepare-spinner'),
  prepareKicker: byId('prepare-kicker'),
  prepareTitle: byId('prepare-title'),
  prepareSub: byId('prepare-sub'),
  prepareProgressWrap: byId('prepare-progress-wrap'),
  prepareProgress: byId('prepare-progress'),
  preparePercent: byId('prepare-percent'),
  prepareSpeed: byId('prepare-speed'),
  prepareMeta: byId('prepare-meta'),
  prepareActions: byId('prepare-actions'),
  prepareNote: byId('prepare-note'),
  convertButton: byId<HTMLButtonElement>('btn-convert'),
  cancelConvert: byId<HTMLButtonElement>('btn-cancel-convert'),

  errorOverlay: byId('error-overlay'),
  errorTitle: byId('error-title'),
  errorDetail: byId('error-detail'),
  fixConvert: byId<HTMLButtonElement>('btn-fix-convert'),
  errorClose: byId<HTMLButtonElement>('btn-error-close'),

  mediaChips: byId('media-chips'),
  chipIn: byId('chip-in'),
  chipOut: byId('chip-out'),
  chipLen: byId('chip-len'),
  clearTrim: byId<HTMLButtonElement>('btn-clear-trim'),

  playButton: byId<HTMLButtonElement>('btn-play'),
  skipBack: byId<HTMLButtonElement>('btn-skip-back'),
  skipForward: byId<HTMLButtonElement>('btn-skip-fwd'),
  skipBackLabel: byId('skip-back-label'),
  skipForwardLabel: byId('skip-fwd-label'),
  timeCurrent: byId('time-current'),
  timeTotal: byId('time-total'),
  setIn: byId<HTMLButtonElement>('btn-set-in'),
  setOut: byId<HTMLButtonElement>('btn-set-out'),
  loopButton: byId<HTMLButtonElement>('btn-loop'),
  muteButton: byId<HTMLButtonElement>('btn-mute'),
  volume: byId<HTMLInputElement>('volume'),
  speedButton: byId<HTMLButtonElement>('btn-speed'),
  fullscreenButton: byId<HTMLButtonElement>('btn-fullscreen'),
  exportButton: byId<HTMLButtonElement>('btn-export'),
  transportRight: document.querySelector<HTMLElement>('.transport-right')!,

  dropOverlay: byId('drop-overlay'),

  settingsScrim: byId('settings-scrim'),
  settingsClose: byId<HTMLButtonElement>('btn-close-settings'),
  settingBack: byId<HTMLInputElement>('setting-back'),
  settingForward: byId<HTMLInputElement>('setting-forward'),
  settingLoop: byId<HTMLInputElement>('setting-loop'),
  settingRememberSpeed: byId<HTMLInputElement>('setting-remember-speed'),
  resetSettings: byId<HTMLButtonElement>('btn-reset-settings'),
  saveSettings: byId<HTMLButtonElement>('btn-save-settings'),
  shortcutsFromSettings: byId<HTMLButtonElement>('btn-shortcuts-settings'),

  shortcutsScrim: byId('shortcuts-scrim'),
  shortcutsClose: byId<HTMLButtonElement>('btn-close-shortcuts'),
  shortcutsDone: byId<HTMLButtonElement>('btn-done-shortcuts'),
};

const settings = new SettingsStore();
let media: MediaInfo | null = null;
let prepare: PrepareState | null = null;
let playback: Playback | null = null;
let playerReady = false;
let rangeIn: number | null = null;
let rangeOut: number | null = null;
let currentSpeed = 1;
let openSeq = 0;
let prepareWatchId = '';
let prepareTimer = 0;
let visualsWatchId = '';
let visualsTimer = 0;
let pillTimer = 0;
let dragDepth = 0;
let speedMenu: HTMLElement | null = null;

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const player = new Player(ui.video, {
  onTime(time) {
    ui.timeCurrent.textContent = formatTime(time);
    timeline.setTime(time);
    timeline.setBuffered(ui.video);
  },
  onDuration(duration) {
    ui.timeTotal.textContent = formatTime(duration, false);
    timeline.setDuration(duration);
    updateBigPlay();
  },
  onPlayState(playing) {
    ui.playButton.classList.toggle('is-playing', playing);
    ui.playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    updateBigPlay();
  },
  onReady() {
    playerReady = true;
    ui.stagePlaceholder.hidden = true;
    timeline.setBuffered(ui.video);
    updateBigPlay();
  },
  onError(message) {
    handlePlaybackError(message);
  },
  onEnded() {
    updateBigPlay();
  },
});

const timeline = new Timeline({
  onSeek(time, commit) {
    if (!media) return;
    player.seek(time);
    if (commit) updateBigPlay();
  },
  onTrimChange(inPoint, outPoint, commit) {
    if (!media) return;
    rangeIn = inPoint;
    rangeOut = outPoint;
    syncTrimUI();
    if (commit && inPoint != null && outPoint != null) {
      showStagePill(`Selection ${formatDurationShort(outPoint - inPoint)}`);
    }
  },
});

const trimPanel = new TrimPanel({
  getMedia: () => media,
  getRange: () => ({ inPoint: rangeIn, outPoint: rangeOut }),
  setInAtPlayhead: () => setInAt(player.currentTime),
  setOutAtPlayhead: () => setOutAt(player.currentTime),
  clearRange: () => clearRange(),
  onOpen: () => closeSpeedMenu(),
  onClose: () => {
    /* no-op */
  },
});

settings.subscribe((next) => {
  applySettingsToUi(next);
});

void init();

async function init(): Promise<void> {
  applySettingsToUi(settings.get());
  applySpeed(settings.get().rememberSpeed ? settings.get().speed : 1, false);
  bindUi();
  buildSpeedMenu();
  updateSpeedMenu();

  if (typeof window.jumpcut === 'undefined') {
    toast('Jumpcut must be launched from its desktop app.', 'error', 60_000);
    ui.app.dataset.ready = 'true';
    return;
  }

  const ready = await window.jumpcut.ready();
  if (!ready.ok) {
    toast(ready.error, 'error', 60_000);
    return;
  }

  ui.version.textContent = `v${ready.version}`;
  window.jumpcut.onExternalOpen((filePath) => {
    closeAllPanels();
    void openFile(filePath);
  });

  await refreshRecents();

  window.__jumpcut = {
    openPath: async (filePath: string) => {
      await openFile(filePath);
    },
    getState: () => ({
      screen: ui.app.dataset.screen,
      media: media
        ? {
            id: media.id,
            name: media.name,
            path: media.path,
            duration: media.duration,
            videoCodec: media.videoCodec,
            plan: media.plan,
          }
        : null,
      playback: Boolean(playback),
      prepare: prepare
        ? { status: prepare.status, progress: prepare.progress, mode: prepare.mode }
        : null,
      playerReady,
      duration: player.duration,
      currentTime: player.currentTime,
      paused: player.paused,
      inPoint: rangeIn,
      outPoint: rangeOut,
    }),
    setRange: (inPoint: number, outPoint: number) => {
      rangeIn = clamp(inPoint, 0, player.duration || media?.duration || 0);
      rangeOut = clamp(outPoint, rangeIn, player.duration || media?.duration || 0);
      syncTrimUI();
    },
    setIn: () => setInAt(player.currentTime),
    setOut: () => setOutAt(player.currentTime),
  };

  ui.app.dataset.ready = 'true';

  if (ready.pendingPath) {
    await openFile(ready.pendingPath);
  }
}

/* ── Open / media ───────────────────────────────────────────── */

async function openDialog(): Promise<void> {
  if (typeof window.jumpcut === 'undefined') return;
  const result = await window.jumpcut.openDialog();
  if (!result.ok) {
    toast(result.error, 'error');
    return;
  }
  if (result.path) await openFile(result.path);
}

async function openFile(filePath: string): Promise<void> {
  if (!filePath || typeof window.jumpcut === 'undefined') return;
  if (trimPanel.isExporting) {
    const proceed = window.confirm('An export is running. Opening another video will cancel it. Continue?');
    if (!proceed) return;
  }

  const seq = ++openSeq;
  const result = await window.jumpcut.openPath(filePath);
  if (seq !== openSeq) return;
  if (!result.ok) {
    toast(result.error, 'error', 5200);
    return;
  }
  applyMedia(result);
  void refreshRecents();
}

function applyMedia(data: OpenData): void {
  stopPrepareWatch();
  stopVisualsWatch();
  if (media && media.id !== data.media.id) void window.jumpcut.cancelPrepare(media.id);
  closeSpeedMenu();
  closeSettings();
  closeShortcuts();

  media = data.media;
  prepare = data.prepare;
  playback = null;
  playerReady = false;
  rangeIn = null;
  rangeOut = null;

  player.clear();
  player.fps = media.fps;
  applySpeed(settings.get().rememberSpeed ? settings.get().speed : 1, false);

  timeline.clear();
  timeline.setDuration(media.duration);
  ui.timeTotal.textContent = formatTime(media.duration, false);
  trimPanel.close();
  trimPanel.resetForMedia(media);
  syncTrimUI();

  hideError();
  hidePrepare();
  ui.stagePlaceholder.hidden = false;
  ui.bigPlay.classList.remove('is-visible');

  ui.app.dataset.screen = 'workspace';
  ui.home.hidden = true;
  ui.workspace.hidden = false;
  ui.titleFile.hidden = false;
  ui.titleDivider.hidden = false;
  ui.titleFileName.textContent = media.name;
  ui.titleFile.title = media.path;
  ui.titleFileMeta.textContent = `${formatCodec(media.videoCodec)} · ${formatResolution(media.width, media.height)} · ${formatTime(media.duration, false)}`;
  document.title = `${media.name} — Jumpcut`;

  updateMediaChips();
  updateBigPlay();

  if (data.playback) {
    loadPlayback(data.playback);
    return;
  }

  if (data.prepare?.status === 'running') {
    showPrepareRunning(data.prepare);
    watchPrepare(media.id);
    return;
  }
  if (data.prepare?.status === 'idle') {
    showConsent();
    refreshVisuals(media.id);
    return;
  }
  if (data.prepare?.status === 'error' || data.prepare?.status === 'cancelled') {
    showError(
      'We couldn’t prepare this video.',
      data.prepare.error || 'Try converting it to H.264 instead.',
      true,
    );
    refreshVisuals(media.id);
    return;
  }
  showError(
    'This video is not ready yet.',
    'Jumpcut did not get a playable stream back. Try converting it to H.264.',
    true,
  );
}

function loadPlayback(next: Playback): void {
  playback = next;
  hidePrepare();
  hideError();
  ui.stagePlaceholder.hidden = true;
  playerReady = false;
  updateMediaChips();
  player.load(next.url, next.mime);
  updateBigPlay();
  if (media) refreshVisuals(media.id);
}

function watchPrepare(id: string): void {
  stopPrepareWatch();
  prepareWatchId = id;

  const tick = async (): Promise<void> => {
    if (prepareWatchId !== id) return;
    const result = await window.jumpcut.prepareStatus(id);
    if (prepareWatchId !== id) return;
    if (!result.ok) {
      showError('Preparation stopped.', result.error, true);
      return;
    }
    prepare = result.prepare;
    if (result.media) {
      media = result.media;
      trimPanel.updateMedia(media);
      updateMediaChips();
    }
    if (!prepare) return;

    if (prepare.status === 'running') {
      showPrepareRunning(prepare);
      prepareTimer = window.setTimeout(() => void tick(), 320);
      return;
    }
    if (prepare.status === 'done') {
      stopPrepareWatch();
      if (result.playback) {
        loadPlayback(result.playback);
      } else if (prepare.mediaUrl && media) {
        loadPlayback({
          url: prepare.mediaUrl,
          mime: media.plan.targetMime || 'video/mp4',
          kind: 'prepared',
        });
      } else {
        showError('The prepared file is missing.', 'Try converting this video to H.264.', true);
      }
      return;
    }
    if (prepare.status === 'error') {
      stopPrepareWatch();
      showError('We couldn’t prepare this video.', prepare.error || 'The preparation failed.', true);
      return;
    }
    if (prepare.status === 'cancelled') {
      stopPrepareWatch();
      showConsent();
      return;
    }
    if (prepare.status === 'idle') {
      stopPrepareWatch();
      showConsent();
    }
  };

  prepareTimer = window.setTimeout(() => void tick(), 260);
}

function stopPrepareWatch(): void {
  prepareWatchId = '';
  if (prepareTimer) {
    window.clearTimeout(prepareTimer);
    prepareTimer = 0;
  }
}

async function convertCurrent(): Promise<void> {
  const current = media;
  if (!current) return;
  hideError();
  const result = await window.jumpcut.prepare(current.id, { forceTranscode: true });
  if (!result.ok) {
    showError('Conversion couldn’t start.', result.error, true);
    toast(result.error, 'error', 5000);
    return;
  }
  if (media?.id !== current.id) return;
  prepare = result.prepare;
  if (result.playback) {
    loadPlayback(result.playback);
    return;
  }
  if (prepare?.status === 'running') {
    showPrepareRunning(prepare);
    watchPrepare(current.id);
    return;
  }
  if (prepare?.status === 'error') {
    showError('Conversion failed.', prepare.error || 'Try a different file.', true);
    return;
  }
  showConsent();
}

function handlePlaybackError(message: string): void {
  if (!media) return;
  playerReady = false;
  updateBigPlay();
  showError(
    'This video can’t play as-is.',
    `${message} Jumpcut can convert it to H.264 once so it plays and trims smoothly.`,
    true,
  );
}

function showPrepareRunning(state: PrepareState): void {
  ui.prepareOverlay.hidden = false;
  ui.errorOverlay.hidden = true;
  ui.prepareSpinner.hidden = false;
  ui.prepareProgressWrap.hidden = false;
  ui.prepareMeta.hidden = false;
  ui.prepareActions.hidden = true;
  ui.prepareNote.hidden = true;

  if (state.mode === 'transcode') {
    ui.prepareKicker.textContent = 'One-time conversion';
    ui.prepareTitle.textContent = 'Converting to H.264…';
    ui.prepareSub.textContent = 'Jumpcut is making a cached H.264 copy. Playback and trimming stay instant after this finishes.';
  } else {
    ui.prepareKicker.textContent = 'Optimizing';
    ui.prepareTitle.textContent = 'Getting this video ready…';
    ui.prepareSub.textContent = state.mode === 'remux-audio'
      ? 'Copying the video stream and converting the audio. No video quality lost.'
      : 'Repackaging the original streams, with no quality lost. This is cached for next time.';
  }

  const percent = Math.max(0, Math.min(100, state.progress));
  ui.prepareProgress.style.width = `${percent}%`;
  ui.preparePercent.textContent = `${Math.floor(percent)}%`;
  ui.prepareSpeed.textContent = state.speed ? `speed ${state.speed}` : '';
  updateBigPlay();
}

function showConsent(): void {
  const codec = media ? formatCodec(media.videoCodec) : 'this codec';
  ui.prepareOverlay.hidden = false;
  ui.errorOverlay.hidden = true;
  ui.prepareSpinner.hidden = true;
  ui.prepareProgressWrap.hidden = true;
  ui.prepareMeta.hidden = true;
  ui.prepareActions.hidden = false;
  ui.prepareNote.hidden = false;
  ui.prepareKicker.textContent = 'Needs conversion';
  ui.prepareTitle.textContent = 'One conversion, then instant playback.';
  ui.prepareSub.textContent = `The built-in player can’t decode ${codec} in this container. Jumpcut will make a cached H.264 copy once.`;
  ui.prepareNote.textContent = 'The converted copy is stored locally for next time. Nothing is uploaded.';
  updateBigPlay();
}

function hidePrepare(): void {
  ui.prepareOverlay.hidden = true;
  updateBigPlay();
}

function showError(title: string, detail: string, allowConvert: boolean): void {
  ui.errorTitle.textContent = title;
  ui.errorDetail.textContent = detail;
  ui.fixConvert.hidden = !allowConvert || !media;
  ui.errorOverlay.hidden = false;
  updateBigPlay();
}

function hideError(): void {
  ui.errorOverlay.hidden = true;
  updateBigPlay();
}

function updateBigPlay(): void {
  const visible =
    Boolean(media) &&
    playerReady &&
    player.paused &&
    ui.prepareOverlay.hidden &&
    ui.errorOverlay.hidden;
  ui.bigPlay.classList.toggle('is-visible', visible);
}

function updateMediaChips(): void {
  ui.mediaChips.replaceChildren();
  if (!media) return;
  const ext = media.path.split('.').pop()?.toUpperCase() ?? 'VIDEO';
  const chips = [
    ext,
    formatCodec(media.videoCodec),
    formatResolution(media.width, media.height),
    formatFps(media.fps),
  ];
  if (media.audioCodec) {
    chips.push(
      `${formatCodec(media.audioCodec)}${media.audioChannels > 2 ? ` ${media.audioChannels}ch` : ''}`,
    );
  }
  chips.push(formatBytes(media.size));
  if (media.isHdr) chips.push('HDR');
  if (playback?.kind === 'prepared') chips.push('OPTIMIZED');
  else if (media.plan.mode === 'transcode') chips.push('NEEDS CONVERT');
  else if (media.plan.mode !== 'direct') chips.push('OPTIMIZING');
  for (const chip of chips) {
    const span = document.createElement('span');
    span.className = 'media-chip';
    span.textContent = chip;
    ui.mediaChips.append(span);
  }
}

/* ── Trim range ─────────────────────────────────────────────── */

function setInAt(time: number): void {
  if (!media) return;
  const duration = player.duration || media.duration;
  let next = clamp(Number(time) || 0, 0, duration);
  next = Math.round(next * 1000) / 1000;
  if (rangeOut != null && next >= rangeOut - 0.02) {
    rangeOut = null;
  }
  rangeIn = next;
  syncTrimUI();
  showStagePill(`IN ${formatPrecise(rangeIn)}`);
}

function setOutAt(time: number): void {
  if (!media) return;
  const duration = player.duration || media.duration;
  let next = clamp(Number(time) || 0, 0, duration);
  next = Math.round(next * 1000) / 1000;
  if (rangeIn != null && next <= rangeIn + 0.02) {
    rangeIn = null;
  }
  rangeOut = next;
  syncTrimUI();
  showStagePill(`OUT ${formatPrecise(rangeOut)}`);
}

function clearRange(): void {
  rangeIn = null;
  rangeOut = null;
  syncTrimUI();
  showStagePill('Selection cleared');
}

function syncTrimUI(): void {
  const hasBoth = rangeIn != null && rangeOut != null && rangeOut > rangeIn;
  timeline.setSelection(rangeIn, rangeOut);
  ui.chipIn.hidden = rangeIn == null;
  ui.chipOut.hidden = rangeOut == null;
  ui.chipLen.hidden = !hasBoth;
  ui.clearTrim.hidden = rangeIn == null && rangeOut == null;

  if (rangeIn != null) {
    ui.chipIn.querySelector('b')!.textContent = formatPrecise(rangeIn);
  }
  if (rangeOut != null) {
    ui.chipOut.querySelector('b')!.textContent = formatPrecise(rangeOut);
  }
  if (hasBoth) {
    ui.chipLen.querySelector('b')!.textContent = formatPrecise(rangeOut! - rangeIn!);
  }

  const loop = settings.get().loopSelection;
  ui.loopButton.setAttribute('aria-pressed', String(loop));
  player.setLoop(loop, hasBoth ? rangeIn : null, hasBoth ? rangeOut : null);
  trimPanel.setRange(rangeIn, rangeOut);
}

/* ── Playback / transport ───────────────────────────────────── */

function jump(delta: number): void {
  if (!media) return;
  player.skip(delta);
  showStagePill(`${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(Number.isInteger(delta) ? 0 : 1)}s`);
}

function togglePlay(): void {
  if (!playback) return;
  player.toggle();
}

function stepFrame(direction: -1 | 1): void {
  if (!playback) return;
  player.stepFrame(direction);
  showStagePill(direction > 0 ? 'Next frame' : 'Previous frame');
}

function toggleLoop(): void {
  const next = !settings.get().loopSelection;
  if (next && (rangeIn == null || rangeOut == null || rangeOut <= rangeIn)) {
    toast('Set an in point and an out point to loop a selection.');
    return;
  }
  settings.update({ loopSelection: next });
  syncTrimUI();
  showStagePill(next ? 'Looping selection' : 'Loop off');
}

function applySpeed(rate: number, persist: boolean): void {
  currentSpeed = clamp(rate, 0.25, 4);
  player.setSpeed(currentSpeed);
  ui.speedButton.textContent = `${Number.isInteger(currentSpeed) ? currentSpeed.toFixed(1) : currentSpeed}×`;
  updateSpeedMenu();
  if (persist && settings.get().rememberSpeed) {
    settings.update({ speed: currentSpeed });
  }
}

function adjustSpeed(direction: 1 | -1): void {
  const index = SPEEDS.findIndex((speed) => speed >= currentSpeed - 0.001);
  const currentIndex = index < 0 ? SPEEDS.indexOf(1) : index;
  let nextIndex = clamp(currentIndex + direction, 0, SPEEDS.length - 1);
  if (SPEEDS[currentIndex] !== currentSpeed) {
    nextIndex = direction > 0 ? currentIndex : Math.max(0, currentIndex - 1);
  }
  applySpeed(SPEEDS[nextIndex], true);
  showStagePill(`Speed ${currentSpeed}×`);
}

function buildSpeedMenu(): void {
  const menu = document.createElement('div');
  menu.className = 'speed-menu';
  menu.hidden = true;
  for (const speed of SPEEDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'speed-option';
    button.dataset.speed = String(speed);
    button.textContent = speed === 1 ? '1× normal' : `${speed}×`;
    button.addEventListener('click', () => {
      applySpeed(speed, true);
      showStagePill(`Speed ${speed}×`);
      closeSpeedMenu();
    });
    menu.append(button);
  }
  ui.transportRight.append(menu);
  speedMenu = menu;
}

function updateSpeedMenu(): void {
  if (!speedMenu) return;
  for (const option of speedMenu.querySelectorAll<HTMLButtonElement>('.speed-option')) {
    const value = Number(option.dataset.speed);
    option.classList.toggle('is-active', Math.abs(value - currentSpeed) < 0.001);
  }
}

function toggleSpeedMenu(): void {
  if (!speedMenu) return;
  speedMenu.hidden = !speedMenu.hidden;
  if (!speedMenu.hidden) updateSpeedMenu();
}

function closeSpeedMenu(): void {
  if (speedMenu) speedMenu.hidden = true;
}

function applyVolume(): void {
  const current = settings.get();
  player.setVolume(current.volume);
  player.setMuted(current.muted);
  ui.volume.value = String(current.volume);
  ui.volume.style.setProperty('--vol', `${current.volume * 100}%`);
  const silent = current.muted || current.volume === 0;
  ui.muteButton.classList.toggle('is-muted', silent);
  ui.muteButton.setAttribute('aria-label', silent ? 'Unmute' : 'Mute');
  ui.muteButton.title = silent ? 'Unmute (M)' : 'Mute (M)';
}

function toggleMute(): void {
  const current = settings.get();
  if (!current.muted && current.volume > 0) {
    settings.update({ muted: true });
  } else {
    settings.update({
      muted: false,
      volume: current.volume > 0 ? current.volume : 0.5,
    });
  }
}

function showStagePill(text: string): void {
  ui.stagePill.textContent = text;
  ui.stagePill.hidden = false;
  ui.stagePill.classList.add('is-visible');
  window.clearTimeout(pillTimer);
  const hide = (): void => {
    if (ui.stagePill.textContent !== text || !ui.stagePill.classList.contains('is-visible')) return;
    ui.stagePill.classList.remove('is-visible');
    pillTimer = window.setTimeout(() => {
      if (ui.stagePill.textContent === text) ui.stagePill.hidden = true;
    }, 220);
  };
  pillTimer = window.setTimeout(hide, 900);
}

async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    toast('Fullscreen is not available right now.', 'error');
  }
}

/* ── Settings ───────────────────────────────────────────────── */

function applySettingsToUi(next: Settings): void {
  ui.homeSkipBack.textContent = skipLabel(next.skipBack);
  ui.homeSkipForward.textContent = skipLabel(next.skipForward);
  ui.skipBackLabel.textContent = skipLabel(next.skipBack);
  ui.skipForwardLabel.textContent = skipLabel(next.skipForward);
  ui.skipBack.title = `Jump back ${skipLabel(next.skipBack)} (←)`;
  ui.skipForward.title = `Jump forward ${skipLabel(next.skipForward)} (→)`;
  ui.skipBack.setAttribute('aria-label', `Jump back ${skipLabel(next.skipBack)} seconds`);
  ui.skipForward.setAttribute('aria-label', `Jump forward ${skipLabel(next.skipForward)} seconds`);

  ui.loopButton.setAttribute('aria-pressed', String(next.loopSelection));
  player.setLoop(
    next.loopSelection,
    rangeOut != null && rangeIn != null ? rangeIn : null,
    rangeOut != null && rangeIn != null ? rangeOut : null,
  );
  applyVolume();
  syncSettingForm(next);
}

function syncSettingForm(next: Settings): void {
  if (document.activeElement !== ui.settingBack) ui.settingBack.value = String(next.skipBack);
  if (document.activeElement !== ui.settingForward) ui.settingForward.value = String(next.skipForward);
  ui.settingLoop.checked = next.loopSelection;
  ui.settingRememberSpeed.checked = next.rememberSpeed;
  updatePresetStates(next);
}

function updatePresetStates(next: Settings): void {
  for (const presets of document.querySelectorAll<HTMLElement>('.presets')) {
    const key = presets.dataset.setting;
    const active = key === 'back' ? next.skipBack : next.skipForward;
    for (const button of presets.querySelectorAll<HTMLButtonElement>('button')) {
      button.classList.toggle('is-active', Number(button.dataset.value) === active);
    }
  }
}

function openSettings(): void {
  closeAllPanels();
  syncSettingForm(settings.get());
  ui.settingsScrim.hidden = false;
}

function closeSettings(): void {
  ui.settingsScrim.hidden = true;
  if (ui.settingsScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
}

function openShortcuts(): void {
  closeAllPanels();
  ui.shortcutsScrim.hidden = false;
}

function closeShortcuts(): void {
  ui.shortcutsScrim.hidden = true;
  if (ui.shortcutsScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
}

function closeAllPanels(): void {
  trimPanel.close();
  closeSpeedMenu();
  closeSettings();
  closeShortcuts();
}

function updateNumberSetting(input: HTMLInputElement, key: 'skipBack' | 'skipForward'): void {
  const parsed = Number(input.value);
  if (!Number.isFinite(parsed) || input.value.trim() === '') return;
  const next = Math.round(clamp(parsed, 0.5, 120) * 10) / 10;
  if (key === 'skipBack') settings.update({ skipBack: next });
  else settings.update({ skipForward: next });
}

/* ── Recents / home ─────────────────────────────────────────── */

async function refreshRecents(): Promise<void> {
  if (typeof window.jumpcut === 'undefined') return;
  const result = await window.jumpcut.recents();
  if (!result.ok) return;
  renderRecents(result.items);
}

function renderRecents(items: RecentItem[]): void {
  ui.recentsList.replaceChildren();
  ui.recentsSection.hidden = items.length === 0;
  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'recent-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Open ${item.name}`);
    card.title = item.path;

    const thumb = document.createElement('div');
    thumb.className = 'recent-thumb';
    const placeholder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    placeholder.setAttribute('viewBox', '0 0 24 24');
    placeholder.innerHTML = '<path d="M9 6.5v11L18 12 9 6.5Z" fill="currentColor" />';
    thumb.append(placeholder);
    if (item.thumbUrl) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = item.thumbUrl;
      img.addEventListener('error', () => img.remove());
      thumb.append(img);
    }

    const copy = document.createElement('div');
    copy.className = 'recent-copy';
    const name = document.createElement('span');
    name.className = 'recent-name';
    name.textContent = item.name;
    const meta = document.createElement('span');
    meta.className = 'recent-meta';
    meta.textContent = `${formatDurationShort(item.duration)} · ${formatResolution(item.width, item.height)} · ${formatBytes(item.size)}`;
    copy.append(name, meta);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'recent-remove';
    remove.setAttribute('aria-label', `Remove ${item.name} from recents`);
    remove.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    remove.addEventListener('click', async (event) => {
      event.stopPropagation();
      const result = await window.jumpcut.removeRecent(item.path);
      if (!result.ok) toast(result.error, 'error');
      await refreshRecents();
    });

    card.append(thumb, copy, remove);
    card.addEventListener('click', () => void openFile(item.path));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        void openFile(item.path);
      }
    });

    ui.recentsList.append(card);
  }
}

async function goHome(): Promise<void> {
  if (trimPanel.isExporting) {
    const proceed = window.confirm('An export is running. Leave this video and cancel the export?');
    if (!proceed) return;
  }

  openSeq += 1;
  stopPrepareWatch();
  stopVisualsWatch();
  if (media) void window.jumpcut.cancelPrepare(media.id);
  trimPanel.close();
  trimPanel.resetForMedia(null);
  player.clear();
  playerReady = false;
  media = null;
  prepare = null;
  playback = null;
  rangeIn = null;
  rangeOut = null;
  syncTrimUI();
  timeline.clear();
  hidePrepare();
  hideError();
  ui.stagePlaceholder.hidden = false;
  ui.stagePill.hidden = true;
  ui.bigPlay.classList.remove('is-visible');
  ui.workspace.hidden = true;
  ui.home.hidden = false;
  ui.app.dataset.screen = 'home';
  ui.titleFile.hidden = true;
  ui.titleDivider.hidden = true;
  ui.titleFileName.textContent = '';
  ui.titleFileMeta.textContent = '';
  document.title = 'Jumpcut';
  closeSpeedMenu();
  await refreshRecents();
}

/* ── Visuals ────────────────────────────────────────────────── */

function refreshVisuals(id: string): void {
  stopVisualsWatch();
  visualsWatchId = id;
  let attempts = 0;

  const tick = async (): Promise<void> => {
    if (visualsWatchId !== id) return;
    const result = await window.jumpcut.visuals(id);
    if (visualsWatchId !== id) return;
    if (!result.ok) return;
    timeline.setThumbs(result.thumbs);
    timeline.setWave(result.wave);
    if (result.status === 'running' && attempts < 45) {
      attempts += 1;
      visualsTimer = window.setTimeout(() => void tick(), 900);
    }
  };

  visualsTimer = window.setTimeout(() => void tick(), 320);
}

function stopVisualsWatch(): void {
  visualsWatchId = '';
  if (visualsTimer) {
    window.clearTimeout(visualsTimer);
    visualsTimer = 0;
  }
}

/* ── Keyboard ───────────────────────────────────────────────── */

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function isModalOpen(): boolean {
  return !ui.settingsScrim.hidden || !ui.shortcutsScrim.hidden;
}

function onKeyDown(event: KeyboardEvent): void {
  const key = event.key;

  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'o') {
    event.preventDefault();
    void openDialog();
    return;
  }

  if (key === 'Escape') {
    if (trimPanel.isOpen) {
      trimPanel.close();
      event.preventDefault();
      return;
    }
    if (speedMenu && !speedMenu.hidden) {
      closeSpeedMenu();
      event.preventDefault();
      return;
    }
    if (!ui.shortcutsScrim.hidden) {
      closeShortcuts();
      event.preventDefault();
      return;
    }
    if (!ui.settingsScrim.hidden) {
      closeSettings();
      event.preventDefault();
      return;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen();
      event.preventDefault();
    }
    return;
  }

  if (isEditable(event.target)) return;

  if (key === '?' || (key === '/' && event.shiftKey)) {
    event.preventDefault();
    openShortcuts();
    return;
  }

  if (isModalOpen()) return;

  if (event.target instanceof HTMLElement && event.target.closest('button') && (key === ' ' || key === 'Enter')) {
    return;
  }

  if (!media) return;

  switch (key) {
    case ' ':
    case 'k':
    case 'K':
      event.preventDefault();
      togglePlay();
      break;
    case 'ArrowLeft':
      event.preventDefault();
      jump(-(event.shiftKey ? 1 : settings.get().skipBack));
      break;
    case 'ArrowRight':
      event.preventDefault();
      jump(event.shiftKey ? 1 : settings.get().skipForward);
      break;
    case 'ArrowUp':
      event.preventDefault();
      settings.update({ volume: clamp(settings.get().volume + 0.05, 0, 1), muted: false });
      break;
    case 'ArrowDown':
      event.preventDefault();
      settings.update({ volume: clamp(settings.get().volume - 0.05, 0, 1), muted: false });
      break;
    case 'j':
    case 'J':
      event.preventDefault();
      jump(-settings.get().skipBack);
      break;
    case 'l':
    case 'L':
      event.preventDefault();
      jump(settings.get().skipForward);
      break;
    case ',':
      event.preventDefault();
      stepFrame(-1);
      break;
    case '.':
      event.preventDefault();
      stepFrame(1);
      break;
    case 'i':
    case 'I':
      event.preventDefault();
      setInAt(player.currentTime);
      break;
    case 'o':
    case 'O':
      event.preventDefault();
      setOutAt(player.currentTime);
      break;
    case 'r':
    case 'R':
      event.preventDefault();
      toggleLoop();
      break;
    case 'e':
    case 'E':
      event.preventDefault();
      trimPanel.open();
      break;
    case 'f':
    case 'F':
      event.preventDefault();
      void toggleFullscreen();
      break;
    case 'm':
    case 'M':
      event.preventDefault();
      toggleMute();
      break;
    case 'Home':
      event.preventDefault();
      player.seek(0);
      break;
    case 'End':
      event.preventDefault();
      player.seek(player.duration);
      break;
    case '+':
    case '=':
      event.preventDefault();
      adjustSpeed(1);
      break;
    case '-':
    case '_':
      event.preventDefault();
      adjustSpeed(-1);
      break;
    default:
      break;
  }
}

/* ── Drag & drop ────────────────────────────────────────────── */

function hasFiles(event: DragEvent): boolean {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

function bindDropZone(): void {
  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth += 1;
    ui.dropOverlay.hidden = false;
  });
  window.addEventListener('dragover', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (event) => {
    if (!hasFiles(event)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) ui.dropOverlay.hidden = true;
  });
  window.addEventListener('drop', (event) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth = 0;
    ui.dropOverlay.hidden = true;
    const files = event.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    const filePath = window.jumpcut.getPathForFile(file);
    if (!filePath) {
      toast('Drop the file onto the Jumpcut window from Explorer.', 'error');
      return;
    }
    closeAllPanels();
    void openFile(filePath);
  });
}

/* ── Bindings ───────────────────────────────────────────────── */

function bindUi(): void {
  ui.openTop.addEventListener('click', () => void openDialog());
  ui.openHero.addEventListener('click', () => void openDialog());
  ui.homeButton.addEventListener('click', () => {
    if (ui.app.dataset.screen === 'workspace') void goHome();
  });
  ui.settingsButton.addEventListener('click', () => openSettings());
  ui.shortcutsHome.addEventListener('click', () => openShortcuts());

  ui.playButton.addEventListener('click', () => togglePlay());
  ui.bigPlay.addEventListener('click', () => togglePlay());
  ui.skipBack.addEventListener('click', () => jump(-settings.get().skipBack));
  ui.skipForward.addEventListener('click', () => jump(settings.get().skipForward));
  ui.setIn.addEventListener('click', () => setInAt(player.currentTime));
  ui.setOut.addEventListener('click', () => setOutAt(player.currentTime));
  ui.loopButton.addEventListener('click', () => toggleLoop());
  ui.clearTrim.addEventListener('click', () => clearRange());
  ui.exportButton.addEventListener('click', () => trimPanel.open());
  ui.muteButton.addEventListener('click', () => toggleMute());
  ui.volume.addEventListener('input', () => {
    const volume = clamp(Number(ui.volume.value), 0, 1);
    settings.update({ volume, muted: false });
  });
  ui.speedButton.addEventListener('click', (event) => {
    event.stopPropagation();
    toggleSpeedMenu();
  });
  ui.fullscreenButton.addEventListener('click', () => void toggleFullscreen());

  ui.stage.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (target.closest('button, .prepare-overlay, .error-overlay, .trim-drawer, .speed-menu')) return;
    if (!ui.prepareOverlay.hidden || !ui.errorOverlay.hidden) return;
    togglePlay();
  });
  ui.video.addEventListener('dblclick', (event) => {
    event.preventDefault();
    void toggleFullscreen();
  });

  ui.convertButton.addEventListener('click', () => void convertCurrent());
  ui.cancelConvert.addEventListener('click', () => void goHome());
  ui.fixConvert.addEventListener('click', () => void convertCurrent());
  ui.errorClose.addEventListener('click', () => hideError());

  ui.settingsClose.addEventListener('click', () => closeSettings());
  ui.settingsScrim.addEventListener('pointerdown', (event) => {
    if (event.target === ui.settingsScrim) closeSettings();
  });
  ui.saveSettings.addEventListener('click', () => closeSettings());
  ui.resetSettings.addEventListener('click', () => {
    settings.reset();
    applySpeed(settings.get().rememberSpeed ? settings.get().speed : 1, false);
    syncSettingForm(settings.get());
    toast('Settings reset to defaults.');
  });
  ui.settingBack.addEventListener('input', () => updateNumberSetting(ui.settingBack, 'skipBack'));
  ui.settingForward.addEventListener('input', () => updateNumberSetting(ui.settingForward, 'skipForward'));
  ui.settingBack.addEventListener('change', () => {
    ui.settingBack.value = String(settings.get().skipBack);
  });
  ui.settingForward.addEventListener('change', () => {
    ui.settingForward.value = String(settings.get().skipForward);
  });
  ui.settingLoop.addEventListener('change', () => {
    settings.update({ loopSelection: ui.settingLoop.checked });
    syncTrimUI();
    if (ui.settingLoop.checked && (rangeIn == null || rangeOut == null)) {
      toast('Looping will begin once you set in and out points.');
    }
  });
  ui.settingRememberSpeed.addEventListener('change', () => {
    settings.update({
      rememberSpeed: ui.settingRememberSpeed.checked,
      ...(ui.settingRememberSpeed.checked ? { speed: currentSpeed } : {}),
    });
  });
  ui.shortcutsFromSettings.addEventListener('click', () => {
    closeSettings();
    openShortcuts();
  });
  ui.shortcutsClose.addEventListener('click', () => closeShortcuts());
  ui.shortcutsDone.addEventListener('click', () => closeShortcuts());
  ui.shortcutsScrim.addEventListener('pointerdown', (event) => {
    if (event.target === ui.shortcutsScrim) closeShortcuts();
  });

  for (const presets of document.querySelectorAll<HTMLElement>('.presets')) {
    presets.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-value]');
      if (!button) return;
      const value = Number(button.dataset.value);
      if (!Number.isFinite(value)) return;
      if (presets.dataset.setting === 'back') settings.update({ skipBack: value });
      else settings.update({ skipForward: value });
      syncSettingForm(settings.get());
    });
  }

  for (const stepper of document.querySelectorAll<HTMLButtonElement>('.stepper button[data-step]')) {
    stepper.addEventListener('click', () => {
      const target = byId<HTMLInputElement>(stepper.dataset.target ?? '');
      const step = Number(stepper.dataset.step);
      const current = Number(target.value) || 5;
      target.value = String(clamp(Math.round((current + step) * 10) / 10, 0.5, 120));
      if (target === ui.settingBack) updateNumberSetting(ui.settingBack, 'skipBack');
      if (target === ui.settingForward) updateNumberSetting(ui.settingForward, 'skipForward');
      syncSettingForm(settings.get());
    });
  }

  ui.clearRecents.addEventListener('click', async () => {
    if (!window.confirm('Clear the recent videos list?')) return;
    const result = await window.jumpcut.clearRecents();
    if (!result.ok) toast(result.error, 'error');
    await refreshRecents();
  });

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('is-fullscreen', Boolean(document.fullscreenElement));
  });
  document.addEventListener('pointerdown', (event) => {
    if (!speedMenu || speedMenu.hidden) return;
    const target = event.target as Node;
    if (!speedMenu.contains(target) && !ui.speedButton.contains(target)) closeSpeedMenu();
  });

  bindDropZone();
}
