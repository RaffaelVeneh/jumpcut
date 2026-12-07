# Third-party notices

Jumpcut is distributed under the GNU General Public License v3.0 or later. It
depends on the following third-party components.

## Bundled at runtime

### Electron

- License: MIT
- Project: https://www.electronjs.org/
- Copyright: Electron contributors, GitHub Inc.
- The packaged app includes Electron's `LICENSE.electron.txt` and
  `LICENSES.chromium.html` in its install directory.

### Chromium

- License: BSD-style and other licenses
- Project: https://www.chromium.org/
- The complete Chromium license text is included with the packaged Electron
  runtime as `LICENSES.chromium.html`.

### FFmpeg (ffmpeg.exe)

- Version: FFmpeg 6.1.1 essentials build (GPLv3), built by Gyan Doshi
  (`https://www.gyan.dev/ffmpeg/builds/`), distributed via the
  `ffmpeg-static` npm package (v5.3.0).
- License: GNU General Public License v3.0 (the build enables GPL components,
  including libx264).
- Source code: https://ffmpeg.org/download.html and
  https://github.com/FFmpeg/FFmpeg
- Build source / configuration: https://www.gyan.dev/ffmpeg/builds/
- FFmpeg copyright: the FFmpeg developers.

### FFprobe (ffprobe.exe)

- Version: FFmpeg 6.0-era essentials build (GPL), built by Gyan Doshi,
  distributed via `@ffprobe-installer/ffprobe` (v2.1.2).
- License: GNU General Public License v3.0.
- Source code: https://ffmpeg.org/download.html and
  https://github.com/FFmpeg/FFmpeg

### libx264

- License: GPLv2-or-later
- Project: https://www.videolan.org/developers/x264.html
- Included inside the bundled FFmpeg build and used for precise exports.

The FFmpeg builds also include other libraries under GPL-compatible licenses
(e.g. libopus, libvorbis, libvpx, LAME, zlib). Their notices and source are
available from the FFmpeg project and the respective upstream projects.

### Source offer

The complete corresponding source code for Jumpcut is available in this
repository. The corresponding source code for the bundled FFmpeg/FFprobe
binaries is available from the upstream projects and build provider linked
above. If you redistribute the installer, keep this notice and the GPL license
with it, and make the corresponding source available as required by the GPL.

## Build-time only (not distributed)

These packages are used to build Jumpcut but are not included in the installer:
Electron Builder, Vite, TypeScript, Playwright, and npm itself. Their licenses
apply to the build tooling, not to the shipped application.
