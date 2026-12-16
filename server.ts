import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Readable } from 'node:stream';
import {
  testBackendInstance,
  ytChannel,
  ytPopular,
  ytSearch,
  ytShorts,
  ytSuggestions,
  ytVideoDetails
} from './electron/ytDirectEngine.mjs';
import {
  testBackendInstance,
  ytChannel,
  ytPopular,
  ytSearch,
  ytShorts,
  ytSuggestions,
  ytVideoDetails
} from './electron/ytDirectEngine.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_PUBLIC_KEY_BASE64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYehYxS+rpIPIdRL9mYVEAk4KF5dPr7se/NknAo2BG5viAwQKlnJ1QXElM9zAHGbpDQh4U2rCiTTf7863YT9CGA==';

const USER_AGENT = 'ORCA-Web/1.1.0 (notPipe-compatible)';

function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === '169.254.169.254' || lower === 'metadata.google.internal') {
    return true;
  }
  return false;
}

function validateRemoteUrl(raw: unknown, httpsOnly = false): URL {
  if (typeof raw !== 'string' || raw.trim().length === 0 || raw.length > 2048) {
    throw new Error('Invalid URL');
  }
  const parsed = new URL(raw.trim());
  if (httpsOnly && parsed.protocol !== 'https:') {
    throw new Error('URL must use HTTPS');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Unsupported URL protocol');
  }
  if (!parsed.hostname || isBlockedHost(parsed.hostname)) {
    throw new Error('Blocked or invalid URL host');
  }
  return parsed;
}

function buildSignatureUrl(jsonUrl: string): string {
  const qIdx = jsonUrl.indexOf('?');
  if (qIdx >= 0) {
    return `${jsonUrl.slice(0, qIdx)}.sig${jsonUrl.slice(qIdx)}`;
  }
  return `${jsonUrl}.sig`;
}

function verifyEcdsaP256(payload: Buffer, sigBase64: string): boolean {
  try {
    const spkiDer = Buffer.from(DEFAULT_PUBLIC_KEY_BASE64, 'base64');
    const publicKey = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
    const sigBytes = Buffer.from(sigBase64.replace(/\s+/g, ''), 'base64');
    if (sigBytes.length === 0) return false;
    return crypto.verify('sha256', payload, publicKey, sigBytes);
  } catch {
    return false;
  }
}

export async function createOrcaApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'ORCA', version: '1.1.0' });
  });

  app.get('/api/geo', async (_req, res) => {
    const providers = [
      { url: 'https://ipwho.is/', codeKey: 'country_code', nameKey: 'country', successKey: 'success' },
      { url: 'https://ipapi.co/json/', codeKey: 'country_code', nameKey: 'country_name', successKey: null }
    ];

    for (const p of providers) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3800);
        const resp = await fetch(p.url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: controller.signal
        });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const data = (await resp.json()) as Record<string, unknown>;
        if (p.successKey && data[p.successKey] === false) continue;
        const codeVal = data[p.codeKey];
        const nameVal = data[p.nameKey];
        const rawCode = typeof codeVal === 'string' ? codeVal.trim().toUpperCase() : '';
        if (/^[A-Z]{2}$/.test(rawCode)) {
          const rawName = typeof nameVal === 'string' ? nameVal.trim() : rawCode;
          res.json({ ok: true, countryCode: rawCode, countryName: rawName || rawCode });
          return;
        }
      } catch {
        // Try fallback provider
      }
    }
    res.status(502).json({ ok: false, error: 'IP geolocation failed' });
  });

  app.post('/api/instances/remote', async (req, res) => {
    try {
      const { url, currentVersion = 1 } = req.body as { url?: string; currentVersion?: number };
      const jsonUrl = validateRemoteUrl(url, true).toString();
      const sigUrl = buildSignatureUrl(jsonUrl);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const [jsonResp, sigResp] = await Promise.all([
        fetch(jsonUrl, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal }),
        fetch(sigUrl, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal })
      ]);
      clearTimeout(timer);

      if (!jsonResp.ok) {
        res.status(502).json({ error: `Instance list fetch failed (HTTP ${jsonResp.status})` });
        return;
      }
      if (!sigResp.ok) {
        res.status(502).json({ error: `Missing detached signature (.sig) (HTTP ${sigResp.status})` });
        return;
      }

      const jsonBytes = Buffer.from(await jsonResp.arrayBuffer());
      const sigText = (await sigResp.text()).trim();
      if (!verifyEcdsaP256(jsonBytes, sigText)) {
        res.status(403).json({ error: 'Invalid ECDSA P-256 instance list signature' });
        return;
      }

      const parsed = JSON.parse(jsonBytes.toString('utf8')) as Record<string, unknown>;
      const payloadVersion = Number(parsed.version ?? parsed.timestamp ?? 0);
      if (!Number.isFinite(payloadVersion) || payloadVersion <= 0) {
        res.status(400).json({ error: 'Missing or invalid payload version' });
        return;
      }
      if (payloadVersion < Number(currentVersion || 1)) {
        res.status(409).json({
          error: `Rejected older instance list version (${payloadVersion} < ${currentVersion})`
        });
        return;
      }

      res.json({
        version: payloadVersion,
        invidious: Array.isArray(parsed.invidious) ? parsed.invidious : [],
        yt2009: Array.isArray(parsed.yt2009) ? parsed.yt2009 : [],
        piped: Array.isArray(parsed.piped) ? parsed.piped : [],
        typetype: Array.isArray(parsed.typetype) ? parsed.typetype : [],
        ytapilegacy: Array.isArray(parsed.ytapilegacy) ? parsed.ytapilegacy : []
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verification failed';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/instances/test', async (req, res) => {
    try {
      const { items } = req.body as { items?: Array<{ kind: string; url: string }> };
      const list = Array.isArray(items) ? items.slice(0, 30) : [];
      const results = await Promise.all(list.map((item) => testBackendInstance(item.kind as never, item.url)));
      res.json({ ok: true, results });
    } catch (err) {
      res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Test failed' });
    }
  });

  app.get('/api/yt/popular', async (req, res) => {
    try {
      const region = typeof req.query.region === 'string' ? req.query.region : 'US';
      const category = typeof req.query.category === 'string' ? req.query.category : 'local';
      const videos = await ytPopular(region, category);
      res.json({ ok: true, videos });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Popular failed' });
    }
  });

  app.get('/api/yt/search', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const shorts = req.query.shorts === '1';
      const videos = await ytSearch(q, shorts);
      res.json({ ok: true, videos });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Search failed' });
    }
  });

  app.get('/api/yt/suggestions', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const suggestions = await ytSuggestions(q);
    res.json({ ok: true, suggestions });
  });

  app.get('/api/yt/video/:id', async (req, res) => {
    try {
      const video = await ytVideoDetails(req.params.id);
      res.json({ ok: true, video });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Video lookup failed' });
    }
  });

  app.get('/api/yt/channel/:id', async (req, res) => {
    try {
      const channel = await ytChannel(req.params.id);
      res.json({ ok: true, channel });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Channel lookup failed' });
    }
  });

  app.get('/api/yt/shorts', async (req, res) => {
    try {
      const page = Number(req.query.page ?? 1) || 1;
      const items = await ytShorts(page);
      res.json({ ok: true, items });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : 'Shorts lookup failed' });
    }
  });

  app.post('/api/proxy', async (req, res) => {
    try {
      const {
        url,
        method = 'GET',
        headers = {},
        body,
        timeoutMs = 15000,
        resolveRedirect = false,
        sseArtifact = false
      } = req.body as {
        url?: string;
        method?: string;
        headers?: Record<string, string>;
        body?: string;
        timeoutMs?: number;
        resolveRedirect?: boolean;
        sseArtifact?: boolean;
      };

      const target = validateRemoteUrl(url, false);
      const upperMethod = String(method || 'GET').toUpperCase();
      const safeHeaders: Record<string, string> = {
        'User-Agent': USER_AGENT
      };

      for (const [k, v] of Object.entries(headers || {})) {
        if (typeof v === 'string' && k.toLowerCase() !== 'host' && k.toLowerCase() !== 'content-length') {
          safeHeaders[k] = v;
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(Math.max(Number(timeoutMs) || 15000, 2000), 65000));

      const fetchInit: RequestInit = {
        method: upperMethod,
        headers: safeHeaders,
        redirect: resolveRedirect ? 'manual' : 'follow',
        signal: controller.signal
      };

      if (body !== undefined && upperMethod !== 'GET' && upperMethod !== 'HEAD') {
        fetchInit.body = body;
      }

      const upstream = await fetch(target.toString(), fetchInit);

      if (resolveRedirect) {
        clearTimeout(timer);
        if (upstream.status >= 300 && upstream.status < 400) {
          const location = upstream.headers.get('location');
          if (location) {
            const resolved = new URL(location, target).toString();
            res.json({ ok: true, status: upstream.status, redirectUrl: resolved });
            return;
          }
        }
        if (upstream.ok) {
          res.json({ ok: true, status: upstream.status, redirectUrl: upstream.url || target.toString() });
          return;
        }
        res.status(upstream.status).json({ ok: false, status: upstream.status, error: `HTTP ${upstream.status}` });
        return;
      }

      if (sseArtifact) {
        if (!upstream.ok || !upstream.body) {
          clearTimeout(timer);
          res.status(upstream.status || 502).json({ error: `SSE job stream failed (HTTP ${upstream.status})` });
          return;
        }
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let foundUrl: string | null = null;
        let jobError: string | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonText = line.slice(5).trim();
            if (!jsonText) continue;
            try {
              const eventJson = JSON.parse(jsonText) as { status?: string; artifactUrl?: string; error?: string };
              if (eventJson.status === 'done' && eventJson.artifactUrl) {
                foundUrl = eventJson.artifactUrl;
                break;
              } else if (eventJson.status === 'error' || eventJson.status === 'failed') {
                jobError = eventJson.error || 'Download job failed';
                break;
              }
            } catch {
              // Ignore partial/non-JSON SSE frames
            }
          }
          if (foundUrl || jobError) break;
        }
        clearTimeout(timer);
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        if (foundUrl) {
          res.json({ ok: true, artifactUrl: foundUrl });
          return;
        }
        res.status(502).json({ ok: false, error: jobError || 'Downloader stream ended without artifact URL' });
        return;
      }

      const text = await upstream.text();
      clearTimeout(timer);
      res.status(upstream.status).json({
        ok: upstream.ok,
        status: upstream.status,
        contentType: upstream.headers.get('content-type') || 'text/plain',
        finalUrl: upstream.url,
        body: text
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upstream request failed';
      const isTimeout = err instanceof Error && (err.name === 'AbortError' || msg.toLowerCase().includes('timeout'));
      res.status(isTimeout ? 504 : 502).json({ ok: false, timeout: isTimeout, error: msg });
    }
  });

  app.get('/api/media', async (req, res) => {
    try {
      const rawUrl = req.query.url;
      const target = validateRemoteUrl(rawUrl, false);
      const isDownload = req.query.download === '1';
      const rawName = typeof req.query.filename === 'string' ? req.query.filename : 'orca-video.mp4';
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120) || 'orca-video.mp4';

      const headers: Record<string, string> = {
        'User-Agent': USER_AGENT
      };
      if (typeof req.headers.range === 'string') {
        headers.Range = req.headers.range;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const upstream = await fetch(target.toString(), {
        headers,
        redirect: 'follow',
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).send(`Media upstream error (${upstream.status})`);
        return;
      }

      res.status(upstream.status);
      const copyHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control'];
      for (const h of copyHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502);
        res.end();
      });
      nodeStream.pipe(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Media proxy error';
      res.status(400).send(msg);
    }
  });

  const distDir = path.join(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' || process.env.ORCA_ELECTRON === '1';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

export async function startServer(port = Number(process.env.PORT) || 3000): Promise<http.Server> {
  const app = await createOrcaApp();
  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`ORCA server listening on http://0.0.0.0:${port}`);
      resolve(server);
    });
  });
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  startServer();
}
