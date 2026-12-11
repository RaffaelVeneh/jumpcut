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

## 0.4.0 — Tracks

Shipped:

- Audio-track picker with fast, position-preserving switching.
- Sidecar `.srt`/`.vtt` and embedded text subtitles with automatic sidecar loading.
- Tracks menu (`T`) with audio and subtitle choices.
- Subtitle rendering through native WebVTT captions.

Known gaps:

- Image-based subtitle formats (PGS/VobSub).
- Subtitle export and burning.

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

## 0.3.1 — Series polish

Shipped:

- Resume the last playback position per file, with `Resume 12:34` on folder cards.
- Auto-play the next video in the folder queue at end-of-file.
- Both behaviors are settings under Playback.

## 0.3.x — Player polish

- Better folder queue handling for mixed files and trim outputs.
- Extend recents with a small "episodes" expansion if folder cards need it.

## 0.4.0 — Tracks

Player capabilities:

- Sidecar `.srt` / `.vtt` subtitles and embedded text tracks.
- Subtitle size/background/sync offset.
- Audio track picker with a track-aware prepare cache.
- Subtitles remain player-only for now.

## 0.5.0 — Editor MVP

Keep it projectless and fast:

- Cut / split at the playhead.
- Merge multiple clips.
- Speed changes.
- Simple audio handling.
- Export without a project timeline or render queue.

The full editor stays a separate mode. The current trim drawer is the seed; it
can grow into a lightweight editing surface without changing the player.

## Later

- Timeline zoom and scrolling for long videos.
- Batch export and a queue.
- Hardware-accelerated precise encoding.
- HDR / 10-bit handling.
- Code signing when a certificate is available.
- Installer size work only if it can be done without codec regressions.
