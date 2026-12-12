import { useState } from 'react';
import type { Channel } from '../types/channel';

interface ChannelLogoProps {
  channel: Channel;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ChannelLogo({ channel, size = 'md', className = '' }: ChannelLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'w-12 h-9 rounded-lg'
      : size === 'lg'
        ? 'w-20 h-14 rounded-xl'
        : 'w-16 h-11 rounded-lg';

  if (channel.logoUrl && !imgFailed) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden bg-[#121622] border border-white/10 flex items-center justify-center p-1 ${className}`}
      >
        <img
          src={channel.logoUrl}
          alt={`شعار قناة ${channel.name}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  const isBein = channel.category === 'bein' || channel.name.toLowerCase().includes('bein');
  const isPremier = channel.tvgId === 'premier_sports' || channel.name.toLowerCase().includes('premier');

  if (isBein) {
    const chNum = channel.channelNumber || 'HD';
    return (
      <div
        className={`${dims} shrink-0 relative overflow-hidden border border-violet-400/25 shadow-sm select-none ${className}`}
        aria-label={`شعار ${channel.name}`}
      >
        <svg viewBox="0 0 120 80" className="w-full h-full block" role="img" aria-label={channel.name}>
          <defs>
            <linearGradient id={`bein-bg-${channel.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#5B21B6" />
              <stop offset="55%" stopColor="#4C1D95" />
              <stop offset="100%" stopColor="#240A47" />
            </linearGradient>
            <linearGradient id={`bein-ribbon-${channel.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          <rect width="120" height="80" fill={`url(#bein-bg-${channel.id})`} />
          <polygon points="0,56 120,44 120,80 0,80" fill="rgba(0,0,0,0.28)" />
          <rect x="0" y="54" width="120" height="4" fill={`url(#bein-ribbon-${channel.id})`} />

          {/* beIN Wordmark */}
          <text
            x="10"
            y="34"
            fill="#FFFFFF"
            fontFamily="Cairo, sans-serif"
            fontWeight="800"
            fontSize="24"
            letterSpacing="-0.5"
          >
            beIN
          </text>

          {/* SPORTS label */}
          <text
            x="10"
            y="49"
            fill="#DDD6FE"
            fontFamily="Cairo, sans-serif"
            fontWeight="700"
            fontSize="10.5"
            letterSpacing="1.6"
          >
            SPORTS
          </text>

          {/* Channel Number Box */}
          <rect x="81" y="12" width="29" height="36" rx="6" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.25)" strokeWidth="1" />
          <text
            x="95.5"
            y="38"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="700"
            fontSize="22"
          >
            {chNum}
          </text>

          {/* FHD label at bottom */}
          <text
            x="10"
            y="72"
            fill="#CBD5E1"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
            fontSize="9.5"
            letterSpacing="1"
          >
            HD · LIVE
          </text>
        </svg>
      </div>
    );
  }

  if (isPremier) {
    return (
      <div
        className={`${dims} shrink-0 relative overflow-hidden border border-rose-400/25 shadow-sm select-none ${className}`}
        aria-label={`شعار ${channel.name}`}
      >
        <svg viewBox="0 0 120 80" className="w-full h-full block" role="img" aria-label={channel.name}>
          <defs>
            <linearGradient id="premier-bg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0F172A" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
          </defs>
          <rect width="120" height="80" fill="url(#premier-bg)" />
          <polygon points="88,0 120,0 120,80 68,80" fill="#E11D48" opacity="0.9" />
          <polygon points="78,0 86,0 66,80 58,80" fill="#F43F5E" opacity="0.55" />
          <text
            x="10"
            y="32"
            fill="#FFFFFF"
            fontFamily="Cairo, sans-serif"
            fontWeight="800"
            fontSize="14"
            letterSpacing="0.5"
          >
            PREMIER
          </text>
          <text
            x="10"
            y="49"
            fill="#CBD5E1"
            fontFamily="Cairo, sans-serif"
            fontWeight="700"
            fontSize="11.5"
            letterSpacing="1.2"
          >
            SPORTS
          </text>
          <text
            x="10"
            y="70"
            fill="#94A3B8"
            fontFamily="JetBrains Mono, monospace"
            fontWeight="600"
            fontSize="9"
          >
            UK · HD
          </text>
        </svg>
      </div>
    );
  }

  return (
    <div
      className={`${dims} shrink-0 relative overflow-hidden border border-white/10 bg-[#151A26] flex items-center justify-center ${className}`}
    >
      <img
        src="/src/assets/images/sports_broadcast_logo_1797104145714.jpg"
        alt={`شعار ${channel.name}`}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
    </div>
  );
}
