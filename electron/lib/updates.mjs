import { app, net } from 'electron';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { readJson, writeJsonAtomic } from './util.mjs';

const REPO = 'RaffaelVeneh/jumpcut';
const API_URL = process.env.JUMPCUT_UPDATE_API || `https://api.github.com/repos/${REPO}/releases/latest`;
const REMIND_MS = 24 * 60 * 60 * 1000;
const ALLOWED_ASSET_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function normalizeVersion(value) {
  return String(value ?? '').trim().replace(/^v/i, '');
}

export function compareVersions(a, b) {
  const left = normalizeVersion(a).split('.').map((part) => Number.parseInt(part, 10) || 0);
  const right = normalizeVersion(b).split('.').map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const l = left[i] ?? 0;
    const r = right[i] ?? 0;
    if (l !== r) return l > r ? 1 : -1;
  }
  return 0;
}

function chooseAsset(assets = []) {
  return (
    assets.find((asset) => asset.name === 'Jumpcut-Setup.exe') ??
    assets.find((asset) => /^Jumpcut-Setup-\d[\w.-]*\.exe$/i.test(asset.name)) ??
    assets.find((asset) => /\.exe$/i.test(asset.name) && /setup/i.test(asset.name))
  );
}

export class UpdateService {
  constructor({ getWindow }) {
    this.getWindow = getWindow;
    this.statePath = path.join(app.getPath('userData'), 'update-state.json');
    this.state = readJson(this.statePath, {});
    this.release = null;
    this.downloading = false;
    this.pendingInstaller = null;
  }

  currentVersion() {
    return app.getVersion();
  }

  sendProgress(payload) {
    const win = this.getWindow();
    if (!win || win.isDestroyed()) return;
    win.webContents.send('update:progress', payload);
  }

  async check() {
    const response = await net.fetch(API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': `Jumpcut/${this.currentVersion()}`,
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      if (response.status === 403 || response.status === 429) {
        throw new Error('GitHub rate limit reached. Try again later.');
      }
      throw new Error(`Update check failed (${response.status}).`);
    }

    const data = await response.json();
    const version = normalizeVersion(data.tag_name);
    if (!version) throw new Error('The release feed did not include a version.');
    const asset = chooseAsset(data.assets);
    const currentVersion = this.currentVersion();
    const available = compareVersions(version, currentVersion) > 0;
    const skipped = normalizeVersion(this.state.skippedVersion) === version;
    const remindAfter =
      normalizeVersion(this.state.remindVersion) === version ? Number(this.state.remindAfter) || 0 : 0;

    this.release = {
      version,
      currentVersion,
      available,
      name: data.name || `Jumpcut ${version}`,
      notes: String(data.body || '').trim(),
      publishedAt: data.published_at || '',
      pageUrl: data.html_url || `https://github.com/${REPO}/releases/tag/v${version}`,
      assetUrl: asset?.browser_download_url ?? null,
      assetName: asset?.name ?? '',
      assetSize: Number(asset?.size) || 0,
      assetDigest: asset?.digest ?? '',
      skipped,
      remindAfter,
    };
    return this.release;
  }

  skip(version) {
    this.state.skippedVersion = normalizeVersion(version);
    if (this.state.remindVersion === this.state.skippedVersion) {
      this.state.remindVersion = '';
      this.state.remindAfter = 0;
    }
    writeJsonAtomic(this.statePath, this.state);
    if (this.release && this.release.version === this.state.skippedVersion) {
      this.release.skipped = true;
    }
    return { skippedVersion: this.state.skippedVersion };
  }

  remind(version) {
    this.state.remindVersion = normalizeVersion(version);
    this.state.remindAfter = Date.now() + REMIND_MS;
    writeJsonAtomic(this.statePath, this.state);
    if (this.release && this.release.version === this.state.remindVersion) {
      this.release.remindAfter = this.state.remindAfter;
    }
    return { remindAfter: this.state.remindAfter };
  }

  async download() {
    if (this.downloading) throw new Error('An update is already downloading.');
    if (!this.release) await this.check();
    const release = this.release;
    if (!release?.assetUrl) throw new Error('This release does not include a Windows installer.');

    let parsed;
    try {
      parsed = new URL(release.assetUrl);
    } catch {
      throw new Error('The update asset URL is invalid.');
    }
    if (parsed.protocol !== 'https:' || !ALLOWED_ASSET_HOSTS.has(parsed.hostname)) {
      throw new Error('The update asset is not hosted on GitHub.');
    }

    this.downloading = true;
    const destination = path.join(
      app.getPath('temp'),
      `Jumpcut-Update-${release.version}-${Date.now()}.exe`,
    );

    try {
      this.sendProgress({ phase: 'download', percent: 0, received: 0, total: release.assetSize });
      const response = await net.fetch(release.assetUrl, {
        headers: {
          Accept: 'application/octet-stream',
          'User-Agent': `Jumpcut/${this.currentVersion()}`,
        },
        signal: AbortSignal.timeout(20 * 60 * 1000),
      });
      if (!response.ok || !response.body) {
        throw new Error(`Download failed (${response.status}).`);
      }

      const total = Number(response.headers.get('content-length')) || release.assetSize || 0;
      const reader = response.body.getReader();
      const fd = fs.openSync(destination, 'w');
      const hash = crypto.createHash('sha256');
      let received = 0;
      let lastSent = 0;

      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = Buffer.from(value);
          fs.writeSync(fd, chunk);
          hash.update(chunk);
          received += chunk.length;
          const now = Date.now();
          if (now - lastSent > 120 || (total > 0 && received >= total)) {
            lastSent = now;
            this.sendProgress({
              phase: 'download',
              percent: total > 0 ? Math.min(99.5, (received / total) * 100) : 0,
              received,
              total,
            });
          }
        }
      } finally {
        fs.closeSync(fd);
      }

      if (total > 0 && received !== total) {
        throw new Error('The download was incomplete.');
      }
      const digest = String(release.assetDigest || '').replace(/^sha256:/i, '');
      if (digest && hash.digest('hex') !== digest) {
        throw new Error('The downloaded installer did not match its checksum.');
      }

      this.pendingInstaller = { path: destination, version: release.version };
      this.sendProgress({ phase: 'ready', percent: 100, received, total: total || received });
      return { version: release.version, size: received };
    } catch (error) {
      try {
        fs.rmSync(destination, { force: true });
      } catch {
        /* ignore */
      }
      throw error;
    } finally {
      this.downloading = false;
    }
  }

  install() {
    if (!this.pendingInstaller) throw new Error('No update has been downloaded yet.');
    if (!fs.existsSync(this.pendingInstaller.path)) {
      throw new Error('The downloaded installer is missing.');
    }

    this.sendProgress({ phase: 'install', percent: 100, received: 0, total: 0 });
    const child = spawn(this.pendingInstaller.path, [], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    child.unref();
    setTimeout(() => app.quit(), 900).unref?.();
    return { version: this.pendingInstaller.version };
  }

  async reinstall() {
    await this.check();
    if (!this.release?.assetUrl) throw new Error('No installer is available to download.');
    if (compareVersions(this.release.version, this.currentVersion()) < 0) {
      throw new Error('The latest published installer is older than this build.');
    }
    await this.download();
    return this.install();
  }
}
