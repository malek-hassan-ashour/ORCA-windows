export class ContentUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContentUnavailableError';
  }
}

export class DeadInstanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DeadInstanceError';
  }
}

export class HttpStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpStatusError';
    this.status = status;
  }
}

interface ProxyRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  params?: Record<string, string>;
}

export function buildUrl(baseUrl: string, path: string, params?: Record<string, string>): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${cleanBase}${cleanPath}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) {
        url.searchParams.set(k, v);
      }
    }
  }
  return url.toString();
}

export async function fetchDirectYt<T = unknown>(path: string): Promise<T> {
  const res = await fetch(path);
  const data = (await res.json()) as T & { ok?: boolean; error?: string };
  if (!res.ok || data.ok === false) {
    throw new Error(data.error || `Direct fallback HTTP ${res.status}`);
  }
  return data;
}

export async function proxyText(baseUrl: string, path: string, opts: ProxyRequestOptions = {}): Promise<string> {
  const fullUrl = buildUrl(baseUrl, path, opts.params);
  let res: Response;
  try {
    res = await fetch('/api/proxy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: fullUrl,
        method: opts.method ?? 'GET',
        headers: opts.headers ?? {},
        body: opts.body,
        timeoutMs: opts.timeoutMs ?? 9000
      })
    });
  } catch (err) {
    throw new DeadInstanceError(err instanceof Error ? err.message : 'Network connection failed');
  }

  const data = (await res.json()) as {
    ok?: boolean;
    status?: number;
    timeout?: boolean;
    error?: string;
    body?: string;
  };

  if (!res.ok || !data.ok) {
    if (res.status === 504 || res.status === 502 || data.timeout) {
      throw new DeadInstanceError(data.error || `Upstream failure (${res.status})`);
    }
    const status = data.status ?? res.status;
    throw new HttpStatusError(status, data.error || `HTTP ${status}`);
  }
  return data.body ?? '';
}

export async function proxyJson<T = unknown>(
  baseUrl: string,
  path: string,
  opts: ProxyRequestOptions = {}
): Promise<T> {
  const text = await proxyText(baseUrl, path, opts);
  return JSON.parse(text) as T;
}

export async function proxyRedirectUrl(
  baseUrl: string,
  path: string,
  timeoutMs = 15000
): Promise<string> {
  const fullUrl = buildUrl(baseUrl, path);
  const res = await fetch('/api/proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: fullUrl,
      method: 'GET',
      timeoutMs,
      resolveRedirect: true
    })
  });
  const data = (await res.json()) as { ok?: boolean; redirectUrl?: string; error?: string; timeout?: boolean };
  if (!res.ok || !data.ok || !data.redirectUrl) {
    if (res.status === 504 || res.status === 502 || data.timeout) {
      throw new DeadInstanceError(data.error || 'Redirect timeout');
    }
    throw new Error(data.error || 'Failed to resolve stream URL');
  }
  return data.redirectUrl;
}

export async function proxySseArtifact(
  baseUrl: string,
  path: string,
  timeoutMs = 45000
): Promise<string> {
  const fullUrl = buildUrl(baseUrl, path);
  const res = await fetch('/api/proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: fullUrl,
      method: 'GET',
      headers: { Accept: 'text/event-stream' },
      timeoutMs,
      sseArtifact: true
    })
  });
  const data = (await res.json()) as { ok?: boolean; artifactUrl?: string; error?: string; timeout?: boolean };
  if (!res.ok || !data.ok || !data.artifactUrl) {
    if (res.status === 504 || data.timeout) {
      throw new DeadInstanceError(data.error || 'Job timed out');
    }
    throw new Error(data.error || 'Failed to retrieve artifact URL');
  }
  return data.artifactUrl;
}
