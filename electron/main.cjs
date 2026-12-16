const { app, BrowserWindow, shell } = require('electron');
const path = require('node:path');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { Readable } = require('node:stream');
const express = require('express');

const DEFAULT_PUBLIC_KEY_BASE64 =
  'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEYehYxS+rpIPIdRL9mYVEAk4KF5dPr7se/NknAo2BG5viAwQKlnJ1QXElM9zAHGbpDQh4U2rCiTTf7863YT9CGA==';
const USER_AGENT = 'ORCA-Desktop/1.1.0 (Windows)';

function validateRemoteUrl(raw, httpsOnly = false) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 2048) {
    throw new Error('Invalid URL');
  }
  const parsed = new URL(raw.trim());
  if (httpsOnly && parsed.protocol !== 'https:') throw new Error('URL must use HTTPS');
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('Unsupported protocol');
  const host = parsed.hostname.toLowerCase();
  if (!host || host === '169.254.169.254' || host === 'metadata.google.internal') {
    throw new Error('Blocked host');
  }
  return parsed;
}

function verifyEcdsaP256(payload, sigBase64) {
  try {
    const spkiDer = Buffer.from(DEFAULT_PUBLIC_KEY_BASE64, 'base64');
    const publicKey = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
    const sigBytes = Buffer.from(sigBase64.replace(/\s+/g, ''), 'base64');
    return sigBytes.length > 0 && crypto.verify('sha256', payload, publicKey, sigBytes);
  } catch {
    return false;
  }
}

function createDesktopServer() {
  const serverApp = express();
  serverApp.use(express.json({ limit: '2mb' }));

  serverApp.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'ORCA', version: '1.1.0', platform: 'win32' });
  });

  serverApp.get('/api/geo', async (_req, res) => {
    const providers = [
      { url: 'https://ipwho.is/', codeKey: 'country_code', nameKey: 'country', successKey: 'success' },
      { url: 'https://ipapi.co/json/', codeKey: 'country_code', nameKey: 'country_name', successKey: null }
    ];
    for (const p of providers) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3800);
        const resp = await fetch(p.url, { headers: { 'User-Agent': USER_AGENT }, signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) continue;
        const data = await resp.json();
        if (p.successKey && data[p.successKey] === false) continue;
        const code = typeof data[p.codeKey] === 'string' ? data[p.codeKey].trim().toUpperCase() : '';
        if (/^[A-Z]{2}$/.test(code)) {
          return res.json({ ok: true, countryCode: code, countryName: data[p.nameKey] || code });
        }
      } catch {}
    }
    res.status(502).json({ ok: false, error: 'IP geolocation failed' });
  });

  serverApp.post('/api/instances/remote', async (req, res) => {
    try {
      const { url, currentVersion = 1 } = req.body || {};
      const jsonUrl = validateRemoteUrl(url, true).toString();
      const qIdx = jsonUrl.indexOf('?');
      const sigUrl = qIdx >= 0 ? `${jsonUrl.slice(0, qIdx)}.sig${jsonUrl.slice(qIdx)}` : `${jsonUrl}.sig`;
      const [jsonResp, sigResp] = await Promise.all([
        fetch(jsonUrl, { headers: { 'User-Agent': USER_AGENT } }),
        fetch(sigUrl, { headers: { 'User-Agent': USER_AGENT } })
      ]);
      if (!jsonResp.ok || !sigResp.ok) return res.status(502).json({ error: 'Instance update fetch failed' });
      const jsonBytes = Buffer.from(await jsonResp.arrayBuffer());
      const sigText = (await sigResp.text()).trim();
      if (!verifyEcdsaP256(jsonBytes, sigText)) return res.status(403).json({ error: 'Invalid ECDSA P-256 signature' });
      const parsed = JSON.parse(jsonBytes.toString('utf8'));
      const payloadVersion = Number(parsed.version ?? parsed.timestamp ?? 0);
      if (!payloadVersion || payloadVersion < Number(currentVersion || 1)) {
        return res.status(409).json({ error: 'Invalid or older instance list version' });
      }
      res.json({
        version: payloadVersion,
        invidious: parsed.invidious || [],
        yt2009: parsed.yt2009 || [],
        piped: parsed.piped || [],
        typetype: parsed.typetype || [],
        ytapilegacy: parsed.ytapilegacy || []
      });
    } catch (err) {
      res.status(400).json({ error: err.message || 'Verification failed' });
    }
  });

  serverApp.post('/api/instances/test', async (req, res) => {
    try {
      const { testBackendInstance } = await import('./ytDirectEngine.mjs');
      const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 30) : [];
      const results = await Promise.all(items.map((item) => testBackendInstance(item.kind, item.url)));
      res.json({ ok: true, results });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message || 'Test failed' });
    }
  });

  serverApp.get('/api/yt/popular', async (req, res) => {
    try {
      const { ytPopular } = await import('./ytDirectEngine.mjs');
      const videos = await ytPopular(req.query.region || 'US', req.query.category || 'local');
      res.json({ ok: true, videos });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  serverApp.get('/api/yt/search', async (req, res) => {
    try {
      const { ytSearch } = await import('./ytDirectEngine.mjs');
      const videos = await ytSearch(req.query.q || '', req.query.shorts === '1');
      res.json({ ok: true, videos });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  serverApp.get('/api/yt/suggestions', async (req, res) => {
    const { ytSuggestions } = await import('./ytDirectEngine.mjs');
    const suggestions = await ytSuggestions(req.query.q || '');
    res.json({ ok: true, suggestions });
  });

  serverApp.get('/api/yt/video/:id', async (req, res) => {
    try {
      const { ytVideoDetails } = await import('./ytDirectEngine.mjs');
      const video = await ytVideoDetails(req.params.id);
      res.json({ ok: true, video });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  serverApp.get('/api/yt/channel/:id', async (req, res) => {
    try {
      const { ytChannel } = await import('./ytDirectEngine.mjs');
      const channel = await ytChannel(req.params.id);
      res.json({ ok: true, channel });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  serverApp.get('/api/yt/shorts', async (req, res) => {
    try {
      const { ytShorts } = await import('./ytDirectEngine.mjs');
      const items = await ytShorts(Number(req.query.page || 1) || 1);
      res.json({ ok: true, items });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  serverApp.post('/api/proxy', async (req, res) => {
    try {
      const { url, method = 'GET', headers = {}, body, timeoutMs = 15000, resolveRedirect = false, sseArtifact = false } = req.body || {};
      const target = validateRemoteUrl(url, false);
      const upperMethod = String(method || 'GET').toUpperCase();
      const safeHeaders = { 'User-Agent': USER_AGENT };
      for (const [k, v] of Object.entries(headers || {})) {
        if (typeof v === 'string' && k.toLowerCase() !== 'host' && k.toLowerCase() !== 'content-length') {
          safeHeaders[k] = v;
        }
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(Math.max(Number(timeoutMs) || 15000, 2000), 65000));
      const upstream = await fetch(target.toString(), {
        method: upperMethod,
        headers: safeHeaders,
        redirect: resolveRedirect ? 'manual' : 'follow',
        body: body !== undefined && upperMethod !== 'GET' && upperMethod !== 'HEAD' ? body : undefined,
        signal: controller.signal
      });

      if (resolveRedirect) {
        clearTimeout(timer);
        if (upstream.status >= 300 && upstream.status < 400 && upstream.headers.get('location')) {
          return res.json({ ok: true, status: upstream.status, redirectUrl: new URL(upstream.headers.get('location'), target).toString() });
        }
        if (upstream.ok) return res.json({ ok: true, status: upstream.status, redirectUrl: upstream.url || target.toString() });
        return res.status(upstream.status).json({ ok: false, status: upstream.status, error: `HTTP ${upstream.status}` });
      }

      if (sseArtifact) {
        if (!upstream.ok || !upstream.body) {
          clearTimeout(timer);
          return res.status(upstream.status || 502).json({ error: 'SSE stream failed' });
        }
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let foundUrl = null;
        let jobError = null;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            try {
              const evt = JSON.parse(line.slice(5).trim());
              if (evt.status === 'done' && evt.artifactUrl) {
                foundUrl = evt.artifactUrl;
                break;
              }
              if (evt.status === 'error' || evt.status === 'failed') {
                jobError = evt.error || 'Job failed';
                break;
              }
            } catch {}
          }
          if (foundUrl || jobError) break;
        }
        clearTimeout(timer);
        try { await reader.cancel(); } catch {}
        if (foundUrl) return res.json({ ok: true, artifactUrl: foundUrl });
        return res.status(502).json({ ok: false, error: jobError || 'Missing artifactUrl' });
      }

      const text = await upstream.text();
      clearTimeout(timer);
      res.status(upstream.status).json({ ok: upstream.ok, status: upstream.status, body: text });
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message || 'Upstream failed' });
    }
  });

  serverApp.get('/api/media', async (req, res) => {
    try {
      const target = validateRemoteUrl(req.query.url, false);
      const isDownload = req.query.download === '1';
      const safeName = String(req.query.filename || 'orca-video.mp4').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 120);
      const headers = { 'User-Agent': USER_AGENT };
      if (typeof req.headers.range === 'string') headers.Range = req.headers.range;
      const upstream = await fetch(target.toString(), { headers, redirect: 'follow' });
      if (!upstream.ok && upstream.status !== 206) return res.status(upstream.status).send(`HTTP ${upstream.status}`);
      res.status(upstream.status);
      for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }
      if (isDownload) res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      if (!upstream.body) return res.end();
      Readable.fromWeb(upstream.body).pipe(res);
    } catch (err) {
      res.status(400).send(err.message);
    }
  });

  const distDir = path.join(__dirname, '..', 'dist');
  if (fs.existsSync(distDir)) {
    serverApp.use(express.static(distDir));
    serverApp.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return new Promise((resolve) => {
    const srv = serverApp.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      resolve({ server: srv, port: addr.port });
    });
  });
}

let mainWindow = null;
let backendServer = null;

async function createWindow() {
  const { server, port } = await createDesktopServer();
  backendServer = server;

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 420,
    minHeight: 620,
    title: 'ORCA',
    backgroundColor: '#0A0A0A',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'public', 'assets', 'aistudio', 'ic_launcher_round_c1bef4d7.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (backendServer) backendServer.close();
  if (process.platform !== 'darwin') app.quit();
});
