import React from 'react';
import type { VideoInfo } from '../types/orca';
import { useI18n } from '../i18n/useI18n';
import { OrcaImage } from './OrcaMedia';

interface VideoCardProps {
  video: VideoInfo;
  variant?: 'grid' | 'compact' | 'noicon';
  onOpenVideo: (video: VideoInfo) => void;
  onOpenChannel?: (channelId: string, channelName: string) => void;
}

export function VideoCard({ video, variant = 'grid', onOpenVideo, onOpenChannel }: VideoCardProps) {
  const { t, formatNumber, formatTimeAgo } = useI18n();

  const metaParts: string[] = [];
  if (video.channel && variant !== 'noicon') metaParts.push(video.channel);
  if (video.views >= 0) metaParts.push(t('views', formatNumber(video.views)));
  if (video.publishedAt) metaParts.push(formatTimeAgo(video.publishedAt));

  if (variant === 'compact') {
    return (
      <div
        onClick={() => onOpenVideo(video)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenVideo(video);
          }
        }}
        className="group flex gap-3 p-2 rounded-xl hover:bg-[#151515] transition-colors cursor-pointer"
      >
        <div className="relative w-40 shrink-0 aspect-video rounded-lg overflow-hidden bg-[#151515] border border-[#202020]">
          <OrcaImage src={video.thumbnail} alt={video.title} className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300" />
          {video.duration ? (
            <span className="absolute bottom-1.5 end-1.5 px-1.5 py-0.5 rounded bg-[#050505]/90 text-[11px] font-medium text-white font-mono-tabular border border-white/10">
              {video.duration}
            </span>
          ) : null}
        </div>
        <div className="flex-1 min-w-0 flex flex-col justify-start py-0.5">
          <h4 className="text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-white/90">
            {video.title}
          </h4>
          {video.channel ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                if (video.channelId && onOpenChannel) onOpenChannel(video.channelId, video.channel);
              }}
              className="mt-1 text-start text-xs text-[#A5A5A5] hover:text-white truncate"
            >
              {video.channel}
            </button>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#777777] tabular-nums">
            {video.views >= 0 ? <span>{t('views', formatNumber(video.views))}</span> : null}
            {video.views >= 0 && video.publishedAt ? <span>·</span> : null}
            {video.publishedAt ? <span>{formatTimeAgo(video.publishedAt)}</span> : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpenVideo(video)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenVideo(video);
        }
      }}
      className="group flex flex-col rounded-xl overflow-hidden bg-[#151515]/70 hover:bg-[#151515] border border-[#202020] hover:border-[#2D2D2D] transition-all cursor-pointer"
    >
      <div className="relative w-full aspect-video bg-[#0A0A0A] overflow-hidden">
        <OrcaImage
          src={video.thumbnail}
          alt={video.title}
          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
        />
        {video.duration ? (
          <span className="absolute bottom-2 end-2 px-1.5 py-0.5 rounded bg-[#050505]/90 text-[11px] font-medium text-white font-mono-tabular border border-white/10">
            {video.duration}
          </span>
        ) : null}
      </div>

      <div className="p-3.5 flex gap-3 items-start">
        {variant !== 'noicon' ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (video.channelId && onOpenChannel) onOpenChannel(video.channelId, video.channel);
            }}
            className="w-9 h-9 rounded-full overflow-hidden shrink-0 border border-[#2D2D2D] bg-[#202020] mt-0.5"
            title={video.channel}
          >
            <OrcaImage
              src={video.channelIcon}
              alt={video.channel || 'Channel'}
              fallbackType="avatar"
              className="w-full h-full object-cover"
            />
          </button>
        ) : null}

        <div className="flex-1 min-w-0">
          <h3 className="text-[14px] font-semibold text-white line-clamp-2 leading-snug">
            {video.title}
          </h3>
          {metaParts.length > 0 ? (
            <p className="mt-1.5 text-xs text-[#A5A5A5] line-clamp-1 tabular-nums">
              {metaParts.join(' · ')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
