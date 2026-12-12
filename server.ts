import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import dns from 'node:dns/promises';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const M3U_FILE_PATH = path.resolve(__dirname, 'public', 'assets', 'aistudio', 'bein_10_0fce1d2f.m3u');

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const TRANSCODE_BASE_DIR = path.resolve(os.tmpdir(), 'bein-hls-transcode');

const TRANSCODE_PRESETS: Record<
  string,
  { height: number; videoBitrate: string; maxrate: string; bufsize: string; audioBitrate: string }
> = {
  '720': { height: 720, videoBitrate: '1600k', maxrate: '2000k', bufsize: '3600k', audioBitrate: '128k' },
  '480': { height: 480, videoBitrate: '900k', maxrate: '1150k', bufsize: '2200k', audioBitrate: '96k' },
  '360': { height: 360, videoBitrate: '480k', maxrate: '600k', bufsize: '1200k', audioBitrate: '64k' },
  '240': { height: 240, videoBitrate: '230k', maxrate: '290k', bufsize: '580k', audioBitrate: '48k' },
};

interface TranscodeSession {
  id: string;
  dir: string;
  process: ChildProcess;
  lastAccess: number;
  exited: boolean;
  exitError: string | null;
}

const activeTranscodeSessions = new Map<string, TranscodeSession>();

async function cleanupTranscodeSession(sessionId: string): Promise<void> {
  const session = activeTranscodeSessions.get(sessionId);
  if (!session) return;
  activeTranscodeSessions.delete(sessionId);

  if (!session.exited) {
    try {
      session.process.kill('SIGKILL');
    } catch {
      // Ignore already exited
    }
  }

  try {
    await fs.rm(session.dir, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

interface ParsedChannel {
  id: string;
  tvgId: string;
  name: string;
  groupTitle: string;
  logoUrl: string | null;
  streamUrl: string;
  edgeHost: string;
  order: number;
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (!net.isIP(ip)) return true;

  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // link-local 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    return isPrivateOrReservedIp(v4);
  }
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  return false;
}

async function validateExternalStreamUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('INVALID_URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('UNSUPPORTED_PROTOCOL');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('DISALLOWED_HOST');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('DISALLOWED_IP');
    }
    return parsed;
  }

  const lookupResults = await dns.lookup(hostname, { all: true });
  if (!lookupResults.length) {
    throw new Error('DNS_RESOLUTION_FAILED');
  }
  for (const record of lookupResults) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('DISALLOWED_IP');
    }
  }

  return parsed;
}

async function fetchWithSafeRedirects(rawUrl: string, timeoutMs = 12000): Promise<{ response: globalThis.Response; finalUrl: string }> {
  let currentUrl = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const validated = await validateExternalStreamUrl(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(validated.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: '*/*',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error('REDIRECT_WITHOUT_LOCATION');
        }
        currentUrl = new URL(location, validated.toString()).toString();
        continue;
      }

      return { response, finalUrl: validated.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('TOO_MANY_REDIRECTS');
}

function rewriteHlsManifest(manifestText: string, baseUrl: string): string {
  const wrapProxyUrl = (target: string) => {
    const resolved = new URL(target, baseUrl).toString();
    return `/api/stream-proxy?url=${encodeURIComponent(resolved)}`;
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith('#')) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => {
            try {
              return `URI="${wrapProxyUrl(uri)}"`;
            } catch {
              return `URI="${uri}"`;
            }
          });
        }
        return line;
      }

      try {
        return wrapProxyUrl(trimmed);
      } catch {
        return line;
      }
    })
    .join('\n');
}

function parseM3uContent(raw: string): ParsedChannel[] {
  const lines = raw.split(/\r?\n/);
  const channels: ParsedChannel[] = [];

  let pendingMeta: {
    tvgId: string;
    name: string;
    groupTitle: string;
    logoUrl: string | null;
  } | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === '#EXTM3U') continue;

    if (line.startsWith('#EXTINF:')) {
      const tvgIdMatch = line.match(/tvg-id="([^"]*)"/i);
      const tvgNameMatch = line.match(/tvg-name="([^"]*)"/i);
      const tvgLogoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const commaIndex = line.lastIndexOf(',');
      const titleAfterComma = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : '';

      const name = titleAfterComma || tvgNameMatch?.[1]?.trim() || `Channel ${channels.length + 1}`;
      pendingMeta = {
        tvgId: tvgIdMatch?.[1]?.trim() || `channel_${channels.length + 1}`,
        name,
        groupTitle: groupMatch?.[1]?.trim() || 'Sport',
        logoUrl: tvgLogoMatch?.[1]?.trim() || null,
      };
      continue;
    }

    if (!line.startsWith('#')) {
      let edgeHost = '';
      try {
        edgeHost = new URL(line).hostname;
      } catch {
        edgeHost = '';
      }

      const meta = pendingMeta ?? {
        tvgId: `channel_${channels.length + 1}`,
        name: `Channel ${channels.length + 1}`,
        groupTitle: 'Sport',
        logoUrl: null,
      };

      channels.push({
        id: meta.tvgId || `ch-${channels.length + 1}`,
        tvgId: meta.tvgId,
        name: meta.name,
        groupTitle: meta.groupTitle,
        logoUrl: meta.logoUrl,
        streamUrl: line,
        edgeHost,
        order: channels.length + 1,
      });

      pendingMeta = null;
    }
  }

  return channels;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'bein-live-stream-server' });
  });

  app.get('/api/channels', async (_req: Request, res: Response) => {
    try {
      const m3uRaw = await fs.readFile(M3U_FILE_PATH, 'utf-8');
      const channels = parseM3uContent(m3uRaw);
      res.json({ channels, source: '/assets/aistudio/bein_10_0fce1d2f.m3u' });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load M3U channels';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/stream-probe', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url parameter' });
      return;
    }

    const startTime = Date.now();
    try {
      const { response, finalUrl } = await fetchWithSafeRedirects(rawUrl, 5000);
      const latencyMs = Date.now() - startTime;
      const contentType = response.headers.get('content-type') || '';

      if (!response.ok) {
        res.json({
          reachable: false,
          status: response.status,
          latencyMs,
          finalUrl,
          qualities: [],
          error: `HTTP ${response.status}`,
        });
        return;
      }

      const text = await response.text();
      const qualities: Array<{ resolution: string; bandwidth: number; label: string }> = [];

      const lines = text.split(/\r?\n/);
      for (const line of lines) {
        if (line.startsWith('#EXT-X-STREAM-INF:')) {
          const bwMatch = line.match(/BANDWIDTH=(\d+)/);
          const resMatch = line.match(/RESOLUTION=(\d+x\d+)/);
          const bandwidth = bwMatch ? Number(bwMatch[1]) : 0;
          const resolution = resMatch ? resMatch[1] : 'Adaptive';
          const height = resolution.includes('x') ? resolution.split('x')[1] : '';
          qualities.push({
            resolution,
            bandwidth,
            label: height ? `${height}p` : 'Stream',
          });
        }
      }

      res.json({
        reachable: true,
        status: response.status,
        latencyMs,
        finalUrl,
        contentType,
        isMasterPlaylist: qualities.length > 0,
        qualities,
      });
    } catch (error) {
      const latencyMs = Date.now() - startTime;
      res.json({
        reachable: false,
        status: 0,
        latencyMs,
        qualities: [],
        error: error instanceof Error ? error.message : 'Connection failed',
      });
    }
  });

  app.get('/api/stream-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing url query parameter' });
      return;
    }

    try {
      const { response: upstreamRes, finalUrl } = await fetchWithSafeRedirects(rawUrl, 12000);

      if (!upstreamRes.ok) {
        res.status(upstreamRes.status).json({
          error: `Upstream server responded with status ${upstreamRes.status}`,
        });
        return;
      }

      const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
      const pathnameLower = new URL(finalUrl).pathname.toLowerCase();
      const isPlaylist =
        pathnameLower.endsWith('.m3u8') ||
        pathnameLower.endsWith('.m3u') ||
        contentType.includes('mpegurl') ||
        contentType.includes('x-mpegurl');

      if (isPlaylist) {
        const text = await upstreamRes.text();
        const rewritten = rewriteHlsManifest(text, finalUrl);
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.send(rewritten);
        return;
      }

      const passthroughType = contentType || (pathnameLower.endsWith('.ts') ? 'video/mp2t' : 'application/octet-stream');
      res.setHeader('Content-Type', passthroughType);
      res.setHeader('Cache-Control', 'public, max-age=15');

      const contentLength = upstreamRes.headers.get('content-length');
      if (contentLength) {
        res.setHeader('Content-Length', contentLength);
      }

      if (!upstreamRes.body) {
        res.status(502).json({ error: 'Empty upstream stream body' });
        return;
      }

      const nodeStream = Readable.fromWeb(upstreamRes.body as unknown as import('node:stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Stream proxy failure';
      const status =
        message === 'INVALID_URL' ||
        message === 'UNSUPPORTED_PROTOCOL' ||
        message === 'DISALLOWED_HOST' ||
        message === 'DISALLOWED_IP'
          ? 400
          : 502;
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
    }
  });

  await fs.mkdir(TRANSCODE_BASE_DIR, { recursive: true });

  // Clean up idle transcode sessions automatically
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of activeTranscodeSessions.entries()) {
      if (now - session.lastAccess > 45000 || session.exited) {
        void cleanupTranscodeSession(id);
      }
    }
  }, 15000);
  cleanupTimer.unref();

  app.post('/api/transcode-hls/start', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const quality = typeof req.query.quality === 'string' ? req.query.quality : '';

    if (!rawUrl || !TRANSCODE_PRESETS[quality]) {
      res.status(400).json({ error: 'Invalid url or quality preset' });
      return;
    }

    try {
      const validated = await validateExternalStreamUrl(rawUrl);
      const preset = TRANSCODE_PRESETS[quality];

      // Cap concurrent active transcoders to keep server responsive
      if (activeTranscodeSessions.size >= 2) {
        const oldest = Array.from(activeTranscodeSessions.values()).sort(
          (a, b) => a.lastAccess - b.lastAccess
        )[0];
        if (oldest) {
          await cleanupTranscodeSession(oldest.id);
        }
      }

      const sessionId = crypto.randomUUID();
      const sessionDir = path.resolve(TRANSCODE_BASE_DIR, sessionId);
      if (!sessionDir.startsWith(TRANSCODE_BASE_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid session path' });
        return;
      }
      await fs.mkdir(sessionDir, { recursive: true });

      const playlistPath = path.join(sessionDir, 'playlist.m3u8');
      const segmentPattern = path.join(sessionDir, 'seg_%05d.ts');

      const ffmpegArgs = [
        '-loglevel',
        'error',
        '-user_agent',
        DEFAULT_USER_AGENT,
        '-rw_timeout',
        '10000000',
        '-i',
        validated.toString(),
        '-vf',
        `scale=-2:${preset.height}`,
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-tune',
        'zerolatency',
        '-profile:v',
        'baseline',
        '-level',
        '3.0',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        preset.videoBitrate,
        '-maxrate',
        preset.maxrate,
        '-bufsize',
        preset.bufsize,
        '-g',
        '50',
        '-sc_threshold',
        '0',
        '-c:a',
        'aac',
        '-b:a',
        preset.audioBitrate,
        '-ac',
        '2',
        '-f',
        'hls',
        '-hls_time',
        '2',
        '-hls_list_size',
        '6',
        '-hls_flags',
        'delete_segments+append_list+omit_endlist',
        '-hls_segment_filename',
        segmentPattern,
        playlistPath,
      ];

      const proc = spawn('ffmpeg', ffmpegArgs, { shell: false });
      const session: TranscodeSession = {
        id: sessionId,
        dir: sessionDir,
        process: proc,
        lastAccess: Date.now(),
        exited: false,
        exitError: null,
      };

      let stderrTail = '';
      proc.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString()).slice(-400);
      });

      proc.on('exit', (code) => {
        session.exited = true;
        if (code !== 0 && code !== null) {
          session.exitError = stderrTail.trim() || `FFmpeg exited with code ${code}`;
        }
      });

      activeTranscodeSessions.set(sessionId, session);

      // Wait up to 9s for first segment to be ready in playlist.m3u8
      const deadline = Date.now() + 9000;
      let ready = false;
      while (Date.now() < deadline) {
        if (session.exited) break;
        try {
          const content = await fs.readFile(playlistPath, 'utf-8');
          if (content.includes('.ts')) {
            ready = true;
            break;
          }
        } catch {
          // Not written yet
        }
        await new Promise((r) => setTimeout(r, 200));
      }

      if (!ready) {
        const reason = session.exitError || 'Upstream stream did not produce segments in time';
        await cleanupTranscodeSession(sessionId);
        res.status(502).json({ error: reason });
        return;
      }

      res.json({
        sessionId,
        quality,
        playlistUrl: `/api/transcode-hls/${sessionId}/playlist.m3u8`,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Transcode start failed';
      const status =
        message === 'INVALID_URL' ||
        message === 'UNSUPPORTED_PROTOCOL' ||
        message === 'DISALLOWED_HOST' ||
        message === 'DISALLOWED_IP'
          ? 400
          : 502;
      res.status(status).json({ error: message });
    }
  });

  app.get('/api/transcode-hls/:sessionId/:fileName', async (req: Request, res: Response) => {
    const sessionId = String(req.params.sessionId || '');
    const fileName = String(req.params.fileName || '');

    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID' });
      return;
    }

    if (!/^(playlist\.m3u8|seg_\d{5}\.ts)$/.test(fileName)) {
      res.status(400).json({ error: 'Invalid file name' });
      return;
    }

    const session = activeTranscodeSessions.get(sessionId);
    if (!session) {
      res.status(404).json({ error: 'Transcode session expired' });
      return;
    }

    session.lastAccess = Date.now();
    const targetPath = path.resolve(session.dir, fileName);
    if (!targetPath.startsWith(session.dir + path.sep)) {
      res.status(403).json({ error: 'Forbidden path' });
      return;
    }

    try {
      if (fileName === 'playlist.m3u8') {
        const text = await fs.readFile(targetPath, 'utf-8');
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.send(text);
        return;
      }

      const data = await fs.readFile(targetPath);
      res.setHeader('Content-Type', 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=10');
      res.send(data);
    } catch {
      res.status(404).json({ error: 'Segment not found' });
    }
  });

  app.post('/api/transcode-hls/:sessionId/stop', async (req: Request, res: Response) => {
    const sessionId = String(req.params.sessionId || '');
    if (/^[0-9a-f-]{36}$/i.test(sessionId)) {
      await cleanupTranscodeSession(sessionId);
    }
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
