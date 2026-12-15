# Jumpcut

**Open. Cut. Done.** A fast Windows media player with a quick trimmer and an optional cut editor, made for the five-second edit.

> ## [⬇ Download Jumpcut for Windows](../../releases/latest/download/Jumpcut-Setup.exe)
>
> **Windows 10/11 x64 · ≈ 158 MB · everything included**
>
> No Node.js. No FFmpeg install. No repository clone. Just download the setup, run it, and open a video or audio file.
>
> [All releases](../../releases) · [What’s new in 0.5.3](CHANGELOG.md)

![Jumpcut playing a video](docs/screenshots/workspace.png)

**Website:** [jumpcut.vincentrafnh.dev](https://jumpcut.vincentrafnh.dev/)

## Install

1. Click **Download Jumpcut for Windows** above. It saves `Jumpcut-Setup.exe`.
2. Run the installer and approve the Windows admin prompt. The installer is per-machine so it can register video file associations.
3. Launch **Jumpcut** from the Start menu or the desktop shortcut. Double-clicking an `.mp4`, `.m4v`, `.mkv`, `.mov`, or `.webm` will also open it.

Nothing else needs to be installed. FFmpeg, FFprobe, and the player runtime are bundled.

The unpacked app is large because it carries Electron and FFmpeg. Install it on an SSD if possible; the first launch after a reboot is noticeably slower from a spinning HDD.

**About the SmartScreen warning:** current builds are unsigned, so Windows may show “Windows protected your PC”. Choose **More info → Run anyway** if you trust the build. Code signing is the clean long-term fix; signing options and the exact process are in [docs/CODE_SIGNING.md](docs/CODE_SIGNING.md).

**To uninstall:** Windows Settings → Apps → Installed apps → Jumpcut → Uninstall. Cached converted files are kept unless you remove `%APPDATA%\Jumpcut`.

## What you get

- **Video and audio playback.** MP4/H.264 plays directly. MP3, M4A/AAC, FLAC, WAV, OGG and Opus play with an audio stage, waveform, metadata, and the same resume/queue controls.
- **Instant-ish playback.** MKV is repackaged to MP4 with a stream copy, cached, and ready in a moment.
- **Player first, editor when you need it.** Watch in a clean transport; press **Edit** for quick Set In/Out, Loop, and export. Press **Open editor** for the separate cut workspace.
- **Dedicated Editor workspace.** Cut, split, remove sections, change speed, and export a clean MP4. It is bundled with the player and activated once — no second runtime, download, or admin prompt.
- **Folder queue.** Opening one file builds a natural-sorted queue for the rest of the folder. Previous/next buttons and `PageUp`/`PageDown` move through a series without reopening folders.
- **Resume and auto-play.** Jumpcut remembers where you stopped in each file, shows that position on folder cards, and can start the next video automatically when one ends. Both are toggles in Settings.
- **Recents with Files and Folders tabs.** Files keeps per-file history and resume positions; Folders keeps the folder cards, last-watched file, and queue. Remove or clear either tab independently.
- **Audio and subtitle tracks.** Press `T` or click **Tracks** to choose an audio track or subtitle. Audio switches keep your position; sidecar subtitles load automatically and embedded text subtitles are listed too.
- **Subtitle style and delay.** In the Tracks menu, set subtitle size (S/M/L), remove the background, or nudge timing by ±0.5s. Settings persist.
- **Fast copy or precise cut.** Fast copy keeps the video lossless and near-instant but snaps to keyframes. Precise re-encodes only the selected range and is frame-accurate.
- **Audio doesn’t force a video re-encode.** Fast copy copies the video, converts only incompatible audio, and keeps every audio track with its language tags.
- **Quick jump that fits you.** The ← and → keys use separate amounts you choose — 5s back and 15s forward, 3s/10s, whatever. Defaults are **5s / 15s**.
- **Right-click the jump buttons** to edit just that amount, or jump into Settings.
- **Auto-hide controls.** While playing, the deck disappears immediately when your pointer leaves it and comes back when you move to the bottom edge. Pausing brings it back. On by default; toggle it in the deck or Settings.
- **Keyframe-aware fast cuts.** Cyan markers show where fast copy will actually start. Jumpcut warns when the cut begins before your in point and can snap the in point to that keyframe.
- **Edge-to-edge video with two display modes.** Fit to window (default) scales even small videos up to the available space; Actual size keeps native pixels. The video has no rounded corners or stage padding.
- **A real player too.** Timeline with thumbnails and waveform, playback speed, volume, frame stepping, fullscreen, selection looping in the editor, and a folder queue.
- **MKV without pain.** H.264/H.265 MKV is remuxed to MP4; VP9/AV1 is remuxed to WebM. Cached for the next open.
- **One-time conversion** for codecs the built-in player can’t decode (FFV1, ProRes, etc.). The H.264 copy is cached.
- **Built-in updates.** Jumpcut checks GitHub Releases, then lets you update now, remind you later, or skip that version. Repair / reinstall is in About.
- **Local and private.** Files are read from disk and streamed over `127.0.0.1` with a per-launch token. Nothing is uploaded.

## Screens

| Home | Editor |
| --- | --- |
| ![Jumpcut home screen](docs/screenshots/home.png) | ![Jumpcut editor drawer](docs/screenshots/trim.png) |

![Selection on the timeline](docs/screenshots/selection.png)

![Audio tracks and subtitles menu](docs/screenshots/tracks.png)

![Dedicated Jumpcut Editor workspace](docs/screenshots/editor.png)

![Audio player stage](docs/screenshots/audio.png)

![About Jumpcut](docs/screenshots/about.png)

## Trim modes

| Mode | How it works | Speed | Accuracy |
| --- | --- | --- | --- |
| **Fast copy** | Copies the original video packets into a new MP4/WebM with no video re-encode. Audio the container accepts (AAC, MP3, Opus, Vorbis) is copied too; other tracks (AC-3, DTS, FLAC, etc.) are converted to AAC/Opus. Every audio track is kept. | Near-instant | Keyframe-aligned; the clip may start a little early |
| **Precise** | Re-encodes only the selection to H.264 + AAC. Every audio track is exported. | A few seconds for short clips | Frame-accurate |

Exports never overwrite an existing file, even if another process creates that name during encoding. Jumpcut remembers the folder you used last. Fast copy warns when it will start before the requested in point, because it can only begin on a keyframe.

## Editor workspace

The Editor is a separate window with its own timeline and export flow. It opens the current clip at the current position and carries the player’s in/out selection when present.

- **Open editor** from the deck top or press `Ctrl` + `E`.
- The first time, the button says **Install editor**. This is an instant local activation: the editor is already bundled, so there is no download, second Electron runtime, or admin prompt. It creates a per-user **Jumpcut Editor** Start Menu shortcut.
- Cut a selection, split at the playhead, remove kept sections, or reset.
- Change speed from 0.5× to 2×.
- Export H.264 + AAC MP4 with clean re-encoded cuts. Exports run at below-normal priority with capped encoder threads, so long exports leave the desktop responsive.
- The player’s quick **Edit** drawer remains the one-range trim and export tool.

**0.5.0 limits:** one source clip per session, no project save, no merge yet, first audio track only, video sources only. Merge and project sessions are 0.5.x work.

## Formats

**Playback**

| Source | What Jumpcut does |
| --- | --- |
| MP4 / MOV / M4V, H.264 + AAC/MP3 | Plays directly |
| MP4 / MOV, H.265 | Plays if the OS/GPU decoder is available; otherwise offers a one-time H.264 conversion |
| MKV, H.264/H.265 | Fast stream-copy remux to MP4, cached |
| MKV, VP9/AV1 + Opus/Vorbis | Fast stream-copy remux to WebM, cached |
| FFV1, ProRes, MPEG-2, other codecs | One-time H.264 conversion, cached |
| Multiple audio tracks | Choose any track from **Tracks**. Other tracks are prepared with a fast remux; exports keep every audio track |
| Subtitles | Matching sidecar `.srt`/`.vtt` and embedded text tracks are supported; image subtitles are not |
| Audio-only | MP3, M4A/AAC, FLAC, WAV, OGG/Opus play directly; other audio formats are converted to a cached AAC/M4A copy |

**Export:** MP4 for H.264/H.265 sources, WebM for VP8/VP9/AV1 sources. Video is copied in fast mode; incompatible audio is converted to AAC (MP4) or Opus (WebM). Precise mode writes H.264 + AAC MP4.

## Keyboard

| Key | Action |
| --- | --- |
| `Space` / `K` | Play / pause |
| `←` / `→` | Jump back / forward by your configured amounts; shows `« 5s` / `5s »` without opening the deck |
| `Shift` + `←` / `→` | Nudge 1 second |
| `J` / `L` | Jump back / forward |
| `,` / `.` | Previous / next frame |
| `I` / `O` | Set in / out point (opens Editor) |
| `R` | Loop the selection (Editor) |
| `E` | Toggle Editor |
| `PageUp` / `PageDown` | Previous / next video in the folder |
| `T` | Audio tracks and subtitles |
| `Ctrl` + `E` | Open the dedicated Editor |
| `F` | Fullscreen |
| `M` | Mute |
| `+` / `−` | Speed up / slow down |
| `Home` / `End` | Start / end |
| `Ctrl` + `O` | Open a video |
| `?` | Show all shortcuts |

Arrow-key amounts live in **Settings → Quick jump**, or right-click either skip button. **Edit** opens the editor; **Esc** returns to the player. The player transport has no Set In/Out or Loop controls.

## Updates & repair

Jumpcut checks the public GitHub Releases feed shortly after launch. When a newer version exists, it asks:

- **Update now** — downloads the installer, asks Windows for approval, closes Jumpcut, and runs setup. If approval is canceled, Jumpcut stays open and shows the error.
- **Remind me later** — suppresses the prompt for 24 hours.
- **Skip this version** — won’t ask about that release again.

Automatic checks can be disabled in **Settings → Playback → Check for updates automatically**. You can always check manually in **About**.

**Repair / reinstall** is also in About. It downloads the latest installer and runs setup again; settings, cache, and source videos are untouched. The installer keeps the existing desktop and Start menu shortcuts and upgrades in place.

## Requirements

- Windows 10/11, x64
- ≈ 466 MB installed (Electron + FFmpeg + FFprobe)
- No network connection required for playback or trimming
- The installer requires admin once; using the app does not

## Known limitations

- Windows x64 only for now.
- Subtitles cover text sidecars and text streams; image subtitles (PGS/VobSub) are not supported. Exports keep all audio tracks but do not include subtitles.
- Audio files are playback-only for now. Audio trimming/export is planned separately; the Editor stays hidden for audio.
- The Editor is single-source in 0.5.0: no merge, project save, transitions, effects, multi-track, or subtitle export. It exports the first audio track.
- Fast copy is keyframe-aligned by design; use precise mode when the exact first frame matters.
- Precise export uses the `libx264` software encoder; hardware encoding is a future optimization.
- HEVC playback depends on the platform decoder; Jumpcut falls back to conversion when it fails.
- No batch queue, transitions, effects, or multi-track editing. This is a player and trimmer, not an NLE.
- The installer is unsigned. See [code signing](docs/CODE_SIGNING.md) for why signing is not an automatic antivirus whitelist and how to sign future releases.

## Created by

<img src="public/creator-logo.svg" width="52" height="52" alt="Raffael Vincent logo" align="left" style="margin-right:12px" />

**Raffael Vincent** — fullstack, mobile, and DevOps.  
[vincentrafnh.dev](https://vincentrafnh.dev/) · [GitHub](https://github.com/RaffaelVeneh)

<br clear="left" />

## License

Jumpcut is licensed under the **GNU General Public License v3.0 or later** (`GPL-3.0-or-later`). See [LICENSE](LICENSE). Bundled FFmpeg/FFprobe binaries are GPL builds; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Roadmap

The player/editor split is intentional. See [docs/ROADMAP.md](docs/ROADMAP.md) for the Editor MVP, merge/project sessions, and the remaining player polish.

## For developers

Building from source, tests, architecture, and release instructions are in [CONTRIBUTING.md](CONTRIBUTING.md). You do not need any of that to use Jumpcut — the download above is the whole installation.
