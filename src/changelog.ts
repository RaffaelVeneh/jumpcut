export interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  items: string[];
}

export const RELEASES: ReleaseEntry[] = [
  {
    version: '0.5.3',
    date: '2026-12-14',
    title: 'Faster cold start',
    items: [
      'Recent folders are no longer scanned before the window opens. Cached cards render immediately and are checked asynchronously in the background.',
      'Opening a video now scans its folder in parallel with probing the file instead of blocking first.',
      'The installer ships only the en-US Chromium locale, cutting about 47 MB from the installed app.',
      'Startup timing marks are written to jumpcut.log so cold-start delays can be diagnosed.',
    ],
  },
  {
    version: '0.5.2',
    date: '2026-12-11',
    title: 'Fix the Editor export memory spike',
    items: [
      'Root cause: the old Editor graph built one trim branch per section into FFmpeg concat, which can queue later sections in memory while the first is encoded.',
      'The export now selects kept intervals in one streaming pass and rebuilds timestamps, so memory stays bounded.',
      'Measured peak on a 14-minute 1920×1200 multi-section export: about 0.52 GB, stable through 100%.',
    ],
  },
  {
    version: '0.5.1',
    date: '2026-12-11',
    title: 'Keep the desktop responsive during long editor exports',
    items: [
      'Editor exports now run below normal priority with a maximum of four encoder threads and two filter threads.',
      'The player and editor preview are paused during export, and duplicate exports are blocked.',
      'Export start/finish/error details are written to jumpcut.log for diagnosis.',
      'This is a resource-starvation fix, not a change to edit quality or output format.',
    ],
  },
  {
    version: '0.5.0',
    date: '2026-12-11',
    title: 'Dedicated Editor workspace',
    items: [
      'The Editor is a separate window with its own timeline and a clean, larger workspace.',
      'Cut a selection, split at the playhead, remove kept sections, change speed, and export H.264/AAC MP4.',
      'The player button installs the already-bundled editor with one click — no second runtime, download, or UAC.',
      'Video-only and single-source in this release: merge, project save, effects, and audio editing come later.',
    ],
  },
  {
    version: '0.4.3',
    date: '2026-12-11',
    title: 'Audio playback',
    items: [
      'Audio files now open in Jumpcut with a dedicated stage, waveform, and metadata.',
      'MP3, M4A/AAC, FLAC, WAV, OGG and Opus play directly; other formats make a cached AAC/M4A copy.',
      'Audio joins folder queues, previous/next, resume, auto-play, speed, volume, and recents.',
      'The Editor is hidden for audio. Audio trimming/export is a separate future step.',
    ],
  },
  {
    version: '0.4.2',
    date: '2026-12-11',
    title: 'Subtitle size, background, and delay',
    items: [
      'The Tracks menu now has subtitle style controls: Small/Medium/Large, Dim/None background, and a ±0.5s delay.',
      'Delay shifts cue timing locally and can be reset to 0.0s; captions stay in sync after seeking and audio switches.',
      'All three settings are saved and apply automatically to sidecar and embedded subtitles.',
    ],
  },
  {
    version: '0.4.1',
    date: '2026-12-10',
    title: 'File and folder history tabs',
    items: [
      'Recents on Home now has two tabs: Files and Folders.',
      'Files keeps per-file history with resume positions; Folders keeps the folder cards and queues.',
      'Each tab can be cleared or have individual cards removed independently.',
      'Existing folder recents migrate into both tabs without losing the folder card.',
    ],
  },
  {
    version: '0.4.0',
    date: '2026-12-10',
    title: 'Audio tracks and subtitles',
    items: [
      'Choose any audio track. The first track plays directly; other tracks are prepared with a fast stream copy and keep your position.',
      'Subtitles are available from matching sidecar .srt/.vtt files and embedded text tracks.',
      'Matching sidecar subtitles load automatically. Use Tracks (T) to switch audio or subtitles, or turn subtitles off.',
      'Subtitles survive audio switches. Image-based subtitles and subtitle export are still out of scope.',
    ],
  },
  {
    version: '0.3.2',
    date: '2026-12-10',
    title: 'Fix the in-app updater launching the installer',
    items: [
      'The updater now launches the per-machine installer through an elevated Windows prompt instead of failing with EACCES.',
      'The app stays open if the Windows approval prompt is canceled, so the error can be shown and retried.',
      'Existing 0.3.0/0.3.1 builds need this installer manually once; in-app update works from 0.3.2 onward.',
    ],
  },
  {
    version: '0.3.1',
    date: '2026-12-09',
    title: 'Resume playback and auto-play the next episode',
    items: [
      'Jumpcut remembers your playback position per file and resumes when you reopen it.',
      'Recent folder cards show “Resume 12:34” when a saved position exists.',
      'When a folder has another video, auto-play can advance to it when the current one ends.',
      'Both behaviors can be turned off in Settings → Playback.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-09',
    title: 'Player first: separate editor mode and folder queues',
    items: [
      'Player and Editor are now separate modes. The player has a clean transport; the editor is opened with Edit.',
      'Play is centered, with prev/next video, the two seek jumps, and the player controls around it.',
      'Set In, Set Out, and Loop moved into the editor drawer. The player timeline is seek-only.',
      'Opening a video builds a natural-sorted folder queue with previous/next buttons, PageUp/PageDown shortcuts, and a position indicator.',
      'Recents are grouped by folder now: resume the last watched file in a folder with its queue ready.',
      'Added the editor roadmap: cut/split, merge, and speed are planned, but not in this release.',
    ],
  },
  {
    version: '0.2.1',
    date: '2026-12-08',
    title: 'Full-bleed video and display scaling',
    items: [
      'The video pane is now flush with the player edges — no rounded corners, drop shadow, or stage padding.',
      'New Settings → Video display → Size on screen: Fit to window is the default and scales smaller videos up to use all available space.',
      'Actual size keeps the source pixel size and only shrinks when the window is smaller.',
      'Fit and Actual apply live, including fullscreen, and are remembered between sessions.',
      'Auto-hide is now immediate: the deck disappears as soon as the pointer leaves it during playback.',
      'Arrow-key seeking no longer opens the hidden deck; a short « 5s / 5s » pill shows the jump direction and amount instead.',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-08',
    title: 'Copy more files, keep every audio track, cancel cleanly',
    items: [
      'Fast copy no longer depends on the audio codec: H.264/H.265/VP8/VP9/AV1 video is copied untouched while incompatible audio is converted.',
      'Exports keep every audio track, with language and title metadata, in both fast copy and precise mode.',
      '5.1 and 7.1 tracks use higher AAC/Opus bitrates and are not downmixed.',
      'Keyframe and thumbnail scans are canceled when switching videos or quitting, and keyframe output is streamed instead of buffered.',
      'Exports commit atomically and never replace a file that appeared during encoding.',
      'The ffmpeg hard-kill fallback now works after SIGTERM.',
      'Added unit tests for export planning, audio tracks, container policy, and no-overwrite commits; CI now runs them.',
    ],
  },
  {
    version: '0.1.2',
    date: '2026-12-08',
    title: 'Creator mark, keyframe-aware cuts, and auto-hide polish',
    items: [
      'Raffael Vincent’s RV mark now appears in About and the home footer.',
      'Auto-hide only engages while playing. Pausing brings the control deck back, and a new video no longer hides controls before you interact.',
      'Keyframe markers on the timeline show where fast copy can actually start.',
      'Fast copy warns when it will begin before your in point and offers a one-click “Snap in” to that keyframe.',
      'Jumpcut remembers the last export folder for the next clip.',
      'About now shows when updates were last checked.',
      'Added a code-signing guide for future signed releases.',
    ],
  },
  {
    version: '0.1.1',
    date: '2026-12-08',
    title: 'Auto-hide, quick jump editing, and updates',
    items: [
      'Auto-hide controls: the player deck now hides when your pointer leaves it. On by default; toggle it from the deck or Settings.',
      'New branding: the original Jumpcut app icon is now used for the brand mark and the big play button.',
      'Right-click the back or forward button for a quick menu: change that jump distance, or open Settings.',
      'New About window with What’s New, creator links, and app notes.',
      'Built-in update checker: checks GitHub, then lets you update now, remind you later, or skip a version.',
      'Repair / reinstall action downloads the latest installer and reinstalls the app without touching settings.',
      'Installer keeps desktop and Start menu shortcuts and upgrades the existing installation in place.',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-07',
    title: 'First public build',
    items: [
      'Fast player with direct MP4 playback and cached MKV remuxing.',
      'Fast copy and frame-accurate precise trims.',
      'Configurable arrow-key jumps, looping, speed, fullscreen, and frame stepping.',
      'One-time H.264 conversion for unsupported codecs.',
      'Self-contained Windows installer with bundled FFmpeg and FFprobe.',
    ],
  },
];

export const LATEST_RELEASE = RELEASES[0];
