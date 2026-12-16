import type {
  ExploreCategory,
  ExploreSort,
  RegionalPreferences,
  ShortVideoItem,
  VideoInfo
} from '../types/orca';
import { CACHE_TTL_MS, orcaDb } from '../storage/orcaDb';
import { getLocalizedCountryName, normalizeIso2 } from '../utils/countryUtils';
import { backendManager } from './backendManager';
import { REGIONAL_CATEGORIES, SORT_MODES } from './backends';

const CACHE_FRESHNESS_MS = 12 * 60 * 60 * 1000;

export async function detectCountryIfAllowed(forceRefresh = false): Promise<RegionalPreferences> {
  const current = orcaDb.getRegionalPrefs();
  if (!forceRefresh) {
    if (!current.autoDetect || current.detectionSource === 'manual') {
      return current;
    }
    if (current.detectionSource === 'auto_ip' && current.lastUpdated > 0 && Date.now() - current.lastUpdated < CACHE_FRESHNESS_MS) {
      return current;
    }
  }

  try {
    const res = await fetch('/api/geo');
    const data = (await res.json()) as { ok?: boolean; countryCode?: string; countryName?: string };
    if (res.ok && data.ok && data.countryCode) {
      const code = normalizeIso2(data.countryCode, current.userCountry);
      const prefs: RegionalPreferences = {
        ...current,
        userCountry: code,
        countryName: data.countryName || getLocalizedCountryName(code),
        detectionSource: 'auto_ip',
        lastUpdated: Date.now()
      };
      orcaDb.saveRegionalPrefs(prefs);
      return prefs;
    }
  } catch {
    // Keep existing fallback
  }

  if (current.lastUpdated === 0) {
    const def: RegionalPreferences = {
      ...current,
      userCountry: normalizeIso2(current.userCountry, 'US'),
      detectionSource: 'default',
      lastUpdated: Date.now()
    };
    orcaDb.saveRegionalPrefs(def);
    return def;
  }
  return current;
}

export function saveManualCountry(countryCode: string, lang: 'en' | 'ar'): RegionalPreferences {
  const current = orcaDb.getRegionalPrefs();
  const code = normalizeIso2(countryCode, 'US');
  const next: RegionalPreferences = {
    ...current,
    userCountry: code,
    countryName: getLocalizedCountryName(code, lang),
    detectionSource: 'manual',
    lastUpdated: Date.now()
  };
  orcaDb.saveRegionalPrefs(next);
  return next;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u0600-\u06ff]+/)
    .filter((t) => t.length >= 2);
}

export function rankVideosWithLocalProfile(videos: VideoInfo[]): VideoInfo[] {
  if (!videos || videos.length <= 1) return videos;
  const history = orcaDb.getRecentWatchHistory(50);
  const interactions = orcaDb.getRecentInteractions(100);
  const searches = orcaDb.getRecentSearchQueries(15);
  const subs = orcaDb.getSubscribedChannelsCache();

  if (history.length === 0 && interactions.length === 0 && searches.length === 0 && subs.length === 0) {
    return videos;
  }

  const channelAffinities = new Map<string, number>();
  const topicAffinities = new Map<string, number>();
  const dislikedVideos = new Set<string>();
  const watchedVideos = new Set<string>();
  const subscribedChannels = new Set<string>(subs.map((s) => s.title.toLowerCase()));

  for (const h of history) {
    watchedVideos.add(h.videoId);
    const weight = h.completionPercentage >= 70 ? 3 : h.completionPercentage >= 30 ? 1.5 : 0.5;
    if (h.channel) {
      const ch = h.channel.toLowerCase();
      channelAffinities.set(ch, (channelAffinities.get(ch) ?? 0) + weight);
    }
    for (const tok of tokenize(h.title)) {
      topicAffinities.set(tok, (topicAffinities.get(tok) ?? 0) + weight * 0.6);
    }
  }

  for (const i of interactions) {
    if (i.interactionType === 'dislike') {
      dislikedVideos.add(i.videoId);
      if (i.channel) {
        const ch = i.channel.toLowerCase();
        channelAffinities.set(ch, (channelAffinities.get(ch) ?? 0) - 5);
      }
      continue;
    }
    const w =
      i.interactionType === 'subscribe' ? 5 : i.interactionType === 'share' ? 4 : i.interactionType === 'like' ? 3.5 : 3;
    if (i.channel) {
      const ch = i.channel.toLowerCase();
      channelAffinities.set(ch, (channelAffinities.get(ch) ?? 0) + w);
    }
  }

  for (const q of searches) {
    for (const tok of tokenize(q)) {
      topicAffinities.set(tok, (topicAffinities.get(tok) ?? 0) + 1.5);
    }
  }

  const scored = videos.map((v, idx) => {
    let score = videos.length - idx * 0.5;
    const ch = (v.channel || '').toLowerCase();
    if (ch && subscribedChannels.has(ch)) score += 12;
    if (ch && channelAffinities.has(ch)) score += channelAffinities.get(ch)! * 2.5;
    for (const tok of tokenize(v.title || '')) {
      if (topicAffinities.has(tok)) score += topicAffinities.get(tok)!;
    }
    if (dislikedVideos.has(v.id)) score -= 40;
    else if (watchedVideos.has(v.id)) score -= 6;
    return { v, score, idx };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
  return scored.map((s) => s.v);
}

export interface DiscoveryResult {
  videos: VideoInfo[];
  usedRegionalSource: boolean;
  sourceLabel: string;
  countryCode: string;
  fromCache: boolean;
}

export async function loadExploreFeed(
  category: ExploreCategory,
  sortMode: ExploreSort,
  forceRefresh = false
): Promise<DiscoveryResult> {
  const prefs = orcaDb.getRegionalPrefs();
  const country = normalizeIso2(prefs.userCountry, 'US');
  const cacheCategory = `${category}_${sortMode}`;
  const isGlobal = category === 'global' || !prefs.regionalEnabled;
  const cacheCountry = isGlobal ? 'GLOBAL' : country;

  if (!forceRefresh) {
    const cached = orcaDb.getCachedVideos(cacheCountry, cacheCategory, CACHE_TTL_MS);
    if (cached && cached.videos.length > 0) {
      return {
        videos: rankVideosWithLocalProfile(cached.videos),
        usedRegionalSource: !isGlobal && (cached.source.startsWith('Invidious:') || cached.source.startsWith('Piped:')),
        sourceLabel: cached.source,
        countryCode: cacheCountry,
        fromCache: true
      };
    }
  }

  if (prefs.regionalEnabled && category !== 'global' && category !== 'tech' && backendManager.hasRegionalInstances()) {
    const invCategory =
      category === 'music'
        ? REGIONAL_CATEGORIES.MUSIC
        : category === 'gaming'
        ? REGIONAL_CATEGORIES.GAMING
        : category === 'movies'
        ? REGIONAL_CATEGORIES.MOVIES
        : REGIONAL_CATEGORIES.LOCAL;

    const { videos, usedSource } = await backendManager.fetchRegionalTrending(country, invCategory);
    if (videos.length > 0) {
      let sorted = [...videos];
      if (sortMode === SORT_MODES.NEWEST) sorted.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
      else if (sortMode === SORT_MODES.MOST_VIEWED) sorted.sort((a, b) => b.views - a.views);
      orcaDb.cacheVideos(sorted, cacheCategory, usedSource ?? 'Regional', country, false);
      return {
        videos: rankVideosWithLocalProfile(sorted),
        usedRegionalSource: true,
        sourceLabel: usedSource ?? 'Regional',
        countryCode: country,
        fromCache: false
      };
    }
  }

  if (category === 'tech' || category === 'music' || category === 'gaming' || category === 'movies') {
    const queryMap: Record<string, string> = {
      tech: 'technology hardware coding review',
      music: 'music official video',
      gaming: 'gaming gameplay',
      movies: 'movie trailer cinema'
    };
    const list = await backendManager.searchWithSort(queryMap[category], sortMode, country);
    if (list.length > 0) {
      orcaDb.cacheVideos(list, cacheCategory, 'Search', cacheCountry, false);
    }
    return {
      videos: rankVideosWithLocalProfile(list),
      usedRegionalSource: false,
      sourceLabel: 'Global',
      countryCode: cacheCountry,
      fromCache: false
    };
  }

  const popular = await backendManager.getPopularVideos();
  if (sortMode === SORT_MODES.NEWEST) popular.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  else if (sortMode === SORT_MODES.MOST_VIEWED) popular.sort((a, b) => b.views - a.views);
  if (popular.length > 0) {
    orcaDb.cacheVideos(popular, cacheCategory, 'Global', 'GLOBAL', false);
  }
  return {
    videos: rankVideosWithLocalProfile(popular),
    usedRegionalSource: false,
    sourceLabel: 'Global',
    countryCode: 'GLOBAL',
    fromCache: false
  };
}

export async function loadShortsFeed(page = 1): Promise<ShortVideoItem[]> {
  const prefs = orcaDb.getRegionalPrefs();
  const country = prefs.regionalEnabled ? normalizeIso2(prefs.userCountry, 'US') : 'GLOBAL';
  return backendManager.fetchShortsCandidates(country, page);
}
