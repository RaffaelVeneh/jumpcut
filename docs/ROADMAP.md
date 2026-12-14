# Jumpcut roadmap

Jumpcut is a **player first**, with a small edit mode for the five-second task.
It is not trying to become an NLE. Every feature should preserve that split.

## 0.3.0 — Player first

Shipped:

- Separate Player and Editor modes.
- Center transport with previous/next video and the two seek jumps.
- Folder queue with natural sorting, `PageUp` / `PageDown`, and a queue position.
- Per-folder recents that resume the last watched episode.
- Editor drawer with Set In, Set Out, Loop, selection handles, keyframes, and export.

## 0.3.1 — Series polish

Shipped:

- Resume the last playback position per file, with `Resume 12:34` on folder cards.
- Auto-play the next video in the folder queue at end-of-file.
- Both behaviors are settings under Playback.

## 0.4.0 — Tracks

Shipped:

- Audio-track picker with fast, position-preserving switching.
- Sidecar `.srt`/`.vtt` and embedded text subtitles with automatic sidecar loading.
- Tracks menu (`T`) with audio and subtitle choices.
- Subtitle rendering through native WebVTT captions.

## 0.4.1 — History tabs

Shipped:

- Files and Folders tabs in Home recents.
- Per-file history with resume positions; folder cards remain.
- Independent removal and clearing per tab.

## 0.4.2 — Subtitle polish

Shipped:

- Subtitle size, background, and ±0.5s delay controls in Tracks.
- Saved style settings; local cue-timing shift without re-encoding.

## 0.4.3 — Audio playback

Shipped:

- Audio-only files open with a dedicated stage, metadata, and waveform.
- Direct audio playback plus cached AAC/M4A conversion for unsupported codecs.
- Audio joins queues, recents, resume, auto-play, and the same transport.
- Editor hidden for audio; no audio trim/export yet.

## 0.5.0 — Editor MVP

Shipped:

- Separate Editor window with a dedicated timeline and export panel.
- Cut selection, split, remove kept sections, speed, and H.264/AAC export.
- One-click local activation from the player; same runtime and cache.
- The quick Edit drawer remains in the player.

## 0.5.2 — Editor export memory fix

Shipped:

- Replaced per-section trim + concat with a single streaming select pass.
- Bounded memory on long multi-section exports (0.52 GB peak on 14-minute 1200p test).

## 0.5.3 — Cold-start polish

Shipped:

- Recent folders render from cache and refresh asynchronously after the window opens.
- File/folder queue lookup runs in parallel with probing.
- Only the en-US Chromium locale is bundled.

## 0.5.1 — Editor export safety

Shipped:

- Below-normal export priority and capped encoder/filter threads.
- Player and preview pause during export; duplicate exports blocked.
- Export lifecycle logging.

## 0.5.x — Editor follow-up

- Merge and multi-clip sessions.
- Project save/restore.
- Audio-track selection inside the Editor.
- Audio editing workflow.
- Undo/redo and timeline zoom.

## Later

- Image-based subtitle formats (PGS/VobSub) and subtitle export.
- Batch export and a queue.
- Hardware-accelerated precise encoding.
- HDR / 10-bit handling.
- Code signing when a certificate is available.
- Installer size work only if it can be done without codec regressions.
