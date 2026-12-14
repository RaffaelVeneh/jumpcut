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
import { LATEST_RELEASE } from './changelog';
import { Player } from './player';
import { ResumeStore } from './resume';
import { SettingsStore } from './settings';
import { shiftVttTimestamps, toVtt } from './subtitles';
import { Timeline } from './timeline';
import { TrimPanel } from './trim';
import { toast } from './toast';
import type {
  AudioTrack,
  MediaInfo,
  OpenData,
  SubtitleTrack,
  FolderQueue,
  Playback,
  PrepareState,
  RecentFile,
  RecentFolder,
  Settings,
  UpdateProgress,
  UpdateRelease,
} from './types';

function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return map[char] ?? char;
  });
}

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
  recentsEmpty: byId('recents-empty'),
  tabFiles: byId<HTMLButtonElement>('tab-files'),
  tabFolders: byId<HTMLButtonElement>('tab-folders'),
  countFiles: byId('count-files'),
  countFolders: byId('count-folders'),
  clearRecents: byId<HTMLButtonElement>('btn-clear-recents'),
  shortcutsHome: byId<HTMLButtonElement>('btn-shortcuts-home'),
  aboutHome: byId<HTMLButtonElement>('btn-about-home'),
  creatorHome: byId<HTMLButtonElement>('btn-creator-home'),

  stage: byId('stage'),
  stageFrame: byId('stage-frame'),
  stagePlaceholder: byId('stage-placeholder'),
  audioStage: byId('audio-stage'),
  audioKicker: byId('audio-kicker'),
  audioTitle: byId('audio-title'),
  audioArtist: byId('audio-artist'),
  audioDetail: byId('audio-detail'),
  video: byId<HTMLVideoElement>('video'),
  subtitleTrack: byId<HTMLTrackElement>('subtitle-track'),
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
  editorLaunch: byId<HTMLButtonElement>('btn-editor'),
  editorLaunchLabel: byId('editor-launch-label'),
  btnTracks: byId<HTMLButtonElement>('btn-tracks'),
  tracksMenu: byId('tracks-menu'),
  tracksEmpty: byId('tracks-empty'),
  tracksAudioSection: byId('tracks-audio-section'),
  tracksAudio: byId('tracks-audio'),
  tracksSubtitleSection: byId('tracks-subtitle-section'),
  tracksSubtitles: byId('tracks-subtitles'),
  tracksSubtitleStyle: byId('tracks-subtitle-style'),
  subtitleSizeGroup: byId('subtitle-size-group'),
  subtitleBackground: byId<HTMLButtonElement>('subtitle-background'),
  subtitleDelayMinus: byId<HTMLButtonElement>('subtitle-delay-minus'),
  subtitleDelayValue: byId<HTMLButtonElement>('subtitle-delay-value'),
  subtitleDelayPlus: byId<HTMLButtonElement>('subtitle-delay-plus'),
  chipIn: byId('chip-in'),
  chipOut: byId('chip-out'),
  chipLen: byId('chip-len'),
  clearTrim: byId<HTMLButtonElement>('btn-clear-trim'),

  playButton: byId<HTMLButtonElement>('btn-play'),
  skipBack: byId<HTMLButtonElement>('btn-skip-back'),
  skipForward: byId<HTMLButtonElement>('btn-skip-fwd'),
  prevFile: byId<HTMLButtonElement>('btn-prev-file'),
  nextFile: byId<HTMLButtonElement>('btn-next-file'),
  titleQueue: byId('title-queue'),
  skipBackLabel: byId('skip-back-label'),
  skipForwardLabel: byId('skip-fwd-label'),
  timeCurrent: byId('time-current'),
  timeTotal: byId('time-total'),
  loopButton: byId<HTMLButtonElement>('btn-loop'),
  muteButton: byId<HTMLButtonElement>('btn-mute'),
  volume: byId<HTMLInputElement>('volume'),
  speedButton: byId<HTMLButtonElement>('btn-speed'),
  fullscreenButton: byId<HTMLButtonElement>('btn-fullscreen'),
  editButton: byId<HTMLButtonElement>('btn-edit'),
  editLabel: byId('edit-label'),
  transportRight: document.querySelector<HTMLElement>('.transport-right')!,
  deck: byId('deck'),
  deckReveal: byId('deck-reveal'),
  autoHideButton: byId<HTMLButtonElement>('btn-auto-hide'),

  dropOverlay: byId('drop-overlay'),

  settingsScrim: byId('settings-scrim'),
  settingsClose: byId<HTMLButtonElement>('btn-close-settings'),
  settingBack: byId<HTMLInputElement>('setting-back'),
  settingForward: byId<HTMLInputElement>('setting-forward'),
  settingLoop: byId<HTMLInputElement>('setting-loop'),
  settingRememberSpeed: byId<HTMLInputElement>('setting-remember-speed'),
  settingAutoHide: byId<HTMLInputElement>('setting-auto-hide'),
  settingAutoUpdates: byId<HTMLInputElement>('setting-auto-updates'),
  settingResume: byId<HTMLInputElement>('setting-resume'),
  settingAutoPlayNext: byId<HTMLInputElement>('setting-autoplay-next'),
  settingVideoFit: byId<HTMLSelectElement>('setting-video-fit'),
  resetSettings: byId<HTMLButtonElement>('btn-reset-settings'),
  saveSettings: byId<HTMLButtonElement>('btn-save-settings'),
  shortcutsFromSettings: byId<HTMLButtonElement>('btn-shortcuts-settings'),
  aboutFromSettings: byId<HTMLButtonElement>('btn-about-settings'),

  shortcutsScrim: byId('shortcuts-scrim'),
  shortcutsClose: byId<HTMLButtonElement>('btn-close-shortcuts'),
  shortcutsDone: byId<HTMLButtonElement>('btn-done-shortcuts'),

  skipMenu: byId('skip-menu'),
  skipMenuLabel: byId('skip-menu-label'),
  skipMenuEditLabel: byId('skip-menu-edit-label'),

  jumpScrim: byId('jump-scrim'),
  jumpTitle: byId('jump-title'),
  jumpDesc: byId('jump-desc'),
  jumpValue: byId<HTMLInputElement>('jump-value'),
  jumpPresets: byId('jump-presets'),
  jumpSave: byId<HTMLButtonElement>('btn-save-jump'),
  jumpCancel: byId<HTMLButtonElement>('btn-cancel-jump'),
  jumpClose: byId<HTMLButtonElement>('btn-close-jump'),

  aboutScrim: byId('about-scrim'),
  aboutClose: byId<HTMLButtonElement>('btn-close-about'),
  aboutDone: byId<HTMLButtonElement>('btn-done-about'),
  aboutVersion: byId('about-version'),
  aboutReleaseVersion: byId('about-release-version'),
  aboutReleaseNotes: byId('about-release-notes'),
  aboutUpdateStatus: byId('about-update-status'),
  aboutUpdateVersion: byId('about-update-version'),
  aboutLastChecked: byId('about-last-checked'),
  aboutUpdateProgress: byId('about-update-progress'),
  aboutUpdateProgressFill: byId('about-update-progress-fill'),
  aboutUpdateProgressText: byId('about-update-progress-text'),
  checkUpdates: byId<HTMLButtonElement>('btn-check-updates'),
  reinstall: byId<HTMLButtonElement>('btn-reinstall'),
  portfolio: byId<HTMLButtonElement>('btn-portfolio'),
  github: byId<HTMLButtonElement>('btn-github'),
  license: byId<HTMLButtonElement>('btn-license'),
  fullChangelog: byId<HTMLButtonElement>('btn-full-changelog'),

  updateScrim: byId('update-scrim'),
  updateKicker: byId('update-kicker'),
  updateTitle: byId('update-title'),
  updateSub: byId('update-sub'),
  updateNotes: byId('update-notes'),
  updateProgressWrap: byId('update-progress-wrap'),
  updateProgress: byId('update-progress'),
  updateProgressText: byId('update-progress-text'),
  updateProgressPercent: byId('update-progress-percent'),
  updateError: byId('update-error'),
  updateActions: byId('update-actions'),
  updateNow: byId<HTMLButtonElement>('btn-update-now'),
  updateRemind: byId<HTMLButtonElement>('btn-remind-update'),
  updateSkip: byId<HTMLButtonElement>('btn-skip-update'),
  updateClose: byId<HTMLButtonElement>('btn-close-update'),
  updateDone: byId<HTMLButtonElement>('btn-update-done'),
};

const settings = new SettingsStore();
const resume = new ResumeStore();
let media: MediaInfo | null = null;
let prepare: PrepareState | null = null;
let playback: Playback | null = null;
let folderQueue: FolderQueue | null = null;
type RecentsTab = 'files' | 'folders';
let recentsTab: RecentsTab = localStorage.getItem('jumpcut.recents-tab') === 'folders' ? 'folders' : 'files';
let recentFiles: RecentFile[] = [];
let recentFolders: RecentFolder[] = [];
let editorEnabled = false;
let startupVideoMarked = false;
let audioTracks: AudioTrack[] = [];
let subtitleTracks: SubtitleTrack[] = [];
let activeSubtitleId: string | null = null;
let activeSubtitleVtt: string | null = null;
let subtitleObjectUrl: string | null = null;
let appliedSubtitleOffset = 0;
let tracksMenuOpen = false;
let audioSwitching = false;
let audioSwitchSeq = 0;
let subtitleLoadSeq = 0;
let pendingSeekTime: number | null = null;
let pendingPlayAfterLoad = false;
let pendingAutoplay = false;
let autoAdvancing = false;
let resumeAppliedFor = '';
let lastProgressSave = 0;
let editorMode = false;
let playerReady = false;
let rangeIn: number | null = null;
let rangeOut: number | null = null;
let currentSpeed = 1;
let openSeq = 0;
let prepareWatchId = '';
let prepareTimer = 0;
let visualsWatchId = '';
let visualsTimer = 0;
let keyframes: number[] = [];
let keyframesWatchId = '';
let keyframesTimer = 0;
let pillTimer = 0;
let dragDepth = 0;
let speedMenu: HTMLElement | null = null;
let appVersion = '0.5.3';
let controlsHidden = false;
let autoHideTimer = 0;
let lastAutoHideSetting = true;
let pointerX = -1;
let pointerY = -1;
let skipMenuDirection: 'back' | 'forward' = 'forward';
let jumpDirection: 'back' | 'forward' = 'forward';
let updateInfo: UpdateRelease | null = null;
let updatePromptShown = false;
let updateDownloading = false;
let autoCheckStarted = false;
let lastUpdateCheckAt: number | null = null;
let lastUpdateCheckFailed = false;

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const GITHUB_URL = 'https://github.com/RaffaelVeneh/jumpcut';
const PORTFOLIO_URL = 'https://vincentrafnh.dev/';

const player = new Player(ui.video, {
  onTime(time) {
    ui.timeCurrent.textContent = formatTime(time);
    timeline.setTime(time);
    timeline.setBuffered(ui.video);
    saveProgress();
  },
  onDuration(duration) {
    ui.timeTotal.textContent = formatTime(duration, false);
    timeline.setDuration(duration);
    updateBigPlay();
  },
  onPlayState(playing) {
    ui.playButton.classList.toggle('is-playing', playing);
    ui.playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if (!playing) {
      saveProgress(true);
      showControls();
    } else if (settings.get().autoHideControls) {
      hideControlsNow();
    }
    updateAudioStage();
    updateBigPlay();
  },
  onReady() {
    if (!startupVideoMarked) {
      startupVideoMarked = true;
      window.jumpcut?.startupMark?.('video-ready');
    }
    playerReady = true;
    ui.stagePlaceholder.hidden = true;
    timeline.setBuffered(ui.video);
    updateBigPlay();
    if (pendingSeekTime !== null) {
      const target = pendingSeekTime;
      pendingSeekTime = null;
      player.seek(target);
    } else {
      applyResumePoint();
    }
    if (pendingPlayAfterLoad) {
      pendingPlayAfterLoad = false;
      void player.play();
    } else if (pendingAutoplay) {
      pendingAutoplay = false;
      void player.play();
    }
  },
  onError(message) {
    handlePlaybackError(message);
  },
  onEnded() {
    updateBigPlay();
    if (media) {
      resume.clear(media.path);
      resumeAppliedFor = media.path;
    }
    if (
      settings.get().autoPlayNext &&
      !autoAdvancing &&
      !trimPanel.isOpen &&
      !trimPanel.isExporting &&
      folderQueue &&
      folderQueue.index < folderQueue.files.length - 1
    ) {
      autoAdvancing = true;
      const next = folderQueue.files[folderQueue.index + 1];
      showStagePill(`Next: ${next.name}`);
      void openAdjacent(1, { autoplay: true });
    }
  },
});

function saveProgress(force = false): void {
  if (!media || !playback || !playerReady) return;
  const now = Date.now();
  if (!force && now - lastProgressSave < 4000) return;
  lastProgressSave = now;
  if (!settings.get().resumePlayback) return;
  const duration = player.duration || media.duration;
  resume.set(media.path, player.currentTime, duration);
}

function applyResumePoint(): void {
  if (!media || resumeAppliedFor === media.path) return;
  resumeAppliedFor = media.path;
  if (!settings.get().resumePlayback) return;
  const point = resume.get(media.path);
  if (!point) return;
  const duration = player.duration || media.duration;
  if (Math.abs(point.duration - duration) > 2) {
    resume.clear(media.path);
    return;
  }
  player.seek(point.time);
  showStagePill(`Resumed at ${formatTime(point.time, false)}`);
}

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
  getKeyframes: () => keyframes,
  getLastExportDir: () => settings.get().lastExportDir,
  setInAtPlayhead: () => setInAt(player.currentTime),
  setOutAtPlayhead: () => setOutAt(player.currentTime),
  setInAtTime: (time: number) => setInAt(time),
  rememberExportDir: (dir: string) => settings.update({ lastExportDir: dir }),
  clearRange: () => clearRange(),
  onOpen: () => {
    closeSpeedMenu();
    showControls();
    setEditorMode(true);
  },
  onClose: () => {
    setEditorMode(false);
    scheduleControlsHide(900);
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
  window.jumpcut.startupMark('ipc-ready');

  appVersion = ready.version;
  ui.version.textContent = `v${appVersion}`;
  ui.aboutVersion.textContent = `v${appVersion}`;
  ui.aboutUpdateVersion.textContent = `You’re on v${appVersion}`;
  renderAboutContent();

  window.jumpcut.onExternalOpen((filePath) => {
    closeAllPanels();
    void openFile(filePath);
  });
  window.jumpcut.onRecentsChanged(() => {
    void refreshRecents();
  });
  window.jumpcut.onUpdateProgress((progress) => handleUpdateProgress(progress));

  await refreshRecents();
  await refreshEditorStatus();
  window.jumpcut.startupMark('home-ready');

  window.__jumpcut = {
    openPath: async (filePath: string) => {
      await openFile(filePath);
    },
    getState: () => ({
      screen: ui.app.dataset.screen,
      media: media
        ? {
            id: media.id,
            kind: media.kind,
            name: media.name,
            path: media.path,
            duration: media.duration,
            videoCodec: media.videoCodec,
            plan: media.plan,
            audioOrdinal: media.audioOrdinal,
            audioTracks: media.audioTracks?.length ?? 0,
            subtitleTracks: subtitleTracks.length,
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
      controlsHidden,
      editorMode,
      audioSwitching,
      queueLength: folderQueue?.files.length ?? 0,
      queueIndex: folderQueue?.index ?? -1,
      keyframeCount: keyframes.length,
      updatePromptOpen: !ui.updateScrim.hidden,
      updateVersion: updateInfo?.version ?? null,
    }),
    selectAudio: (ordinal: number) => {
      void switchAudio(ordinal);
    },
    setRange: (inPoint: number, outPoint: number) => {
      rangeIn = clamp(inPoint, 0, player.duration || media?.duration || 0);
      rangeOut = clamp(outPoint, rangeIn, player.duration || media?.duration || 0);
      syncTrimUI();
    },
    setIn: () => setInAt(player.currentTime),
    setOut: () => setOutAt(player.currentTime),
  };

  ui.app.dataset.ready = 'true';
  window.jumpcut.startupMark('app-ready');

  if (ready.pendingPath) {
    await openFile(ready.pendingPath);
    window.jumpcut.startupMark('file-ready');
  }

  window.setTimeout(() => {
    if (!settings.get().autoCheckUpdates) return;
    if (autoCheckStarted) return;
    autoCheckStarted = true;
    void checkForUpdates(false);
  }, 4500);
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

async function openFile(filePath: string, options: { autoplay?: boolean } = {}): Promise<void> {
  if (!filePath || typeof window.jumpcut === 'undefined') return;
  if (trimPanel.isExporting) {
    const proceed = window.confirm('An export is running. Opening another video will cancel it. Continue?');
    if (!proceed) return;
  }

  const seq = ++openSeq;
  pendingAutoplay = Boolean(options.autoplay);
  const result = await window.jumpcut.openPath(filePath);
  if (seq !== openSeq) {
    pendingAutoplay = false;
    autoAdvancing = false;
    return;
  }
  if (!result.ok) {
    pendingAutoplay = false;
    autoAdvancing = false;
    toast(result.error, 'error', 5200);
    return;
  }
  applyMedia(result);
  void refreshRecents();
}

function updateQueueUi(): void {
  const total = folderQueue?.files.length ?? 0;
  const index = folderQueue?.index ?? 0;
  const hasQueue = total > 1;
  ui.prevFile.disabled = !folderQueue || index <= 0;
  ui.nextFile.disabled = !folderQueue || index >= total - 1;
  ui.titleQueue.hidden = !hasQueue;
  ui.titleQueue.textContent = hasQueue ? `${index + 1} / ${total}` : '';
  ui.titleQueue.title = hasQueue ? `Video ${index + 1} of ${total} in this folder` : '';
}

async function openAdjacent(
  delta: number,
  options: { autoplay?: boolean } = {},
): Promise<void> {
  if (!folderQueue) return;
  const next = folderQueue.index + delta;
  if (next < 0 || next >= folderQueue.files.length) return;
  await openFile(folderQueue.files[next].path, {
    autoplay: options.autoplay ?? player.playing,
  });
}

function applyMedia(data: OpenData): void {
  saveProgress(true);
  stopPrepareWatch();
  stopVisualsWatch();
  stopKeyframesWatch();
  keyframes = [];
  timeline.setKeyframes([]);
  trimPanel.setKeyframes([]);
  if (media && media.id !== data.media.id) void window.jumpcut.cancelPrepare(media.id);
  closeAllPanels();
  showControls();

  media = data.media;
  prepare = data.prepare;
  playback = null;
  folderQueue = data.queue ?? null;
  playerReady = false;
  autoAdvancing = false;
  audioSwitching = false;
  audioSwitchSeq += 1;
  pendingSeekTime = null;
  pendingPlayAfterLoad = false;
  resumeAppliedFor = '';
  lastProgressSave = 0;
  rangeIn = null;
  rangeOut = null;
  resetTracksForMedia();
  updateQueueUi();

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
  const isAudio = media.kind === 'audio';
  ui.workspace.classList.toggle('is-audio', isAudio);
  ui.editButton.hidden = isAudio;
  updateEditorLaunchButton();
  ui.titleFile.hidden = false;
  ui.titleDivider.hidden = false;
  ui.titleFileName.textContent = media.name;
  ui.titleFile.title = media.path;
  ui.titleFileMeta.textContent = isAudio
    ? `${formatCodec(media.audioCodec)} · Audio · ${formatTime(media.duration, false)}`
    : `${formatCodec(media.videoCodec)} · ${formatResolution(media.width, media.height)} · ${formatTime(media.duration, false)}`;
  document.title = `${media.name} — Jumpcut`;

  updateAudioStage();
  updateMediaChips();
  updateBigPlay();
  refreshKeyframes(media.id);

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
      isAudio ? 'We couldn’t prepare this audio.' : 'We couldn’t prepare this video.',
      data.prepare.error
        || (isAudio
          ? 'Jumpcut could not make a playable AAC copy of this file.'
          : 'Try converting it to H.264 instead.'),
      !isAudio,
    );
    refreshVisuals(media.id);
    return;
  }
  showError(
    isAudio ? 'This audio is not ready yet.' : 'This video is not ready yet.',
    isAudio
      ? 'Jumpcut did not get a playable audio stream back.'
      : 'Jumpcut did not get a playable stream back. Try converting it to H.264.',
    !isAudio,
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
      showError('Preparation stopped.', result.error, media?.kind !== 'audio');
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
        showError(
          'The prepared file is missing.',
          media?.kind === 'audio'
            ? 'Jumpcut could not make a playable AAC copy of this file.'
            : 'Try converting this video to H.264.',
          media?.kind !== 'audio',
        );
      }
      return;
    }
    if (prepare.status === 'error') {
      stopPrepareWatch();
      showError(
        media?.kind === 'audio' ? 'We couldn’t prepare this audio.' : 'We couldn’t prepare this video.',
        prepare.error || 'The preparation failed.',
        media?.kind !== 'audio',
      );
      return;
    }
    if (prepare.status === 'cancelled') {
      stopPrepareWatch();
      if (media?.kind === 'audio') {
        showError('Audio preparation stopped.', 'Try opening the file again.', false);
      } else {
        showConsent();
      }
      return;
    }
    if (prepare.status === 'idle') {
      stopPrepareWatch();
      if (media?.kind === 'audio') {
        showError('This audio is not ready yet.', 'Jumpcut could not make a playable copy.', false);
      } else {
        showConsent();
      }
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
  showControls();
  ui.prepareOverlay.hidden = false;
  ui.errorOverlay.hidden = true;
  ui.prepareSpinner.hidden = false;
  ui.prepareProgressWrap.hidden = false;
  ui.prepareMeta.hidden = false;
  ui.prepareActions.hidden = true;
  ui.prepareNote.hidden = true;

  if (media?.kind === 'audio') {
    ui.prepareKicker.textContent = 'Preparing audio';
    ui.prepareTitle.textContent = 'Getting this audio ready…';
    ui.prepareSub.textContent = 'Making a cached AAC copy for playback. This format is not played directly by the browser.';
  } else if (state.mode === 'transcode') {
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
  showControls();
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
  showControls();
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

function resetTracksForMedia(): void {
  audioSwitchSeq += 1;
  subtitleLoadSeq += 1;
  audioSwitching = false;
  ui.btnTracks.disabled = false;
  audioTracks = media?.audioTracks ?? [];
  subtitleTracks = [];
  closeTracksMenu();
  clearSubtitle();
  renderTracksMenu();
  if (!media) return;

  const mediaId = media.id;
  const seq = subtitleLoadSeq;
  void window.jumpcut.subtitleTracks(mediaId).then((result) => {
    if (seq !== subtitleLoadSeq || media?.id !== mediaId) return;
    if (!result.ok) return;
    subtitleTracks = result.tracks;
    renderTracksMenu();
    if (result.auto && !activeSubtitleId) {
      void selectSubtitle(result.auto.id, { auto: true });
    }
  });
}

function clearSubtitle(): void {
  document.getElementById('subtitle-track')?.remove();
  if (subtitleObjectUrl) {
    URL.revokeObjectURL(subtitleObjectUrl);
    subtitleObjectUrl = null;
  }
  activeSubtitleId = null;
  activeSubtitleVtt = null;
}

function applySubtitleStyle(): void {
  const current = settings.get();
  ui.app.dataset.subtitleSize = current.subtitleSize;
  ui.app.dataset.subtitleBg = current.subtitleBackground;
}

function renderSubtitleTrack(): void {
  document.getElementById('subtitle-track')?.remove();
  if (subtitleObjectUrl) {
    URL.revokeObjectURL(subtitleObjectUrl);
    subtitleObjectUrl = null;
  }
  if (!activeSubtitleVtt) return;
  const shifted = shiftVttTimestamps(activeSubtitleVtt, settings.get().subtitleOffset);
  const blob = new Blob([shifted], { type: 'text/vtt' });
  subtitleObjectUrl = URL.createObjectURL(blob);
  const track = document.createElement('track');
  track.id = 'subtitle-track';
  track.kind = 'subtitles';
  track.default = true;
  track.src = subtitleObjectUrl;
  ui.video.append(track);
  track.track.mode = 'showing';
}

function updateSubtitleStyleControls(): void {
  const current = settings.get();
  for (const button of ui.subtitleSizeGroup.querySelectorAll<HTMLButtonElement>('button[data-subtitle-size]')) {
    const active = button.dataset.subtitleSize === current.subtitleSize;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  const dim = current.subtitleBackground !== 'none';
  ui.subtitleBackground.textContent = dim ? 'Dim' : 'None';
  ui.subtitleBackground.setAttribute('aria-pressed', String(dim));
  const offset = current.subtitleOffset;
  ui.subtitleDelayValue.textContent = offset === 0
    ? '0.0s'
    : `${offset > 0 ? '+' : ''}${offset.toFixed(1)}s`;
}

function adjustSubtitleOffset(delta: number): void {
  const next = Math.round(clamp(settings.get().subtitleOffset + delta, -10, 10) * 10) / 10;
  settings.update({ subtitleOffset: next });
  updateSubtitleStyleControls();
  showStagePill(
    `Subtitle delay ${next === 0 ? '0.0s' : `${next > 0 ? '+' : ''}${next.toFixed(1)}s`}`,
  );
}

function renderTracksMenu(): void {
  const hasAudio = audioTracks.length > 1;
  const hasSubtitles = subtitleTracks.length > 0;
  ui.tracksAudioSection.hidden = !hasAudio;
  ui.tracksSubtitleSection.hidden = !hasSubtitles;
  ui.tracksSubtitleStyle.hidden = !hasSubtitles;
  ui.tracksEmpty.hidden = hasAudio || hasSubtitles;
  ui.btnTracks.hidden = !(hasAudio || hasSubtitles);
  updateSubtitleStyleControls();

  ui.tracksAudio.replaceChildren();
  for (const track of audioTracks) {
    if (audioTracks.length < 2) break;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tracks-item';
    button.setAttribute('role', 'menuitemradio');
    button.setAttribute('aria-checked', String(media?.audioOrdinal === track.ordinal));
    const label = audioTrackLabel(track);
    const detail = [languageName(track.language), track.codec.toUpperCase(), `${track.channels} ch`]
      .filter(Boolean)
      .join(' · ');
    button.innerHTML = `<span><b>${escapeHtml(label)}</b><small>${escapeHtml(detail)}</small></span>`;
    button.classList.toggle('is-active', media?.audioOrdinal === track.ordinal);
    button.addEventListener('click', () => {
      closeTracksMenu();
      void switchAudio(track.ordinal);
    });
    ui.tracksAudio.append(button);
  }

  ui.tracksSubtitles.replaceChildren();
  if (hasSubtitles) {
    const off = document.createElement('button');
    off.type = 'button';
    off.className = 'tracks-item';
    off.setAttribute('role', 'menuitemradio');
    off.setAttribute('aria-checked', String(activeSubtitleId === null));
    off.classList.toggle('is-active', activeSubtitleId === null);
    off.innerHTML = '<span><b>Off</b></span>';
    off.addEventListener('click', () => {
      closeTracksMenu();
      selectSubtitle(null);
    });
    ui.tracksSubtitles.append(off);

    for (const track of subtitleTracks) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tracks-item';
      button.setAttribute('role', 'menuitemradio');
      button.setAttribute('aria-checked', String(activeSubtitleId === track.id));
      button.classList.toggle('is-active', activeSubtitleId === track.id);
      const detail = [languageName(track.language), track.kind === 'sidecar' ? 'SIDECAR' : 'EMBEDDED']
        .filter(Boolean)
        .join(' · ');
      button.innerHTML = `<span><b>${escapeHtml(track.label)}</b>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</span>`;
      button.addEventListener('click', () => {
        closeTracksMenu();
        void selectSubtitle(track.id);
      });
      ui.tracksSubtitles.append(button);
    }
  }
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  eng: 'English',
  ja: 'Japanese',
  jpn: 'Japanese',
  es: 'Spanish',
  spa: 'Spanish',
  fr: 'French',
  fre: 'French',
  de: 'German',
  ger: 'German',
  it: 'Italian',
  ita: 'Italian',
  pt: 'Portuguese',
  por: 'Portuguese',
  ru: 'Russian',
  rus: 'Russian',
  zh: 'Chinese',
  chi: 'Chinese',
  ko: 'Korean',
  kor: 'Korean',
  ar: 'Arabic',
  ara: 'Arabic',
  hi: 'Hindi',
  hin: 'Hindi',
};

function languageName(code: string): string {
  return code && code !== 'und' ? LANGUAGE_NAMES[code.toLowerCase()] ?? code.toUpperCase() : '';
}

function audioTrackLabel(track: AudioTrack): string {
  if (track.title) return track.title;
  if (track.language) return languageName(track.language) || track.language.toUpperCase();
  return `Audio ${track.ordinal + 1}`;
}

async function selectSubtitle(trackId: string | null, options: { auto?: boolean } = {}): Promise<void> {
  const seq = ++subtitleLoadSeq;
  if (!trackId) {
    clearSubtitle();
    renderTracksMenu();
    return;
  }
  if (!media) return;
  const mediaId = media.id;
  if (!options.auto) showStagePill('Loading subtitles…');
  const result = await window.jumpcut.loadSubtitle(mediaId, trackId);
  if (seq !== subtitleLoadSeq || media?.id !== mediaId) return;
  if (!result.ok) {
    toast(result.error, 'error', 4200);
    return;
  }
  activeSubtitleVtt = toVtt(result.text, result.format === 'vtt' ? 'vtt' : 'srt');
  activeSubtitleId = trackId;
  renderSubtitleTrack();
  renderTracksMenu();
  if (!options.auto) showStagePill(`Subtitles: ${result.label}`);
}

async function switchAudio(ordinal: number): Promise<void> {
  if (!media || audioSwitching || media.audioOrdinal === ordinal) return;
  audioSwitching = true;
  ui.btnTracks.disabled = true;
  const seq = ++audioSwitchSeq;
  const mediaId = media.id;
  showStagePill('Switching audio…');
  try {
    const result = await window.jumpcut.selectAudio(mediaId, ordinal);
    if (seq !== audioSwitchSeq || media?.id !== mediaId) return;
    if (!result.ok) {
      toast(result.error, 'error', 4200);
      return;
    }
    if (result.playback) {
      media = result.media;
      audioTracks = media.audioTracks ?? audioTracks;
      renderTracksMenu();
      applyAudioPlayback(result.playback);
      return;
    }
    if (result.prepare?.status === 'running') {
      while (seq === audioSwitchSeq && media?.id === mediaId) {
        await new Promise((resolve) => setTimeout(resolve, 220));
        if (seq !== audioSwitchSeq || media?.id !== mediaId) return;
        const status = await window.jumpcut.prepareStatus(mediaId);
        if (seq !== audioSwitchSeq) return;
        if (!status.ok) {
          toast(status.error, 'error', 4200);
          return;
        }
        if (status.prepare?.status === 'done' && status.playback) {
          media = status.media;
          audioTracks = media.audioTracks ?? audioTracks;
          renderTracksMenu();
          applyAudioPlayback(status.playback);
          return;
        }
        if (status.prepare?.status === 'error' || status.prepare?.status === 'cancelled') {
          toast(status.prepare.error || 'Could not switch audio tracks.', 'error', 4200);
          return;
        }
      }
    }
  } finally {
    audioSwitching = false;
    ui.btnTracks.disabled = false;
  }
}

function applyAudioPlayback(next: Playback): void {
  const time = player.currentTime;
  const wasPlaying = player.playing;
  pendingSeekTime = time;
  pendingPlayAfterLoad = wasPlaying;
  pendingAutoplay = false;
  resumeAppliedFor = media?.path ?? '';
  loadPlayback(next);
  const track = audioTracks.find((entry) => entry.ordinal === media?.audioOrdinal);
  showStagePill(`Audio: ${track ? audioTrackLabel(track) : 'changed'}`);
}

function closeTracksMenu(): void {
  if (!tracksMenuOpen) return;
  tracksMenuOpen = false;
  ui.tracksMenu.hidden = true;
  ui.btnTracks.setAttribute('aria-expanded', 'false');
}

function toggleTracksMenu(): void {
  if (ui.btnTracks.hidden || ui.btnTracks.disabled || !media) return;
  if (tracksMenuOpen) {
    closeTracksMenu();
    return;
  }
  renderTracksMenu();
  const rect = ui.btnTracks.getBoundingClientRect();
  const left = Math.max(12, Math.min(rect.right - 272, window.innerWidth - 284));
  ui.tracksMenu.style.left = `${left}px`;
  ui.tracksMenu.style.bottom = `${window.innerHeight - rect.top + 10}px`;
  tracksMenuOpen = true;
  ui.tracksMenu.hidden = false;
  ui.btnTracks.setAttribute('aria-expanded', 'true');
  showControls();
}

function updateAudioStage(): void {
  const audio = media?.kind === 'audio';
  ui.audioStage.hidden = !audio;
  ui.audioStage.classList.toggle('is-playing', audio && !player.paused);
  if (!audio || !media) return;
  const ext = media.path.split('.').pop()?.toUpperCase() ?? 'AUDIO';
  const title = media.title || media.name.replace(/\.[^.]+$/, '');
  const artist = [media.artist, media.album].filter(Boolean).join(' · ') || 'Local audio';
  ui.audioKicker.textContent = `AUDIO · ${ext}`;
  ui.audioTitle.textContent = title;
  ui.audioArtist.textContent = artist;
  ui.audioDetail.textContent = [
    formatCodec(media.audioCodec),
    `${media.audioChannels || 2} ch`,
    media.audioSampleRate ? `${Math.round(media.audioSampleRate / 1000)} kHz` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function updateMediaChips(): void {
  ui.mediaChips.replaceChildren();
  if (!media) return;
  const ext = media.path.split('.').pop()?.toUpperCase() ?? (media.kind === 'audio' ? 'AUDIO' : 'VIDEO');
  const chips =
    media.kind === 'audio'
      ? [
          ext,
          formatCodec(media.audioCodec),
          `${media.audioChannels || 2} ch`,
          media.audioSampleRate ? `${Math.round(media.audioSampleRate / 1000)} kHz` : '',
          formatBytes(media.size),
        ]
      : [
          ext,
          formatCodec(media.videoCodec),
          formatResolution(media.width, media.height),
          formatFps(media.fps),
          ...(media.audioCodec
            ? [`${formatCodec(media.audioCodec)}${media.audioChannels > 2 ? ` ${media.audioChannels}ch` : ''}`]
            : []),
          formatBytes(media.size),
        ];
  if (media.isHdr) chips.push('HDR');
  if (playback?.kind === 'prepared') chips.push('OPTIMIZED');
  else if (media.plan.mode === 'transcode') chips.push('NEEDS CONVERT');
  else if (media.plan.mode !== 'direct') chips.push('OPTIMIZING');
  for (const chip of chips.filter(Boolean)) {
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

  applyLoopState();
  trimPanel.setRange(rangeIn, rangeOut);
}

function applyLoopState(): void {
  const hasBoth = rangeIn != null && rangeOut != null && rangeOut > rangeIn;
  const active = settings.get().loopSelection && editorMode;
  ui.loopButton.setAttribute('aria-pressed', String(active));
  player.setLoop(active, hasBoth ? rangeIn : null, hasBoth ? rangeOut : null);
}

function setEditorMode(active: boolean): void {
  editorMode = active;
  ui.workspace.classList.toggle('is-editor', active);
  ui.editButton.setAttribute('aria-pressed', String(active));
  ui.editLabel.textContent = active ? 'Done' : 'Edit';
  applyLoopState();
}

function openEditor(): boolean {
  if (!media) {
    toast('Open a video first.');
    return false;
  }
  if (media.kind === 'audio') {
    toast('The Editor supports video files. Audio playback is available now; audio trimming comes later.');
    return false;
  }
  closeTracksMenu();
  if (!trimPanel.isOpen) trimPanel.open();
  return true;
}

function updateEditorLaunchButton(): void {
  const visible = Boolean(media) && media?.kind === 'video';
  ui.editorLaunch.hidden = !visible;
  ui.editorLaunchLabel.textContent = editorEnabled ? 'Open editor' : 'Install editor';
  ui.editorLaunch.title = editorEnabled ? 'Open editor (Ctrl+E)' : 'Install the editor workspace';
}

async function refreshEditorStatus(): Promise<void> {
  try {
    const result = await window.jumpcut.editorStatus();
    if (result.ok) editorEnabled = result.enabled;
  } catch {
    editorEnabled = false;
  }
  updateEditorLaunchButton();
}

async function openEditorFromPlayer(): Promise<void> {
  if (!media) {
    toast('Open a video first.');
    return;
  }
  if (media.kind === 'audio') {
    toast('The Editor supports video files only.');
    return;
  }

  if (!editorEnabled) {
    const install = await window.jumpcut.installEditor();
    if (!install.ok) {
      toast(install.error, 'error', 4200);
      return;
    }
    editorEnabled = install.enabled;
    updateEditorLaunchButton();
    showStagePill('Editor workspace installed');
  }

  // The editor has its own decoder; do not leave the player decoding the same
  // source behind it while an export is about to compete for CPU and GPU.
  if (!player.paused) player.pause();

  const result = await window.jumpcut.openEditor({
    path: media.path,
    time: player.currentTime,
    inPoint: rangeIn,
    outPoint: rangeOut,
  });
  if (!result.ok) toast(result.error, 'error', 4200);
}

function closeEditor(): void {
  if (trimPanel.isOpen) trimPanel.close();
}

function toggleEditor(): void {
  if (trimPanel.isOpen) closeEditor();
  else openEditor();
}

/* ── Playback / transport ───────────────────────────────────── */

function jump(delta: number): void {
  if (!media) return;
  player.skip(delta);
  const amount = `${Math.abs(delta).toFixed(Number.isInteger(delta) ? 0 : 1)}s`;
  showStagePill(delta < 0 ? `« ${amount}` : `${amount} »`);
}

function togglePlay(): void {
  if (!playback) return;
  player.toggle();
}

function stepFrame(direction: -1 | 1): void {
  if (!playback) return;
  if (media?.kind === 'audio') {
    jump(direction);
    return;
  }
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
  document.body.append(menu);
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
  if (!speedMenu.hidden) {
    closeSpeedMenu();
    return;
  }
  updateSpeedMenu();
  speedMenu.hidden = false;
  const button = ui.speedButton.getBoundingClientRect();
  const menu = speedMenu.getBoundingClientRect();
  speedMenu.style.left = `${clamp(button.right - menu.width, 8, window.innerWidth - menu.width - 8)}px`;
  speedMenu.style.top = `${clamp(button.top - menu.height - 9, 8, window.innerHeight - menu.height - 8)}px`;
  showControls();
}

function closeSpeedMenu(): void {
  if (!speedMenu || speedMenu.hidden) return;
  speedMenu.hidden = true;
  scheduleControlsHide(900);
}

function isAnyOverlayOpen(): boolean {
  return (
    isModalOpen() ||
    trimPanel.isOpen ||
    tracksMenuOpen ||
    Boolean(speedMenu && !speedMenu.hidden) ||
    !ui.skipMenu.hidden
  );
}

function autoHideAllowed(): boolean {
  return (
    settings.get().autoHideControls &&
    Boolean(media) &&
    Boolean(playback) &&
    !player.paused &&
    !isAnyOverlayOpen() &&
    ui.prepareOverlay.hidden &&
    ui.errorOverlay.hidden &&
    !document.getElementById('timeline')?.classList.contains('is-dragging')
  );
}

function pointerInsideControls(): boolean {
  if (controlsHidden) return false;
  const rect = ui.deck.getBoundingClientRect();
  if (rect.height <= 0) return false;
  return (
    pointerX >= rect.left &&
    pointerX <= rect.right &&
    pointerY >= rect.top &&
    pointerY <= rect.bottom
  );
}

function pointerNearRevealZone(): boolean {
  const rect = ui.workspace.getBoundingClientRect();
  return pointerY >= rect.bottom - 44 && pointerX >= rect.left && pointerX <= rect.right;
}

function setControlsHidden(hidden: boolean): void {
  if (controlsHidden === hidden) return;
  controlsHidden = hidden;
  ui.workspace.classList.toggle('is-controls-hidden', hidden);
  ui.deck.toggleAttribute('inert', hidden);
  if (hidden) {
    ui.deck.setAttribute('aria-hidden', 'true');
    closeSpeedMenu();
  } else {
    ui.deck.removeAttribute('aria-hidden');
  }
}

function showControls(): void {
  window.clearTimeout(autoHideTimer);
  autoHideTimer = 0;
  setControlsHidden(false);
}

function scheduleControlsHide(delay = 950): void {
  window.clearTimeout(autoHideTimer);
  autoHideTimer = 0;
  if (!autoHideAllowed()) return;
  autoHideTimer = window.setTimeout(() => {
    if (!autoHideAllowed()) return;
    if (pointerInsideControls() || pointerNearRevealZone()) return;
    setControlsHidden(true);
  }, delay);
}

/** Auto-hide without a delay once the pointer has left the deck. */
function hideControlsNow(force = false): void {
  window.clearTimeout(autoHideTimer);
  autoHideTimer = 0;
  if (!autoHideAllowed()) return;
  if (!force && (pointerInsideControls() || pointerNearRevealZone())) return;
  setControlsHidden(true);
}

function bumpControls(): void {
  if (!settings.get().autoHideControls) return;
  showControls();
  scheduleControlsHide(1900);
}

function handleAutoHidePointer(event: PointerEvent): void {
  pointerX = event.clientX;
  pointerY = event.clientY;
  if (!settings.get().autoHideControls || !media) return;
  if (!autoHideAllowed()) {
    showControls();
    return;
  }
  if (!controlsHidden) {
    if (pointerInsideControls() || pointerNearRevealZone()) {
      window.clearTimeout(autoHideTimer);
      autoHideTimer = 0;
      return;
    }
    hideControlsNow();
    return;
  }
  if (pointerNearRevealZone()) {
    // Reveal on the bottom edge; don't immediately hide while the pointer is
    // still in the reveal strip.
    showControls();
  }
}

function toggleAutoHide(): void {
  const next = !settings.get().autoHideControls;
  settings.update({ autoHideControls: next });
  showControls();
  if (next && media) scheduleControlsHide(1200);
  toast(next ? 'Controls will auto-hide.' : 'Controls will stay visible.', 'info', 2000);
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
  ui.workspace.dataset.videoFit = next.videoFit;
  applySubtitleStyle();
  if (next.subtitleOffset !== appliedSubtitleOffset) {
    appliedSubtitleOffset = next.subtitleOffset;
    if (activeSubtitleVtt) renderSubtitleTrack();
  }
  if (tracksMenuOpen) updateSubtitleStyleControls();
  ui.homeSkipBack.textContent = skipLabel(next.skipBack);
  ui.homeSkipForward.textContent = skipLabel(next.skipForward);
  ui.skipBackLabel.textContent = skipLabel(next.skipBack);
  ui.skipForwardLabel.textContent = skipLabel(next.skipForward);
  ui.skipBack.title = `Jump back ${skipLabel(next.skipBack)} (←)`;
  ui.skipForward.title = `Jump forward ${skipLabel(next.skipForward)} (→)`;
  ui.skipBack.setAttribute('aria-label', `Jump back ${skipLabel(next.skipBack)} seconds`);
  ui.skipForward.setAttribute('aria-label', `Jump forward ${skipLabel(next.skipForward)} seconds`);

  applyLoopState();
  ui.autoHideButton.setAttribute('aria-pressed', String(next.autoHideControls));
  ui.autoHideButton.title = `Auto-hide controls: ${next.autoHideControls ? 'on' : 'off'}`;
  ui.autoHideButton.setAttribute(
    'aria-label',
    `Auto-hide controls ${next.autoHideControls ? 'on' : 'off'}`,
  );
  if (next.autoHideControls !== lastAutoHideSetting) {
    lastAutoHideSetting = next.autoHideControls;
    if (!next.autoHideControls) {
      window.clearTimeout(autoHideTimer);
      autoHideTimer = 0;
      showControls();
    } else if (media) {
      scheduleControlsHide(1300);
    }
  }
  applyVolume();
  syncSettingForm(next);
}

function syncSettingForm(next: Settings): void {
  if (document.activeElement !== ui.settingBack) ui.settingBack.value = String(next.skipBack);
  if (document.activeElement !== ui.settingForward) ui.settingForward.value = String(next.skipForward);
  ui.settingLoop.checked = next.loopSelection;
  ui.settingRememberSpeed.checked = next.rememberSpeed;
  ui.settingAutoHide.checked = next.autoHideControls;
  ui.settingAutoUpdates.checked = next.autoCheckUpdates;
  ui.settingResume.checked = next.resumePlayback;
  ui.settingAutoPlayNext.checked = next.autoPlayNext;
  if (document.activeElement !== ui.settingVideoFit) ui.settingVideoFit.value = next.videoFit;
  updatePresetStates(next);
}

function updatePresetStates(next: Settings): void {
  for (const presets of document.querySelectorAll<HTMLElement>('.presets[data-setting]')) {
    const key = presets.dataset.setting;
    if (key !== 'back' && key !== 'forward') continue;
    const active = key === 'back' ? next.skipBack : next.skipForward;
    for (const button of presets.querySelectorAll<HTMLButtonElement>('button')) {
      button.classList.toggle('is-active', Number(button.dataset.value) === active);
    }
  }
}

function openSettings(): void {
  showControls();
  closeAllPanels();
  syncSettingForm(settings.get());
  ui.settingsScrim.hidden = false;
}

function closeSettings(): void {
  ui.settingsScrim.hidden = true;
  if (ui.settingsScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
  scheduleControlsHide(900);
}

function openShortcuts(): void {
  showControls();
  closeAllPanels();
  ui.shortcutsScrim.hidden = false;
}

function closeShortcuts(): void {
  ui.shortcutsScrim.hidden = true;
  if (ui.shortcutsScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
  scheduleControlsHide(900);
}

function renderAboutContent(): void {
  ui.aboutVersion.textContent = `v${appVersion}`;
  ui.aboutUpdateVersion.textContent = `You’re on v${appVersion}`;
  ui.aboutReleaseVersion.textContent = LATEST_RELEASE.version;
  ui.aboutReleaseNotes.replaceChildren(
    ...LATEST_RELEASE.items.map((item) => {
      const li = document.createElement('li');
      li.textContent = item;
      return li;
    }),
  );
  updateAboutInfo();
  updateLastCheckedLabel();
}

function updateLastCheckedLabel(): void {
  if (!lastUpdateCheckAt) {
    ui.aboutLastChecked.textContent = 'Not checked yet.';
    return;
  }
  const time = new Date(lastUpdateCheckAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  ui.aboutLastChecked.textContent = lastUpdateCheckFailed
    ? `Last check failed at ${time}.`
    : `Last checked at ${time}.`;
}

function updateAboutStatus(): void {
  if (!updateInfo) {
    ui.aboutUpdateStatus.textContent = 'Checked automatically';
    return;
  }
  if (!updateInfo.available) {
    ui.aboutUpdateStatus.textContent = 'Up to date';
  } else if (updateInfo.skipped) {
    ui.aboutUpdateStatus.textContent = `v${updateInfo.version} skipped`;
  } else if (updateInfo.remindAfter > Date.now()) {
    ui.aboutUpdateStatus.textContent = 'Reminder set';
  } else {
    ui.aboutUpdateStatus.textContent = `v${updateInfo.version} available`;
  }
}

function openAbout(): void {
  showControls();
  closeAllPanels();
  ui.aboutUpdateProgress.hidden = true;
  ui.aboutUpdateProgressFill.style.width = '0%';
  ui.reinstall.disabled = false;
  ui.checkUpdates.disabled = false;
  renderAboutContent();
  updateLastCheckedLabel();
  ui.aboutScrim.hidden = false;
}

function closeAbout(): void {
  ui.aboutScrim.hidden = true;
  if (ui.aboutScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
  scheduleControlsHide(900);
}

async function openExternalUrl(url: string): Promise<void> {
  const result = await window.jumpcut.openExternal(url);
  if (!result.ok) toast(result.error, 'error');
}

function closeAllPanels(): void {
  trimPanel.close();
  closeTracksMenu();
  closeSpeedMenu();
  closeSkipMenu();
  closeJumpEditor();
  closeSettings();
  closeShortcuts();
  closeAbout();
  closeUpdatePrompt();
}

function updateNumberSetting(input: HTMLInputElement, key: 'skipBack' | 'skipForward'): void {
  const parsed = Number(input.value);
  if (!Number.isFinite(parsed) || input.value.trim() === '') return;
  const next = Math.round(clamp(parsed, 0.5, 120) * 10) / 10;
  if (key === 'skipBack') settings.update({ skipBack: next });
  else settings.update({ skipForward: next });
}

/* ── Skip context menu & mini editor ───────────────────────── */

function openSkipMenu(direction: 'back' | 'forward', event: MouseEvent): void {
  event.preventDefault();
  showControls();
  closeSpeedMenu();
  skipMenuDirection = direction;
  const isBack = direction === 'back';
  ui.skipMenuLabel.textContent = isBack ? 'Backward jump' : 'Forward jump';
  ui.skipMenuEditLabel.textContent = `Change ${isBack ? 'backward' : 'forward'} jump…`;
  ui.skipMenu.hidden = false;
  const rect = ui.skipMenu.getBoundingClientRect();
  ui.skipMenu.style.left = `${clamp(event.clientX, 8, window.innerWidth - rect.width - 8)}px`;
  ui.skipMenu.style.top = `${clamp(event.clientY, 8, window.innerHeight - rect.height - 8)}px`;
  ui.skipMenu.querySelector<HTMLButtonElement>('button')?.focus();
}

function closeSkipMenu(): void {
  if (ui.skipMenu.hidden) return;
  ui.skipMenu.hidden = true;
  if (ui.skipMenu.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
}

function handleSkipMenuAction(action: string | undefined): void {
  const direction = skipMenuDirection;
  closeSkipMenu();
  if (action === 'edit') {
    openJumpEditor(direction);
  } else if (action === 'settings') {
    openSettings();
  }
}

function updateJumpPresetState(): void {
  const value = Number(ui.jumpValue.value);
  for (const button of ui.jumpPresets.querySelectorAll<HTMLButtonElement>('button')) {
    button.classList.toggle('is-active', Number(button.dataset.value) === value);
  }
}

function openJumpEditor(direction: 'back' | 'forward'): void {
  showControls();
  closeAllPanels();
  jumpDirection = direction;
  const isBack = direction === 'back';
  const value = isBack ? settings.get().skipBack : settings.get().skipForward;
  ui.jumpTitle.textContent = isBack ? 'Backward jump' : 'Forward jump';
  ui.jumpDesc.textContent = isBack
    ? 'How far the ← key jumps back.'
    : 'How far the → key jumps forward.';
  ui.jumpValue.value = String(value);
  updateJumpPresetState();
  ui.jumpScrim.hidden = false;
  ui.jumpValue.focus();
  ui.jumpValue.select();
}

function closeJumpEditor(): void {
  ui.jumpScrim.hidden = true;
  if (ui.jumpScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
  scheduleControlsHide(900);
}

function saveJumpEditor(): void {
  const value = clamp(Math.round((Number(ui.jumpValue.value) || 5) * 10) / 10, 0.5, 120);
  if (jumpDirection === 'back') settings.update({ skipBack: value });
  else settings.update({ skipForward: value });
  closeJumpEditor();
  toast(`${jumpDirection === 'back' ? 'Backward' : 'Forward'} jump set to ${skipLabel(value)}.`, 'success', 2200);
}

/* ── Updates / about ────────────────────────────────────────── */

function plainReleaseNotes(notes: string): string {
  return notes
    .replace(/\r/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^[-*]\s+/gm, '• ')
    .trim();
}

function updateAboutInfo(): void {
  updateAboutStatus();
  if (updateInfo?.available) {
    ui.aboutUpdateVersion.textContent = `Jumpcut v${updateInfo.version} is available.`;
  } else if (updateInfo) {
    ui.aboutUpdateVersion.textContent = `You’re on v${appVersion} — that’s the latest.`;
  } else {
    ui.aboutUpdateVersion.textContent = `You’re on v${appVersion}`;
  }
}

async function checkForUpdates(manual: boolean): Promise<void> {
  if (typeof window.jumpcut === 'undefined' || updateDownloading) return;
  if (manual) {
    ui.aboutUpdateStatus.textContent = 'Checking GitHub…';
    ui.checkUpdates.disabled = true;
  }
  const result = await window.jumpcut.checkUpdate();
  if (manual) ui.checkUpdates.disabled = false;
  lastUpdateCheckAt = Date.now();
  lastUpdateCheckFailed = !result.ok;
  updateLastCheckedLabel();

  if (!result.ok) {
    if (manual) {
      ui.aboutUpdateStatus.textContent = 'Check failed';
      toast(result.error, 'error', 4500);
    }
    return;
  }

  updateInfo = result.release;
  updateAboutInfo();

  if (!updateInfo.available) {
    if (manual) toast('Jumpcut is up to date.', 'success', 2500);
    return;
  }

  if (manual) {
    showUpdatePrompt(updateInfo);
    return;
  }

  if (updateInfo.skipped) return;
  if (updateInfo.remindAfter > Date.now()) return;
  if (updatePromptShown || isAnyOverlayOpen()) return;
  showUpdatePrompt(updateInfo);
}

function showUpdatePrompt(release: UpdateRelease): void {
  updatePromptShown = true;
  updateDownloading = false;
  showControls();
  closeAllPanels();
  ui.updateKicker.textContent = 'Update available';
  ui.updateTitle.textContent = `Jumpcut ${release.version}`;
  ui.updateSub.textContent = `You’re on v${appVersion}. A newer version is ready to install.`;
  ui.updateNotes.textContent =
    plainReleaseNotes(release.notes) || 'Open the release page for the full notes.';
  ui.updateProgressWrap.hidden = true;
  ui.updateProgress.style.width = '0%';
  ui.updateProgressPercent.textContent = '0%';
  ui.updateProgressText.textContent = 'Downloading…';
  ui.updateError.hidden = true;
  ui.updateActions.hidden = false;
  ui.updateSkip.hidden = false;
  ui.updateDone.hidden = true;
  ui.updateClose.disabled = false;
  ui.updateScrim.hidden = false;
  updateAboutStatus();
  ui.updateNow.focus();
}

function closeUpdatePrompt(force = false): void {
  if (updateDownloading && !force) return;
  ui.updateScrim.hidden = true;
  ui.updateError.hidden = true;
  ui.updateDone.hidden = true;
  if (ui.updateScrim.contains(document.activeElement)) {
    (document.activeElement as HTMLElement | null)?.blur();
  }
  scheduleControlsHide(900);
}

async function remindAboutUpdate(): Promise<void> {
  if (!updateInfo) return;
  const result = await window.jumpcut.remindUpdate(updateInfo.version);
  if (!result.ok) {
    toast(result.error, 'error');
    return;
  }
  updateInfo.remindAfter = result.remindAfter;
  updateAboutStatus();
  closeUpdatePrompt(true);
  toast('We’ll remind you about this update tomorrow.', 'info', 2800);
}

async function skipThisUpdate(): Promise<void> {
  if (!updateInfo) return;
  const result = await window.jumpcut.skipUpdate(updateInfo.version);
  if (!result.ok) {
    toast(result.error, 'error');
    return;
  }
  updateInfo.skipped = true;
  updateAboutStatus();
  closeUpdatePrompt(true);
  toast(`v${updateInfo.version} skipped.`, 'info', 2800);
}

function handleUpdateProgress(progress: UpdateProgress): void {
  const percent = clamp(progress.percent, 0, 100);
  const percentText = `${Math.floor(percent)}%`;
  const downloaded = progress.total > 0
    ? `${formatBytes(progress.received)} of ${formatBytes(progress.total)}`
    : formatBytes(progress.received);

  if (!ui.updateProgressWrap.hidden) {
    ui.updateProgress.style.width = `${percent}%`;
    ui.updateProgressPercent.textContent = percentText;
    if (progress.phase === 'install') ui.updateProgressText.textContent = 'Waiting for Windows approval…';
    else if (progress.phase === 'ready') ui.updateProgressText.textContent = 'Download complete';
    else {
      ui.updateProgressText.textContent = `Downloading… ${downloaded}`;
      ui.updateError.hidden = true;
    }
  }

  if (!ui.aboutUpdateProgress.hidden) {
    ui.aboutUpdateProgressFill.style.width = `${percent}%`;
    ui.aboutUpdateProgressText.textContent =
      progress.phase === 'install'
        ? 'Starting installer…'
        : progress.phase === 'ready'
          ? 'Download complete'
          : `Downloading… ${percentText}`;
  }
}

async function installUpdateNow(): Promise<void> {
  if (!updateInfo || updateDownloading) return;
  updateDownloading = true;
  ui.updateError.hidden = true;
  ui.updateActions.hidden = true;
  ui.updateSkip.hidden = true;
  ui.updateDone.hidden = true;
  ui.updateClose.disabled = true;
  ui.updateProgressWrap.hidden = false;
  ui.updateProgress.style.width = '0%';
  ui.updateProgressPercent.textContent = '0%';
  ui.updateProgressText.textContent = 'Downloading…';
  showControls();

  const download = await window.jumpcut.downloadUpdate();
  if (!download.ok) {
    updateDownloading = false;
    ui.updateError.hidden = false;
    ui.updateError.textContent = download.error;
    ui.updateActions.hidden = false;
    ui.updateSkip.hidden = false;
    ui.updateClose.disabled = false;
    ui.updateDone.hidden = false;
    ui.updateProgressWrap.hidden = true;
    return;
  }

  ui.updateProgress.style.width = '100%';
  ui.updateProgressPercent.textContent = '100%';
  ui.updateProgressText.textContent = 'Waiting for Windows approval…';
  updateDownloading = false;
  const install = await window.jumpcut.installUpdate();
  if (!install.ok) {
    ui.updateError.hidden = false;
    ui.updateError.textContent = install.error;
    ui.updateActions.hidden = false;
    ui.updateSkip.hidden = false;
    ui.updateClose.disabled = false;
    ui.updateDone.hidden = false;
  }
}

async function reinstallApp(): Promise<void> {
  const confirmed = window.confirm(
    'Reinstall Jumpcut?\n\nThis downloads the latest installer (about 158 MB), closes Jumpcut, and runs setup again. Your settings, cache, and exported files are kept.',
  );
  if (!confirmed) return;

  ui.reinstall.disabled = true;
  ui.aboutUpdateProgress.hidden = false;
  ui.aboutUpdateProgressFill.style.width = '0%';
  ui.aboutUpdateProgressText.textContent = 'Preparing…';
  ui.aboutUpdateStatus.textContent = 'Reinstalling…';

  const result = await window.jumpcut.reinstall();
  if (!result.ok) {
    ui.reinstall.disabled = false;
    ui.aboutUpdateProgress.hidden = true;
    ui.aboutUpdateStatus.textContent = 'Reinstall failed';
    toast(result.error, 'error', 5000);
    return;
  }
  ui.aboutUpdateProgressText.textContent = 'Starting installer…';
}

/* ── Recents / home ─────────────────────────────────────────── */

async function refreshRecents(): Promise<void> {
  if (typeof window.jumpcut === 'undefined') return;
  const result = await window.jumpcut.recents();
  if (!result.ok) return;
  recentFiles = result.files;
  recentFolders = result.folders;
  renderRecents();
}

function setRecentsTab(tab: RecentsTab): void {
  recentsTab = tab;
  localStorage.setItem('jumpcut.recents-tab', tab);
  renderRecents();
}

function renderRecents(): void {
  ui.recentsList.replaceChildren();
  ui.recentsSection.hidden = recentFiles.length === 0 && recentFolders.length === 0;
  ui.countFiles.textContent = String(recentFiles.length);
  ui.countFolders.textContent = String(recentFolders.length);
  ui.tabFiles.setAttribute('aria-selected', String(recentsTab === 'files'));
  ui.tabFolders.setAttribute('aria-selected', String(recentsTab === 'folders'));
  ui.recentsList.setAttribute('aria-labelledby', recentsTab === 'files' ? 'tab-files' : 'tab-folders');
  ui.clearRecents.textContent = recentsTab === 'files' ? 'Clear files' : 'Clear folders';

  const filesMode = recentsTab === 'files';
  const items = filesMode ? recentFiles : recentFolders;
  ui.recentsEmpty.hidden = items.length > 0;
  ui.recentsEmpty.textContent = filesMode
    ? 'No individual files yet. Open a video to start your file history.'
    : 'No folders yet. Opening any video adds its folder here.';

  for (const item of items) {
    const card = document.createElement('div');
    card.className = filesMode ? 'recent-card recent-file' : 'recent-card recent-folder';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute(
      'aria-label',
      filesMode ? `Open ${item.name}` : `Open folder ${item.folderName}`,
    );
    card.title = filesMode ? item.path : item.dir;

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
    name.textContent = filesMode ? item.name : item.folderName;
    const meta = document.createElement('span');
    meta.className = 'recent-meta';
    const point = settings.get().resumePlayback ? resume.get(item.path) : null;
    if (filesMode) {
      const progress = point
        ? `Resume ${formatTime(point.time, false)}`
        : formatTime(item.duration, false);
      meta.textContent = `${progress} · ${item.folderName}`;
    } else {
      const folder = item as RecentFolder;
      const resumeLabel = point ? `Resume ${formatTime(point.time, false)}` : folder.name;
      meta.textContent = `${folder.count} ${folder.count === 1 ? 'file' : 'files'} · ${resumeLabel}`;
    }
    copy.append(name, meta);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'recent-remove';
    remove.setAttribute(
      'aria-label',
      filesMode
        ? `Remove ${item.name} from file history`
        : `Remove ${item.folderName} from folder history`,
    );
    remove.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg>';
    remove.addEventListener('click', async (event) => {
      event.stopPropagation();
      const result = filesMode
        ? await window.jumpcut.removeRecentFile(item.path)
        : await window.jumpcut.removeRecentFolder(item.dir);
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
  stopKeyframesWatch();
  keyframes = [];
  if (media) void window.jumpcut.cancelPrepare(media.id);
  saveProgress(true);
  showControls();
  closeSkipMenu();
  trimPanel.close();
  trimPanel.resetForMedia(null);
  playerReady = false;
  playback = null;
  player.clear();
  pendingAutoplay = false;
  pendingSeekTime = null;
  pendingPlayAfterLoad = false;
  autoAdvancing = false;
  audioSwitchSeq += 1;
  audioSwitching = false;
  resumeAppliedFor = '';
  closeTracksMenu();
  clearSubtitle();
  audioTracks = [];
  subtitleTracks = [];
  renderTracksMenu();
  ui.workspace.classList.remove('is-audio');
  ui.audioStage.hidden = true;
  ui.editButton.hidden = false;
  ui.editorLaunch.hidden = true;
  media = null;
  folderQueue = null;
  updateQueueUi();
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

function refreshKeyframes(id: string): void {
  stopKeyframesWatch();
  keyframesWatchId = id;
  let attempts = 0;

  const tick = async (): Promise<void> => {
    if (keyframesWatchId !== id) return;
    const result = await window.jumpcut.keyframes(id);
    if (keyframesWatchId !== id) return;
    if (!result.ok) return;
    keyframes = result.times;
    timeline.setKeyframes(keyframes);
    trimPanel.setKeyframes(keyframes);
    if (result.status === 'running' && attempts < 180) {
      attempts += 1;
      keyframesTimer = window.setTimeout(() => void tick(), 800);
    }
  };

  keyframesTimer = window.setTimeout(() => void tick(), 300);
}

function stopKeyframesWatch(): void {
  keyframesWatchId = '';
  if (keyframesTimer) {
    window.clearTimeout(keyframesTimer);
    keyframesTimer = 0;
  }
}

/* ── Keyboard ───────────────────────────────────────────────── */

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function isModalOpen(): boolean {
  return (
    !ui.settingsScrim.hidden ||
    !ui.shortcutsScrim.hidden ||
    !ui.jumpScrim.hidden ||
    !ui.aboutScrim.hidden ||
    !ui.updateScrim.hidden
  );
}

function onKeyDown(event: KeyboardEvent): void {
  const key = event.key;

  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'o') {
    event.preventDefault();
    void openDialog();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'e') {
    event.preventDefault();
    if (!isModalOpen()) void openEditorFromPlayer();
    return;
  }

  if (key === 'Escape') {
    if (!ui.updateScrim.hidden) {
      closeUpdatePrompt();
      event.preventDefault();
      return;
    }
    if (!ui.aboutScrim.hidden) {
      closeAbout();
      event.preventDefault();
      return;
    }
    if (!ui.jumpScrim.hidden) {
      closeJumpEditor();
      event.preventDefault();
      return;
    }
    if (!ui.skipMenu.hidden) {
      closeSkipMenu();
      event.preventDefault();
      return;
    }
    if (tracksMenuOpen) {
      closeTracksMenu();
      event.preventDefault();
      return;
    }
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

  // Seeking from the keyboard should not pull up the whole deck when it is
  // hidden. The stage pill shows the direction and amount instead.
  const seekKey =
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'j' ||
    key === 'J' ||
    key === 'l' ||
    key === 'L';
  if (!seekKey) bumpControls();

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
    case 't':
    case 'T':
      event.preventDefault();
      toggleTracksMenu();
      break;
    case 'PageUp':
      event.preventDefault();
      void openAdjacent(-1);
      break;
    case 'PageDown':
      event.preventDefault();
      void openAdjacent(1);
      break;
    case 'i':
    case 'I':
      event.preventDefault();
      if (openEditor()) setInAt(player.currentTime);
      break;
    case 'o':
    case 'O':
      event.preventDefault();
      if (openEditor()) setOutAt(player.currentTime);
      break;
    case 'r':
    case 'R':
      event.preventDefault();
      if (openEditor()) toggleLoop();
      break;
    case 'e':
    case 'E':
      event.preventDefault();
      toggleEditor();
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
  ui.aboutHome.addEventListener('click', () => openAbout());
  ui.creatorHome.addEventListener('click', () => openAbout());
  ui.aboutFromSettings.addEventListener('click', () => {
    closeSettings();
    openAbout();
  });

  ui.playButton.addEventListener('click', () => togglePlay());
  ui.bigPlay.addEventListener('click', () => togglePlay());
  ui.skipBack.addEventListener('click', () => jump(-settings.get().skipBack));
  ui.skipForward.addEventListener('click', () => jump(settings.get().skipForward));
  ui.skipBack.addEventListener('contextmenu', (event) => openSkipMenu('back', event));
  ui.skipForward.addEventListener('contextmenu', (event) => openSkipMenu('forward', event));
  ui.skipMenu.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-skip-action]');
    handleSkipMenuAction(button?.dataset.skipAction);
  });
  ui.jumpSave.addEventListener('click', () => saveJumpEditor());
  ui.jumpCancel.addEventListener('click', () => closeJumpEditor());
  ui.jumpClose.addEventListener('click', () => closeJumpEditor());
  ui.jumpScrim.addEventListener('pointerdown', (event) => {
    if (event.target === ui.jumpScrim) closeJumpEditor();
  });
  ui.jumpValue.addEventListener('input', () => updateJumpPresetState());
  ui.jumpValue.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      saveJumpEditor();
    }
  });
  ui.jumpPresets.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-value]');
    if (!button) return;
    ui.jumpValue.value = button.dataset.value ?? ui.jumpValue.value;
    updateJumpPresetState();
  });
  for (const step of ui.jumpScrim.querySelectorAll<HTMLButtonElement>('button[data-jump-step]')) {
    step.addEventListener('click', () => {
      const value = Number(ui.jumpValue.value) || 5;
      ui.jumpValue.value = String(
        clamp(Math.round((value + Number(step.dataset.jumpStep)) * 10) / 10, 0.5, 120),
      );
      updateJumpPresetState();
    });
  }
  ui.autoHideButton.addEventListener('click', () => toggleAutoHide());
  ui.loopButton.addEventListener('click', () => toggleLoop());
  ui.clearTrim.addEventListener('click', () => clearRange());
  ui.editButton.addEventListener('click', () => toggleEditor());
  ui.prevFile.addEventListener('click', () => void openAdjacent(-1));
  ui.nextFile.addEventListener('click', () => void openAdjacent(1));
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
  ui.settingAutoHide.addEventListener('change', () => {
    settings.update({ autoHideControls: ui.settingAutoHide.checked });
    if (!ui.settingAutoHide.checked) showControls();
    else if (media) scheduleControlsHide(1200);
  });
  ui.settingAutoUpdates.addEventListener('change', () => {
    settings.update({ autoCheckUpdates: ui.settingAutoUpdates.checked });
    if (ui.settingAutoUpdates.checked) {
      autoCheckStarted = true;
      void checkForUpdates(false);
    }
  });
  ui.settingResume.addEventListener('change', () => {
    settings.update({ resumePlayback: ui.settingResume.checked });
    if (!ui.settingResume.checked && media) resume.clear(media.path);
  });
  ui.settingAutoPlayNext.addEventListener('change', () => {
    settings.update({ autoPlayNext: ui.settingAutoPlayNext.checked });
  });
  ui.settingVideoFit.addEventListener('change', () => {
    const videoFit = ui.settingVideoFit.value === 'actual' ? 'actual' : 'fit';
    settings.update({ videoFit });
    showStagePill(videoFit === 'fit' ? 'Video: fit to window' : 'Video: actual size');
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

  ui.aboutClose.addEventListener('click', () => closeAbout());
  ui.aboutDone.addEventListener('click', () => closeAbout());
  ui.aboutScrim.addEventListener('pointerdown', (event) => {
    if (event.target === ui.aboutScrim) closeAbout();
  });
  ui.checkUpdates.addEventListener('click', () => void checkForUpdates(true));
  ui.reinstall.addEventListener('click', () => void reinstallApp());
  ui.portfolio.addEventListener('click', () => void openExternalUrl(PORTFOLIO_URL));
  ui.github.addEventListener('click', () => void openExternalUrl(GITHUB_URL));
  ui.license.addEventListener('click', () => void openExternalUrl(`${GITHUB_URL}/blob/main/LICENSE`));
  ui.fullChangelog.addEventListener('click', () => void openExternalUrl(`${GITHUB_URL}/blob/main/CHANGELOG.md`));

  ui.updateClose.addEventListener('click', () => closeUpdatePrompt());
  ui.updateDone.addEventListener('click', () => closeUpdatePrompt(true));
  ui.updateScrim.addEventListener('pointerdown', (event) => {
    if (event.target === ui.updateScrim) closeUpdatePrompt();
  });
  ui.editorLaunch.addEventListener('click', () => void openEditorFromPlayer());
  ui.btnTracks.addEventListener('click', toggleTracksMenu);
  ui.subtitleSizeGroup.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-subtitle-size]');
    if (!button?.dataset.subtitleSize) return;
    settings.update({ subtitleSize: button.dataset.subtitleSize as Settings['subtitleSize'] });
    updateSubtitleStyleControls();
  });
  ui.subtitleBackground.addEventListener('click', () => {
    settings.update({
      subtitleBackground: settings.get().subtitleBackground === 'none' ? 'dim' : 'none',
    });
    updateSubtitleStyleControls();
  });
  ui.subtitleDelayMinus.addEventListener('click', () => adjustSubtitleOffset(-0.5));
  ui.subtitleDelayPlus.addEventListener('click', () => adjustSubtitleOffset(0.5));
  ui.subtitleDelayValue.addEventListener('click', () => {
    settings.update({ subtitleOffset: 0 });
    updateSubtitleStyleControls();
    showStagePill('Subtitle delay 0.0s');
  });
  window.addEventListener('resize', closeTracksMenu);
  document.addEventListener('pointerdown', (event) => {
    if (!tracksMenuOpen) return;
    const target = event.target as Node | null;
    if (!target) return;
    if (ui.tracksMenu.contains(target) || ui.btnTracks.contains(target)) return;
    closeTracksMenu();
  });
  ui.updateNow.addEventListener('click', () => void installUpdateNow());
  ui.updateRemind.addEventListener('click', () => void remindAboutUpdate());
  ui.updateSkip.addEventListener('click', () => void skipThisUpdate());

  document.addEventListener('pointermove', handleAutoHidePointer, { passive: true });
  window.addEventListener('pointerleave', () => {
    pointerX = -1;
    pointerY = -1;
    scheduleControlsHide(500);
  });
  ui.deckReveal.addEventListener('pointerenter', () => {
    if (!controlsHidden) return;
    showControls();
  });
  ui.workspace.addEventListener('pointerleave', () => {
    if (!settings.get().autoHideControls || !media) return;
    hideControlsNow(true);
  });
  ui.deck.addEventListener('focusin', () => showControls());
  window.addEventListener('resize', () => {
    closeSpeedMenu();
    closeSkipMenu();
    scheduleControlsHide(700);
  });

  for (const presets of document.querySelectorAll<HTMLElement>('.presets[data-setting]')) {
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

  ui.tabFiles.addEventListener('click', () => setRecentsTab('files'));
  ui.tabFolders.addEventListener('click', () => setRecentsTab('folders'));
  ui.clearRecents.addEventListener('click', async () => {
    const label = recentsTab === 'files' ? 'file history' : 'folder history';
    if (!window.confirm(`Clear the recent ${label}?`)) return;
    const result = await window.jumpcut.clearRecents(recentsTab);
    if (!result.ok) toast(result.error, 'error');
    await refreshRecents();
  });

  document.addEventListener('keydown', onKeyDown);
  window.addEventListener('beforeunload', () => saveProgress(true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveProgress(true);
  });
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('is-fullscreen', Boolean(document.fullscreenElement));
    showControls();
    scheduleControlsHide(1400);
  });
  document.addEventListener('pointerdown', (event) => {
    const target = event.target as Node;
    if (speedMenu && !speedMenu.hidden && !speedMenu.contains(target) && !ui.speedButton.contains(target)) {
      closeSpeedMenu();
    }
    if (!ui.skipMenu.hidden && !ui.skipMenu.contains(target)) closeSkipMenu();
  });

  bindDropZone();
}
