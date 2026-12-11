# Contributing to Jumpcut

Thanks for taking a look. Jumpcut is a small Electron app; the goal is to keep
it fast, predictable, and easy to audit.

## Setup

```powershell
npm ci
npm run dev
```

`npm ci` installs the Electron runtime and the static FFmpeg/FFprobe binaries.
You do not need a system FFmpeg.

## Before opening a pull request

```powershell
npm run typecheck
npm run build
npm run test:unit
npm run test:media
npm run test:smoke
npm run test:update
```

`test:unit` is the fast, Electron-free suite for export planning, audio-track
selection, container policy, the no-overwrite commit, natural folder sorting,
and folder-level recents migration. It runs real ffmpeg exports against
generated fixtures and is part of CI. `test:smoke` and `test:update` launch
Electron and are run locally.

The smoke test launches Electron with Playwright and writes screenshots to
`screenshots/` (gitignored). It covers direct MP4 playback, configurable jumps,
auto-hide, the player/editor split, folder queues, Files/Folders recents, resume
and auto-play, audio-track switching, sidecar/embedded subtitles, the
skip-button context menu, About, fast and precise trims, MKV remuxing, audio
playback/conversion, the Editor workspace (activation, cut/split, export), and
the FFV1 conversion path.

`test:update` points the app at a local mock GitHub release feed and verifies
the update prompt, remind-later, about status, manual check, and skip-version
flow without downloading an installer.

If you touch packaging, also run:

```powershell
npm run dist:dir
npm run test:smoke -- --packaged
```

## Build and package

```powershell
npm run build       # type-check + Vite renderer build
npm start           # build, then launch Electron
npm run dist        # build + NSIS installer + stable-name copy
npm run dist:dir    # unpacked app for quick packaged testing
```

`npm run dist` writes:

- `release/Jumpcut-Setup-<version>.exe` — versioned installer
- `release/Jumpcut-Setup.exe` — copy of the newest installer, used by the
  README's stable download link
- `release/win-unpacked/` — the installed app layout, handy for tests

The installer bundles `ffmpeg.exe`, `ffprobe.exe`, the app icon, and the license
files. No system FFmpeg or Node.js is required at runtime.

`npm run docs:shots` regenerates the README screenshots. It creates a demo clip
in `test-media/` if needed.

## Architecture

- The main process opens a loopback HTTP server with a random token and serves
  media with HTTP Range support. The renderer never gets filesystem access.
- `plan.mjs` decides between **direct**, **remux**, **remux-audio**, and
  **transcode**. Direct playback sends the original file; remux copies the
  compressed streams; only transcode decodes the video.
- `folders.mjs` builds the natural-sorted sibling queue across video and audio.
  `recents.mjs` keeps per-file history plus one folder entry per directory, and
  migrates older file-only or folder-only recents into both lists.
- Audio-only files use the same probe/plan/prepare pipeline. Unsupported audio
  gets a cached AAC/M4A copy; visuals generate a waveform without thumbnails,
  and the editor is hidden for audio.
- `subtitles.mjs` finds sidecar SRT/VTT files and extracts embedded text tracks
  to WebVTT on demand. The renderer converts SRT locally and uses a native
  `<track>` for captions.
- The Editor is a second Vite page (`editor.html` / `src/editor.ts`) hosted by
  the same Electron main process. `editor-state.mjs` handles one-click local
  activation; `editor-export.mjs` re-encodes the kept segments and speed into
  an MP4. There is no second runtime.
- Audio switching is track-aware: the first track can stay direct; selecting
  another remuxes the video with the chosen audio first, caches it, and keeps
  the renderer at the same position.
- Player mode and Editor mode share the same transport. The editor is the trim
  drawer; player-only chrome hides its selection handles, keyframes, and range
  controls.
- Prepared files are cached under `%APPDATA%\Jumpcut\cache\media` by
  `path + size + mtime`.
- Thumbnails and waveform are generated in the background into
  `%APPDATA%\Jumpcut\cache\visuals`.
- Trim and prepare jobs are FFmpeg child processes with `-progress` parsing.
  Jobs can be cancelled and temporary files are cleaned up.
- The renderer is vanilla TypeScript. Everything privileged goes through
  `electron/preload.cjs` and IPC; Node integration is off and the renderer is
  sandboxed.

## Code map

- `electron/lib/plan.mjs` — the decision table for direct play, remux, or
  transcode. Change this deliberately; it drives the user-visible fast path.
- `electron/lib/ffmpeg.mjs` — process runner and progress parsing.
- `electron/lib/media.mjs` — cache jobs, thumbnails, waveform.
- `electron/lib/trim.mjs` — export jobs. Never overwrite an existing file.
- `src/timeline.ts` — pointer interactions; keep the handles easy to grab.
- `src/main.ts` — app state and keyboard map.
- `src/trim.ts` — export drawer and job polling.

Renderer code must not use Node APIs. Everything privileged goes through
`electron/preload.cjs` and IPC.

## Releasing

The README's primary download button points at the **latest** GitHub Release
asset:

```
../../releases/latest/download/Jumpcut-Setup.exe
```

To publish a release:

1. Bump `version` in `package.json`.
2. Run `npm ci` and `npm run dist`.
3. Commit the version bump.
4. Create and push a version tag, for example `v0.1.0`:

   ```powershell
   git tag v0.1.0
   git push origin main --tags
   ```

The `build` workflow runs on the tag, builds the installer, and publishes a
non-draft GitHub Release containing both `Jumpcut-Setup-<version>.exe` and the
stable `Jumpcut-Setup.exe` asset. No manual upload is required.

If you are not using CI, create a GitHub Release manually and attach both files
from `release/`. Keep the stable filename exactly `Jumpcut-Setup.exe`, otherwise
the README button will break.

The build is unsigned by default. For public distribution, see
[docs/CODE_SIGNING.md](docs/CODE_SIGNING.md) for certificate options, SignPath
Foundation, hardware-token requirements, verification, and SmartScreen/AV
handling. If you have a PFX-compatible certificate, set `CSC_LINK` and
`CSC_KEY_PASSWORD`; otherwise use the CA's cloud-signing integration. The CI
workflow already passes those secrets when present.

## Style

- TypeScript is strict; avoid `any` unless there is a good reason.
- Keep the UI dependency-free. No framework, no icon packs, no web fonts.
- Prefer system fonts and inline SVG.
- Small, composable modules over large abstractions.
- Run `npm run typecheck` before committing.

## Licensing

Jumpcut is GPL-3.0-or-later. By contributing you agree that your changes can be
distributed under the same license. If you add a dependency or bundled binary,
update `THIRD_PARTY_NOTICES.md` with its license and source.
