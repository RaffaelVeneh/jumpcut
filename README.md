# Jumpcut

**A fast desktop video player with a built-in trimmer, for edits measured in seconds.**

Open an MP4 or MKV, hit `I`, hit `O`, export. No project timeline, no render queue, no ten-minute wait just to cut five seconds out of a clip.

Jumpcut ships with everything it needs — Electron, FFmpeg, and FFprobe are bundled by the installer. End users do not install Node.js, FFmpeg, or anything else.

![Jumpcut playing a video](docs/screenshots/workspace.png)

## Why

Sometimes the edit is five seconds long and the NLE takes ten minutes to load. Jumpcut is built around that case:

- **Open fast.** MP4/H.264 plays immediately. MKV is repackaged into MP4 with a stream copy (no re-encode), cached, and ready in seconds.
- **Configure the jump.** The ← and → keys skip by amounts you choose — 5s back and 15s forward, 3s and 10s, whatever your rhythm is. Defaults are **5s / 15s**.
- **Trim without a project.** Set in/out on the timeline, preview the selection, export a lossless keyframe cut or a frame-accurate re-encode.
- **Stay light.** A small vanilla-TypeScript UI, a local HTTP media server with byte-range seeking, and a background FFmpeg queue. No accounts, no telemetry, no cloud.

## Screens

| Home | Trim & export |
| --- | --- |
| ![Jumpcut home screen](docs/screenshots/home.png) | ![Trim and export drawer](docs/screenshots/trim.png) |

![Selection on the timeline](docs/screenshots/selection.png)

## Features

- **Modern player:** custom transport, scrub timeline with thumbnail filmstrip and waveform, buffered indicator, volume, mute, playback speed (0.25×–4×), fullscreen, frame stepping.
- **Configurable quick jump:** separate back/forward amounts, persisted locally, live on the skip buttons.
- **Trim mode:** drag the orange in/out handles, or set points at the playhead with `I` / `O`. See the selection length and estimated output size.
- **Two export modes:**
  - **Fast copy** – stream-copies the original H.264/H.265 data. Near-instant, no quality loss, cuts snap to keyframes.
  - **Precise** – re-encodes only the selection to H.264 + AAC. Frame-accurate, usually a few seconds for short clips.
- **Loop the selection** to preview a cut.
- **Drag and drop** videos from Explorer, open from the app, or double-click an associated file after installing.
- **Recent files** with generated poster frames.
- **MKV without pain:** H.264/H.265 Matroska files are remuxed to MP4; VP9/AV1 files are remuxed to WebM. The result is cached for instant playback next time.
- **One-time conversion** for codecs Chromium cannot decode (FFV1, ProRes, MPEG-2, …). The converted H.264 copy is cached too.
- **Private by default:** files are read from disk and streamed over `127.0.0.1` with a per-launch token. Nothing is uploaded.

## Install (end users)

Download the latest **`Jumpcut-Setup-x.y.z.exe`** from the repository's Releases page and run it.

- The installer is per-machine (it registers `.mp4`, `.m4v`, `.mkv`, `.mov`, and `.webm` associations, which Windows requires an elevated install for).
- No runtime dependencies. FFmpeg and FFprobe are inside the installer.
- The build is currently **unsigned**, so Windows SmartScreen may show a warning. Choose *More info → Run anyway* if you trust the build, or sign it with your own certificate for distribution.

## Keyboard

| Key | Action |
| --- | --- |
| `Space` / `K` | Play / pause |
| `←` / `→` | Jump back / forward by your configured amounts |
| `Shift` + `←` / `→` | Nudge 1 second |
| `J` / `L` | Jump back / forward |
| `,` / `.` | Previous / next frame |
| `I` / `O` | Set in / out point |
| `R` | Loop the selection |
| `E` | Open trim & export |
| `F` | Fullscreen |
| `M` | Mute |
| `+` / `−` | Speed up / slow down |
| `Home` / `End` | Start / end |
| `Ctrl` + `O` | Open a video |
| `?` | Show all shortcuts |

The arrow-key amounts live in **Settings → Quick jump**. They are stored in `localStorage` for the current Windows user.

## Formats

**Playback**

| Source | What Jumpcut does |
| --- | --- |
| MP4 / MOV / M4V, H.264 + AAC/MP3 | Plays directly |
| MP4 / MOV, H.265 | Plays if the OS/GPU decoder is available; otherwise offers a one-time H.264 conversion |
| MKV, H.264/H.265 | Fast stream-copy remux to MP4, cached |
| MKV, VP9/AV1 + Opus/Vorbis | Fast stream-copy remux to WebM, cached |
| FFV1, ProRes, MPEG-2, other codecs | One-time H.264 conversion, cached |
| No audio track | Supported |
| Multiple audio tracks / subtitles | First audio track only; subtitle tracks are not exposed yet |

**Export**

| Mode | Output | Accuracy |
| --- | --- | --- |
| Fast copy | MP4 for H.264/H.265; WebM for VP9/AV1 | Keyframe-aligned (may include up to a GOP of extra frames) |
| Precise | MP4, H.264 + AAC | Frame-accurate (±1 frame, subject to source timing) |

Fast copy only appears when the source codecs can live in the target container. Otherwise Jumpcut selects precise mode.

## Build from source

Requirements: **Windows 10/11 x64**, **Node.js 22.12+**, npm.

```powershell
git clone <your-fork-url> jumpcut
cd jumpcut
npm ci

# Development (Vite HMR + Electron)
npm run dev

# Production build and launch
npm run build
npm start

# Windows installer → release/Jumpcut-Setup-<version>.exe
npm run dist
```

`npm ci` downloads the Electron runtime and the static FFmpeg/FFprobe binaries. No system FFmpeg is required. The installer build takes a few minutes and produces an ~158 MB NSIS installer; the installed app is self-contained.

### Tests

```powershell
npm run test:media          # generate MP4/MKV/FFV1 fixtures in test-media/
npm run build
npm run test:smoke          # Electron end-to-end: playback, trim, export, MKV remux, conversion
npm run dist:dir
npm run test:smoke -- --packaged   # same suite against release/win-unpacked/Jumpcut.exe
npm run docs:shots          # regenerate README screenshots
```

The smoke test verifies:

- opening from the command line and reading metadata
- playback and seeking
- configurable arrow-key jumps
- fast-copy and precise exports (duration checked with FFprobe)
- MKV remuxing and seeking in the remuxed stream
- the consent → H.264 conversion path for FFV1
- recents

### Project layout

```
electron/
  main.mjs            window, lifecycle, IPC
  preload.cjs         contextBridge API (no Node in the renderer)
  lib/
    server.mjs        localhost media server with Range + token
    media.mjs         playback planning, remux/transcode queue, thumbnails, waveform
    trim.mjs          fast/precise export jobs
    ffmpeg.mjs        probe + progress-aware ffmpeg wrapper
    plan.mjs          direct / remux / transcode decision table
src/                  vanilla-TypeScript renderer (player, timeline, trim drawer)
scripts/              media fixtures, smoke test, icons, docs capture
```

### How the fast path works

1. The main process probes the file with FFprobe.
2. If Chromium can play the container/codecs, the renderer streams the original file from a loopback HTTP server with byte-range support.
3. If not, FFmpeg remuxes the compressed streams into MP4/WebM (stream copy) and caches the result keyed by path + size + mtime.
4. Subsequent opens reuse the cache instantly.
5. Trims run as FFmpeg child processes with `-progress` parsing, so the UI shows live percentage and speed.

### Data locations

- Cache: `%APPDATA%\Jumpcut\cache\`
- Recents: `%APPDATA%\Jumpcut\recent.json`
- Logs: `%APPDATA%\Jumpcut\jumpcut.log`
- Preferences: renderer `localStorage` under `jumpcut.settings.v1`

Caches are pruned on startup. Nothing is written next to your source files until you export.

## Known limitations

- Windows x64 only for now. The code is mostly portable, but the installer, file associations, and bundled binaries are Windows-specific.
- No subtitle rendering or audio-track picker yet.
- Fast copy is keyframe-aligned by design. Use precise mode when the exact first frame matters.
- Precise export uses the `libx264` software encoder. Hardware encoding is a future optimization.
- HEVC playback depends on the platform decoder; Jumpcut falls back to conversion when it fails.
- Installing is per-machine because Windows file associations require elevation.
- The installer is unsigned.

## License

Jumpcut is licensed under the **GNU General Public License v3.0 or later** (`GPL-3.0-or-later`). See [LICENSE](LICENSE).

The bundled FFmpeg/FFprobe binaries are GPL builds; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for source and license details. If you distribute a modified build, you must comply with the GPL for the corresponding source.
