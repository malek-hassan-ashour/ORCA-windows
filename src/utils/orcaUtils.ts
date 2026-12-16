export const HYPE_PLAYLISTS = [
  'OLXuPDPDe3URMWBdmS4_jxdqVF08DAlAXWQ',
  'OLd7LoUR1ndxIsyTJ_5pK4tvrWBcvkewBLg',
  'OLNUaVf-BhE20xpEEdOmnxF6oyKQwpN1tBQ',
  'OLUZ2nAWnPVwwoXomaTvbFi1Cje8td4Z0zg',
  'OLewrgOzMLeOADYzQ1ewNeqtPlJP20RE_Zg',
  'OLbXum44nJ19cZmR7GxDm5rF_Nj_coRoO5g',
  'OLPPB3977IfFUtPW8213fFOsf2lmAWfahDg',
  'OLZyZj8vWFMkIOGlFzyKuFlLA2PY42VhRuA'
];

export function getRandomHypePlaylist(): string {
  return HYPE_PLAYLISTS[Math.floor(Math.random() * HYPE_PLAYLISTS.length)];
}

export function parseBackendUrl(baseUrl: string, rawUrl?: string | null): string {
  if (!rawUrl) return '';
  let url = rawUrl.trim();
  if (url.startsWith('//')) {
    url = 'https:' + url;
  }
  if (url.startsWith('/')) {
    return baseUrl.replace(/\/+$/, '') + url;
  }
  if (/^https?:\/\//i.test(url)) {
    const schemeIdx = url.indexOf('://');
    const pathStart = url.indexOf('/', schemeIdx + 3);
    if (pathStart !== -1) {
      return baseUrl.replace(/\/+$/, '') + url.slice(pathStart);
    }
    return baseUrl.replace(/\/+$/, '');
  }
  return url;
}

export function toPlayableMediaUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
    return rawUrl;
  }
  return `/api/media?url=${encodeURIComponent(rawUrl)}`;
}

export function toDownloadMediaUrl(rawUrl: string, filename: string): string {
  return `/api/media?url=${encodeURIComponent(rawUrl)}&download=1&filename=${encodeURIComponent(filename)}`;
}

export function toThumbnailUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:') || rawUrl.startsWith('./')) {
    return rawUrl;
  }
  // Proxy http:// or backend-proxied thumbnails via /api/media so HTTPS preview & CORS never block them
  if (rawUrl.startsWith('http://') || rawUrl.includes('/thumbnail/') || rawUrl.includes('/thumb_proxy') || rawUrl.includes('/minipicty') || rawUrl.includes('/channel_icon/')) {
    return `/api/media?url=${encodeURIComponent(rawUrl)}`;
  }
  return rawUrl;
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 1) return '';
  const secs = Math.floor(totalSeconds);
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  const seconds = secs % 60;
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${minutes}:${pad(seconds)}`;
}

export function parseDurationSeconds(duration?: string | null): number {
  if (!duration) return -1;
  const trimmed = duration.trim();
  if (!trimmed) return -1;
  if (trimmed.startsWith('P')) {
    let total = 0;
    let cur = 0;
    let has = false;
    const start = trimmed.length > 1 && trimmed[1] === 'T' ? 2 : 1;
    for (let i = start; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch >= '0' && ch <= '9') {
        cur = cur * 10 + Number(ch);
        has = true;
      } else if (has) {
        if (ch === 'D') total += cur * 86400;
        else if (ch === 'H') total += cur * 3600;
        else if (ch === 'M') total += cur * 60;
        else if (ch === 'S') total += cur;
        cur = 0;
        has = false;
      }
    }
    return total > 0 ? total : -1;
  }
  const parts = trimmed.split(':').map((p) => Number(p.trim()));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return -1;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 1 && parts[0] > 0) return parts[0];
  return -1;
}

export function parseTextCount(str?: string | null): number {
  if (!str) return 0;
  let countStr = str.trim().toUpperCase();
  if (!countStr) return 0;
  let mult = 1;
  if (countStr.endsWith('K')) {
    mult = 1000;
    countStr = countStr.slice(0, -1);
  } else if (countStr.endsWith('M')) {
    mult = 1000000;
    countStr = countStr.slice(0, -1);
  } else if (countStr.endsWith('B')) {
    mult = 1000000000;
    countStr = countStr.slice(0, -1);
  }
  const num = Number(countStr.replace(/[^0-9.]/g, ''));
  return Number.isFinite(num) ? Math.round(num * mult) : 0;
}

export function parseRelativeDate(relativeDate?: string | null): number | null {
  if (!relativeDate) return null;
  const cleaned = relativeDate.toLowerCase().trim().replace(/\s*\(edited\)/g, '');
  let input = cleaned;
  if (input.endsWith('ago')) input = input.slice(0, -3).trim();
  else if (input.endsWith('назад')) input = input.slice(0, -5).trim();
  else {
    const parsed = Date.parse(relativeDate);
    return Number.isFinite(parsed) ? parsed : null;
  }

  const m = input.match(/(\d+)\s*([a-zа-яё]+)$/);
  if (!m) return null;
  const amount = Number(m[1]);
  const unit = m[2];
  if (!Number.isFinite(amount) || !unit) return null;

  const d = new Date();
  if (['month', 'months', 'месяц', 'месяца', 'месяцев', 'mo'].includes(unit)) d.setMonth(d.getMonth() - amount);
  else if (['year', 'years', 'год', 'года', 'лет', 'y'].includes(unit)) d.setFullYear(d.getFullYear() - amount);
  else if (['day', 'days', 'день', 'дня', 'дней', 'd'].includes(unit)) d.setDate(d.getDate() - amount);
  else if (['week', 'weeks', 'неделю', 'недели', 'недель', 'w'].includes(unit)) d.setDate(d.getDate() - amount * 7);
  else if (['hour', 'hours', 'час', 'часа', 'часов', 'h'].includes(unit)) d.setHours(d.getHours() - amount);
  else if (['minute', 'minutes', 'минуту', 'минуты', 'минут', 'm'].includes(unit)) d.setMinutes(d.getMinutes() - amount);
  else d.setSeconds(d.getSeconds() - amount);
  return d.getTime();
}

export function decodeHtmlEntities(text?: string | null): string {
  if (!text) return '';
  if (!text.includes('&')) return text;
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#x?[0-9a-fA-F]+);/g, (full, entity: string) => {
    switch (entity) {
      case 'amp':
        return '&';
      case 'lt':
        return '<';
      case 'gt':
        return '>';
      case 'quot':
        return '"';
      case 'apos':
        return "'";
      case 'nbsp':
        return ' ';
      default: {
        if (entity.startsWith('#')) {
          const hex = entity[1] === 'x' || entity[1] === 'X';
          const code = Number.parseInt(hex ? entity.slice(2) : entity.slice(1), hex ? 16 : 10);
          if (Number.isFinite(code) && code > 0) {
            return String.fromCodePoint(code);
          }
        }
        return full;
      }
    }
  });
}

export function cleanHtml(html?: string | null): string {
  if (!html) return '';
  let out = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>(.*?)<\/a>/gi, (_m, href: string, inner: string) => {
      const cleanInner = cleanHtml(inner).trim();
      const decodedHref = decodeHtmlEntities(href);
      if (decodedHref.includes('/hashtag/') || ((decodedHref.includes('youtube.com') || decodedHref.includes('youtu.be')) && (decodedHref.includes('t=') || decodedHref.includes('time_continue=')))) {
        return cleanInner;
      }
      if (/^(https?:\/\/|www\.)/i.test(cleanInner) || (cleanInner.includes('.') && !cleanInner.includes(' '))) {
        return decodedHref;
      }
      return cleanInner ? `${cleanInner} (${decodedHref})` : decodedHref;
    })
    .replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(out).trim();
}

export function isYouTubeBlockingError(message?: string | null): boolean {
  if (!message) return false;
  return (
    message.includes('bot') ||
    message.includes('protect') ||
    message.includes('page') ||
    message.includes('Companion') ||
    message.includes('YouTube is currently trying to block')
  );
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  const patterns = [
    /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*&)?v=([a-zA-Z0-9_-]{11})/,
    /(?:https?:\/\/)?(?:www\.)?youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/
  ];
  for (const p of patterns) {
    const m = trimmed.match(p);
    if (m && m[1]) return m[1];
  }
  return null;
}

export function isValidHttpUrl(url: string): boolean {
  const t = url.trim();
  if (!t || t.length > 512 || /[\s\x00-\x1f\x7f]/.test(t)) return false;
  try {
    const parsed = new URL(t);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}
