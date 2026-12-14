# Changelog

## 0.5.3 — 2026-12-14

**Faster cold start**

- **No recent-folder scan before the window.** Jumpcut used to read every recent folder from disk synchronously during startup. Folders on a spun-down HDD could hold the window for 10+ seconds. Cached records now render immediately; a background async refresh updates counts after the UI is open.
- **File open runs in parallel.** The current folder scan and FFprobe now start together.
- **Smaller install.** Only the en-US Chromium locale is shipped (about 47 MB less installed).
- **Startup diagnostics.** `jumpcut.log` now records when the process is ready, the server starts, the window is created/shown, and the renderer reaches home/video-ready.

## 0.5.2 — 2026-12-11

**Fix the Editor export memory spike**

- **Root cause:** the Editor built one `trim` branch per kept section and fed them into FFmpeg's `concat` filter. For long sources, later sections can queue frames in memory while the first section is encoded, causing the RAM spike and desktop freeze.
- The export now uses a single `select`/`aselect` pass over the source and rebuilds timestamps. No per-section frame queues.
- Measured peak on a 14-minute 1920×1200 multi-section export: **about 0.52 GB**, stable through 100%.
- The 0.5.1 priority/thread caps, preview pause, duplicate-export guard, and export logging remain.

## 0.5.1 — 2026-12-11

**Keep the desktop responsive during long editor exports**

- Editor exports now run at **below-normal process priority**, with a maximum of **4 encoder threads** and **2 filter threads**.
- The editor preview is paused during export, and the player pauses when the Editor opens, so two decoders are not competing with the encoder.
- Duplicate editor exports are blocked.
- Export start/finish/error details are logged to `jumpcut.log`.
- Output format and edit quality are unchanged; long exports take longer but should leave Windows responsive.

## 0.5.0 — 2026-12-11

**Dedicated Editor workspace**

- **Separate Editor window** — a larger timeline, preview, kept-section list, and export panel. Same runtime, shared cache, own window.
- **Cut / split / remove** — set an in/out selection and cut it, split at the playhead, remove kept sections, or reset.
- **Speed** — 0.5× to 2× for preview and export.
- **Export** — re-encoded H.264 + AAC MP4 with atomic no-overwrite output.
- **One-click install** — the Editor ships in the same bundle. The player button says **Install editor** until enabled, then **Open editor**. No download, second Electron runtime, or UAC.
- **Player quick Edit remains** — the drawer is still the fast one-range trim. `Ctrl+E` opens the Editor; `E` opens quick Edit.
- **0.5.0 scope** — one source clip, no merge, no project save, first audio track only.

## 0.4.3 — 2026-12-11

**Audio playback**

- **Audio files open in Jumpcut** — MP3, M4A/AAC, FLAC, WAV, OGG and Opus play directly. Other formats convert to a cached AAC/M4A copy.
- **Dedicated audio stage** — title/artist/album metadata when present, format details, and an animated level indicator.
- **Same player behavior** — waveform timeline, resume, folder queue, previous/next, auto-play, speed, volume, fullscreen, and recents.
- **Editor stays hidden** — video trimming is unchanged; audio trim/export is a separate future step.
- **File picker/queue** now includes audio extensions.

## 0.4.2 — 2026-12-11

**Subtitle size, background, and delay**

- **Subtitle style controls** in the Tracks menu: **S / M / L**, **Dim / None** background, and a **±0.5s delay**.
- **Delay** shifts cue timings locally. Click the value to reset to `0.0s`.
- **Saved** — size, background, and delay persist and apply to sidecar and embedded subtitles.
- **No re-encode** — changing delay rebuilds the local WebVTT track and keeps the current playback position.

## 0.4.1 — 2026-12-10

**File and folder history tabs**

- **Two recents tabs** — Home now switches between **Files** and **Folders**.
- **Files** keeps per-file history, with resume positions, folder names, and thumbnails.
- **Folders** keeps the existing folder cards with the last-watched file and video count.
- **Independent controls** — remove a single file or folder card, or clear only the active tab.
- **Migration** — existing folder recents become a folder card plus a file entry; older file-only recents keep their full history.
- The selected tab is remembered.

## 0.4.0 — 2026-12-10

**Audio tracks and subtitles**

- **Audio track picker** — choose any audio track from the Tracks menu. The first track stays direct; other tracks are prepared with a fast stream copy, so switching preserves the playback position.
- **Subtitles** — matching sidecar `.srt`/`.vtt` files are found automatically. Embedded text subtitle tracks appear in the same menu.
- **Tracks menu** — `T` opens audio and subtitle choices. Sidecar subtitles auto-load; turn them off from the menu.
- **Subtitle rendering** — native WebVTT captions with a readable dark backing. SRT is converted to WebVTT locally.
- **Audio + subtitle switching** — subtitles survive an audio switch, and audio changes preserve paused/playing state and position.
- **Not included yet** — image-based subtitles (PGS/VobSub), subtitle size/offset controls, and subtitle export. These are 0.4.x/editor work.

## 0.3.2 — 2026-12-10

**Fix the in-app updater launching the installer**

- **Root cause:** the per-machine NSIS installer requires elevation. `spawn()` cannot cross the UAC boundary on Windows, so it failed with `EACCES` after the download reached 100%.
- The updater now starts the installer through PowerShell's `Start-Process -Verb RunAs`, which shows the normal Windows approval prompt.
- The app stays open if approval is canceled, shows the error, and keeps the downloaded installer for a retry.
- **Manual once:** 0.3.0 and 0.3.1 have the broken launcher. Install 0.3.2 manually once; in-app updates work from 0.3.2 onward.

## 0.3.1 — 2026-12-09

**Resume playback and auto-play the next episode**

- **Resume where you left off** — Jumpcut remembers the playback position per file and resumes when you reopen it. Positions stay local.
- **Recents show the resume point** — folder cards display `Resume 12:34` when a saved position exists.
- **Auto-play next** — when the folder queue has another video, the next one starts automatically at the end of the current one. Off switch in Settings.
- **Settings toggles** — Resume and Auto-play next live under Settings → Playback.

## 0.3.0 — 2026-12-09

**Player first: separate editor mode and folder queues**

- **Player and Editor are separate modes** — the player transport is clean; Edit opens the editor drawer.
- **Play is centered** — previous/next video, the two seek jumps, and Play sit in the middle; volume, speed, auto-hide, fullscreen, and Edit are on the right.
- **Editor-only controls** — Set In, Set Out, Loop, selection handles, keyframes, and selection chips moved out of the player. The player timeline is seek-only.
- **Folder queue** — opening a video natural-sorts the other videos in its folder. Previous/next buttons, `PageUp`/`PageDown`, and a `3 / 12` indicator let you move through a series without reopening folders.
- **Per-folder recents** — home now shows folder cards that resume the last watched file and load the folder queue.
- **Editor roadmap** — recorded the plan for a future lightweight cut/merge/speed editor; 0.3.0 only separates the modes.

## 0.2.1 — 2026-12-08

**Full-bleed video and display scaling**

- **Video fills the player edge-to-edge** — removed the stage padding, rounded corners, and drop shadow. The video is now flush with the player bounds.
- **New Settings → Video display → Size on screen**
  - **Fit to window** (default) scales the video up or down to use all available space.
  - **Actual size** keeps the source pixel size and only shrinks when the window is smaller.
- The choice applies live, follows into fullscreen, and is remembered between sessions.
- **Immediate auto-hide** — during playback, the deck now disappears the moment the pointer leaves it, with no 950 ms delay. The bottom reveal strip still brings it back.
- **Seek feedback without the deck** — pressing `←`/`→` or `J`/`L` while the deck is hidden no longer opens it. A short `« 5s` / `5s »` pill shows the jump direction and amount.

## 0.2.0 — 2026-12-08

**Copy more files, keep every audio track, cancel cleanly**

- **Fast copy no longer depends on the audio codec** — H.264/H.265/VP8/VP9/AV1 files with AC-3, E-AC-3, DTS, FLAC, or Opus audio used to force a full video re-encode. Fast copy now copies the video and converts only the audio the output container cannot hold.
- **Every audio track is exported** — previously only the first audio track was included. Fast copy and precise mode now keep all tracks, in order, with language and title metadata.
- **Better multichannel audio** — converted 5.1/7.1 tracks use higher AAC/Opus bitrates and are not downmixed.
- **Container policy** — H.264/H.265 exports use MP4; VP8/VP9/AV1 exports use WebM.
- **Keyframes are streamed** — keyframe packet scans no longer buffer up to 64 MB, and background thumbnail/keyframe work is aborted when switching videos or quitting.
- **No-overwrite commit** — exports use an atomic no-clobber commit, so a file created during encoding is never deleted or replaced.
- **Hard-kill fix** — ffmpeg termination now checks exit state rather than `child.killed`, so the SIGKILL fallback remains reachable.
- **CI tests** — `npm run test:unit` covers planning, real multi-track exports, container policy, and the no-overwrite commit, and runs in CI.

## 0.1.2 — 2026-12-08

**Creator mark, keyframe-aware cuts, and auto-hide polish**

- **Creator mark** — Raffael Vincent's RV logo now appears in About and the home footer.
- **Auto-hide polish** — auto-hide only engages while playing. Pausing brings the control deck back, and opening a new video no longer hides controls before you interact.
- **Keyframe markers** — cyan ticks on the timeline show where fast copy can actually begin.
- **Fast-copy warning** — if the cut will start earlier than your in point, the trim drawer shows where and offers a one-click **Snap in** to that keyframe.
- **Last export folder** — Jumpcut remembers the folder used for the previous export.
- **Update check timestamp** — About shows when updates were last checked.
- **Code-signing guide** — documented the certificate, SignPath, and antivirus-reporting process for future releases.

## 0.1.1 — 2026-12-08

**Auto-hide, quick jump editing, and updates**

- **Auto-hide controls** — the player deck now hides when the pointer leaves it. It is on by default. Move the pointer to the bottom edge to reveal it, or toggle it from the new deck button or Settings → Playback.
- **New branding** — the original Jumpcut app icon is used for the title-bar mark and the big play button.
- **Right-click quick jump** — right-click the ← or → skip button to open a small menu. Choose *Change forward/backward jump…* to edit just that value, or open Settings.
- **About window** — version, What's New, local-first app notes, creator portfolio, GitHub, and license links.
- **Update checker** — checks GitHub Releases for a newer version and offers **Update now**, **Remind me later**, or **Skip this version**. Automatic checks can be disabled in Settings.
- **Repair / reinstall** — downloads the latest installer and reinstalls Jumpcut in place. Settings and exported files are untouched.
- **Installer** — upgrades the existing install, keeps desktop and Start menu shortcuts, and restarts the app when finished.

## 0.1.0 — 2026-12-07

**First public build**

- Fast player with direct MP4 playback and cached MKV remuxing.
- Fast copy and frame-accurate precise trims.
- Configurable arrow-key jumps, looping, speed, fullscreen, and frame stepping.
- One-time H.264 conversion for unsupported codecs.
- Self-contained Windows installer with bundled FFmpeg and FFprobe.
