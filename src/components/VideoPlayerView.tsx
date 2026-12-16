import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  RefreshCw,
  Server,
  Share2,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  X
} from 'lucide-react';
import { useI18n } from '../i18n/useI18n';
import { backendManager } from '../services/backendManager';
import { yt2009Auth } from '../services/backends';
import { orcaDb } from '../storage/orcaDb';
import type {
  CommentItem,
  OrcaConfig,
  VideoDetails,
  VideoInfo,
  VideoQuality
} from '../types/orca';
import { toDownloadMediaUrl, toPlayableMediaUrl } from '../utils/orcaUtils';
import { OrcaImage } from './OrcaMedia';
import { VideoCard } from './VideoCard';

const QUALITIES: VideoQuality[] = ['360', '480', '720', '1080'];

export function VideoPlayerView({
  initialVideo,
  config,
  onBack,
  onOpenVideo,
  onOpenChannel,
  onToast
}: {
  initialVideo: VideoInfo;
  config: OrcaConfig;
  onBack: () => void;
  onOpenVideo: (video: VideoInfo) => void;
  onOpenChannel: (channelId: string, channelName: string) => void;
  onToast: (msg: string) => void;
}) {
  const { t, formatNumber, formatTimeAgo } = useI18n();
  const [details, setDetails] = useState<VideoDetails | null>(null);
  const [loadingMeta, setLoadingMeta] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [quality, setQuality] = useState<VideoQuality>(config.preferredQuality);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [rawStreamUrl, setRawStreamUrl] = useState<string | null>(null);
  const [playbackHost, setPlaybackHost] = useState<string>('');
  const [streamLoading, setStreamLoading] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [useEmbedFallback, setUseEmbedFallback] = useState(false);
  const [useEmbedFallback, setUseEmbedFallback] = useState(false);

  const [related, setRelated] = useState<VideoInfo[]>([]);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [activeSideTab, setActiveSideTab] = useState<'related' | 'comments'>('related');
  const [descExpanded, setDescExpanded] = useState(false);

  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  const [qualityOpen, setQualityOpen] = useState(false);
  const [instanceOpen, setInstanceOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);

  const account = orcaDb.getAccount();

  const resolvePlayback = async (
    targetQuality: VideoQuality,
    durationSec: number,
    preferHost?: string,
    directFallbackUrl?: string | null,
    metaHost?: string
  ) => {
    setStreamLoading(true);
    setStreamError(null);
    setUseEmbedFallback(false);

    if (targetQuality === '1080') {
      onToast(t('experimental_1080'));
    }

    try {
      const res = await backendManager.resolveStreamUrl(initialVideo.id, targetQuality, {
        preferInstanceHost: preferHost,
        convertVideos: config.convertVideos,
        convertCodec: config.convertCodec,
        durationSeconds: durationSec
      });
      if (res.message === 'long_360') {
        onToast(t('long_360'));
        setQuality('360');
      } else if (res.message === 'no_quality') {
        onToast(t('no_quality'));
        setQuality(res.actualQuality);
      }
      setRawStreamUrl(res.url);
      setStreamUrl(toPlayableMediaUrl(res.url));
      setPlaybackHost(res.client.host);
    } catch {
      if (directFallbackUrl) {
        setRawStreamUrl(directFallbackUrl);
        setStreamUrl(toPlayableMediaUrl(directFallbackUrl));
        setPlaybackHost(metaHost || 'metadata');
      } else if (!preferHost && !config.useExternalPlayer) {
        setStreamUrl(null);
        setRawStreamUrl(null);
        setPlaybackHost('YouTube Embed');
        setUseEmbedFallback(true);
      } else {
        setStreamError(t('all_instances_failed'));
      }
    } finally {
      setStreamLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const vid = initialVideo.id;
    setDetails(null);
    setLoadingMeta(true);
    setMetaError(null);
    setRelated([]);
    setComments([]);
    setDescExpanded(false);
    setLiked(orcaDb.hasInteraction(vid, 'like'));
    setDisliked(orcaDb.hasInteraction(vid, 'dislike'));
    setQuality(config.preferredQuality);

    orcaDb.recordWatchProgress({
      videoId: vid,
      title: initialVideo.title || vid,
      channel: initialVideo.channel || '',
      thumbnail: initialVideo.thumbnail || '',
      duration: initialVideo.duration || '',
      category: '',
      watchDurationSeconds: 0,
      completionPercentage: 5
    });

    (async () => {
      try {
        const { video, client } = await backendManager.getVideoDetails(vid);
        if (cancelled) return;
        setDetails(video);
        setRelated(video.related ?? []);
        if (video.comments) setComments(video.comments);
        setLoadingMeta(false);

        orcaDb.recordWatchProgress({
          videoId: vid,
          title: video.title,
          channel: video.channel,
          thumbnail: video.thumbnail,
          duration: video.duration,
          category: '',
          watchDurationSeconds: 0,
          completionPercentage: 10
        });

        if (account?.type === 'yt2009' && video.channelId) {
          yt2009Auth
            .getSubscribedChannels(account)
            .then((chs) => {
              if (!cancelled) setSubscribed(chs.some((c) => c.id === video.channelId));
            })
            .catch(() => {});
        }

        resolvePlayback(config.preferredQuality, video.durationSeconds, undefined, video.url, client.host);

        if (!video.related || video.related.length === 0) {
          backendManager
            .getRelated(vid)
            .then((rel) => {
              if (!cancelled) setRelated(rel);
            })
            .catch(() => {});
        }
        if (!video.comments) {
          backendManager
            .getComments(vid)
            .then((cms) => {
              if (!cancelled) setComments(cms);
            })
            .catch(() => {});
        }
      } catch (err) {
        if (cancelled) return;
        setLoadingMeta(false);
        setMetaError(err instanceof Error ? err.message : t('metadata_fail'));
        resolvePlayback(config.preferredQuality, 0);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [initialVideo.id]);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el || !details) return;
    const pct = el.duration > 0 ? Math.round((el.currentTime / el.duration) * 100) : 10;
    if (Math.floor(el.currentTime) % 5 === 0) {
      orcaDb.recordWatchProgress({
        videoId: details.id,
        title: details.title,
        channel: details.channel,
        thumbnail: details.thumbnail,
        duration: details.duration,
        category: '',
        watchDurationSeconds: Math.floor(el.currentTime),
        completionPercentage: pct
      });
    }
  };

  const handleRate = async (rating: 1 | -1) => {
    const vid = initialVideo.id;
    const titleChannel = details?.channel ?? initialVideo.channel;
    if (rating === 1) {
      const next = !liked;
      setLiked(next);
      setDisliked(false);
      if (next) {
        orcaDb.recordInteraction(vid, 'like', titleChannel);
        orcaDb.removeInteraction(vid, 'dislike');
      } else {
        orcaDb.removeInteraction(vid, 'like');
      }
    } else {
      const next = !disliked;
      setDisliked(next);
      setLiked(false);
      if (next) {
        orcaDb.recordInteraction(vid, 'dislike', titleChannel);
        orcaDb.removeInteraction(vid, 'like');
      } else {
        orcaDb.removeInteraction(vid, 'dislike');
      }
    }

    if (account?.type === 'yt2009') {
      try {
        await yt2009Auth.rateVideo(account, vid, rating);
      } catch {
        onToast(t('rating_failed'));
      }
    }
  };

  const handleSubscribe = async () => {
    const cid = details?.channelId || initialVideo.channelId;
    if (!cid) return;
    const next = !subscribed;
    setSubscribed(next);
    if (next) orcaDb.recordInteraction(initialVideo.id, 'subscribe', details?.channel || initialVideo.channel);
    else orcaDb.removeInteraction(initialVideo.id, 'subscribe');

    if (account?.type === 'yt2009') {
      try {
        await yt2009Auth.manageSubscription(account, cid, next);
        orcaDb.updateSubscriptionCache(cid, next, {
          id: cid,
          title: details?.channel || cid,
          thumbnail: details?.channelIcon || ''
        });
      } catch {
        setSubscribed(!next);
        onToast(t('subscription_failed'));
      }
    }
  };

  const handleDownload = async () => {
    onToast(t('resolving_stream'));
    try {
      let targetUrl = rawStreamUrl;
      let host = playbackHost;
      if (!targetUrl) {
        const res = await backendManager.resolveStreamUrl(initialVideo.id, quality);
        targetUrl = res.url;
        host = res.client.host;
      }
      const titleClean = (details?.title || initialVideo.id).replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60);
      const filename = `${titleClean}_${quality}p.mp4`;
      const dlUrl = toDownloadMediaUrl(targetUrl, filename);
      const a = document.createElement('a');
      a.href = dlUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      orcaDb.recordDownload({
        id: `${initialVideo.id}_${Date.now()}`,
        videoId: initialVideo.id,
        title: details?.title || initialVideo.title || initialVideo.id,
        channel: details?.channel || initialVideo.channel || '',
        quality,
        backendHost: host || 'instance',
        savedAt: Date.now(),
        filename
      });
      onToast(t('download_complete', filename));
    } catch {
      onToast(t('download_failed'));
    }
  };

  const title = details?.title || initialVideo.title || initialVideo.id;
  const channel = details?.channel || initialVideo.channel;
  const channelId = details?.channelId || initialVideo.channelId;
  const channelIcon = details?.channelIcon || initialVideo.channelIcon;
  const allInstances = backendManager.getAllVideoInstanceDescriptors();

  return (
    <div className="pb-24 md:pb-10 space-y-5">
      {/* Back Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          {t('back')}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setInstanceOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs text-[#A5A5A5] hover:text-white font-mono-tabular"
          >
            <Server className="w-3.5 h-3.5" />
            <span>{playbackHost ? t('playback_via', playbackHost) : t('select_ins')}</span>
          </button>

          <button
            type="button"
            onClick={() => setQualityOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020] font-mono-tabular"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{quality}p</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Theater Column */}
        <div className="lg:col-span-8 space-y-4">
          {/* Video Stage */}
          <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-[#050505] border border-[#2D2D2D]">
            {streamLoading ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#050505]">
                <RefreshCw className="w-7 h-7 text-white animate-spin" />
                <p className="text-xs text-[#A5A5A5]">{t('resolving_stream')}</p>
              </div>
            ) : useEmbedFallback ? (
              <iframe
                key={`embed_${initialVideo.id}`}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(initialVideo.id)}?autoplay=1&rel=0&modestbranding=1`}
                title={title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                className="w-full h-full border-0 bg-black"
              />
            ) : streamError || !streamUrl ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#050505]">
                <p className="text-sm text-[#A5A5A5]">{streamError || t('all_instances_failed')}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => resolvePlayback(quality, details?.durationSeconds ?? 0)}
                    className="px-4 py-2 rounded-full bg-white text-[#0A0A0A] text-xs font-bold"
                  >
                    {t('explore_retry')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStreamError(null);
                      setUseEmbedFallback(true);
                      setPlaybackHost('YouTube Embed');
                    }}
                    className="px-4 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-white text-xs font-semibold"
                  >
                    {t('play_action')} (Embed)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInstanceOpen(true)}
                    className="px-4 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-white text-xs font-semibold"
                  >
                    {t('select_ins')}
                  </button>
                </div>
              </div>
            ) : config.useExternalPlayer ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center bg-[#050505]">
                <OrcaImage src={details?.thumbnail || initialVideo.thumbnail} alt={title} className="absolute inset-0 w-full h-full object-cover opacity-25" />
                <div className="relative z-10 space-y-3">
                  <p className="text-sm font-semibold text-white">{t('video_player_external')}</p>
                  <a
                    href={streamUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#0A0A0A] text-sm font-bold"
                  >
                    <ExternalLink className="w-4 h-4" />
                    {t('play_action')}
                  </a>
                </div>
              </div>
            ) : (
              <video
                ref={videoRef}
                key={streamUrl}
                src={streamUrl}
                poster={details?.thumbnail || initialVideo.thumbnail || undefined}
                controls
                autoPlay
                playsInline
                onTimeUpdate={handleTimeUpdate}
                onError={() => {
                  setUseEmbedFallback(true);
                  setPlaybackHost('YouTube Embed');
                }}
                className="w-full h-full bg-black"
              />
            )}
          </div>

          {/* Video Title + Stats */}
          <div className="space-y-3">
            <h1 className="text-lg sm:text-xl font-bold text-white leading-snug">{title}</h1>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#A5A5A5] tabular-nums flex items-center gap-2">
                {details && details.views >= 0 ? <span>{t('views', formatNumber(details.views))}</span> : null}
                {details?.publishedAt ? (
                  <>
                    <span>·</span>
                    <span>{formatTimeAgo(details.publishedAt)}</span>
                  </>
                ) : null}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRate(1)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border transition-colors ${
                    liked
                      ? 'bg-white text-[#0A0A0A] border-white'
                      : 'bg-[#151515] text-white border-[#2D2D2D] hover:bg-[#202020]'
                  }`}
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    {details && details.likes >= 0 ? formatNumber(details.likes) : t(liked ? 'liked' : 'like')}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRate(-1)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold border transition-colors ${
                    disliked
                      ? 'bg-white text-[#0A0A0A] border-white'
                      : 'bg-[#151515] text-white border-[#2D2D2D] hover:bg-[#202020]'
                  }`}
                >
                  <ThumbsDown className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('download')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#151515] border border-[#2D2D2D] text-xs font-semibold text-white hover:bg-[#202020]"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('share')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Channel Row */}
          {channel ? (
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#151515] border border-[#202020]">
              <button
                type="button"
                onClick={() => {
                  if (channelId) onOpenChannel(channelId, channel);
                }}
                className="flex items-center gap-3 min-w-0 text-start"
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-[#202020] border border-[#2D2D2D] shrink-0">
                  <OrcaImage src={channelIcon} alt={channel} fallbackType="avatar" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{channel}</div>
                  {details && details.subscribers >= 0 ? (
                    <div className="text-xs text-[#A5A5A5] tabular-nums">
                      {t('subscribers', formatNumber(details.subscribers))}
                    </div>
                  ) : null}
                </div>
              </button>

              {account ? (
                <button
                  type="button"
                  onClick={handleSubscribe}
                  className={`px-4 py-2 rounded-full text-xs font-bold transition-colors shrink-0 ${
                    subscribed
                      ? 'bg-[#202020] text-[#A5A5A5] border border-[#2D2D2D]'
                      : 'bg-white text-[#0A0A0A] hover:bg-[#E5E5E5]'
                  }`}
                >
                  {subscribed ? t('subscribed') : t('subscribe')}
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Description Card */}
          {loadingMeta ? (
            <div className="p-4 rounded-2xl bg-[#151515] border border-[#202020] text-xs text-[#A5A5A5]">
              {t('loading')}
            </div>
          ) : metaError ? (
            <div className="p-4 rounded-2xl bg-[#151515] border border-[#202020] text-xs text-[#A5A5A5]">
              {metaError}
            </div>
          ) : details?.description ? (
            <div className="p-4 rounded-2xl bg-[#151515] border border-[#202020]">
              <button
                type="button"
                onClick={() => setDescExpanded((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-white mb-2"
              >
                <span>{t('desc')}</span>
                {descExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              <p className={`text-xs text-[#D0D0D0] whitespace-pre-wrap leading-relaxed ${descExpanded ? '' : 'line-clamp-3'}`}>
                {details.description}
              </p>
            </div>
          ) : null}
        </div>

        {/* Right Side Column: Related & Comments */}
        <div className="lg:col-span-4 bg-[#151515]/60 border border-[#202020] rounded-2xl overflow-hidden">
          <div className="grid grid-cols-2 border-b border-[#202020]">
            <button
              type="button"
              onClick={() => setActiveSideTab('related')}
              className={`py-3 text-xs font-bold transition-colors ${
                activeSideTab === 'related'
                  ? 'text-white border-b-2 border-white bg-[#151515]'
                  : 'text-[#777777] hover:text-white'
              }`}
            >
              {t('related')} ({related.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSideTab('comments')}
              className={`py-3 text-xs font-bold transition-colors ${
                activeSideTab === 'comments'
                  ? 'text-white border-b-2 border-white bg-[#151515]'
                  : 'text-[#777777] hover:text-white'
              }`}
            >
              {t('comments')} ({comments.length})
            </button>
          </div>

          <div className="p-3 max-h-[70vh] overflow-y-auto space-y-2">
            {activeSideTab === 'related' ? (
              related.length === 0 ? (
                <p className="text-xs text-[#777777] text-center py-8">{t('no_related')}</p>
              ) : (
                related.map((rv) => (
                  <VideoCard
                    key={rv.id}
                    video={rv}
                    variant="compact"
                    onOpenVideo={onOpenVideo}
                    onOpenChannel={onOpenChannel}
                  />
                ))
              )
            ) : comments.length === 0 ? (
              <p className="text-xs text-[#777777] text-center py-8">{t('no_comments')}</p>
            ) : (
              <div className="space-y-4 p-2">
                {comments.map((c, idx) => (
                  <div key={idx} className="flex gap-3">
                    <div className="w-8 h-8 rounded-full overflow-hidden bg-[#202020] shrink-0">
                      <OrcaImage src={c.thumbnail} alt={c.author} fallbackType="avatar" className="w-full h-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-white">
                        {c.author}
                        {c.publishedAt ? (
                          <span className="text-[#777777] font-normal ms-1.5">{formatTimeAgo(c.publishedAt)}</span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[#D0D0D0] mt-1 whitespace-pre-wrap leading-relaxed">{c.content}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quality Selector Modal */}
      {qualityOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-xs bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#202020] flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t('select_quality')}</span>
              <button type="button" onClick={() => setQualityOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#202020]">
              {QUALITIES.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setQualityOpen(false);
                    setQuality(q);
                    resolvePlayback(q, details?.durationSeconds ?? 0);
                  }}
                  className={`w-full px-5 py-3 text-start text-sm font-mono-tabular hover:bg-[#202020] flex items-center justify-between ${
                    quality === q ? 'text-white font-bold' : 'text-[#A5A5A5]'
                  }`}
                >
                  <span>{q}p</span>
                  {q === '1080' ? <span className="text-[10px] text-[#777777]">Experimental</span> : null}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* Instance Switcher Modal */}
      {instanceOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#202020] flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t('select_ins')}</span>
              <button type="button" onClick={() => setInstanceOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#202020] max-h-72 overflow-y-auto">
              {allInstances.map((inst) => (
                <button
                  key={inst.host}
                  type="button"
                  onClick={() => {
                    setInstanceOpen(false);
                    resolvePlayback(quality, details?.durationSeconds ?? 0, inst.host);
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

      {/* Share Modal */}
      {shareOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-sm bg-[#151515] border border-[#2D2D2D] rounded-2xl overflow-hidden p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">{t('share')}</span>
              <button type="button" onClick={() => setShareOpen(false)} className="text-[#A5A5A5] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-[#0A0A0A] border border-[#202020] text-xs font-mono-tabular text-[#D0D0D0] break-all">
              https://youtube.com/watch?v={initialVideo.id}
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`https://youtube.com/watch?v=${initialVideo.id}`);
                orcaDb.recordInteraction(initialVideo.id, 'share', channel);
                setShareOpen(false);
                onToast(t('link_copied'));
              }}
              className="w-full py-2.5 rounded-full bg-white text-[#0A0A0A] text-sm font-bold"
            >
              {t('copy_link')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
