import type { AvatarId } from '../shared/protocol';

export const HERO_BACKDROP_SRC = '/src/assets/images/hero_midnight_aurora_1798449911370.jpg';

export interface AvatarOption {
  id: AvatarId;
  label: string;
  src?: string;
  fallbackGradient: string;
}

export const AVATAR_OPTIONS: readonly AvatarOption[] = [
  {
    id: 'nebula',
    label: 'Grid Moss',
    src: '/src/assets/images/avatar_nebula_1798449910913.jpg',
    fallbackGradient: 'from-[#2A4D36] via-[#1C2F27] to-[#151515]',
  },
  {
    id: 'ocean',
    label: 'Cyber Cyan',
    src: '/src/assets/images/avatar_ocean_1798449911198.jpg',
    fallbackGradient: 'from-[#3D92B5] via-[#265F83] to-[#151515]',
  },
  {
    id: 'twilight',
    label: 'Slate Grid',
    src: '/src/assets/images/avatar_twilight_1798449911889.jpg',
    fallbackGradient: 'from-[#4FA14C] via-[#31769E] to-[#151515]',
  },
  {
    id: 'aurora',
    label: 'Pulse Lime',
    src: '/src/assets/images/avatar_aurora_1798449913337.jpg',
    fallbackGradient: 'from-[#5EC6CE] via-[#3C8644] to-[#151515]',
  },
  {
    id: 'initials',
    label: 'Monogram',
    fallbackGradient: 'from-[#242424] via-[#1E1E1E] to-[#151515]',
  },
] as const;

export const EMOJI_GROUPS: readonly { label: string; emojis: readonly string[] }[] = [
  {
    label: 'Reactions',
    emojis: ['👋', '😄', '😂', '🥹', '😊', '🤔', '😮', '🔥', '✨', '💙', '💜', '🙌', '👏', '💯', '👀', '😅'],
  },
  {
    label: 'Vibes',
    emojis: ['🌙', '🎧', '☕', '🌍', '🎬', '🎮', '📚', '✈️', '🍕', '🎨', '⚡', '💫', '🫶', '🤝', '🫡', '😌'],
  },
] as const;

export const ICEBREAKERS: readonly string[] = [
  'What song have you had on repeat lately?',
  'What time is it where you are right now?',
  'Unpopular opinion you genuinely stand by?',
  'What is one place you want to visit this year?',
] as const;
