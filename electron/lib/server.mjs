import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { visualsCacheDir } from './paths.mjs';

const MIME_BY_EXT = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/mp4',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

function mimeFor(filePath) {
  return MIME_BY_EXT[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function parseRange(header, size) {
  if (!header || !header.startsWith('bytes=')) return null;
  const spec = header.slice(6).split(',')[0].trim();
  if (!spec) return null;
  const [startRaw, endRaw] = spec.split('-');
  let start;
  let end;
  if (startRaw === '') {
    const suffix = Number(endRaw);
    if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(startRaw);
    end = endRaw === '' ? size - 1 : Number(endRaw);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { invalid: true };
    start = Math.max(0, Math.floor(start));
    end = Math.min(size - 1, Math.floor(end));
  }
  if (start > end || start >= size) return { invalid: true };
  return { start, end };
}

export async function startMediaServer() {
  const token = crypto.randomBytes(18).toString('base64url');
  const visualsRoot = visualsCacheDir();
  /** @type {Map<string, {filePath: string, mime: string, immutable: boolean}>} */
  const files = new Map();
  let port = 0;

  function authorized(url) {
    return url.searchParams.get('t') === token;
  }

  function baseHeaders(extra = {}) {
    return {
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    };
  }

  function sendText(res, status, text) {
    res.writeHead(status, baseHeaders({ 'Content-Type': 'text/plain; charset=utf-8' }));
    res.end(text);
  }

  function serveStatic(res, filePath, immutable) {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      sendText(res, 404, 'Not found');
      return;
    }
    if (!stat.isFile()) {
      sendText(res, 404, 'Not found');
      return;
    }
    res.writeHead(
      200,
      baseHeaders({
        'Content-Type': mimeFor(filePath),
        'Content-Length': String(stat.size),
        'Cache-Control': immutable ? 'private, max-age=31536000, immutable' : 'private, max-age=60',
      }),
    );
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer((req, res) => {
    try {
      const remote = req.socket.remoteAddress ?? '';
      if (!(remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1')) {
        sendText(res, 403, 'Forbidden');
        return;
      }

      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
      if (!authorized(url)) {
        sendText(res, 403, 'Forbidden');
        return;
      }

      if (req.method === 'OPTIONS') {
        res.writeHead(204, baseHeaders({
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Range',
        }));
        res.end();
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendText(res, 405, 'Method not allowed');
        return;
      }

      const pathname = decodeURIComponent(url.pathname);

      if (pathname.startsWith('/m/')) {
        const key = pathname.slice(3);
        const entry = files.get(key);
        if (!entry) {
          sendText(res, 404, 'Unknown media');
          return;
        }

        let stat;
        try {
          stat = fs.statSync(entry.filePath);
        } catch {
          sendText(res, 404, 'File is no longer available');
          return;
        }
        if (!stat.isFile()) {
          sendText(res, 404, 'Not a file');
          return;
        }

        const size = stat.size;
        const range = parseRange(req.headers.range, size);
        const common = baseHeaders({
          'Content-Type': entry.mime,
          'Accept-Ranges': 'bytes',
          'Cache-Control': entry.immutable ? 'private, max-age=86400' : 'private, no-cache',
        });

        if (range?.invalid) {
          res.writeHead(416, baseHeaders({
            'Content-Range': `bytes */${size}`,
          }));
          res.end();
          return;
        }

        if (range) {
          const { start, end } = range;
          res.writeHead(206, {
            ...common,
            'Content-Range': `bytes ${start}-${end}/${size}`,
            'Content-Length': String(end - start + 1),
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const stream = fs.createReadStream(entry.filePath, { start, end });
          stream.on('error', () => res.destroy());
          res.on('close', () => stream.destroy());
          stream.pipe(res);
          return;
        }

        res.writeHead(200, {
          ...common,
          'Content-Length': String(size),
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(entry.filePath);
        stream.on('error', () => res.destroy());
        res.on('close', () => stream.destroy());
        stream.pipe(res);
        return;
      }

      if (pathname.startsWith('/v/')) {
        const match = /^\/v\/([a-f0-9]{8,40})\/(\d{1,2})\.jpg$/.exec(pathname);
        if (!match) {
          sendText(res, 404, 'Not found');
          return;
        }
        if (req.method === 'HEAD') {
          res.writeHead(200, baseHeaders({ 'Content-Type': 'image/jpeg' }));
          res.end();
          return;
        }
        serveStatic(res, path.join(visualsRoot, match[1], `${match[2]}.jpg`), true);
        return;
      }

      if (pathname.startsWith('/w/')) {
        const match = /^\/w\/([a-f0-9]{8,40})\.png$/.exec(pathname);
        if (!match) {
          sendText(res, 404, 'Not found');
          return;
        }
        if (req.method === 'HEAD') {
          res.writeHead(200, baseHeaders({ 'Content-Type': 'image/png' }));
          res.end();
          return;
        }
        serveStatic(res, path.join(visualsRoot, match[1], 'wave.png'), true);
        return;
      }

      sendText(res, 404, 'Not found');
    } catch {
      if (!res.headersSent) sendText(res, 500, 'Internal error');
      else res.destroy();
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      port = typeof address === 'object' && address ? address.port : 0;
      resolve();
    });
  });

  const origin = `http://127.0.0.1:${port}`;

  return {
    token,
    port,
    registerFile(key, filePath, mime = mimeFor(filePath), { immutable = false } = {}) {
      files.set(key, { filePath, mime, immutable });
    },
    unregisterFile(key) {
      files.delete(key);
    },
    mediaUrl(key) {
      return `${origin}/m/${encodeURIComponent(key)}?t=${token}`;
    },
    thumbUrl(id, index) {
      return `${origin}/v/${id}/${index}.jpg?t=${token}`;
    },
    waveUrl(id) {
      return `${origin}/w/${id}.png?t=${token}`;
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections?.();
      });
    },
  };
}
