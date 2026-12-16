import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Info, MapPin, Play, RefreshCw, Search, X } from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { backendManager } from '../services/backendManager';
import { rankVideosWithLocalProfile } from '../services/discovery';
import { orcaDb } from '../storage/orcaDb';
import type { HomeCategory, OrcaConfig, RegionalPreferences, VideoInfo } from '../types/orca';
import { getLocalizedCountryName } from '../utils/countryUtils';
import { extractYouTubeVideoId, parseDurationSeconds } from '../utils/orcaUtils';
import { OrcaImage } from './OrcaMedia';
import { VideoCard } from './VideoCard';

const HOME_CATEGORIES: Array<{ id: HomeCategory; labelKey: 'cat_all' | 'cat_cinema' | 'cat_nature' | 'cat_scifi' | 'cat_documentary' | 'cat_music' | 'cat_gaming' | 'cat_tech'; query?: string }> = [
  { id: 'All', labelKey: 'cat_all' },
  { id: 'Cinema', labelKey: 'cat_cinema', query: 'cinema short film cinematography' },
  { id: 'Nature', labelKey: 'cat_nature', query: 'nature documentary 4k wildlife' },
  { id: 'Sci-Fi', labelKey: 'cat_scifi', query: 'sci-fi short film' },
  { id: 'Documentary', labelKey: 'cat_documentary', query: 'documentary full' },
  { id: 'Music', labelKey: 'cat_music', query: 'official music video' },
  { id: 'Gaming', labelKey: 'cat_gaming', query: 'gaming walkthrough review' },
  { id: 'Tech', labelKey: 'cat_tech', query: 'technology hardware engineering' }
];

export function HomeView({
  config,
  regionalPrefs,
  onOpenVideo,
  onOpenChannel,
  onOpenCountryPicker,
  onToast
}: {
  config: OrcaConfig;
  regionalPrefs: RegionalPreferences;
  onOpenVideo: (video: VideoInfo) => void;
  onOpenChannel: (channelId: string, channelName: string) => void;
  onOpenCountryPicker: () => void;
  onToast: (msg: string) => void;
}) {
  const { lang, t } = useI18n();
  const [searchText, setSearchText] = useState('');
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<HomeCategory>('All');
  const [videos, setVideos] = useState<VideoInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [usedRegionalBadge, setUsedRegionalBadge] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const loadFeed = async (cat: HomeCategory, searchQ: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      let list: VideoInfo[] = [];
      let isRegional = false;

      if (searchQ.trim()) {
        list = await backendManager.search(searchQ.trim());
      } else if (cat !== 'All') {
        const catDef = HOME_CATEGORIES.find((c) => c.id === cat);
        list = await backendManager.search(catDef?.query ?? cat);
      } else {
        if (regionalPrefs.regionalEnabled && backendManager.hasRegionalInstances()) {
          const { videos: reg } = await backendManager.fetchRegionalTrending(regionalPrefs.userCountry, 'local');
          if (reg.length > 0) {
            list = reg;
            isRegional = true;
          }
        }
        if (list.length === 0) {
          list = await backendManager.getPopularVideos();
        }
      }

      const ranked = !searchQ.trim() ? rankVideosWithLocalProfile(list) : list;
      setVideos(ranked);
      setUsedRegionalBadge(isRegional);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('no_popular_');
      setErrorMsg(msg);
      setVideos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFeed(selectedCategory, activeSearchQuery);
  }, [selectedCategory, activeSearchQuery, regionalPrefs.userCountry, regionalPrefs.regionalEnabled]);

  useEffect(() => {
    const q = searchText.trim();
    if (!q || q.length < 2 || !showSuggestions) {
      setSuggestions(q ? [] : orcaDb.getRecentSearchQueries(6));
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await backendManager.searchSuggestions(q);
        setSuggestions(res.slice(0, 8));
      } catch {
        setSuggestions([]);
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [searchText, showSuggestions]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const submitSearch = (overrideQuery?: string) => {
    const raw = (overrideQuery ?? searchText).trim();
    setShowSuggestions(false);
    if (!raw) {
      setActiveSearchQuery('');
      return;
    }
    const directId = extractYouTubeVideoId(raw);
    if (directId) {
      onOpenVideo({
        id: directId,
        title: directId,
        thumbnail: '',
        channel: '',
        channelIcon: '',
        channelId: '',
        duration: '',
        views: -1,
        publishedAt: null
      });
      return;
    }
    orcaDb.recordSearchQuery(raw);
    setSearchText(raw);
    setActiveSearchQuery(raw);
  };

  const filteredVideos = useMemo(() => {
    if (!config.hideShortsRecommendations || activeSearchQuery.trim()) return videos;
    return videos.filter((v) => {
      const sec = parseDurationSeconds(v.duration);
      return sec <= 0 || sec >= config.shortLengthSeconds;
    });
  }, [videos, config.hideShortsRecommendations, config.shortLengthSeconds, activeSearchQuery]);

  const heroVideo = !activeSearchQuery && selectedCategory === 'All' && filteredVideos.length > 0 ? filteredVideos[0] : null;
  const gridVideos = heroVideo ? filteredVideos.slice(1) : filteredVideos;
  const countryDisplay = getLocalizedCountryName(regionalPrefs.userCountry, lang);

  return (
    <div className="space-y-6 pb-24 md:pb-10">
      {/* Search Bar + Autocomplete */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div ref={searchBoxRef} className="relative flex-1 max-w-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
            className="flex items-center gap-2.5 bg-[#151515] border border-[#2D2D2D] focus-within:border-white/50 rounded-full px-4 py-2.5 transition-colors"
          >
            <Search className="w-4 h-4 text-[#777777] shrink-0" />
            <input
              type="text"
              value={searchText}
              onFocus={() => setShowSuggestions(true)}
              onChange={(e) => {
                setSearchText(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder={t('search_hint')}
              className="flex-1 bg-transparent text-sm text-white placeholder-[#777777] focus:outline-none"
            />
            {searchText ? (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setActiveSearchQuery('');
                  setSuggestions([]);
                }}
                className="p-1 text-[#777777] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </form>

          {showSuggestions && suggestions.length > 0 ? (
            <div className="absolute z-30 start-0 end-0 mt-2 bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden shadow-2xl">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => submitSearch(s)}
                  className="w-full px-4 py-2.5 text-start text-sm text-[#E0E0E0] hover:bg-[#202020] flex items-center gap-3 transition-colors"
                >
                  <Search className="w-3.5 h-3.5 text-[#777777] shrink-0" />
                  <span className="truncate">{s}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={onOpenCountryPicker}
          className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-full bg-[#151515] border border-[#2D2D2D] hover:border-white/40 text-xs font-medium text-[#E0E0E0] transition-colors shrink-0"
        >
          <MapPin className="w-3.5 h-3.5 text-[#A5A5A5]" />
          <span>
            {usedRegionalBadge
              ? `${countryDisplay} (${regionalPrefs.userCountry})`
              : `${t('global_trending')} · ${regionalPrefs.userCountry}`}
          </span>
        </button>
      </div>

      {/* Category Filter Chips */}
      {!activeSearchQuery ? (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {HOME_CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-white text-[#0A0A0A]'
                    : 'bg-[#151515] text-[#A5A5A5] border border-[#2D2D2D] hover:text-white'
                }`}
              >
                {t(cat.labelKey)}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">
            {t('search_results')}: <span className="text-[#A5A5A5] font-normal">{activeSearchQuery}</span>
          </h2>
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              setActiveSearchQuery('');
            }}
            className="text-xs text-[#A5A5A5] hover:text-white underline"
          >
            {t('cat_all')}
          </button>
        </div>
      )}

      {/* Hero Featured Card */}
      {heroVideo && !loading ? (
        <section className="relative rounded-2xl overflow-hidden border border-[#2D2D2D] bg-[#151515]">
          <div className="relative aspect-[16/9] sm:aspect-[21/9] max-h-[420px] w-full overflow-hidden">
            <OrcaImage src={heroVideo.thumbnail} alt={heroVideo.title} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/55 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 flex flex-col gap-3 max-w-3xl">
              <div className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#D0D0D0]">
                {t('featured_badge')}
              </div>
              <h1 className="text-xl sm:text-3xl font-extrabold text-white leading-tight line-clamp-2">
                {heroVideo.title}
              </h1>
              <div className="text-xs sm:text-sm text-[#A5A5A5] flex items-center gap-2">
                {heroVideo.channel ? <span>{heroVideo.channel}</span> : null}
                {heroVideo.duration ? <span className="font-mono-tabular">· {heroVideo.duration}</span> : null}
              </div>
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenVideo(heroVideo)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0A0A0A] text-sm font-bold hover:bg-[#E5E5E5] transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {t('play_action')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (heroVideo.channelId) onOpenChannel(heroVideo.channelId, heroVideo.channel);
                    else onToast(heroVideo.title);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#151515]/80 border border-[#2D2D2D] text-white text-sm font-medium hover:bg-[#202020] transition-colors"
                >
                  <Info className="w-4 h-4" />
                  {t('info_action')}
                </button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* Feed Header */}
      {!activeSearchQuery && !loading && filteredVideos.length > 0 ? (
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">
            {usedRegionalBadge ? t('trending_in_country', countryDisplay) : t('trending_now')}
          </h2>
          <button
            type="button"
            onClick={() => loadFeed(selectedCategory, activeSearchQuery)}
            className="inline-flex items-center gap-1.5 text-xs text-[#A5A5A5] hover:text-white"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('explore_refresh')}
          </button>
        </div>
      ) : null}

      {/* Loading / Error / Empty / Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-xl overflow-hidden bg-[#151515] border border-[#202020] animate-pulse">
              <div className="aspect-video bg-[#202020]" />
              <div className="p-3.5 space-y-2">
                <div className="h-4 bg-[#202020] rounded w-4/5" />
                <div className="h-3 bg-[#202020] rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : errorMsg ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl px-6">
          <p className="text-sm text-[#A5A5A5] mb-4">{errorMsg}</p>
          <button
            type="button"
            onClick={() => loadFeed(selectedCategory, activeSearchQuery)}
            className="px-5 py-2 rounded-full bg-white text-[#0A0A0A] text-sm font-semibold hover:bg-[#E5E5E5]"
          >
            {t('explore_retry')}
          </button>
        </div>
      ) : gridVideos.length === 0 && !heroVideo ? (
        <div className="py-16 text-center bg-[#151515] border border-[#202020] rounded-2xl px-6">
          <p className="text-sm text-[#A5A5A5]">{t('no_popular')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {gridVideos.map((v) => (
            <VideoCard
              key={v.id}
              video={v}
              onOpenVideo={onOpenVideo}
              onOpenChannel={onOpenChannel}
            />
          ))}
        </div>
      )}
    </div>
  );
}
