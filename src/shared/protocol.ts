export type AvatarId = 'nebula' | 'ocean' | 'twilight' | 'aurora' | 'initials';

export type MatchMode = 'interests' | 'anyone';

export const CONVERSATION_TOPICS = [
  'Music',
  'Movies & TV',
  'Late-night thoughts',
  'Travel',
  'Tech & AI',
  'Gaming',
  'Books',
  'Design & Art',
  'Sports',
  'Food',
  'Life & Advice',
  'Random',
] as const;

export type ConversationTopic = (typeof CONVERSATION_TOPICS)[number];

export const REPORT_REASONS = [
  'Harassment or hate speech',
  'Spam or scam',
  'Inappropriate content',
  'Underage safety concern',
  'Other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface CountryOption {
  code: string;
  label: string;
  flag: string;
}

export const COUNTRIES: readonly CountryOption[] = [
  { code: '', label: 'Prefer not to say', flag: '' },
  { code: 'US', label: 'United States', flag: '🇺🇸' },
  { code: 'GB', label: 'United Kingdom', flag: '🇬🇧' },
  { code: 'CA', label: 'Canada', flag: '🇨🇦' },
  { code: 'AU', label: 'Australia', flag: '🇦🇺' },
  { code: 'DE', label: 'Germany', flag: '🇩🇪' },
  { code: 'FR', label: 'France', flag: '🇫🇷' },
  { code: 'ES', label: 'Spain', flag: '🇪🇸' },
  { code: 'IT', label: 'Italy', flag: '🇮🇹' },
  { code: 'NL', label: 'Netherlands', flag: '🇳🇱' },
  { code: 'SE', label: 'Sweden', flag: '🇸🇪' },
  { code: 'BR', label: 'Brazil', flag: '🇧🇷' },
  { code: 'MX', label: 'Mexico', flag: '🇲🇽' },
  { code: 'AR', label: 'Argentina', flag: '🇦🇷' },
  { code: 'JP', label: 'Japan', flag: '🇯🇵' },
  { code: 'KR', label: 'South Korea', flag: '🇰🇷' },
  { code: 'SG', label: 'Singapore', flag: '🇸🇬' },
  { code: 'IN', label: 'India', flag: '🇮🇳' },
  { code: 'ID', label: 'Indonesia', flag: '🇮🇩' },
  { code: 'PH', label: 'Philippines', flag: '🇵🇭' },
  { code: 'AE', label: 'UAE', flag: '🇦🇪' },
  { code: 'EG', label: 'Egypt', flag: '🇪🇬' },
  { code: 'NG', label: 'Nigeria', flag: '🇳🇬' },
  { code: 'ZA', label: 'South Africa', flag: '🇿🇦' },
  { code: 'TR', label: 'Turkey', flag: '🇹🇷' },
  { code: 'PK', label: 'Pakistan', flag: '🇵🇰' },
  { code: 'BD', label: 'Bangladesh', flag: '🇧🇩' },
  { code: 'PL', label: 'Poland', flag: '🇵🇱' },
  { code: 'NZ', label: 'New Zealand', flag: '🇳🇿' },
  { code: 'OTHER', label: 'Elsewhere', flag: '🌍' },
] as const;

export interface PublicProfile {
  nickname: string;
  avatarId: AvatarId;
  countryCode: string;
  bio: string;
}

export interface AuthUser {
  id: string;
  username: string;
  profile: PublicProfile;
  blockedCount: number;
  createdAt: string;
}

export interface OnlineDirectoryUser {
  userId: string;
  username: string;
  profile: PublicProfile;
  availability: 'available' | 'busy';
}

export interface CommunityStats {
  onlineCount: number;
  searchingCount: number;
  activeChatsCount: number;
  completedChatsCount: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sender: 'self' | 'stranger' | 'system';
  text: string;
  timestamp: string;
}

export interface PartnerInfo {
  userId: string;
  username: string;
  profile: PublicProfile;
  topics: string[];
  sharedTopics: string[];
  roomId: string;
  connectedAt: string;
  online: boolean;
}

export type ChatEndReason =
  | 'you_ended'
  | 'you_next'
  | 'stranger_next'
  | 'stranger_left'
  | 'stranger_disconnected'
  | 'blocked'
  | 'reported_and_blocked';

export type ClientEvent =
  | { type: 'auth:identify'; token: string }
  | { type: 'auth:signout' }
  | { type: 'profile:update'; profile: PublicProfile }
  | { type: 'match:start'; topics: string[]; mode: MatchMode; profile: PublicProfile }
  | { type: 'match:update_mode'; mode: MatchMode; topics: string[] }
  | { type: 'match:cancel' }
  | { type: 'match:next'; topics: string[]; mode: MatchMode; profile: PublicProfile }
  | { type: 'direct:connect'; targetUserId: string }
  | { type: 'chat:message'; roomId: string; clientMessageId: string; text: string }
  | { type: 'chat:typing'; roomId: string; isTyping: boolean }
  | { type: 'chat:end'; roomId: string }
  | { type: 'safety:block'; roomId: string }
  | { type: 'safety:unblock_all' }
  | { type: 'safety:report'; roomId: string | null; reason: ReportReason; details: string; alsoBlock: boolean }
  | { type: 'stats:request' };

export type ServerEvent =
  | { type: 'session:ready'; sessionId: string; stats: CommunityStats; blockedCount: number }
  | { type: 'auth:verified'; user: AuthUser; blockedCount: number }
  | { type: 'auth:cleared' }
  | { type: 'stats:update'; stats: CommunityStats }
  | { type: 'directory:update'; users: OnlineDirectoryUser[] }
  | { type: 'match:searching'; startedAt: string; mode: MatchMode; topics: string[] }
  | { type: 'match:cancelled' }
  | {
      type: 'match:found';
      roomId: string;
      partnerUserId: string;
      partnerUsername: string;
      partner: PublicProfile;
      partnerTopics: string[];
      sharedTopics: string[];
      connectedAt: string;
    }
  | {
      type: 'chat:message';
      roomId: string;
      id: string;
      clientMessageId?: string;
      sender: 'self' | 'stranger';
      text: string;
      timestamp: string;
    }
  | { type: 'chat:typing'; roomId: string; isTyping: boolean }
  | { type: 'chat:ended'; roomId: string; reason: ChatEndReason; canReportLast: boolean }
  | { type: 'safety:blocked'; blockedCount: number }
  | { type: 'safety:blocks_cleared'; blockedCount: number }
  | { type: 'safety:report_ack'; ok: boolean; reportId?: string; error?: string; blockedCount: number }
  | { type: 'error'; code: string; message: string };
