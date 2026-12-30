/**
 * @file Shared user avatar component rendering an uploaded profile photo with initials/icon fallback.
 */
import React, { useState } from 'react';
import { UserCircle } from '@phosphor-icons/react';
import { filesAPI } from '@/services/api';
import { getInitials } from '@/components/navbarHelpers';
import { cn } from '@/lib/utils';

const AVATAR_SIZE_CLASSES = {
  sm: { box: 'h-7 w-7 rounded-xs text-xs', icon: 18 },
  md: { box: 'h-10 w-10 rounded-sm text-sm', icon: 24 },
  lg: { box: 'h-14 w-14 rounded-sm text-lg', icon: 32 },
  xl: { box: 'h-20 w-20 rounded-md text-2xl', icon: 44 },
};

const normalizeAvatarId = (avatar) => {
  if (!avatar) return '';
  if (typeof avatar === 'string') return avatar;
  return avatar._id || avatar.id || '';
};

/**
 * Displays a user's uploaded avatar image when available, falling back cleanly to
 * uppercase initials or a neutral Phosphor `UserCircle` icon on load failure or absence.
 *
 * @param {object} props
 * @param {string} [props.name] - User display name used for alt text and initials fallback.
 * @param {string|object|null} [props.avatar] - FileAsset ID or object for the profile photo.
 * @param {'sm'|'md'|'lg'|'xl'} [props.size='sm'] - Visual avatar size preset.
 * @param {boolean} [props.decorative=false] - Hides image from screen readers when adjacent to visible name text.
 * @param {string} [props.className] - Extra classes merged into the outer avatar frame.
 * @returns {React.ReactElement}
 */
export function UserAvatar({ name = '', avatar = null, size = 'sm', decorative = false, className }) {
  const [failedAvatarId, setFailedAvatarId] = useState('');
  const preset = AVATAR_SIZE_CLASSES[size] || AVATAR_SIZE_CLASSES.sm;
  const avatarId = normalizeAvatarId(avatar);
  const avatarUrl = avatarId && failedAvatarId !== avatarId ? filesAPI.getFileUrl(avatarId) : '';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={decorative ? '' : name || ''}
        aria-hidden={decorative || undefined}
        loading="lazy"
        decoding="async"
        onError={() => setFailedAvatarId(avatarId)}
        className={cn(
          'shrink-0 border border-mountain bg-recessed object-cover',
          preset.box,
          className
        )}
      />
    );
  }

  const initials = getInitials(name);
  if (initials) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          'flex shrink-0 items-center justify-center bg-cobalt font-display font-bold text-on-cobalt',
          preset.box,
          className
        )}
      >
        {initials}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center border border-valley-line bg-cobalt-soft text-cobalt-ink',
        preset.box,
        className
      )}
    >
      <UserCircle size={preset.icon} weight="duotone" aria-hidden="true" />
    </span>
  );
}
