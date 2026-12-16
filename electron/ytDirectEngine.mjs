const YT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
  Cookie: 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg'
};

function parseCountText(raw) {
  if (!raw || typeof raw !== 'string') return -1;
  const upper = raw.toUpperCase().trim();
  let mult = 1;
  if (upper.includes('B')) mult = 1_000_000_000;
  else if (upper.includes('M')) mult = 1_000_000;
  else if (upper.includes('K')) mult = 1_000;
  const num = Number(upper.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(num)) return -1;
  return Math.round(num * mult);
}

function extractInitialData(html) {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const sub = html.slice(idx + marker.length);
    const end = sub.indexOf(';</script>');
    if (end !== -1) {
      try {
        return JSON.parse(sub.slice(0, end));
      } catch {
        // try next
      }
    }
  }
  return null;
}

function parseLockup(lm) {
  const id =
    lm?.contentId ||
    lm?.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId ||
    '';
  if (!id || !/^[a-zA-Z0-9_-]{11}$/.test(id)) return null;

  const meta = lm?.metadata?.lockupMetadataViewModel;
  const title =
    meta?.title?.content ||
    lm?.rendererContext?.accessibilityContext?.label ||
    '';
  const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];

  let channel = '';
  let views = -1;
  for (const r of rows) {
    for (const p of r.metadataParts || []) {
      const txt = p?.text?.content || '';
      if (!txt) continue;
      const lower = txt.toLowerCase();
      if (lower.includes('view') || lower.includes('مشاهدة')) {
        views = parseCountText(txt);
      } else if (!channel && !lower.includes('ago') && !lower.includes('قبل')) {
        channel = txt;
      }
    }
  }

  let duration = '';
  const overlays = lm?.contentImage?.thumbnailViewModel?.overlays || [];
  for (const ov of overlays) {
    const badge = ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text;
    if (badge && /^[0-9:]+$/.test(String(badge).trim())) {
      duration = String(badge).trim();
      break;
    }
  }

  const channelId =
    meta?.image?.decoratedAvatarViewModel?.rendererContext?.commandContext?.onTap?.innertubeCommand?.browseEndpoint
      ?.browseId || '';
  const channelIcon =
    meta?.image?.decoratedAvatarViewModel?.avatar?.avatarViewModel?.image?.sources?.[0]?.url || '';

  return {
    id,
    title: String(title || id),
    thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    channel,
    channelIcon,
    channelId,
    duration,
    views,
    publishedAt: null
  };
}

function collectVideosFromData(node, out = [], seen = new Set(), shortsOnly = false) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) collectVideosFromData(item, out, seen, shortsOnly);
    return out;
  }

  const sl = node.shortsLockupViewModel;
  if (sl) {
    const id = sl.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || '';
    if (id && /^[a-zA-Z0-9_-]{11}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      const title = sl.overlayMetadata?.primaryText?.content || sl.accessibilityText || id;
      const views = parseCountText(sl.overlayMetadata?.secondaryText?.content || '');
      out.push({
        id,
        title: String(title),
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        channel: '',
        channelIcon: '',
        channelId: '',
        duration: '0:30',
        views,
        publishedAt: null,
        isShort: true
      });
    }
  }

  if (!shortsOnly) {
    const vr =
      node.videoRenderer ||
      node.gridVideoRenderer ||
      node.compactVideoRenderer ||
      node.playlistVideoRenderer ||
      node.reelItemRenderer;
    if (vr && vr.videoId && /^[a-zA-Z0-9_-]{11}$/.test(vr.videoId) && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const id = vr.videoId;
      const title =
        vr.title?.runs?.map((r) => r.text).join('') ||
        vr.title?.simpleText ||
        vr.headline?.simpleText ||
        id;
      const channel =
        vr.ownerText?.runs?.[0]?.text ||
        vr.longBylineText?.runs?.[0]?.text ||
        vr.shortBylineText?.runs?.[0]?.text ||
        '';
      const channelId =
        vr.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
        vr.longBylineText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ||
        '';
      const channelIcon =
        vr.channelThumbnailSupportedRenderers?.channelThumbnailWithLinkRenderer?.thumbnail?.thumbnails?.[0]?.url ||
        vr.channelThumbnail?.thumbnails?.[0]?.url ||
        '';
      const duration = vr.lengthText?.simpleText || '';
      const views = parseCountText(vr.viewCountText?.simpleText || vr.shortViewCountText?.simpleText || '');
      out.push({
        id,
        title: String(title),
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        channel,
        channelIcon,
        channelId,
        duration,
        views,
        publishedAt: null
      });
    }

    if (node.lockupViewModel) {
      const parsed = parseLockup(node.lockupViewModel);
      if (parsed && !seen.has(parsed.id)) {
        seen.add(parsed.id);
        out.push(parsed);
      }
    }
  }

  for (const val of Object.values(node)) {
    collectVideosFromData(val, out, seen, shortsOnly);
  }
  return out;
}

async function fetchYtHtml(url, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { headers: YT_HEADERS, redirect: 'follow', signal: controller.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return await resp.text();
  } finally {
    clearTimeout(timer);
  }
}

export async function ytSearch(query, shortsOnly = false) {
  const q = String(query || '').trim() || 'trending';
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${shortsOnly ? '&sp=EgIYAQ%253D%253D' : ''}`;
  const html = await fetchYtHtml(url);
  const data = extractInitialData(html);
  if (!data) return [];
  const videos = collectVideosFromData(data, [], new Set(), shortsOnly);
  if (shortsOnly && videos.length === 0) {
    return collectVideosFromData(data, [], new Set(), false).filter((v) => {
      const parts = String(v.duration || '').split(':').map(Number);
      if (parts.length === 2) return parts[0] * 60 + parts[1] <= 180;
      return true;
    });
  }
  return videos;
}

export async function ytPopular(region = 'US', category = 'local') {
  const qMap = {
    music: 'top music videos official',
    gaming: 'gaming trending gameplay',
    movies: 'official movie trailers 2026',
    tech: 'technology hardware review',
    global: 'popular videos worldwide',
    local: region && region !== 'GLOBAL' ? `trending ${region}` : 'trending videos'
  };
  return ytSearch(qMap[category] || qMap.local);
}

export async function ytSuggestions(query) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(query)}`,
      { headers: { 'User-Agent': YT_HEADERS['User-Agent'] }, signal: controller.signal }
    );
    if (!resp.ok) return [];
    const arr = await resp.json();
    return Array.isArray(arr?.[1]) ? arr[1].map(String) : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function ytVideoDetails(videoId) {
  const html = await fetchYtHtml(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
  const data = extractInitialData(html);
  const related = data ? collectVideosFromData(data, [], new Set([videoId])) : [];

  const contents = data?.contents?.twoColumnWatchNextResults?.results?.results?.contents || [];
  let title = '';
  let views = -1;
  let channel = '';
  let channelId = '';
  let channelIcon = '';
  let description = '';
  let subscribers = -1;

  for (const item of contents) {
    if (item?.videoPrimaryInfoRenderer) {
      const p = item.videoPrimaryInfoRenderer;
      title = p.title?.runs?.map((r) => r.text).join('') || title;
      const vText =
        p.viewCount?.videoViewCountRenderer?.originalViewCount ||
        p.viewCount?.videoViewCountRenderer?.viewCount?.simpleText ||
        '';
      if (vText) {
        const digits = String(vText).replace(/[^0-9]/g, '');
        if (digits) views = Number(digits);
      }
    }
    if (item?.videoSecondaryInfoRenderer) {
      const s = item.videoSecondaryInfoRenderer;
      const owner = s.owner?.videoOwnerRenderer;
      if (owner) {
        channel = owner.title?.runs?.[0]?.text || channel;
        channelId =
          owner.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId || channelId;
        const thumbs = owner.thumbnail?.thumbnails || [];
        channelIcon = thumbs[thumbs.length - 1]?.url || channelIcon;
        subscribers = parseCountText(owner.subscriberCountText?.simpleText || '');
      }
      if (s.attributedDescription?.content) {
        description = s.attributedDescription.content;
      } else if (Array.isArray(s.description?.runs)) {
        description = s.description.runs.map((r) => r.text).join('');
      }
    }
  }

  if (!title) {
    try {
      const oe = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`
      );
      if (oe.ok) {
        const oj = await oe.json();
        title = oj.title || videoId;
        channel = channel || oj.author_name || '';
      }
    } catch {
      // ignore
    }
  }

  return {
    id: videoId,
    title: title || videoId,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    channel,
    channelIcon,
    channelId,
    duration: '',
    durationSeconds: 0,
    views,
    publishedAt: null,
    description,
    likes: -1,
    subscribers,
    url: null,
    related: related.slice(0, 20),
    comments: null
  };
}

export async function ytChannel(idOrHandle) {
  const pathUrl = idOrHandle.startsWith('UC')
    ? `https://www.youtube.com/channel/${encodeURIComponent(idOrHandle)}/videos`
    : idOrHandle.startsWith('@')
    ? `https://www.youtube.com/${encodeURIComponent(idOrHandle)}/videos`
    : `https://www.youtube.com/@${encodeURIComponent(idOrHandle)}/videos`;

  const html = await fetchYtHtml(pathUrl);
  const data = extractInitialData(html);
  const meta = data?.metadata?.channelMetadataRenderer;
  const pageHeader = data?.header?.pageHeaderRenderer?.content?.pageHeaderViewModel;

  const title =
    meta?.title ||
    data?.header?.c4TabbedHeaderRenderer?.title ||
    pageHeader?.title?.dynamicTextViewModel?.text?.content ||
    idOrHandle;
  const thumbnail =
    meta?.avatar?.thumbnails?.[0]?.url ||
    data?.header?.c4TabbedHeaderRenderer?.avatar?.thumbnails?.[0]?.url ||
    '';
  const banner =
    data?.header?.c4TabbedHeaderRenderer?.banner?.thumbnails?.[0]?.url ||
    pageHeader?.banner?.imageBannerViewModel?.image?.sources?.[0]?.url ||
    '';
  const description = meta?.description || '';
  const channelId = meta?.externalId || idOrHandle;

  const videos = (data ? collectVideosFromData(data) : []).map((v) => ({
    ...v,
    channel: v.channel || title,
    channelId
  }));

  return {
    id: channelId,
    title,
    thumbnail,
    banner,
    description,
    subscribers: -1,
    videos
  };
}

export async function ytShorts(page = 1) {
  const query = page > 1 ? '#youtubeshorts' : '#shorts';
  const html = await fetchYtHtml(`https://www.youtube.com/hashtag/${page > 1 ? 'youtubeshorts' : 'shorts'}`);
  const data = extractInitialData(html);
  let items = data ? collectVideosFromData(data, [], new Set(), true) : [];
  if (items.length === 0) {
    items = await ytSearch(query, true);
  }
  return items.map((v) => ({
    video: v,
    durationSeconds: 30,
    verifiedShort: true,
    regionCode: 'GLOBAL',
    sourceBackend: 'YouTubeDirect'
  }));
}

export async function testBackendInstance(kind, rawEntry) {
  const [baseUrl] = String(rawEntry || '').split(',', 2).map((s) => s.trim().replace(/\/+$/, ''));
  if (!baseUrl) return { entry: rawEntry, ok: false, status: 0, latencyMs: 0, error: 'Empty URL' };

  let testPath = '/api/v1/stats';
  if (kind === 'piped') testPath = '/trending?region=US';
  else if (kind === 'invidious') testPath = '/api/v1/trending?region=US';
  else if (kind === 'ytapilegacy') testPath = '/get_top_videos.php';
  else if (kind === 'yt2009') testPath = '/';
  else if (kind === 'typetype') testPath = '/api/suggestions?query=a&service=0';

  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(`${baseUrl}${testPath}`, {
      headers: { 'User-Agent': 'ORCA-HealthCheck/1.1.0' },
      signal: controller.signal
    });
    const latencyMs = Date.now() - start;
    clearTimeout(timer);
    return { entry: rawEntry, ok: resp.ok, status: resp.status, latencyMs };
  } catch (err) {
    clearTimeout(timer);
    return {
      entry: rawEntry,
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      error: err instanceof Error ? err.message : 'Unreachable'
    };
  }
}
