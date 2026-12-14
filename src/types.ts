export type PlanMode = 'direct' | 'remux' | 'remux-audio' | 'transcode';
export type VideoFit = 'fit' | 'actual';
export type SubtitleSize = 'small' | 'medium' | 'large';
export type SubtitleBackground = 'dim' | 'none';

export interface PlanInfo {
  mode: PlanMode;
  target: string;
  needsConsent: boolean;
  copyable: boolean;
  copyExt: string;
  copyAudio: 'copy' | 'convert' | 'none';
  targetMime: string;
}

export interface AudioTrack {
  ordinal: number;
  index: number;
  codec: string;
  channels: number;
  language: string;
  title: string;
  default: boolean;
}

export interface SubtitleTrack {
  id: string;
  label: string;
  language: string;
  kind: 'sidecar' | 'embedded';
  codec?: string;
}

export interface MediaInfo {
  id: string;
  kind: 'video' | 'audio';
  hasVideo: boolean;
  title: string;
  artist: string;
  album: string;
  path: string;
  name: string;
  dir: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  rotation: number;
  fps: number;
  bitrate: number;
  container: string;
  videoCodec: string;
  videoProfile: string;
  pixFmt: string;
  isHdr: boolean;
  audioCodec: string | null;
  audioChannels: number;
  audioSampleRate: number;
  hasAudio: boolean;
  audioTracks: AudioTrack[];
  audioOrdinal: number;
  subtitleTracks: Array<{
    ordinal: number;
    index: number;
    codec: string;
    language: string;
    title: string;
    default: boolean;
  }>;
  plan: PlanInfo;
}

export interface Playback {
  url: string;
  mime: string;
  kind: 'direct' | 'prepared';
}

export interface EditorSegment {
  start: number;
  end: number;
}

export interface EditorOpenPayload {
  path: string;
  time?: number;
  inPoint?: number | null;
  outPoint?: number | null;
}

export interface EditorStatus {
  enabled: boolean;
  version: string;
}

export interface EditorSource extends OpenData {
  visuals: Visuals;
  keyframes: Keyframes;
}

export interface EditorExportJob {
  id: string;
  status: 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  speed: string;
  error: string | null;
  outPath: string | null;
  size: number;
  duration: number;
}

export interface PrepareState {
  status: 'idle' | 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  speed: string;
  error: string | null;
  mediaUrl: string | null;
  mode: string;
  target: string;
  needsConsent: boolean;
}

export interface QueueFile {
  path: string;
  name: string;
}

export interface FolderQueue {
  dir: string;
  files: QueueFile[];
  index: number;
}

export interface OpenData {
  media: MediaInfo;
  playback: Playback | null;
  prepare: PrepareState | null;
  queue?: FolderQueue | null;
}

export interface Visuals {
  status: 'running' | 'done' | 'error';
  thumbs: string[];
  wave: string | null;
}

export interface Keyframes {
  status: 'running' | 'done' | 'error';
  times: number[];
}

export interface TrimJob {
  id: string;
  status: 'running' | 'done' | 'error' | 'cancelled';
  progress: number;
  speed: string;
  error: string | null;
  outPath: string | null;
  size: number;
  duration: number;
  mode: 'copy' | 'precise';
  startedAt: number;
  finishedAt: number | null;
}

export interface RecentFile {
  path: string;
  name: string;
  dir: string;
  folderName: string;
  id: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  lastOpened: number;
  thumbUrl: string | null;
}

export interface RecentFolder {
  dir: string;
  folderName: string;
  count: number;
  path: string;
  name: string;
  id: string;
  duration: number;
  width: number;
  height: number;
  size: number;
  lastOpened: number;
  thumbUrl: string | null;
}

export interface ReadyInfo {
  version: string;
  pendingPath: string | null;
  platform: string;
}

export interface ApiError {
  ok: false;
  error: string;
  detail?: string;
}

export type ApiResult<T> = ({ ok: true } & T) | ApiError;

export interface UpdateRelease {
  version: string;
  currentVersion: string;
  available: boolean;
  name: string;
  notes: string;
  publishedAt: string;
  pageUrl: string;
  assetUrl: string | null;
  assetName: string;
  assetSize: number;
  assetDigest: string;
  skipped: boolean;
  remindAfter: number;
}

export interface UpdateProgress {
  phase: 'download' | 'ready' | 'install';
  percent: number;
  received: number;
  total: number;
}

export interface JumpcutApi {
  platform: string;
  startupMark(label: string): void;
  ready(): Promise<ApiResult<ReadyInfo>>;
  openDialog(): Promise<ApiResult<{ path: string | null }>>;
  saveDialog(defaultPath: string, ext: string): Promise<ApiResult<{ path: string | null }>>;
  openPath(filePath: string): Promise<ApiResult<OpenData>>;
  editorStatus(): Promise<ApiResult<EditorStatus>>;
  installEditor(): Promise<ApiResult<EditorStatus>>;
  openEditor(payload: EditorOpenPayload): Promise<ApiResult<Record<string, never>>>;
  editorCurrent(): Promise<ApiResult<{ payload: EditorOpenPayload | null }>>;
  editorOpenSource(filePath: string): Promise<ApiResult<EditorSource>>;
  editorExport(request: {
    mediaId: string;
    segments: EditorSegment[];
    speed: number;
    outputPath: string;
  }): Promise<ApiResult<{ job: EditorExportJob }>>;
  editorExportStatus(jobId: string): Promise<ApiResult<{ job: EditorExportJob }>>;
  editorCancelExport(jobId: string): Promise<ApiResult<{ cancelled: boolean }>>;
  onEditorOpen(callback: (payload: EditorOpenPayload) => void): () => void;
  getPathForFile(file: File): string;
  prepareStatus(id: string): Promise<ApiResult<{ prepare: PrepareState | null; playback: Playback | null; media: MediaInfo }>>;
  prepare(id: string, options?: { forceTranscode?: boolean }): Promise<ApiResult<{ prepare: PrepareState | null; playback: Playback | null }>>;
  cancelPrepare(id: string): Promise<ApiResult<{ cancelled: boolean }>>;
  selectAudio(
    id: string,
    ordinal: number,
  ): Promise<ApiResult<{ media: MediaInfo; playback: Playback | null; prepare: PrepareState | null }>>;
  subtitleTracks(
    id: string,
  ): Promise<ApiResult<{ tracks: SubtitleTrack[]; auto: SubtitleTrack | null }>>;
  loadSubtitle(
    id: string,
    trackId: string,
  ): Promise<ApiResult<{ text: string; label: string; format: 'srt' | 'vtt' }>>;
  visuals(id: string): Promise<ApiResult<Visuals>>;
  keyframes(id: string): Promise<ApiResult<Keyframes>>;
  recents(): Promise<ApiResult<{ files: RecentFile[]; folders: RecentFolder[] }>>;
  removeRecentFile(filePath: string): Promise<ApiResult<Record<string, never>>>;
  removeRecentFolder(dir: string): Promise<ApiResult<Record<string, never>>>;
  clearRecents(kind: 'files' | 'folders'): Promise<ApiResult<Record<string, never>>>;
  onRecentsChanged(callback: () => void): () => void;
  suggestOutput(request: {
    mediaId: string;
    inPoint: number;
    outPoint: number;
    mode: 'copy' | 'precise';
    directory?: string;
  }): Promise<ApiResult<{ path: string; ext: string }>>;
  startTrim(request: {
    mediaId: string;
    inPoint: number;
    outPoint: number;
    mode: 'copy' | 'precise';
    outputPath: string;
  }): Promise<ApiResult<{ job: TrimJob }>>;
  trimStatus(jobId: string): Promise<ApiResult<{ job: TrimJob }>>;
  cancelTrim(jobId: string): Promise<ApiResult<{ cancelled: boolean }>>;
  reveal(filePath: string): Promise<ApiResult<Record<string, never>>>;
  openExternal(url: string): Promise<ApiResult<Record<string, never>>>;
  checkUpdate(): Promise<ApiResult<{ release: UpdateRelease }>>;
  skipUpdate(version: string): Promise<ApiResult<{ skippedVersion: string }>>;
  remindUpdate(version: string): Promise<ApiResult<{ remindAfter: number }>>;
  downloadUpdate(): Promise<ApiResult<{ version: string; size: number }>>;
  installUpdate(): Promise<ApiResult<{ version: string }>>;
  reinstall(): Promise<ApiResult<{ version: string }>>;
  onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void;
  onExternalOpen(callback: (filePath: string) => void): () => void;
}

export interface Settings {
  skipBack: number;
  skipForward: number;
  volume: number;
  muted: boolean;
  loopSelection: boolean;
  rememberSpeed: boolean;
  speed: number;
  autoHideControls: boolean;
  autoCheckUpdates: boolean;
  resumePlayback: boolean;
  autoPlayNext: boolean;
  videoFit: VideoFit;
  subtitleSize: SubtitleSize;
  subtitleBackground: SubtitleBackground;
  subtitleOffset: number;
  lastExportDir: string;
}

export interface JumpcutDebug {
  openPath(filePath: string): Promise<void>;
  selectAudio(ordinal: number): void;
  getState(): Record<string, unknown>;
  setRange(inPoint: number, outPoint: number): void;
  setIn(): void;
  setOut(): void;
}

export interface EditorDebug {
  getState(): {
    source: string | null;
    mediaId: string | null;
    duration: number;
    playhead: number;
    segments: Array<{ start: number; end: number }>;
    selection: { in: number; out: number } | null;
    speed: number;
    exporting: boolean;
    outPath: string | null;
  };
  load(filePath: string, payload?: EditorOpenPayload): Promise<void>;
  cut(from: number, to: number): void;
  split(): void;
  setSelection(from: number, to: number): void;
}

declare global {
  interface Window {
    jumpcut: JumpcutApi;
    __jumpcut?: JumpcutDebug;
    __editor?: EditorDebug;
  }
}
