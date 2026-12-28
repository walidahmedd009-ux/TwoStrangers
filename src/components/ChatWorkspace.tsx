import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Check,
  Copy,
  Flag,
  Info,
  Loader2,
  LogOut,
  MessageSquare,
  RefreshCw,
  SendHorizontal,
  Shuffle,
  Smile,
  Users,
  X,
} from 'lucide-react';
import { ICEBREAKERS } from '../data/assets';
import type { ChatPhase, SocketStatus } from '../hooks/useTwoStrangers';
import {
  CONVERSATION_TOPICS,
  COUNTRIES,
  type AuthUser,
  type ChatEndReason,
  type ChatMessage,
  type CommunityStats,
  type MatchMode,
  type OnlineDirectoryUser,
  type PartnerInfo,
  type PublicProfile,
} from '../shared/protocol';
import { Avatar } from './Avatar';
import { EmojiPicker } from './EmojiPicker';

interface ChatWorkspaceProps {
  socketStatus: SocketStatus;
  stats: CommunityStats | null;
  authUser: AuthUser | null;
  directory: OnlineDirectoryUser[];
  profile: PublicProfile;
  mode: MatchMode;
  selectedTopics: string[];
  chatPhase: ChatPhase;
  searchStartedAt: number | null;
  partner: PartnerInfo | null;
  messages: ChatMessage[];
  partnerTyping: boolean;
  endReason: ChatEndReason | null;
  canReportLast: boolean;
  blockedCount: number;
  lastError: string | null;
  connectionFlash: boolean;
  onModeChange: (mode: MatchMode) => void;
  onToggleTopic: (topic: string) => void;
  onStartMatching: (override?: { mode?: MatchMode; topics?: string[] }) => void;
  onConnectToUser: (userId: string) => void;
  onCancelMatching: () => void;
  onNextStranger: () => void;
  onSendMessage: (text: string) => boolean;
  onNotifyTyping: (isTyping: boolean) => void;
  onEndChat: () => void;
  onOpenReport: () => void;
  onOpenBlock: () => void;
  onOpenProfile: () => void;
  onClearError: () => void;
  onRetryConnection: () => void;
  onGoHome: () => void;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

function getCountryLabel(code: string): string {
  const match = COUNTRIES.find((c) => c.code === code);
  if (!match || !match.code) return '';
  return `${match.flag} ${match.label}`;
}

function getEndedHeading(reason: ChatEndReason | null): { title: string; subtitle: string } {
  switch (reason) {
    case 'you_ended':
      return {
        title: 'Conversation ended',
        subtitle: 'Ready whenever you want to meet someone else.',
      };
    case 'stranger_next':
      return {
        title: 'Stranger moved on',
        subtitle: 'They switched to a new conversation. Find your next match now.',
      };
    case 'stranger_left':
      return {
        title: 'Stranger left',
        subtitle: 'This room has closed. Start another conversation anytime.',
      };
    case 'stranger_disconnected':
      return {
        title: 'Connection dropped',
        subtitle: 'The other person disconnected from the room.',
      };
    case 'blocked':
      return {
        title: 'User blocked',
        subtitle: 'They will not be matched with you again during this session.',
      };
    case 'reported_and_blocked':
      return {
        title: 'Reported & blocked',
        subtitle: 'Thanks for keeping the space respectful.',
      };
    default:
      return {
        title: 'Chat closed',
        subtitle: 'Start a new conversation whenever you are ready.',
      };
  }
}

export function ChatWorkspace({
  socketStatus,
  stats,
  authUser,
  directory,
  profile,
  mode,
  selectedTopics,
  chatPhase,
  searchStartedAt,
  partner,
  messages,
  partnerTyping,
  endReason,
  canReportLast,
  blockedCount,
  lastError,
  connectionFlash,
  onModeChange,
  onToggleTopic,
  onStartMatching,
  onConnectToUser,
  onCancelMatching,
  onNextStranger,
  onSendMessage,
  onNotifyTyping,
  onEndChat,
  onOpenReport,
  onOpenBlock,
  onOpenProfile,
  onClearError,
  onRetryConnection,
  onGoHome,
}: ChatWorkspaceProps) {
  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [lobbyTab, setLobbyTab] = useState<'random' | 'online'>('random');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isTypingSentRef = useRef(false);

  const partnerName = partner?.profile.nickname.trim() || 'Stranger';
  const partnerCountry = partner ? getCountryLabel(partner.profile.countryCode) : '';

  useEffect(() => {
    if (chatPhase !== 'searching' || !searchStartedAt) {
      setElapsedMs(0);
      return;
    }
    setElapsedMs(Date.now() - searchStartedAt);
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - searchStartedAt);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [chatPhase, searchStartedAt]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, partnerTyping, chatPhase]);

  useEffect(() => {
    if (chatPhase === 'connected') {
      inputRef.current?.focus();
    } else {
      setEmojiOpen(false);
      setMobileDrawerOpen(false);
      setDraft('');
      isTypingSentRef.current = false;
    }
  }, [chatPhase, partner?.roomId]);

  const handleDraftChange = (value: string) => {
    setDraft(value.slice(0, 800));
    const hasText = value.trim().length > 0;
    if (hasText) {
      isTypingSentRef.current = true;
      onNotifyTyping(true);
    } else if (isTypingSentRef.current) {
      isTypingSentRef.current = false;
      onNotifyTyping(false);
    }
  };

  const handleSend = (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (onSendMessage(trimmed)) {
      setDraft('');
      setEmojiOpen(false);
      isTypingSentRef.current = false;
      inputRef.current?.focus();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    setDraft((prev) => `${prev}${emoji}`.slice(0, 800));
    onNotifyTyping(true);
    isTypingSentRef.current = true;
    inputRef.current?.focus();
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2200);
    } catch {
      setCopiedInvite(false);
    }
  };

  const hasUserMessages = messages.some((m) => m.sender === 'self' || m.sender === 'stranger');
  const endedCopy = getEndedHeading(endReason);

  return (
    <div className="pixel-grid-bg flex h-[100dvh] flex-col">
      {/* Top Chat Header */}
      <header className="sticky top-0 z-30 border-b border-[#383838] bg-[#151515]/95 backdrop-blur-sm">
        <div className="h-[2px] w-full bg-[#A5FF69]" aria-hidden="true" />
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onGoHome}
              aria-label="Back to home"
              className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#3A3A3A] bg-[#242424] text-[#F2F2EE] transition-colors hover:border-[#A5FF69] hover:text-[#A5FF69]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            {chatPhase === 'connected' && partner ? (
              <div className="flex min-w-0 items-center gap-3">
                <Avatar
                  avatarId={partner.profile.avatarId}
                  nickname={partnerName}
                  size="sm"
                  showOnline={partner.online}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-display text-sm font-bold uppercase text-[#F2F2EE]">
                      {partnerName}
                    </span>
                    {partner.username && (
                      <span className="hidden truncate font-mono text-[11px] text-[#A5FF69] sm:inline">
                        @{partner.username}
                      </span>
                    )}
                    {partnerCountry && (
                      <span className="hidden truncate font-mono text-[11px] uppercase text-[#9E9E9E] md:inline">
                        {partnerCountry}
                      </span>
                    )}
                  </div>
                  <p className="truncate font-mono text-[11px] uppercase tracking-wider text-[#9E9E9E]">
                    {partnerTyping ? (
                      <span className="text-[#A5FF69]">Typing…</span>
                    ) : partner.online ? (
                      <span className="text-[#A5FF69]">Online</span>
                    ) : (
                      'Offline'
                    )}
                    {partner.sharedTopics.length > 0 && (
                      <>
                        <span className="mx-1.5 text-[#555]" aria-hidden="true">/</span>
                        <span>{partner.sharedTopics.slice(0, 2).join(', ')}</span>
                      </>
                    )}
                  </p>
                </div>
              </div>
            ) : (
              <div className="min-w-0">
                <span className="font-display text-sm font-bold uppercase tracking-wider text-[#F2F2EE]">
                  TwoStrangers
                </span>
                {stats && socketStatus === 'open' && (
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#9E9E9E]">
                    <span className="tabular-nums text-[#A5FF69]">{stats.onlineCount}</span> Active Now
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {chatPhase === 'connected' ? (
              <>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(true)}
                  aria-label="Partner details and options"
                  className="flex h-9 w-9 items-center justify-center border border-[#3A3A3A] bg-[#242424] text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69] lg:hidden"
                >
                  <Info className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onNextStranger}
                  className="cyber-btn-lime inline-flex h-9 items-center gap-1.5 px-3 font-display text-xs font-bold uppercase tracking-wider whitespace-nowrap active:translate-y-[1px]"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Next Stranger</span>
                  <span className="sm:hidden">Next</span>
                </button>

                <button
                  type="button"
                  onClick={onEndChat}
                  aria-label="End conversation"
                  className="inline-flex h-9 items-center gap-1.5 border border-[#3A3A3A] bg-[#242424] px-3 font-mono text-xs uppercase tracking-wider text-[#F2F2EE] whitespace-nowrap transition-colors hover:border-[#F2F2EE]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">End</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onOpenProfile}
                className="inline-flex h-9 items-center gap-2 border border-[#3A3A3A] bg-[#242424] px-2.5 font-mono text-xs uppercase tracking-wider text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69]"
              >
                <Avatar avatarId={profile.avatarId} nickname={profile.nickname || 'TS'} size="sm" className="!h-6 !w-6" />
                <span className="hidden max-w-[120px] truncate sm:inline">{profile.nickname.trim() || 'Profile'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Connection / Error Alert */}
      {(socketStatus === 'reconnecting' || socketStatus === 'error' || lastError) && (
        <div
          role="alert"
          className="border-b border-[#A5FF69]/40 bg-[#242424] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#F2F2EE]"
        >
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {socketStatus === 'reconnecting' ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#A5FF69]" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-[#A5FF69]" />
              )}
              <span className="truncate">
                {lastError ||
                  (socketStatus === 'reconnecting'
                    ? 'Connection interrupted. Reconnecting…'
                    : 'Unable to reach live server.')}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(socketStatus === 'error' || socketStatus === 'reconnecting') && (
                <button
                  type="button"
                  onClick={onRetryConnection}
                  className="inline-flex items-center gap-1 border border-[#A5FF69] px-2 py-0.5 text-[11px] font-bold text-[#A5FF69] hover:bg-[#A5FF69] hover:text-[#151515]"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry
                </button>
              )}
              {lastError && (
                <button
                  type="button"
                  onClick={onClearError}
                  aria-label="Dismiss error"
                  className="p-1 text-[#9E9E9E] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1">
        <div className="flex min-h-0 flex-1 flex-col">
          {/* IDLE LOBBY */}
          {chatPhase === 'idle' && (
            <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-8 chat-scroll">
              <div className="cyber-card animate-fade-up w-full max-w-2xl p-6 sm:p-8">
                <div className="flex items-start justify-between gap-4 border-b border-[#3A3A3A] pb-5">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#A5FF69]">
                      Lobby × × ×
                    </p>
                    <h1 className="mt-2 font-display text-xl font-bold uppercase tracking-wide text-[#F2F2EE] sm:text-2xl">
                      {lobbyTab === 'random' ? 'Ready to match' : 'Online users'}
                    </h1>
                  </div>
                  <Avatar
                    avatarId={profile.avatarId}
                    nickname={profile.nickname || authUser?.username || 'Stranger'}
                    size="lg"
                    className="hidden sm:inline-flex"
                  />
                </div>

                {/* Random Match vs Online Users Tab */}
                <div className="mt-5 grid grid-cols-2 gap-1 border border-[#3A3A3A] bg-[#151515] p-1">
                  <button
                    type="button"
                    onClick={() => setLobbyTab('random')}
                    aria-pressed={lobbyTab === 'random'}
                    className={`inline-flex h-9 items-center justify-center gap-2 font-mono text-xs uppercase tracking-wider transition-colors ${
                      lobbyTab === 'random'
                        ? 'bg-[#A5FF69] font-bold text-[#151515]'
                        : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
                    }`}
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>Random Match</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLobbyTab('online')}
                    aria-pressed={lobbyTab === 'online'}
                    className={`inline-flex h-9 items-center justify-center gap-2 font-mono text-xs uppercase tracking-wider transition-colors ${
                      lobbyTab === 'online'
                        ? 'bg-[#A5FF69] font-bold text-[#151515]'
                        : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    <span>Online ({directory.length})</span>
                  </button>
                </div>

                {lobbyTab === 'random' ? (
                  <>
                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <div className="inline-flex border border-[#3A3A3A] bg-[#151515] p-1">
                        <button
                          type="button"
                          onClick={() => onModeChange('anyone')}
                          aria-pressed={mode === 'anyone'}
                          className={`h-8 px-3.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                            mode === 'anyone'
                              ? 'bg-[#A5FF69] font-bold text-[#151515]'
                              : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
                          }`}
                        >
                          Anyone
                        </button>
                        <button
                          type="button"
                          onClick={() => onModeChange('interests')}
                          aria-pressed={mode === 'interests'}
                          className={`h-8 px-3.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                            mode === 'interests'
                              ? 'bg-[#A5FF69] font-bold text-[#151515]'
                              : 'text-[#9E9E9E] hover:text-[#F2F2EE]'
                          }`}
                        >
                          Interests
                        </button>
                      </div>
                      {blockedCount > 0 && (
                        <span className="font-mono text-xs uppercase text-[#9E9E9E]">
                          {blockedCount} blocked
                        </span>
                      )}
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2">
                      {CONVERSATION_TOPICS.map((topic) => {
                        const active = selectedTopics.includes(topic);
                        return (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => onToggleTopic(topic)}
                            aria-pressed={active}
                            className={`min-h-[38px] border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                              active
                                ? 'border-[#A5FF69] bg-[#A5FF69] font-bold text-[#151515]'
                                : 'border-[#3A3A3A] bg-[#151515] text-[#D0D0CC] hover:border-[#A5FF69] hover:text-[#A5FF69]'
                            }`}
                          >
                            {topic}
                          </button>
                        );
                      })}
                    </div>

                    {mode === 'interests' && selectedTopics.length === 0 && (
                      <p className="mt-4 font-mono text-xs uppercase text-[#A5FF69]">
                        Select a topic to match by interest, or we will match anyone online.
                      </p>
                    )}

                    <div className="mt-7 flex flex-col gap-3 border-t border-[#3A3A3A] pt-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="font-mono text-xs uppercase tracking-wider text-[#9E9E9E]">
                        {socketStatus === 'connecting' ? (
                          'Connecting…'
                        ) : stats ? (
                          <>
                            <span className="tabular-nums text-[#A5FF69]">{stats.onlineCount}</span> Active Now
                          </>
                        ) : (
                          'Offline'
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={socketStatus === 'connecting'}
                        onClick={() => onStartMatching()}
                        className="cyber-btn-lime inline-flex h-11 items-center justify-center gap-2 px-6 font-display text-sm font-bold uppercase tracking-wider whitespace-nowrap disabled:opacity-60"
                      >
                        {socketStatus === 'connecting' && <Loader2 className="h-4 w-4 animate-spin" />}
                        <span>{`<Start Talking>`}</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mt-5">
                    {directory.length === 0 ? (
                      <div className="border border-[#333333] bg-[#151515] px-5 py-8 text-center">
                        <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#A5FF69]">
                          No Other Users Online
                        </p>
                        <p className="mx-auto mt-2 max-w-sm font-mono text-[11px] leading-relaxed text-[#9E9E9E]">
                          Only genuinely signed-in accounts appear here. Share this link with a friend or open another browser window to start a real chat.
                        </p>
                        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={handleCopyInvite}
                            className="inline-flex h-9 items-center gap-1.5 border border-[#444444] bg-[#242424] px-3.5 font-mono text-[11px] uppercase text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69]"
                          >
                            {copiedInvite ? <Check className="h-3.5 w-3.5 text-[#A5FF69]" /> : <Copy className="h-3.5 w-3.5" />}
                            <span>{copiedInvite ? 'Copied' : 'Copy Link'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setLobbyTab('random')}
                            className="inline-flex h-9 items-center border border-[#A5FF69] px-3.5 font-mono text-[11px] uppercase text-[#A5FF69] hover:bg-[#A5FF69] hover:text-[#151515]"
                          >
                            Random Match
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ul className="max-h-72 space-y-2 overflow-y-auto chat-scroll pr-1">
                        {directory.map((entry) => {
                          const displayName = entry.profile.nickname.trim() || entry.username;
                          const country = getCountryLabel(entry.profile.countryCode);
                          const available = entry.availability === 'available';
                          return (
                            <li
                              key={entry.userId}
                              className="flex items-center justify-between gap-3 border border-[#333333] bg-[#151515] p-3"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <Avatar
                                  avatarId={entry.profile.avatarId}
                                  nickname={displayName}
                                  size="sm"
                                  showOnline={available}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate font-display text-xs font-bold uppercase text-[#F2F2EE]">
                                      {displayName}
                                    </span>
                                    <span className="truncate font-mono text-[11px] text-[#A5FF69]">
                                      @{entry.username}
                                    </span>
                                  </div>
                                  <p className="truncate font-mono text-[10px] uppercase tracking-wider text-[#9E9E9E]">
                                    <span className={available ? 'text-[#A5FF69]' : 'text-[#888]'}>
                                      {available ? 'Available' : 'Busy'}
                                    </span>
                                    {country && (
                                      <>
                                        <span className="mx-1.5 text-[#555]">/</span>
                                        <span>{country}</span>
                                      </>
                                    )}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={!available}
                                onClick={() => onConnectToUser(entry.userId)}
                                className={`inline-flex h-8 shrink-0 items-center gap-1.5 px-3 font-mono text-[11px] font-bold uppercase tracking-wider ${
                                  available
                                    ? 'cyber-btn-lime'
                                    : 'border border-[#3A3A3A] bg-[#242424] text-[#777] cursor-not-allowed'
                                }`}
                              >
                                <MessageSquare className="h-3 w-3" />
                                <span>{available ? 'Chat' : 'In Chat'}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    <div className="mt-5 flex items-center justify-between border-t border-[#3A3A3A] pt-4 font-mono text-xs uppercase tracking-wider text-[#9E9E9E]">
                      {stats ? (
                        <span>
                          <span className="tabular-nums text-[#A5FF69]">{stats.onlineCount}</span> Active Now
                        </span>
                      ) : (
                        <span>Offline</span>
                      )}
                      {blockedCount > 0 && <span>{blockedCount} blocked</span>}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SEARCHING / PIXEL RADAR */}
          {chatPhase === 'searching' && (
            <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-8 chat-scroll">
              <div className="cyber-card animate-fade-up w-full max-w-md p-7 text-center">
                <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
                  <div className="animate-radar absolute h-28 w-28 border border-[#A5FF69]/70" />
                  <div className="animate-radar-delayed absolute h-28 w-28 border border-[#A5FF69]/50" />
                  <div className="animate-orbit absolute h-32 w-32 border border-dashed border-[#4A4A4A]">
                    <span className="absolute -top-1.5 left-1/2 h-2.5 w-2.5 -translate-x-1/2 bg-[#A5FF69]" />
                  </div>
                  <Avatar
                    avatarId={profile.avatarId}
                    nickname={profile.nickname || 'You'}
                    size="xl"
                    className="relative z-10"
                  />
                </div>

                <h1 className="mt-5 font-display text-lg font-bold uppercase tracking-wide text-[#F2F2EE]">
                  Scanning for stranger…
                </h1>
                <p className="mt-1.5 font-mono text-sm font-bold tabular-nums text-[#A5FF69]">
                  {formatElapsed(elapsedMs)}
                </p>

                <p className="mt-2 font-mono text-[11px] uppercase tracking-wider text-[#9E9E9E]">
                  {mode === 'interests' && selectedTopics.length > 0
                    ? `Topics: ${selectedTopics.join(', ')}`
                    : 'Mode: Anyone Online'}
                </p>

                {stats && (
                  <p className="mt-2 font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                    <span className="tabular-nums text-[#A5FF69]">{stats.onlineCount}</span> Active Now
                  </p>
                )}

                {stats && stats.searchingCount <= 1 && (
                  <div className="cyber-card-dark mt-5 p-4 text-left">
                    <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#A5FF69]">
                      Queue Empty
                    </p>
                    <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-[#B5B5B5]">
                      No fake users here. Open a second tab or share this link to connect with someone live.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="inline-flex h-8 items-center gap-1.5 border border-[#444444] bg-[#242424] px-3 font-mono text-[11px] uppercase text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69]"
                      >
                        {copiedInvite ? <Check className="h-3.5 w-3.5 text-[#A5FF69]" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedInvite ? 'Copied' : 'Copy Link'}</span>
                      </button>
                      {mode === 'interests' && selectedTopics.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onModeChange('anyone')}
                          className="inline-flex h-8 items-center border border-[#A5FF69] px-3 font-mono text-[11px] uppercase text-[#A5FF69] hover:bg-[#A5FF69] hover:text-[#151515]"
                        >
                          Match Anyone
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onCancelMatching}
                  className="mt-6 h-10 w-full border border-[#444444] bg-[#151515] font-mono text-xs uppercase tracking-widest text-[#F2F2EE] hover:border-[#F2F2EE]"
                >
                  Cancel Search
                </button>
              </div>
            </div>
          )}

          {/* LIVE CHAT */}
          {chatPhase === 'connected' && partner && (
            <>
              <div className="chat-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                <div className="mx-auto flex max-w-3xl flex-col gap-3">
                  {connectionFlash && (
                    <div className="mx-auto mb-1 border border-[#A5FF69] bg-[#242424] px-4 py-1.5 font-mono text-xs uppercase tracking-wider text-[#A5FF69]">
                      Connected with {partnerName}
                    </div>
                  )}

                  {messages.map((msg) => {
                    if (msg.sender === 'system') {
                      return (
                        <div key={msg.id} className="my-2 text-center">
                          <span className="font-mono text-[11px] uppercase tracking-wider text-[#9E9E9E]">
                            {msg.text}
                            <span className="mx-1.5 text-[#555]" aria-hidden="true">/</span>
                            <span className="tabular-nums text-[#777]">{formatTime(msg.timestamp)}</span>
                          </span>
                        </div>
                      );
                    }

                    const isSelf = msg.sender === 'self';
                    return (
                      <div
                        key={msg.id}
                        className={`animate-message-in flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] px-4 py-2.5 font-mono text-sm leading-relaxed whitespace-pre-wrap break-words sm:max-w-[72%] ${
                            isSelf
                              ? 'border border-[#A5FF69] bg-[#A5FF69] font-medium text-[#151515]'
                              : 'border border-[#3D3D3D] bg-[#242424] text-[#F2F2EE]'
                          }`}
                        >
                          {msg.text}
                        </div>
                        <span className="mt-1 px-0.5 font-mono text-[10px] tabular-nums text-[#7F7F7F]">
                          {formatTime(msg.timestamp)}
                        </span>
                      </div>
                    );
                  })}

                  {!hasUserMessages && (
                    <div className="mx-auto mt-6 w-full max-w-md text-center">
                      <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A5FF69]">
                        Quick Openers
                      </p>
                      <div className="mt-3 flex flex-col gap-2">
                        {ICEBREAKERS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => onSendMessage(prompt)}
                            className="border border-[#3A3A3A] bg-[#242424] px-4 py-2.5 text-left font-mono text-xs text-[#F2F2EE] transition-colors hover:border-[#A5FF69] hover:text-[#A5FF69]"
                          >
                            {`> ${prompt}`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {partnerTyping && (
                    <div className="animate-fade-up flex items-center gap-2.5 self-start">
                      <div className="inline-flex items-center gap-1.5 border border-[#3D3D3D] bg-[#242424] px-3.5 py-2.5">
                        <span className="animate-typing-dot h-2 w-2 bg-[#A5FF69]" />
                        <span
                          className="animate-typing-dot h-2 w-2 bg-[#A5FF69]"
                          style={{ animationDelay: '0.18s' }}
                        />
                        <span
                          className="animate-typing-dot h-2 w-2 bg-[#A5FF69]"
                          style={{ animationDelay: '0.36s' }}
                        />
                      </div>
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[#9E9E9E]">
                        {partnerName} typing…
                      </span>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Message Composer */}
              <div className="border-t border-[#383838] bg-[#151515] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
                <form onSubmit={handleSend} className="relative mx-auto flex max-w-3xl items-end gap-2">
                  <div className="relative shrink-0">
                    <EmojiPicker
                      open={emojiOpen}
                      onSelect={handleInsertEmoji}
                      onClose={() => setEmojiOpen(false)}
                    />
                    <button
                      type="button"
                      onClick={() => setEmojiOpen((prev) => !prev)}
                      aria-label="Open emoji picker"
                      aria-expanded={emojiOpen}
                      className="flex h-11 w-11 items-center justify-center border border-[#3A3A3A] bg-[#242424] text-[#F2F2EE] transition-colors hover:border-[#A5FF69] hover:text-[#A5FF69]"
                    >
                      <Smile className="h-5 w-5" />
                    </button>
                  </div>

                  <div className="relative flex-1">
                    <textarea
                      ref={inputRef}
                      rows={1}
                      maxLength={800}
                      value={draft}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder={`MESSAGE ${partnerName.toUpperCase()}…`}
                      className="max-h-32 min-h-[44px] w-full resize-none border border-[#3A3A3A] bg-[#242424] px-4 py-2.5 font-mono text-sm text-[#F2F2EE] placeholder:text-[#7A7A7A] focus:border-[#A5FF69] focus:outline-none"
                    />
                    {draft.length > 650 && (
                      <span className="pointer-events-none absolute bottom-1 right-2.5 font-mono text-[10px] tabular-nums text-[#9E9E9E]">
                        {draft.length}/800
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={!draft.trim() || !partner.online}
                    aria-label="Send message"
                    className="cyber-btn-lime flex h-11 w-11 shrink-0 items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <SendHorizontal className="h-5 w-5" />
                  </button>
                </form>
              </div>
            </>
          )}

          {/* ENDED STATE */}
          {chatPhase === 'ended' && (
            <div className="flex flex-1 flex-col overflow-y-auto px-4 py-8 sm:px-6 chat-scroll">
              <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-3">
                {messages.slice(-5).map((msg) => {
                  if (msg.sender === 'system') {
                    return (
                      <div key={msg.id} className="my-1 text-center font-mono text-[11px] uppercase text-[#888]">
                        {msg.text}
                      </div>
                    );
                  }
                  const isSelf = msg.sender === 'self';
                  return (
                    <div key={msg.id} className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'} opacity-60`}>
                      <div
                        className={`max-w-[78%] px-4 py-2 font-mono text-sm break-words ${
                          isSelf ? 'bg-[#A5FF69]/80 text-[#151515]' : 'border border-[#3A3A3A] bg-[#242424] text-[#F2F2EE]'
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })}

                <div className="cyber-card animate-fade-up mx-auto mt-6 w-full max-w-md p-6 text-center">
                  <h2 className="font-display text-lg font-bold uppercase text-[#F2F2EE]">
                    {endedCopy.title}
                  </h2>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-[#9E9E9E]">
                    {endedCopy.subtitle}
                  </p>

                  <div className="mt-6 flex flex-col gap-2.5">
                    <button
                      type="button"
                      onClick={onNextStranger}
                      className="cyber-btn-lime inline-flex h-11 w-full items-center justify-center gap-2 font-display text-xs font-bold uppercase tracking-wider"
                    >
                      <Shuffle className="h-4 w-4" />
                      <span>{`<Next Stranger>`}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={onGoHome}
                        className="h-10 border border-[#3A3A3A] bg-[#151515] font-mono text-xs uppercase tracking-wider text-[#F2F2EE] hover:border-[#F2F2EE]"
                      >
                        Home
                      </button>
                      {canReportLast && endReason !== 'reported_and_blocked' ? (
                        <button
                          type="button"
                          onClick={onOpenReport}
                          className="inline-flex h-10 items-center justify-center gap-1.5 border border-[#FF6B6B]/60 bg-[#2A1919] font-mono text-xs uppercase tracking-wider text-[#FF8A8A] hover:border-[#FF6B6B]"
                        >
                          <Flag className="h-3.5 w-3.5" />
                          <span>Report</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onOpenProfile}
                          className="h-10 border border-[#3A3A3A] bg-[#151515] font-mono text-xs uppercase tracking-wider text-[#F2F2EE] hover:border-[#A5FF69]"
                        >
                          Profile
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Context Rail */}
        <aside className="hidden w-80 shrink-0 border-l border-[#383838] bg-[#191919] p-5 lg:flex lg:flex-col lg:justify-between overflow-y-auto chat-scroll">
          <div className="space-y-5">
            {partner && (chatPhase === 'connected' || chatPhase === 'ended') ? (
              <div className="cyber-card p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#A5FF69]">
                  Matched Stranger
                </p>
                <div className="mt-3.5 flex items-center gap-3">
                  <Avatar
                    avatarId={partner.profile.avatarId}
                    nickname={partnerName}
                    size="lg"
                    showOnline={partner.online && chatPhase === 'connected'}
                  />
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold uppercase text-[#F2F2EE]">
                      {partnerName}
                    </p>
                    {partner.username && (
                      <p className="truncate font-mono text-[11px] text-[#A5FF69]">@{partner.username}</p>
                    )}
                    <p className="truncate font-mono text-[11px] uppercase text-[#9E9E9E]">
                      {partnerCountry || 'Location hidden'}
                    </p>
                  </div>
                </div>
                {partner.profile.bio.trim() && (
                  <p className="mt-3.5 font-mono text-xs leading-relaxed text-[#D0D0CC]">
                    {partner.profile.bio}
                  </p>
                )}
                {partner.topics.length > 0 && (
                  <p className="mt-3 font-mono text-[10px] uppercase leading-relaxed text-[#9E9E9E]">
                    {partner.topics.join(' · ')}
                  </p>
                )}
              </div>
            ) : (
              <div className="cyber-card p-4">
                <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#A5FF69]">
                  Your Card
                </p>
                <div className="mt-3.5 flex items-center gap-3">
                  <Avatar avatarId={profile.avatarId} nickname={profile.nickname || authUser?.username || 'Stranger'} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate font-display text-sm font-bold uppercase text-[#F2F2EE]">
                      {profile.nickname.trim() || authUser?.username || 'Stranger'}
                    </p>
                    {authUser && (
                      <p className="truncate font-mono text-[11px] text-[#A5FF69]">@{authUser.username}</p>
                    )}
                    <p className="truncate font-mono text-[11px] uppercase text-[#9E9E9E]">
                      {getCountryLabel(profile.countryCode) || 'Location hidden'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="mt-4 h-9 w-full border border-[#3A3A3A] bg-[#151515] font-mono text-[11px] uppercase tracking-widest text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69]"
                >
                  Edit Profile
                </button>
              </div>
            )}

            <div className="cyber-card p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#9E9E9E]">
                Next Match Mode
              </p>
              <div className="mt-3 grid grid-cols-2 gap-1 border border-[#3A3A3A] bg-[#151515] p-1">
                <button
                  type="button"
                  onClick={() => onModeChange('anyone')}
                  className={`h-8 font-mono text-[11px] uppercase ${
                    mode === 'anyone' ? 'bg-[#A5FF69] font-bold text-[#151515]' : 'text-[#9E9E9E] hover:text-white'
                  }`}
                >
                  Anyone
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('interests')}
                  className={`h-8 font-mono text-[11px] uppercase ${
                    mode === 'interests' ? 'bg-[#A5FF69] font-bold text-[#151515]' : 'text-[#9E9E9E] hover:text-white'
                  }`}
                >
                  Interests
                </button>
              </div>
              {selectedTopics.length > 0 && (
                <p className="mt-3 font-mono text-[10px] uppercase leading-relaxed text-[#9E9E9E]">
                  {selectedTopics.join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3 border-t border-[#383838] pt-4">
            {partner && chatPhase === 'connected' && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onOpenBlock}
                  className="inline-flex h-9 items-center justify-center gap-1.5 border border-[#444444] bg-[#242424] font-mono text-[11px] uppercase text-[#F2F2EE] hover:border-[#F2F2EE]"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Block</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="inline-flex h-9 items-center justify-center gap-1.5 border border-[#FF6B6B]/50 bg-[#2A1919] font-mono text-[11px] uppercase text-[#FF8A8A] hover:border-[#FF6B6B]"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report</span>
                </button>
              </div>
            )}

            <p className="font-mono text-[10px] uppercase leading-relaxed text-[#7F7F7F]">
              Keep private contact details out of chat.
            </p>
          </div>
        </aside>
      </div>

      {/* Mobile Partner & Safety Drawer */}
      {mobileDrawerOpen && partner && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/75 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Partner info and actions"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            className="cyber-card animate-fade-up w-full p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#3A3A3A] pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  avatarId={partner.profile.avatarId}
                  nickname={partnerName}
                  size="lg"
                  showOnline={partner.online}
                />
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-bold uppercase text-[#F2F2EE]">
                    {partnerName}
                  </p>
                  {partner.username && (
                    <p className="truncate font-mono text-[11px] text-[#A5FF69]">@{partner.username}</p>
                  )}
                  <p className="truncate font-mono text-[11px] uppercase text-[#9E9E9E]">
                    {partnerCountry || 'Location hidden'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close drawer"
                className="flex h-9 w-9 items-center justify-center border border-[#3A3A3A] text-[#F2F2EE]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {partner.profile.bio.trim() && (
              <p className="mt-4 font-mono text-xs leading-relaxed text-[#D0D0CC]">{partner.profile.bio}</p>
            )}
            {partner.topics.length > 0 && (
              <p className="mt-3 font-mono text-[10px] uppercase text-[#9E9E9E]">
                {partner.topics.join(' · ')}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenBlock();
                }}
                className="inline-flex h-11 items-center justify-center gap-2 border border-[#444444] bg-[#151515] font-mono text-xs uppercase text-[#F2F2EE]"
              >
                <Ban className="h-4 w-4" />
                <span>Block</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onOpenReport();
                }}
                className="inline-flex h-11 items-center justify-center gap-2 border border-[#FF6B6B]/60 bg-[#2A1919] font-mono text-xs uppercase text-[#FF8A8A]"
              >
                <Flag className="h-4 w-4" />
                <span>Report</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
