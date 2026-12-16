import type {
  Account,
  AuthPrompt,
  BackendKind,
  ChannelDetails,
  ChannelSummary,
  CommentItem,
  ConvertCodec,
  ShortVideoItem,
  VideoDetails,
  VideoInfo
} from '../types/orca';
import {
  cleanHtml,
  decodeHtmlEntities,
  formatDuration,
  getRandomHypePlaylist,
  isYouTubeBlockingError,
  parseBackendUrl,
  parseDurationSeconds,
  parseRelativeDate,
  parseTextCount,
  toThumbnailUrl
} from '../utils/orcaUtils';
import {
  ContentUnavailableError,
  HttpStatusError,
  proxyJson,
  proxyRedirectUrl,
  proxySseArtifact,
  proxyText
} from './httpProxy';

export const REGIONAL_CATEGORIES = {
  LOCAL: 'local',
  GLOBAL: 'global',
  MUSIC: 'music',
  GAMING: 'gaming',
  MOVIES: 'movies',
  TECH: 'tech'
} as const;

export const SORT_MODES = {
  TRENDING: 'trending',
  NEWEST: 'newest',
  MOST_VIEWED: 'most_viewed'
} as const;

export function verifyShortCandidate(
  video: VideoInfo | null,
  explicitShortFlag: boolean,
  rawUrl: string,
  fromShortsSearch: boolean,
  regionCode: string,
  sourceBackend: string
): ShortVideoItem | null {
  if (!video || !video.id) return null;
  const durationSeconds = parseDurationSeconds(video.duration);
  const titleLower = (video.title || '').toLowerCase();
  const hasHashtag = titleLower.includes('#shorts') || titleLower.includes('#youtubeshorts');
  const hasShortsPath = rawUrl.toLowerCase().includes('/shorts/');

  if (durationSeconds >= 1 && durationSeconds <= 180) {
    if (explicitShortFlag || hasShortsPath || fromShortsSearch || hasHashtag || durationSeconds <= 65) {
      return {
        video,
        durationSeconds,
        verifiedShort: true,
        regionCode: regionCode || 'GLOBAL',
        sourceBackend
      };
    }
    return null;
  }

  if (durationSeconds <= 0 && (explicitShortFlag || hasShortsPath)) {
    return {
      video,
      durationSeconds: 0,
      verifiedShort: true,
      regionCode: regionCode || 'GLOBAL',
      sourceBackend
    };
  }
  return null;
}

export function deduplicateShorts(items: ShortVideoItem[]): ShortVideoItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (!item?.video?.id || seen.has(item.video.id)) return false;
    seen.add(item.video.id);
    return true;
  });
}

function stripHost(url: string): string {
  return url.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

export interface BackendClient {
  kind: BackendKind;
  name: string;
  host: string;
  baseUrl: string;
  supportsAllQualities: boolean;
  supportsMetadata: boolean;
  supportsRegional: boolean;
  supportsConversion: boolean;
  supportsChannelApi: boolean;
  getPopularVideos?: () => Promise<VideoInfo[]>;
  search?: (q: string) => Promise<VideoInfo[]>;
  searchSuggestions?: (q: string) => Promise<string[]>;
  getVideo?: (id: string) => Promise<VideoDetails>;
  getVideoUrl: (id: string, quality: string, timeoutMs?: number) => Promise<string>;
  getConvUrl?: (id: string, codec: ConvertCodec) => Promise<string>;
  getRelated?: (id: string) => Promise<VideoInfo[]>;
  getComments?: (id: string) => Promise<CommentItem[]>;
  getChannel?: (id: string) => Promise<ChannelDetails>;
  getChannelIcon?: (id: string) => Promise<string>;
  getChannelVideos?: (id: string, sort: number) => Promise<VideoInfo[]>;
  getRegionalTrending?: (regionCode: string, category: string) => Promise<VideoInfo[]>;
  searchSorted?: (query: string, sortBy: string, regionCode: string) => Promise<VideoInfo[]>;
  getShortsCandidates?: (regionCode: string, page: number) => Promise<ShortVideoItem[]>;
}

// ============================================================================
// Invidious Client
// ============================================================================
export function createInvidiousClient(baseUrl: string): BackendClient {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const VIDEO_THUMB = 4;
  const AUTHOR_THUMB = 2;

  const thumbOf = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

  const parseVideoObj = (j: Record<string, any>): VideoInfo | null => {
    if (!j) return null;
    const type = String(j.type ?? 'video');
    if (type !== 'video' && type !== 'shortVideo' && type.length > 0) return null;
    const videoId = String(j.videoId ?? '');
    if (!videoId) return null;

    let thumbUrl = thumbOf(videoId);
    if (Array.isArray(j.videoThumbnails) && j.videoThumbnails.length > 0) {
      const idx = Math.min(VIDEO_THUMB, j.videoThumbnails.length - 1);
      const raw = j.videoThumbnails[idx]?.url;
      if (raw) thumbUrl = toThumbnailUrl(parseBackendUrl(cleanBase, raw));
    }

    let authorThumb = '';
    if (Array.isArray(j.authorThumbnails) && j.authorThumbnails.length > 0) {
      const idx = Math.min(AUTHOR_THUMB, j.authorThumbnails.length - 1);
      const raw = j.authorThumbnails[idx]?.url;
      if (raw) authorThumb = toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, raw));
    }

    const pubSec = Number(j.published ?? 0);
    let views = Number(j.viewCount ?? -1);
    if (views < 0 && j.viewCountText) views = parseTextCount(j.viewCountText);

    return {
      id: videoId,
      title: String(j.title ?? ''),
      thumbnail: thumbUrl,
      channel: String(j.author ?? ''),
      channelIcon: authorThumb,
      channelId: String(j.authorId ?? ''),
      duration: formatDuration(Number(j.lengthSeconds ?? 0)),
      views,
      publishedAt: pubSec > 0 ? pubSec * 1000 : null
    };
  };

  return {
    kind: 'invidious',
    name: 'Invidious',
    host: stripHost(cleanBase),
    baseUrl: cleanBase,
    supportsAllQualities: false,
    supportsMetadata: true,
    supportsRegional: true,
    supportsConversion: false,
    supportsChannelApi: false,

    async getPopularVideos() {
      const json = await proxyJson<{ videos?: any[] }>(cleanBase, `/api/v1/playlists/${getRandomHypePlaylist()}`);
      return (json.videos ?? []).map(parseVideoObj).filter((v): v is VideoInfo => v !== null);
    },

    async search(q) {
      const arr = await proxyJson<any[]>(cleanBase, '/api/v1/search', {
        params: { q, type: 'video' }
      });
      return arr.map(parseVideoObj).filter((v): v is VideoInfo => v !== null);
    },

    async searchSuggestions(q) {
      const json = await proxyJson<{ suggestions?: string[] }>(cleanBase, '/api/v1/search/suggestions', {
        params: { q }
      });
      return Array.isArray(json.suggestions) ? json.suggestions : [];
    },

    async getVideo(id) {
      const json = await proxyJson<Record<string, any>>(cleanBase, `/api/v1/videos/${id}`, {
        params: { local: 'true' }
      });
      if (json.error && !isYouTubeBlockingError(json.error)) {
        throw new ContentUnavailableError(String(json.error));
      }
      const related: VideoInfo[] = (json.recommendedVideos ?? []).map((j: any) => ({
        id: String(j.videoId ?? ''),
        title: String(j.title ?? ''),
        thumbnail: j.videoThumbnails?.[Math.min(VIDEO_THUMB, (j.videoThumbnails?.length ?? 1) - 1)]?.url
          ? toThumbnailUrl(parseBackendUrl(cleanBase, j.videoThumbnails[Math.min(VIDEO_THUMB, j.videoThumbnails.length - 1)].url))
          : thumbOf(j.videoId),
        channel: String(j.author ?? ''),
        channelIcon: '',
        channelId: String(j.authorId ?? ''),
        duration: formatDuration(Number(j.lengthSeconds ?? 0)),
        views: parseTextCount(j.viewCountText),
        publishedAt: j.published ? Date.parse(j.published) || null : null
      }));

      const streamUrl = json.formatStreams?.[0]?.url ? parseBackendUrl(cleanBase, json.formatStreams[0].url) : null;
      return {
        id,
        title: String(json.title ?? ''),
        thumbnail: json.videoThumbnails?.[Math.min(VIDEO_THUMB, (json.videoThumbnails?.length ?? 1) - 1)]?.url
          ? toThumbnailUrl(parseBackendUrl(cleanBase, json.videoThumbnails[Math.min(VIDEO_THUMB, json.videoThumbnails.length - 1)].url))
          : thumbOf(id),
        channel: String(json.author ?? ''),
        channelIcon: json.authorThumbnails?.[Math.min(AUTHOR_THUMB, (json.authorThumbnails?.length ?? 1) - 1)]?.url
          ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, json.authorThumbnails[Math.min(AUTHOR_THUMB, json.authorThumbnails.length - 1)].url))
          : '',
        channelId: String(json.authorId ?? ''),
        duration: formatDuration(Number(json.lengthSeconds ?? 0)),
        durationSeconds: Number(json.lengthSeconds ?? 0),
        views: Number(json.viewCount ?? 0),
        publishedAt: json.published ? Number(json.published) * 1000 : null,
        description: String(json.description ?? ''),
        likes: Number(json.likeCount ?? -1),
        subscribers: parseTextCount(json.subCountText),
        url: streamUrl,
        related,
        comments: null
      };
    },

    async getVideoUrl(id) {
      const json = await proxyJson<Record<string, any>>(cleanBase, `/api/v1/videos/${id}`, {
        params: { local: 'true' }
      });
      const url = json.formatStreams?.[0]?.url;
      if (!url) throw new Error('No Invidious formatStreams available');
      return parseBackendUrl(cleanBase, url);
    },

    async getComments(id) {
      const json = await proxyJson<{ comments?: any[] }>(cleanBase, `/api/v1/comments/${id}`);
      return (json.comments ?? []).map((j) => {
        const rawThumb = j.authorThumbnail || j.authorThumbnails?.[0]?.url || '';
        return {
          author: String(j.author ?? ''),
          thumbnail: rawThumb ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, rawThumb)) : '',
          content: String(j.content ?? ''),
          publishedAt: j.published ? Number(j.published) * 1000 : null,
          authorId: String(j.authorId ?? '')
        };
      });
    },

    async getRelated(id) {
      const v = await this.getVideo!(id);
      return v.related;
    },

    async getChannel(id) {
      let resolvedId = id;
      if (!id.startsWith('UC')) {
        const srch = await proxyJson<any[]>(cleanBase, '/api/v1/search', {
          params: { q: id, type: 'channel' }
        });
        if (srch[0]?.authorId) resolvedId = srch[0].authorId;
      }
      const json = await proxyJson<Record<string, any>>(cleanBase, `/api/v1/channels/${resolvedId}`);
      if (json.error) throw new ContentUnavailableError('Channel unavailable');
      const banners = json.authorBanners ?? [];
      const banner = banners[0]?.url
        ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, String(banners[0].url).replace('w2560', 'w900')))
        : '';
      const thumb = json.authorThumbnails?.[Math.min(AUTHOR_THUMB, (json.authorThumbnails?.length ?? 1) - 1)]?.url
        ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, json.authorThumbnails[Math.min(AUTHOR_THUMB, json.authorThumbnails.length - 1)].url))
        : '';

      return {
        id: resolvedId,
        title: String(json.author ?? ''),
        thumbnail: thumb,
        banner,
        description: String(json.description ?? ''),
        subscribers: Number(json.subCount ?? 0),
        videos: (json.latestVideos ?? []).map(parseVideoObj).filter((v: VideoInfo | null): v is VideoInfo => v !== null)
      };
    },

    async getChannelIcon(id) {
      if (id.startsWith('UC')) {
        const json = await proxyJson<any>(cleanBase, `/api/v1/channels/${id}`);
        const url = json.authorThumbnails?.[Math.min(AUTHOR_THUMB, (json.authorThumbnails?.length ?? 1) - 1)]?.url;
        return url ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, url)) : '';
      }
      const arr = await proxyJson<any[]>(cleanBase, '/api/v1/search', { params: { q: id, type: 'channel' } });
      const url = arr[0]?.authorThumbnails?.[Math.min(AUTHOR_THUMB, (arr[0]?.authorThumbnails?.length ?? 1) - 1)]?.url;
      return url ? toThumbnailUrl(parseBackendUrl(`${cleanBase}/ggpht`, url)) : '';
    },

    async getChannelVideos(id, sort) {
      const json = await proxyJson<{ error?: string; videos?: any[] }>(cleanBase, `/api/v1/channels/${id}/videos`, {
        params: { sort_by: sort === 1 ? 'popular' : 'newest' }
      });
      if (json.error && !isYouTubeBlockingError(json.error)) throw new ContentUnavailableError(json.error);
      let videos = (json.videos ?? []).map(parseVideoObj).filter((v: VideoInfo | null): v is VideoInfo => v !== null);
      if (videos.length === 0 && sort !== 1 && id.startsWith('UC')) {
        const pjson = await proxyJson<{ videos?: any[] }>(cleanBase, `/api/v1/playlists/UU${id.slice(2)}`);
        videos = (pjson.videos ?? []).map(parseVideoObj).filter((v: VideoInfo | null): v is VideoInfo => v !== null);
      }
      return videos;
    },

    async getRegionalTrending(regionCode, category) {
      const params: Record<string, string> = {};
      if (regionCode && regionCode.trim().length === 2) params.region = regionCode.trim().toUpperCase();
      if (category === REGIONAL_CATEGORIES.MUSIC) params.type = 'Music';
      else if (category === REGIONAL_CATEGORIES.GAMING) params.type = 'Gaming';
      else if (category === REGIONAL_CATEGORIES.MOVIES) params.type = 'Movies';
      else params.type = 'Default';
      const arr = await proxyJson<any[]>(cleanBase, '/api/v1/trending', { params });
      return arr.map(parseVideoObj).filter((v): v is VideoInfo => v !== null);
    },

    async searchSorted(query, sortBy, regionCode) {
      const params: Record<string, string> = {
        q: query,
        type: 'video',
        sort_by:
          sortBy === SORT_MODES.NEWEST
            ? 'upload_date'
            : sortBy === SORT_MODES.MOST_VIEWED
            ? 'view_count'
            : 'relevance'
      };
      if (regionCode && regionCode.trim().length === 2) params.region = regionCode.trim().toUpperCase();
      const arr = await proxyJson<any[]>(cleanBase, '/api/v1/search', { params });
      return arr.map(parseVideoObj).filter((v): v is VideoInfo => v !== null);
    },

    async getShortsCandidates(regionCode, page) {
      const candidates: ShortVideoItem[] = [];
      if (page <= 1) {
        try {
          const trend = await proxyJson<any[]>(cleanBase, '/api/v1/trending', {
            params: regionCode?.length === 2 ? { region: regionCode.toUpperCase() } : {}
          });
          for (const j of trend) {
            const v = parseVideoObj(j);
            const item = verifyShortCandidate(v, Boolean(j.isShort), String(j.url ?? ''), false, regionCode, 'Invidious');
            if (item) candidates.push(item);
          }
        } catch {
          // continue to hashtag search
        }
      }
      const searchArr = await proxyJson<any[]>(cleanBase, '/api/v1/search', {
        params: {
          q: page > 1 ? '#youtubeshorts' : '#shorts',
          type: 'video',
          page: String(Math.max(1, page)),
          ...(regionCode?.length === 2 ? { region: regionCode.toUpperCase() } : {})
        }
      });
      for (const j of searchArr) {
        const v = parseVideoObj(j);
        const item = verifyShortCandidate(v, Boolean(j.isShort), String(j.url ?? ''), true, regionCode, 'Invidious');
        if (item) candidates.push(item);
      }
      return deduplicateShorts(candidates);
    }
  };
}

// ============================================================================
// Piped Client
// ============================================================================
export function createPipedClient(baseUrl: string, proxyUrl?: string): BackendClient {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanProxy = (proxyUrl || baseUrl).replace(/\/+$/, '');

  const extractId = (url = ''): string => {
    const vIdx = url.indexOf('v=');
    if (vIdx >= 0) {
      const rest = url.slice(vIdx + 2);
      const amp = rest.indexOf('&');
      return amp >= 0 ? rest.slice(0, amp) : rest;
    }
    const sIdx = url.indexOf('/shorts/');
    if (sIdx >= 0) {
      const rest = url.slice(sIdx + 8);
      const q = rest.indexOf('?');
      return q >= 0 ? rest.slice(0, q) : rest;
    }
    return url.length > 9 ? url.slice(9) : '';
  };

  const hasExplicitProxy = Boolean(proxyUrl && proxyUrl.trim());
  const thumbOf = (id: string, rawThumb?: string) => {
    if (rawThumb && /^https?:\/\//i.test(rawThumb)) {
      return toThumbnailUrl(rawThumb);
    }
    if (hasExplicitProxy) {
      return toThumbnailUrl(`${cleanProxy}/vi/${id}/mqdefault.jpg?host=i.ytimg.com&rewrite=false`);
    }
    return `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
  };

  const avatarOf = (raw = '') => {
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return toThumbnailUrl(raw);
    return toThumbnailUrl(parseBackendUrl(cleanProxy, raw.replace('-no-rw?host=', '-no-rj?host=') + '&rewrite=false'));
  };

  const parseItem = (j: any): VideoInfo | null => {
    if (!j) return null;
    const videoId = extractId(j.url);
    if (!videoId) return null;
    const uploaderUrl = String(j.uploaderUrl ?? '');
    return {
      id: videoId,
      title: String(j.title ?? ''),
      thumbnail: thumbOf(videoId, j.thumbnail),
      channel: String(j.uploaderName ?? ''),
      channelIcon: avatarOf(j.uploaderAvatar),
      channelId: uploaderUrl.length > 9 ? uploaderUrl.slice(9) : uploaderUrl,
      duration: formatDuration(Number(j.duration ?? 0)),
      views: Number(j.views ?? -1),
      publishedAt: Number(j.uploaded ?? 0) > 0 ? Number(j.uploaded) : null
    };
  };

  return {
    kind: 'piped',
    name: 'Piped',
    host: stripHost(cleanBase),
    baseUrl: cleanBase,
    supportsAllQualities: false,
    supportsMetadata: true,
    supportsRegional: true,
    supportsConversion: false,
    supportsChannelApi: false,

    async getPopularVideos() {
      const json = await proxyJson<{ relatedStreams?: any[] }>(cleanBase, `/playlists/${getRandomHypePlaylist()}`);
      return (json.relatedStreams ?? []).map(parseItem).filter((v): v is VideoInfo => v !== null);
    },

    async search(q) {
      const json = await proxyJson<{ items?: any[] }>(cleanBase, '/search', { params: { q, filter: 'videos' } });
      return (json.items ?? []).map(parseItem).filter((v): v is VideoInfo => v !== null);
    },

    async searchSuggestions(q) {
      const arr = await proxyJson<string[]>(cleanBase, '/suggestions', { params: { query: q } });
      return Array.isArray(arr) ? arr : [];
    },

    async getVideo(id) {
      const json = await proxyJson<Record<string, any>>(cleanBase, `/streams/${id}`);
      if (json.error && !isYouTubeBlockingError(json.message)) {
        throw new ContentUnavailableError(String(json.message || json.error));
      }
      const related = (json.relatedStreams ?? []).map(parseItem).filter((v: VideoInfo | null): v is VideoInfo => v !== null);
      const streams = json.videoStreams ?? [];
      const lastStream = streams[streams.length - 1]?.url;
      return {
        id,
        title: String(json.title ?? ''),
        thumbnail: thumbOf(id),
        channel: String(json.uploader ?? ''),
        channelIcon: avatarOf(json.uploaderAvatar),
        channelId: String(json.uploaderUrl ?? '').slice(9),
        duration: formatDuration(Number(json.duration ?? 0)),
        durationSeconds: Number(json.duration ?? 0),
        views: Number(json.views ?? 0),
        publishedAt: json.uploaded ? Number(json.uploaded) : null,
        description: cleanHtml(String(json.description ?? '')),
        likes: Number(json.likes ?? -1),
        subscribers: Number(json.uploaderSubscriberCount ?? 0),
        url: lastStream ? parseBackendUrl(cleanProxy, lastStream) : null,
        related,
        comments: null
      };
    },

    async getVideoUrl(id) {
      const json = await proxyJson<{ videoStreams?: any[] }>(cleanBase, `/streams/${id}`);
      const streams = json.videoStreams ?? [];
      const last = streams[streams.length - 1]?.url;
      if (!last) throw new Error('No Piped stream available');
      return parseBackendUrl(cleanProxy, last);
    },

    async getComments(id) {
      const json = await proxyJson<{ comments?: any[] }>(cleanBase, `/comments/${id}`);
      return (json.comments ?? []).map((j) => ({
        author: String(j.author ?? ''),
        thumbnail: avatarOf(j.thumbnail),
        content: cleanHtml(String(j.commentText ?? '')),
        publishedAt: parseRelativeDate(j.commentedTime),
        authorId: String(j.commentorUrl ?? '').slice(9)
      }));
    },

    async getRelated(id) {
      const v = await this.getVideo!(id);
      return v.related;
    },

    async getChannel(id) {
      let resolvedId = id;
      if (!id.startsWith('UC')) {
        const srch = await proxyJson<{ items?: any[] }>(cleanBase, '/search', { params: { q: id, filter: 'channels' } });
        if (srch.items?.[0]?.url) resolvedId = String(srch.items[0].url).slice(9);
      }
      const json = await proxyJson<Record<string, any>>(cleanBase, `/channel/${resolvedId}`);
      if (json.error) throw new ContentUnavailableError(String(json.message || json.error));
      const thumb = avatarOf(json.avatarUrl);
      const bannerRaw = String(json.bannerUrl ?? '').replace('w2560', 'w900').replace('-rw?host=', '-rj?host=');
      return {
        id: String(json.id ?? resolvedId),
        title: String(json.name ?? ''),
        thumbnail: thumb,
        banner: bannerRaw ? toThumbnailUrl(parseBackendUrl(cleanProxy, bannerRaw + '&rewrite=false')) : '',
        description: String(json.description ?? ''),
        subscribers: Number(json.subscriberCount ?? 0),
        videos: (json.relatedStreams ?? []).map(parseItem).filter((v: VideoInfo | null): v is VideoInfo => v !== null)
      };
    },

    async getChannelIcon(id) {
      if (id.startsWith('UC')) {
        const json = await proxyJson<{ avatarUrl?: string }>(cleanBase, `/channel/${id}`);
        return avatarOf(json.avatarUrl);
      }
      const json = await proxyJson<{ items?: any[] }>(cleanBase, '/search', { params: { q: id, filter: 'channels' } });
      return avatarOf(json.items?.[0]?.thumbnail);
    },

    async getChannelVideos(id, sort) {
      const json = await proxyJson<{ error?: string; message?: string; relatedStreams?: any[] }>(
        cleanBase,
        `/playlists/${sort === 0 ? 'UU' : 'UULP'}${id.slice(2)}`
      );
      if (json.error && !isYouTubeBlockingError(json.message)) {
        throw new ContentUnavailableError(String(json.message || json.error));
      }
      return (json.relatedStreams ?? []).map(parseItem).filter((v): v is VideoInfo => v !== null);
    },

    async getRegionalTrending(regionCode, category) {
      if (category === REGIONAL_CATEGORIES.MUSIC || category === REGIONAL_CATEGORIES.GAMING || category === REGIONAL_CATEGORIES.MOVIES) {
        return this.searchSorted!(category, SORT_MODES.TRENDING, regionCode);
      }
      const arr = await proxyJson<any[]>(cleanBase, '/trending', {
        params: regionCode?.length === 2 ? { region: regionCode.toUpperCase() } : {}
      });
      return arr.map(parseItem).filter((v): v is VideoInfo => v !== null);
    },

    async searchSorted(query, sortBy) {
      const list = await this.search!(query);
      if (sortBy === SORT_MODES.NEWEST) {
        return [...list].sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
      }
      if (sortBy === SORT_MODES.MOST_VIEWED) {
        return [...list].sort((a, b) => b.views - a.views);
      }
      return list;
    },

    async getShortsCandidates(regionCode, page) {
      const candidates: ShortVideoItem[] = [];
      if (page <= 1) {
        try {
          const trend = await proxyJson<any[]>(cleanBase, '/trending', {
            params: regionCode?.length === 2 ? { region: regionCode.toUpperCase() } : {}
          });
          for (const j of trend) {
            const item = verifyShortCandidate(parseItem(j), Boolean(j.isShort), String(j.url ?? ''), false, regionCode, 'Piped');
            if (item) candidates.push(item);
          }
        } catch {
          // continue
        }
      }
      const srch = await proxyJson<{ items?: any[] }>(cleanBase, '/search', {
        params: { q: page > 1 ? '#youtubeshorts' : '#shorts', filter: 'videos' }
      });
      for (const j of srch.items ?? []) {
        const item = verifyShortCandidate(parseItem(j), Boolean(j.isShort), String(j.url ?? ''), true, regionCode, 'Piped');
        if (item) candidates.push(item);
      }
      return deduplicateShorts(candidates);
    }
  };
}

// ============================================================================
// YtAPILegacy Client
// ============================================================================
export function createYtApiLegacyClient(baseUrl: string): BackendClient {
  const cleanBase = baseUrl.replace(/\/+$/, '');

  const parseIso8601ToSeconds = (duration?: string): number => {
    return parseDurationSeconds(duration);
  };

  return {
    kind: 'ytapilegacy',
    name: 'YtAPILegacy',
    host: stripHost(cleanBase),
    baseUrl: cleanBase,
    supportsAllQualities: true,
    supportsMetadata: true,
    supportsRegional: false,
    supportsConversion: true,
    supportsChannelApi: false,

    async getPopularVideos() {
      const arr = await proxyJson<any[]>(cleanBase, '/get_top_videos.php');
      return arr.map((j) => ({
        id: String(j.video_id ?? ''),
        title: String(j.title ?? ''),
        thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
        channel: String(j.author ?? ''),
        channelIcon: toThumbnailUrl(parseBackendUrl(cleanBase, j.channel_thumbnail)),
        channelId: '',
        duration: String(j.duration ?? ''),
        views: -1,
        publishedAt: null
      }));
    },

    async search(q) {
      const arr = await proxyJson<any[]>(cleanBase, '/get_search_videos.php', { params: { query: q } });
      return arr.map((j) => {
        const viewsStr = String(j.views ?? '').replace(/[^0-9]/g, '');
        return {
          id: String(j.video_id ?? ''),
          title: String(j.title ?? ''),
          thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
          channel: String(j.author ?? ''),
          channelIcon: toThumbnailUrl(parseBackendUrl(cleanBase, j.channel_thumbnail)),
          channelId: String(j.channel_id ?? ''),
          duration: String(j.duration ?? ''),
          views: viewsStr ? Number(viewsStr) : -1,
          publishedAt: parseRelativeDate(j.published)
        };
      });
    },

    async searchSuggestions(q) {
      const json = await proxyJson<{ suggestions?: any[] }>(cleanBase, '/get_search_suggestions.php', {
        params: { query: q }
      });
      return (json.suggestions ?? []).map((row) => (Array.isArray(row) ? String(row[0] ?? '') : String(row))).filter(Boolean);
    },

    async getVideo(id) {
      const j = await proxyJson<Record<string, any>>(cleanBase, '/get-ytvideo-info.php', { params: { video_id: id } });
      const title = String(j.title ?? '');
      const channel = String(j.author ?? '');
      if (!title && !channel) throw new ContentUnavailableError('Video unavailable');

      let publishedAt: number | null = null;
      if (j.published_at) {
        const parsed = Date.parse(String(j.published_at));
        publishedAt = Number.isFinite(parsed) ? parsed : parseRelativeDate(j.published_at);
      }

      const comments: CommentItem[] = (j.comments ?? []).map((c: any) => ({
        author: String(c.author ?? ''),
        thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, c.author_thumbnail)),
        content: String(c.text ?? ''),
        publishedAt: parseRelativeDate(c.published_at),
        authorId: String(c.author ?? '')
      }));

      const duration = String(j.duration ?? '');
      const length = j.length_seconds !== undefined ? Number(j.length_seconds) : parseIso8601ToSeconds(duration);
      const customUrl = j.channel_custom_url ? decodeURIComponent(String(j.channel_custom_url)) : channel;

      return {
        id,
        title,
        thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
        channel,
        channelIcon: toThumbnailUrl(parseBackendUrl(cleanBase, j.channel_thumbnail)),
        channelId: customUrl || channel,
        duration: duration.startsWith('P') ? formatDuration(length) : duration,
        durationSeconds: length,
        views: Number(String(j.views ?? 0).replace(/[^0-9]/g, '')) || 0,
        publishedAt,
        description: String(j.description ?? ''),
        likes: Number.isFinite(Number(j.likes)) ? Number(j.likes) : -1,
        subscribers: Number.isFinite(Number(j.subscriberCount)) ? Number(j.subscriberCount) : -1,
        url: `${cleanBase}/direct_url?video_id=${encodeURIComponent(id)}`,
        related: [],
        comments
      };
    },

    async getVideoUrl(id, quality) {
      return `${cleanBase}/direct_url?video_id=${encodeURIComponent(id)}&quality=${encodeURIComponent(quality)}`;
    },

    async getConvUrl(id, codec) {
      if (codec === 'h263') {
        return `${cleanBase}/direct_url?video_id=${encodeURIComponent(id)}&codec=h263`;
      }
      return `${cleanBase}/direct_url?video_id=${encodeURIComponent(id)}&codec=mpeg4`;
    },

    async getRelated(id) {
      const arr = await proxyJson<any[]>(cleanBase, '/get_related_videos.php', {
        params: { video_id: id },
        timeoutMs: 45000
      });
      return arr.map((j) => {
        const viewsNum = Number(j.views);
        return {
          id: String(j.video_id ?? ''),
          title: String(j.title ?? ''),
          thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
          channel: String(j.author ?? ''),
          channelIcon: toThumbnailUrl(parseBackendUrl(cleanBase, j.channel_thumbnail)),
          channelId: '',
          duration: '',
          views: Number.isFinite(viewsNum) ? viewsNum : -1,
          publishedAt: parseRelativeDate(j.published_at)
        };
      });
    },

    async getComments(id) {
      const j = await proxyJson<{ comments?: any[] }>(cleanBase, '/get-ytvideo-info.php', { params: { video_id: id } });
      return (j.comments ?? []).map((c) => ({
        author: String(c.author ?? ''),
        thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, c.author_thumbnail)),
        content: String(c.text ?? ''),
        publishedAt: parseRelativeDate(c.published_at),
        authorId: String(c.author ?? '')
      }));
    },

    async getChannel(id) {
      const path = id.startsWith('UC') ? '/get_author_videos_by_id.php' : '/get_author_videos.php';
      const params: Record<string, string> = id.startsWith('UC') ? { channel_id: id } : { author: id };
      const obj = await proxyJson<{ videos?: any[]; channel_info?: any }>(cleanBase, path, { params });
      const info = obj.channel_info ?? {};
      const thumb = String(info.thumbnail ?? '');
      const cid = thumb.includes('/') ? thumb.slice(thumb.lastIndexOf('/') + 1) : id;
      return {
        id: cid || id,
        title: String(info.title ?? id),
        thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, thumb)),
        banner: info.banner ? toThumbnailUrl(parseBackendUrl(cleanBase, String(info.banner).replace('w2560', 'w900'))) : '',
        description: String(info.description ?? ''),
        subscribers: Number.isFinite(Number(info.subscriber_count)) ? Number(info.subscriber_count) : -1,
        videos: (obj.videos ?? []).map((j) => ({
          id: String(j.video_id ?? ''),
          title: String(j.title ?? ''),
          thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
          channel: String(info.title ?? ''),
          channelIcon: '',
          channelId: cid || id,
          duration: String(j.duration ?? ''),
          views: Number(j.views ?? -1),
          publishedAt: parseRelativeDate(j.published_at)
        }))
      };
    },

    async getChannelIcon(id) {
      if (!id.startsWith('UC')) {
        const obj = await proxyJson<{ channel_info?: { thumbnail?: string } }>(cleanBase, '/get_author_videos.php', {
          params: { author: id }
        });
        return toThumbnailUrl(parseBackendUrl(cleanBase, obj.channel_info?.thumbnail));
      }
      return toThumbnailUrl(`${cleanBase}/channel_icon/${id}`);
    },

    async getChannelVideos(id, sort) {
      const json = await proxyJson<{ error?: string; videos?: any[] }>(
        cleanBase,
        `/playlist/${sort === 0 ? 'UU' : 'UULP'}${id.slice(2)}`
      );
      if (json.error) throw new ContentUnavailableError(json.error);
      return (json.videos ?? []).map((j) => {
        const viewsStr = String(j.views ?? '').replace(/[^0-9]/g, '');
        return {
          id: String(j.video_id ?? ''),
          title: String(j.title ?? ''),
          thumbnail: toThumbnailUrl(parseBackendUrl(cleanBase, j.thumbnail)),
          channel: '',
          channelIcon: '',
          channelId: id,
          duration: '',
          views: viewsStr ? Number(viewsStr) : -1,
          publishedAt: j.published_at ? Date.parse(j.published_at) || null : null
        };
      });
    },

    async getShortsCandidates(_regionCode, page) {
      const q = page > 1 ? '#youtubeshorts' : '#shorts';
      const raw = await this.search!(q);
      const out: ShortVideoItem[] = [];
      for (const v of raw) {
        const item = verifyShortCandidate(v, false, '', true, 'GLOBAL', 'YtAPILegacy');
        if (item) out.push(item);
      }
      return deduplicateShorts(out);
    }
  };
}

// ============================================================================
// TypeType Client
// ============================================================================
export function createTypeTypeClient(baseUrl: string): BackendClient {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const extractId = (str = '') => str.slice(Math.max(str.lastIndexOf('/'), str.lastIndexOf('=')) + 1);
  const ttProxy = (url?: string) => (url ? toThumbnailUrl(`${cleanBase}/api/proxy?url=${encodeURIComponent(url)}`) : '');
  const thumbOf = (id: string) => ttProxy(`https://i.ytimg.com/vi/${id}/mqdefault.jpg`);

  return {
    kind: 'typetype',
    name: 'TypeType',
    host: stripHost(cleanBase),
    baseUrl: cleanBase,
    supportsAllQualities: true,
    supportsMetadata: true,
    supportsRegional: false,
    supportsConversion: false,
    supportsChannelApi: true,

    async search(q) {
      const json = await proxyJson<{ items?: any[] }>(cleanBase, '/api/search', { params: { q, service: '0' } });
      return (json.items ?? []).map((j) => {
        const id = extractId(j.id);
        return {
          id,
          title: String(j.title ?? ''),
          thumbnail: thumbOf(id),
          channel: String(j.uploaderName ?? ''),
          channelIcon: ttProxy(j.uploaderAvatarUrl),
          channelId: extractId(j.uploaderUrl),
          duration: formatDuration(Number(j.duration ?? 0)),
          views: Number(j.viewCount ?? -1),
          publishedAt: Number(j.uploaded ?? 0) || null
        };
      });
    },

    async searchSuggestions(q) {
      const arr = await proxyJson<string[]>(cleanBase, '/api/suggestions', { params: { query: q, service: '0' } });
      return Array.isArray(arr) ? arr : [];
    },

    async getVideo(id) {
      const json = await proxyJson<Record<string, any>>(cleanBase, '/api/streams/youtube/sabr', {
        params: { url: `https://www.youtube.com/watch?v=${id}` }
      });
      const related: VideoInfo[] = (json.relatedStreams ?? []).map((j: any) => {
        const vid = extractId(j.id);
        return {
          id: vid,
          title: String(j.title ?? ''),
          thumbnail: thumbOf(vid),
          channel: String(j.uploaderName ?? ''),
          channelIcon: ttProxy(j.uploaderAvatarUrl),
          channelId: extractId(j.uploaderUrl),
          duration: formatDuration(Number(j.duration ?? 0)),
          views: Number(j.viewCount ?? -1),
          publishedAt: Number(j.uploaded ?? 0) || null
        };
      });
      return {
        id,
        title: String(json.title ?? ''),
        thumbnail: thumbOf(id),
        channel: String(json.uploaderName ?? ''),
        channelIcon: ttProxy(json.uploaderAvatarUrl),
        channelId: extractId(json.uploaderUrl),
        duration: formatDuration(Number(json.duration ?? 0)),
        durationSeconds: Number(json.duration ?? 0),
        views: Number(json.viewCount ?? 0),
        publishedAt: Number(json.uploaded ?? 0) || null,
        description: String(json.description ?? ''),
        likes: Number(json.likeCount ?? -1),
        subscribers: Number(json.uploaderSubscriberCount ?? 0),
        url: null,
        related,
        comments: null
      };
    },

    async getVideoUrl(id, quality, timeoutMs = 45000) {
      const bootstrap = await proxyJson<{ videoOnlyStreams?: any[] }>(
        cleanBase,
        '/api/streams/youtube/sabr/bootstrap',
        { params: { url: `https://www.youtube.com/watch?v=${id}` } }
      );
      const streams = bootstrap.videoOnlyStreams ?? [];
      let selectedItag: string | null = null;
      let selectedCodec: string | null = null;
      let selectedHeight = 0;
      let selectedFps = 30;
      const prefix = `${quality}p`;

      for (const s of streams) {
        const codec = String(s.codec ?? '');
        const res = String(s.resolution ?? '');
        if (!codec.startsWith('avc') || !res.startsWith(prefix)) continue;
        const pIdx = res.indexOf('p');
        const fps = pIdx !== -1 && pIdx + 1 < res.length ? Number(res.slice(pIdx + 1)) || 30 : 30;
        if (!selectedItag || fps <= 30) {
          selectedItag = String(s.itag ?? '');
          selectedCodec = codec;
          selectedHeight = Number(s.height ?? 0);
          selectedFps = fps;
          if (fps <= 30) break;
        }
      }

      if (!selectedItag) {
        const map: Record<string, [string, string]> = {
          '480': ['135', 'avc1.4d401f'],
          '720': ['136', 'avc1.4d401f'],
          '1080': ['137', 'avc1.640028']
        };
        [selectedItag, selectedCodec] = map[quality] ?? ['134', 'avc1.4d401e'];
        selectedFps = 30;
      }

      const job = await proxyJson<{ id: string }>(cleanBase, '/api/downloader/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: `https://www.youtube.com/watch?v=${id}`,
          options: {
            mode: 'video',
            quality,
            format: 'mp4',
            videoItag: selectedItag,
            height: selectedHeight,
            fps: selectedFps,
            videoCodec: selectedCodec,
            allowQualityFallback: false,
            sponsorBlock: false,
            sponsorBlockCategories: ['sponsor', 'intro'],
            thumbnailOnly: false,
            subtitles: { enabled: false, auto: false, embed: false, languages: ['en'], format: 'srt' }
          }
        })
      });
      const artifact = await proxySseArtifact(cleanBase, `/api/downloader/jobs/${job.id}/events`, timeoutMs);
      return parseBackendUrl(cleanBase, artifact);
    },

    async getRelated(id) {
      const v = await this.getVideo!(id);
      return v.related;
    },

    async getComments(id) {
      const json = await proxyJson<{ comments?: any[] }>(cleanBase, '/api/comments', {
        params: { url: `https://www.youtube.com/watch?v=${id}` }
      });
      return (json.comments ?? []).map((j) => ({
        author: String(j.author ?? ''),
        thumbnail: ttProxy(j.authorAvatarUrl),
        content: cleanHtml(String(j.text ?? '')),
        publishedAt: Number(j.publishedAt ?? 0) || null,
        authorId: extractId(j.authorUrl)
      }));
    },

    async getChannel(id) {
      const ytUrl = id.startsWith('UC') ? `https://www.youtube.com/channel/${id}` : `https://www.youtube.com/${id}`;
      const json = await proxyJson<Record<string, any>>(cleanBase, '/api/channel', { params: { url: ytUrl } });
      const videos: VideoInfo[] = (json.videos ?? []).map((j: any) => ({
        id: extractId(j.id),
        title: String(j.title ?? ''),
        thumbnail: ttProxy(j.thumbnailUrl),
        channel: String(json.name ?? ''),
        channelIcon: '',
        channelId: id,
        duration: formatDuration(Number(j.duration ?? 0)),
        views: Number(j.viewCount ?? -1),
        publishedAt: Number(j.uploaded ?? 0) || null
      }));
      return {
        id,
        title: String(json.name ?? ''),
        thumbnail: ttProxy(json.avatarUrl),
        banner: ttProxy(String(json.bannerUrl ?? '').replace('w2560', 'w900')),
        description: String(json.description ?? ''),
        subscribers: Number(json.subscriberCount ?? 0),
        videos
      };
    },

    async getChannelIcon(id) {
      const ch = await this.getChannel!(id);
      return ch.thumbnail;
    },

    async getChannelVideos(id, sort) {
      const json = await proxyJson<{ videos?: any[] }>(cleanBase, '/api/channel/page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: `https://www.youtube.com/channel/${id}`,
          nextpage: null,
          sort: sort === 1 ? 'popular' : 'latest'
        })
      });
      return (json.videos ?? []).map((j) => ({
        id: extractId(j.id),
        title: String(j.title ?? ''),
        thumbnail: ttProxy(j.thumbnailUrl),
        channel: '',
        channelIcon: '',
        channelId: id,
        duration: formatDuration(Number(j.duration ?? 0)),
        views: Number(j.viewCount ?? -1),
        publishedAt: Number(j.uploaded ?? 0) || null
      }));
    }
  };
}

// ============================================================================
// yt2009 Client (VideoStream + Conversion + ChannelApi + Auth)
// ============================================================================
export function createYt2009Client(baseUrl: string): BackendClient {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const thumbOf = (id: string) => toThumbnailUrl(`${cleanBase}/thumb_proxy?v=${id}`);
  const iconOf = (id?: string) => (id ? toThumbnailUrl(`${cleanBase}/minipicty?channel=${id}`) : '');

  return {
    kind: 'yt2009',
    name: 'yt2009',
    host: stripHost(cleanBase),
    baseUrl: cleanBase,
    supportsAllQualities: true,
    supportsMetadata: false,
    supportsRegional: false,
    supportsConversion: true,
    supportsChannelApi: true,

    async getVideoUrl(id, quality, timeoutMs = 20000) {
      let path = `/channel_fh264_getvideo?v=${id}`;
      if (quality === '480') path = `/get_480?video_id=${id}`;
      else if (quality === '720') path = `/exp_hd?video_id=${id}`;
      else if (quality === '1080') path = `/exp_hd?video_id=${id}&fhd=1`;
      return proxyRedirectUrl(cleanBase, path, timeoutMs);
    },

    async getConvUrl(id, codec) {
      let path = '/http_3gp_288?v=';
      if (codec === 'mpeg4') path = '/http_mpeg4?v=';
      else if (codec === 'mpeg4_360') path = '/http_mpeg4_360?v=';
      return proxyRedirectUrl(cleanBase, path + id, 45000);
    },

    async getChannelVideos(id, sort) {
      const html = await proxyText(cleanBase, '/channel_sort', {
        headers: {
          source: id,
          sort: sort === 1 ? 'popularity' : 'date'
        }
      });
      const videos: VideoInfo[] = [];
      const regex =
        /<div\s+class="playnav-item playnav-video\s*"\s+id="playnav-video-([a-zA-Z0-9_-]+)"[\s\S]*?<span\s+class="video-title-[a-zA-Z0-9_-]+">([^<]+)<\/span>[\s\S]*?<div\s+class="metadata video-meta-[a-zA-Z0-9_-]+">([^<]+)<\/div>/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(html)) !== null) {
        const videoId = m[1];
        const title = decodeHtmlEntities(m[2]).trim();
        const rawMeta = m[3] || '';
        const sepIdx = rawMeta.indexOf(' - ');
        const viewsStr = (sepIdx !== -1 ? rawMeta.slice(0, sepIdx) : rawMeta).replace(/[^0-9]/g, '');
        const date = sepIdx !== -1 ? parseRelativeDate(rawMeta.slice(sepIdx + 3)) : null;
        videos.push({
          id: videoId,
          title,
          thumbnail: thumbOf(videoId),
          channel: '',
          channelIcon: '',
          channelId: id,
          duration: '',
          views: viewsStr ? Number(viewsStr) : -1,
          publishedAt: date
        });
      }
      return videos;
    }
  };
}

// ============================================================================
// yt2009 Auth Helper
// ============================================================================
export const yt2009Auth = {
  async startAuth(instanceUrl: string): Promise<AuthPrompt> {
    const cleanBase = instanceUrl.replace(/\/+$/, '');
    const createResp = await proxyText(cleanBase, '/create_pchelper', { method: 'POST' });
    let deviceId = '';
    for (const part of createResp.split('&')) {
      const [k, v] = part.split('=');
      if (k === 'pchelper_user' && v) {
        deviceId = v.trim();
        break;
      }
    }
    if (!deviceId) throw new Error('Failed to obtain pchelper_user from yt2009');

    await proxyText(cleanBase, '/gsign', {
      params: { device: deviceId },
      headers: { 'User-Agent': 'Android ORCA/1.1.0' }
    });

    return {
      instanceUrl: cleanBase,
      code: deviceId,
      url: `${cleanBase}/gsign`,
      descriptionKey: 'auth_desc_yt2009',
      rawPayload: deviceId
    };
  },

  async checkAuthStatus(prompt: AuthPrompt): Promise<boolean> {
    try {
      await proxyText(prompt.instanceUrl, '/pull_pchelper', {
        headers: { 'x-gdata-device': `device-id="${prompt.rawPayload}"` }
      });
      return true;
    } catch (err) {
      if (err instanceof HttpStatusError && err.status === 401) return false;
      if (err instanceof Error && err.message.toLowerCase().includes('authentication challenge')) return false;
      throw err;
    }
  },

  async getAuthChannel(account: Account): Promise<ChannelSummary | null> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    const html = await proxyText(cleanBase, '/gsign_get_devices', {
      headers: { Cookie: `pchelper_user=${account.token}` }
    });
    const rows = html.match(/<tr[^>]*class="account"[^>]*>[\s\S]*?<\/tr>/g) ?? [];
    for (const row of rows) {
      if (!row.includes('selected-label')) continue;
      const nameMatch = row.match(/<span[^>]*id="account-name"[^>]*>([^<]+)<\/span>/);
      const imgMatch = row.match(/<img[^>]*src="([^"]+)"/);
      const title = nameMatch ? decodeHtmlEntities(nameMatch[1]).trim() : '';
      let thumb = imgMatch ? imgMatch[1].trim() : '';
      if (thumb.startsWith('/')) thumb = cleanBase + thumb;
      if (!thumb && title) thumb = `${cleanBase}/minipicty?channel=${encodeURIComponent(title)}`;
      if (title) return { id: title, title, thumbnail: toThumbnailUrl(thumb) };
    }
    return null;
  },

  async getSubscribedChannels(account: Account): Promise<ChannelSummary[]> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    const arr = await proxyJson<any[]>(cleanBase, '/pchelper_subs', {
      params: { format: 'localstorage' },
      headers: { 'x-gdata-device': `device-id="${account.token}"` }
    });
    return arr.map((j) => {
      const id = String(j.url ?? '').slice(9);
      return {
        id,
        title: String(j.creator ?? id),
        thumbnail: toThumbnailUrl(`${cleanBase}/minipicty?channel=${id}`)
      };
    });
  },

  async getSubscriptionsFeed(account: Account): Promise<VideoInfo[]> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    const html = await proxyText(cleanBase, '/homepage_subscriptions', {
      method: 'POST',
      headers: { 'x-gdata-device': `device-id="${account.token}"` }
    });
    const videos: VideoInfo[] = [];
    const regex =
      /<div\s+class="video-cell"[^>]*data-id="([^"]+)"[\s\S]*?<div\s+class="video-time">\s*<a[^>]*>([^<]+)<\/a>\s*<\/div>[\s\S]*?<div\s+class="video-short-title">\s*<a[^>]*>([^<]+)<\/a>[\s\S]*?<span[^>]*class="video-date-added">([^<]+)<\/span>[\s\S]*?<span[^>]*class="video-view-count">([^<]+)<\/span>[\s\S]*?<span\s+class="video-username">\s*<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const videoId = m[1];
      const duration = m[2].trim();
      const title = decodeHtmlEntities(m[3]).trim();
      const dateStr = m[4].trim();
      const viewStr = m[5].replace(/[^0-9]/g, '');
      const href = m[6];
      const channelName = decodeHtmlEntities(m[7]).trim();
      const channelId = href.includes('/') ? href.slice(href.lastIndexOf('/') + 1) : href;
      videos.push({
        id: videoId,
        title,
        thumbnail: toThumbnailUrl(`${cleanBase}/thumb_proxy?v=${videoId}`),
        channel: channelName,
        channelIcon: channelId ? toThumbnailUrl(`${cleanBase}/minipicty?channel=${channelId}`) : '',
        channelId,
        duration,
        views: viewStr ? Number(viewStr) : -1,
        publishedAt: parseRelativeDate(dateStr)
      });
    }
    return videos;
  },

  async getRecommendations(account: Account): Promise<VideoInfo[]> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    const html = await proxyText(cleanBase, '/yt2009_recommended', {
      headers: {
        Cookie: `pchelper_flags=default_w2w; pchelper_user=${account.token}`,
        source: 'recommended_page'
      }
    });
    const videos: VideoInfo[] = [];
    const regex =
      /<div\s+class="video-cell[^"]*"[^>]*data-id="([^"]+)"[\s\S]*?<div\s+class="video-time">\s*<a[^>]*>([^<]+)<\/a>\s*<\/div>[\s\S]*?<div\s+class="video-short-title">\s*<a[^>]*>([^<]+)<\/a>[\s\S]*?<span[^>]*class="video-view-count">([^<]+)<\/span>[\s\S]*?<span\s+class="video-username">\s*<a[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const videoId = m[1];
      const viewStr = m[4].replace(/[^0-9]/g, '');
      const href = m[5];
      const channelId = href.includes('/') ? href.slice(href.lastIndexOf('/') + 1) : href;
      videos.push({
        id: videoId,
        title: decodeHtmlEntities(m[3]).trim(),
        thumbnail: toThumbnailUrl(`${cleanBase}/thumb_proxy?v=${videoId}`),
        channel: decodeHtmlEntities(m[6]).trim(),
        channelIcon: channelId ? toThumbnailUrl(`${cleanBase}/minipicty?channel=${channelId}`) : '',
        channelId,
        duration: m[2].trim(),
        views: viewStr ? Number(viewStr) : -1,
        publishedAt: null
      });
    }
    return videos;
  },

  async getHistory(account: Account): Promise<VideoInfo[]> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    const html = await proxyText(cleanBase, '/my_history', {
      headers: { Cookie: `pchelper_flags=use_yt_history; pchelper_user=${account.token}` }
    });
    const videos: VideoInfo[] = [];
    const regex =
      /<input[^>]*class="checkbox"[^>]*value="([^"]+)"[^>]*>[\s\S]*?<a[^>]*class="title"[^>]*>([^<]+)<\/a>[\s\S]*?<span\s+class="stat-views">([^<]+)<\/span>/g;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(html)) !== null) {
      const videoId = m[1];
      const viewStr = m[3].replace(/[^0-9]/g, '');
      videos.push({
        id: videoId,
        title: decodeHtmlEntities(m[2]).trim(),
        thumbnail: toThumbnailUrl(`${cleanBase}/thumb_proxy?v=${videoId}`),
        channel: '',
        channelIcon: '',
        channelId: '',
        duration: '',
        views: viewStr ? Number(viewStr) : -1,
        publishedAt: null
      });
    }
    return videos;
  },

  async rateVideo(account: Account, videoId: string, rating: 1 | -1): Promise<void> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    await proxyText(cleanBase, `/feeds/api/videos/${videoId}/ratings`, {
      method: 'POST',
      headers: { 'x-gdata-device': `device-id="${account.token}"` },
      body: rating === 1 ? 'like' : 'dislike'
    });
  },

  async manageSubscription(account: Account, channelId: string, subscribe: boolean): Promise<void> {
    const cleanBase = account.instanceUrl.replace(/\/+$/, '');
    await proxyText(cleanBase, '/feeds/api/users/default/subscriptions', {
      method: 'POST',
      headers: { 'x-gdata-device': `device-id="${account.token}"` },
      body: `<yt:username>${channelId}</yt:username>\n${subscribe ? '' : '<yt:unsubscribe/>'}`
    });
  }
};
