import React, { useEffect, useState } from 'react';
import { Film, User } from 'lucide-react';

function extractYtThumbFallback(src: string): string | null {
  const m = src.match(/\/vi\/([a-zA-Z0-9_-]{11})\//);
  if (m && m[1]) {
    const direct = `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg`;
    if (!src.includes('i.ytimg.com') || src.includes('/api/media')) {
      return direct;
    }
  }
  return null;
}

export function OrcaImage({
  src,
  alt,
  className = '',
  fallbackType = 'video'
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackType?: 'video' | 'avatar' | 'banner';
}) {
  const [activeSrc, setActiveSrc] = useState<string>(src || '');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src || '');
    setFailed(false);
  }, [src]);

  if (!activeSrc || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-[#151515] text-[#555555] ${className}`}
        aria-label={alt}
      >
        {fallbackType === 'avatar' ? (
          <User className="w-4 h-4" />
        ) : (
          <Film className="w-6 h-6 opacity-60" />
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => {
        if (fallbackType === 'video') {
          const ytFallback = extractYtThumbFallback(activeSrc);
          if (ytFallback && ytFallback !== activeSrc) {
            setActiveSrc(ytFallback);
            return;
          }
        }
        setFailed(true);
      }}
      className={className}
    />
  );
}
