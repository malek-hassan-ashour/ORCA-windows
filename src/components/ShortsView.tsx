import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Link2,
  MessageSquare,
  MoreVertical,
  Pause,
  Play,
  RefreshCw,
  Server,
  Settings,
  Share2,
  X
} from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { backendManager } from '../services/backendManager';
import { yt2009Auth } from '../services/backends';
import { loadShortsFeed } from '../services/discovery';
import { orcaDb } from '../storage/orcaDb';
import type { CommentItem, OrcaConfig, ShortVideoItem, VideoInfo } from '../types/orca';
import { toPlayableMediaUrl } from '../utils/orcaUtils';
import { OrcaImage } from './OrcaMedia';

export function ShortsView({
  config,
  onOpenFullPlayer,
  onOpenChannel,
  onOpenShortsSettings,
  onToast
}: {
  config: OrcaConfig;
  onOpenFullPlayer: (video: VideoInfo) => void;
  onOpenChannel: (channelId: string, channelName: string) => void;
  onOpenShortsSettings: () => void;
  onToast: (msg: string) => void;
}) {
  const { t, formatNumber, formatTimeAgo } = useI18n();
  const [shorts, setShorts] = useState<ShortVideoItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedError, setFeedError] = useState(false);

  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [streamLoading, setStreamLoading] = useState(false);
  const [streamError, setStreamError] = useState(false);
  const [useEmbedFallback, setUseEmbedFallback] = useState(false);
  const [activeHost, setActiveHost] = useState('');
  const [paused, setPaused] = useState(false);
  const [progressPct, setProgressPct] = useState(0);

  const [liked, setLiked] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [instancePickerOpen, setInstancePickerOpen] = useState(false);

  const streamCacheRef = useRef<Map<string, { url: string; host: string }>>(new Map());
  const videoElRef = useRef<HTMLVideoElement>(null);

  const currentItem = shorts[currentIdx] ?? null;

  const fetchShorts = async (targetPage: number, append = false) => {
    if (!config.shortsEnabled) return;
    if (!append) {
      setLoadingFeed(true);
      setFeedError(false);
    }
    try {
      const list = await loadShortsFeed(targetPage);
      setShorts((prev) => {
        if (!append) return list;
        const existing = new Set(prev.map((s) => s.video.id));
        return [...prev, ...list.filter((s) => !existing.has(s.video.id))];
      });
    } catch {
      if (!append) setFeedError(true);
    } finally {
      setLoadingFeed(false);
    }
  };

  useEffect(() => {
    if (config.shortsEnabled) {
      fetchShorts(1, false);
    }
  }, [config.shortsEnabled]);

  const resolveForShort = async (item: ShortVideoItem, preferHost?: string) => {
    const vid = item.video.id;
    const cached = !preferHost ? streamCacheRef.current.get(vid) : null;
    const quality = config.shortsDataSaver ? '360' : config.preferredQuality;

    setStreamLoading(true);
    setStreamError(false);
    setUseEmbedFallback(false);
    setProgressPct(0);

    if (cached) {
      setStreamUrl(toPlayableMediaUrl(cached.url));
      setActiveHost(cached.host);
      setStreamLoading(false);
      return;
    }

    try {
      const res = await backendManager.resolveStreamUrl(vid, quality, {
        preferInstanceHost: preferHost,
        convertVideos: config.convertVideos,
        convertCodec: config.convertCodec,
        durationSeconds: item.durationSeconds
      });
      streamCacheRef.current.set(vid, { url: res.url, host: res.client.host });
      setStreamUrl(toPlayableMediaUrl(res.url));
      setActiveHost(res.client.host);
    } catch {
      if (!preferHost) {
        setStreamUrl(null);
        setUseEmbedFallback(true);
        setActiveHost('YouTube Embed');
      } else {
        setStreamUrl(null);
        setStreamError(true);
      }
    } finally {
      setStreamLoading(false);
    }
  };

  useEffect(() => {
    if (!currentItem || !config.shortsEnabled) return;
    setLiked(orcaDb.hasInteraction(currentItem.video.id, 'like'));
    setPaused(!config.shortsAutoplay);
    resolveForShort(currentItem);

    // Preload next short if enabled and not in Data Saver
    if (config.shortsPreloadNext && !config.shortsDataSaver) {
      const next = shorts[currentIdx + 1];
      if (next && !streamCacheRef.current.has(next.video.id)) {
        backendManager
          .resolveStreamUrl(next.video.id, config.preferredQuality, {
            durationSeconds: next.durationSeconds
          })
          .then((res) => {
            streamCacheRef.current.set(next.video.id, { url: res.url, host: res.client.host });
          })
          .catch(() => {});
      }
    }

    // Load next page when near end
    if (currentIdx >= shorts.length - 3 && shorts.length > 0) {
      const nextPage = page + 1;
      setPage(nextPage);
      fetchShorts(nextPage, true);
    }
  }, [currentIdx, shorts.length, config.shortsEnabled]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setCurrentIdx((i) => Math.min(shorts.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setCurrentIdx((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shorts.length]);

  const togglePlay = () => {
    const el = videoElRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPaused(false);
    } else {
      el.pause();
      setPaused(true);
    }
  };

  const handleLike = async () => {
    if (!currentItem) return;
    const vid = currentItem.video.id;
    const nextLiked = !liked;
    setLiked(nextLiked);
    if (nextLiked) {
      orcaDb.recordInteraction(vid, 'like', currentItem.video.channel, 'shorts');
      onToast(t('shorts_like_saved_local'));
      const acc = orcaDb.getAccount();
      if (acc && acc.type === 'yt2009') {
        yt2009Auth.rateVideo(acc, vid, 1).catch(() => {});
      }
    } else {
      orcaDb.removeInteraction(vid, 'like');
      onToast(t('shorts_like_removed_local'));
    }
  };

  const openComments = async () => {
    if (!currentItem) return;
    setCommentsOpen(true);
    setCommentsLoading(true);
    try {
      const list = await backendManager.getComments(currentItem.video.id);
      setComments(list);
    } catch {
      setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  };

  if (!config.shortsEnabled) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center bg-[#151515] border border-[#2D2D2D] rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-white">{t('shorts_disabled_title')}</h2>
          <p className="text-sm text-[#A5A5A5]">{t('shorts_disabled_desc')}</p>
          <button
            type="button"
            onClick={onOpenShortsSettings}
            className="w-full py-2.5 px-4 rounded-full bg-white text-[#0A0A0A] text-sm font-bold hover:bg-[#E5E5E5]"
          >
            {t('shorts_open_settings')}
          </button>
        </div>
      </div>
    );
  }

  if (loadingFeed) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3">
        <RefreshCw className="w-7 h-7 text-white animate-spin" />
        <p className="text-sm text-[#A5A5A5]">{t('loading')}</p>
      </div>
    );
  }

  if (feedError || !currentItem) {
    return (
      <div className="min-h-[65vh] flex items-center justify-center p-6">
        <div className="max-w-sm w-full text-center bg-[#151515] border border-[#2D2D2D] rounded-2xl p-6 space-y-4">
          <p className="text-sm text-[#A5A5A5]">{feedError ? t('shorts_error_load') : t('shorts_empty')}</p>
          <button
            type="button"
            onClick={() => fetchShorts(1, false)}
            className="px-5 py-2.5 rounded-full bg-white text-[#0A0A0A] text-sm font-bold"
          >
            {t('shorts_retry')}
          </button>
        </div>
      </div>
    );
  }

  const allInstances = backendManager.getAllVideoInstanceDescriptors();

  return (
    <div className="pb-24 md:pb-6 flex flex-col items-center justify-center">
      <div className="relative flex items-center gap-4">
        {/* Vertical 9:16 Portrait Cinema Stage */}
        <div className="relative w-[min(92vw,400px)] aspect-[9/16] max-h-[82vh] rounded-2xl overflow-hidden bg-[#050505] border border-[#2D2D2D] shadow-2xl">
          {/* Poster Fallback */}
          <OrcaImage
            src={currentItem.video.thumbnail}
            alt={currentItem.video.title}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />

          {/* Active Single Video Player */}
          {useEmbedFallback ? (
            <iframe
              key={`short_embed_${currentItem.video.id}`}
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(currentItem.video.id)}?autoplay=${config.shortsAutoplay ? '1' : '0'}&loop=1&playlist=${encodeURIComponent(currentItem.video.id)}&rel=0&modestbranding=1`}
              title={currentItem.video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              className="relative z-10 w-full h-full border-0 bg-black"
            />
          ) : streamUrl && !streamError ? (
            <video
              ref={videoElRef}
              key={streamUrl}
              src={streamUrl}
              autoPlay={config.shortsAutoplay}
              loop
              playsInline
              onClick={togglePlay}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (el.duration > 0) setProgressPct((el.currentTime / el.duration) * 100);
              }}
              onError={() => {
                setUseEmbedFallback(true);
                setActiveHost('YouTube Embed');
              }}
              className="relative z-10 w-full h-full object-cover cursor-pointer"
            />
          ) : null}

          {/* Top Bar Overlay */}
          <div className="absolute top-0 inset-x-0 z-20 p-4 bg-gradient-to-b from-black/75 to-transparent flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wider uppercase text-white">{t('shorts_title')}</span>
              {config.shortsDataSaver ? (
                <span className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-black/70 border border-white/20 text-[#E0E0E0]">
                  {t('shorts_data_saver_active')}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              {activeHost ? (
                <span className="text-[10px] font-mono-tabular text-[#D0D0D0] bg-black/60 px-2 py-0.5 rounded">
                  {activeHost}
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className="p-2 rounded-full bg-black/50 text-white hover:bg-black/80"
                title={t('shorts_more')}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Center Loading / Play-Pause / Stream Error */}
          <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
            {streamLoading ? (
              <div className="p-4 rounded-full bg-black/70">
                <RefreshCw className="w-7 h-7 text-white animate-spin" />
              </div>
            ) : streamError ? (
              <div className="pointer-events-auto mx-6 p-4 rounded-xl bg-black/85 border border-[#2D2D2D] text-center space-y-3">
                <p className="text-xs text-[#E0E0E0]">{t('shorts_error_stream')}</p>
                <button
                  type="button"
                  onClick={() => resolveForShort(currentItem)}
                  className="px-4 py-1.5 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
                >
                  {t('shorts_retry')}
                </button>
              </div>
            ) : paused ? (
              <div className="p-4 rounded-full bg-black/65">
                <Play className="w-8 h-8 text-white fill-current" />
              </div>
            ) : null}
          </div>

          {/* Bottom Metadata + Progress */}
          <div className="absolute bottom-0 inset-x-0 z-20 p-4 pt-12 bg-gradient-to-t from-black/90 via-black/50 to-transparent">
            <div className="pe-14 space-y-2">
              <button
                type="button"
                onClick={() => {
                  if (currentItem.video.channelId) {
                    onOpenChannel(currentItem.video.channelId, currentItem.video.channel);
                  }
                }}
                className="flex items-center gap-2.5 text-start"
              >
                <div className="w-8 h-8 rounded-full overflow-hidden border border-white/30 bg-[#151515]">
                  <OrcaImage
                    src={currentItem.video.channelIcon}
                    alt={currentItem.video.channel}
                    fallbackType="avatar"
                    className="w-full h-full object-cover"
                  />
                </div>
                <span className="text-xs font-bold text-white truncate max-w-[200px]">
                  {currentItem.video.channel || t('channel')}
                </span>
              </button>
              <p className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                {currentItem.video.title}
              </p>
              <div className="text-[11px] text-[#A5A5A5] tabular-nums">
                {currentItem.video.views >= 0 ? t('views', formatNumber(currentItem.video.views)) : ''}
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-3 h-1 w-full bg-white/20 rounded-full overflow-hidden">
              <div className="h-full bg-white transition-all duration-150" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {/* Right Action Rail */}
          <div className="absolute end-3 bottom-16 z-20 flex flex-col items-center gap-4">
            <button
              type="button"
              onClick={handleLike}
              className="flex flex-col items-center gap-1"
            >
              <span className={`w-10 h-10 rounded-full flex items-center justify-center border ${liked ? 'bg-white text-[#0A0A0A] border-white' : 'bg-black/60 text-white border-white/20'}`}>
                <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
              </span>
              <span className="text-[10px] text-white font-medium">{t(liked ? 'liked' : 'like')}</span>
            </button>

            <button
              type="button"
              onClick={openComments}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-10 h-10 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center">
                <MessageSquare className="w-4 h-4" />
              </span>
              <span className="text-[10px] text-white font-medium">{t('comments')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`https://youtube.com/shorts/${currentItem.video.id}`);
                onToast(t('link_copied'));
              }}
              className="flex flex-col items-center gap-1"
            >
              <span className="w-10 h-10 rounded-full bg-black/60 border border-white/20 text-white flex items-center justify-center">
                <Share2 className="w-4 h-4" />
              </span>
              <span className="text-[10px] text-white font-medium">{t('share')}</span>
            </button>
          </div>
        </div>

        {/* Desktop Prev/Next Navigation Controls */}
        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            className="w-11 h-11 rounded-full bg-[#151515] border border-[#2D2D2D] text-white flex items-center justify-center hover:bg-[#202020] disabled:opacity-30"
            title={t('shorts_previous')}
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <div className="text-[11px] font-mono-tabular text-[#777777] text-center">
            {currentIdx + 1}/{shorts.length}
          </div>
          <button
            type="button"
            disabled={currentIdx >= shorts.length - 1}
            onClick={() => setCurrentIdx((i) => Math.min(shorts.length - 1, i + 1))}
            className="w-11 h-11 rounded-full bg-[#151515] border border-[#2D2D2D] text-white flex items-center justify-center hover:bg-[#202020] disabled:opacity-30"
            title={t('shorts_next')}
          >
            <ChevronDown className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Comments Sheet */}
      {commentsOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden flex flex-col max-h-[75vh]">
            <div className="px-5 py-4 border-b border-[#202020] flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">{t('comments')}</h3>
              <button type="button" onClick={() => setCommentsOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {commentsLoading ? (
                <p className="text-xs text-[#A5A5A5] text-center py-8">{t('loading')}</p>
              ) : comments.length === 0 ? (
                <p className="text-xs text-[#A5A5A5] text-center py-8">{t('no_comments')}</p>
              ) : (
                comments.map((c, idx) => (
                  <div key={idx} className="flex gap-3">
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-[#202020] shrink-0">
                      <OrcaImage src={c.thumbnail} alt={c.author} fallbackType="avatar" className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white">
                        {c.author} <span className="text-[#777777] font-normal ms-1">{formatTimeAgo(c.publishedAt)}</span>
                      </div>
                      <p className="text-xs text-[#D0D0D0] mt-1 whitespace-pre-wrap">{c.content}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* More Menu Modal */}
      {moreOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#202020] flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t('shorts_more')}</span>
              <button type="button" onClick={() => setMoreOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#202020]">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenFullPlayer(currentItem.video);
                }}
                className="w-full px-5 py-3.5 text-start text-sm text-white hover:bg-[#202020] flex items-center gap-3"
              >
                <ExternalLink className="w-4 h-4 text-[#A5A5A5]" />
                {t('shorts_open_full_player')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setInstancePickerOpen(true);
                }}
                className="w-full px-5 py-3.5 text-start text-sm text-white hover:bg-[#202020] flex items-center gap-3"
              >
                <Server className="w-4 h-4 text-[#A5A5A5]" />
                {t('shorts_select_instance')}
              </button>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`https://youtube.com/shorts/${currentItem.video.id}`);
                  setMoreOpen(false);
                  onToast(t('link_copied'));
                }}
                className="w-full px-5 py-3.5 text-start text-sm text-white hover:bg-[#202020] flex items-center gap-3"
              >
                <Link2 className="w-4 h-4 text-[#A5A5A5]" />
                {t('copy_link')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenShortsSettings();
                }}
                className="w-full px-5 py-3.5 text-start text-sm text-white hover:bg-[#202020] flex items-center gap-3"
              >
                <Settings className="w-4 h-4 text-[#A5A5A5]" />
                {t('shorts_open_settings')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Instance Picker Modal */}
      {instancePickerOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#202020] flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t('select_ins')}</span>
              <button type="button" onClick={() => setInstancePickerOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#202020] max-h-72 overflow-y-auto">
              {allInstances.map((inst) => (
                <button
                  key={inst.host}
                  type="button"
                  onClick={() => {
                    setInstancePickerOpen(false);
                    resolveForShort(currentItem, inst.host);
                  }}
                  className="w-full px-5 py-3 text-start hover:bg-[#202020]"
                >
                  <div className="text-sm font-semibold text-white">{inst.name}</div>
                  <div className="text-xs text-[#777777] font-mono-tabular">{inst.host}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
