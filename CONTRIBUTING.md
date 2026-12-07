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
npm run test:media
npm run test:smoke
```

The smoke test launches Electron with Playwright and writes screenshots to
`screenshots/` (gitignored). It covers direct MP4 playback, configurable jumps,
fast and precise trims, MKV remuxing, and the FFV1 conversion path.

If you touch packaging, also run:

```powershell
npm run dist:dir
npm run test:smoke -- --packaged
```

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
