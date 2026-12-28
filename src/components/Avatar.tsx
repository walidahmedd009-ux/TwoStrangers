import { useState } from 'react';
import { AVATAR_OPTIONS } from '../data/assets';
import type { AvatarId } from '../shared/protocol';

interface AvatarProps {
  avatarId: AvatarId;
  nickname: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showOnline?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
  xl: 'h-20 w-20 text-xl',
};

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'TS';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function Avatar({ avatarId, nickname, size = 'md', showOnline = false, className = '' }: AvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const option = AVATAR_OPTIONS.find((item) => item.id === avatarId) ?? AVATAR_OPTIONS[0];
  const useImage = Boolean(option.src) && !imgFailed;

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} overflow-hidden rounded-[4px] border border-[#444444] bg-[#242424] flex items-center justify-center font-display font-bold uppercase text-[#A5FF69] select-none`}
      >
        {useImage ? (
          <img
            src={option.src}
            alt={nickname.trim() || option.label}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <span>{getInitials(nickname)}</span>
        )}
      </div>
      {showOnline && (
        <span
          aria-label="Online"
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 border-2 border-[#151515] bg-[#A5FF69]"
        />
      )}
    </div>
  );
}
