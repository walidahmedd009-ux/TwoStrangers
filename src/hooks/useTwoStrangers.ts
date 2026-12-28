import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  ChatEndReason,
  ChatMessage,
  ClientEvent,
  CommunityStats,
  MatchMode,
  OnlineDirectoryUser,
  PartnerInfo,
  PublicProfile,
  ReportReason,
  ServerEvent,
} from '../shared/protocol';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'error';

export type ChatPhase = 'idle' | 'searching' | 'connected' | 'ended';

export interface ReportResult {
  ok: boolean;
  reportId?: string;
  error?: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  user?: AuthUser;
}

interface UseTwoStrangersOptions {
  profile: PublicProfile;
  topics: string[];
  mode: MatchMode;
  onSyncProfile?: (profile: PublicProfile) => void;
}

const MAX_RECONNECT_DELAY_MS = 10_000;

function formatSystemMessage(reason: ChatEndReason): string {
  switch (reason) {
    case 'you_ended':
      return 'You ended this conversation.';
    case 'you_next':
      return 'Finding your next stranger…';
    case 'stranger_next':
      return 'The stranger moved on to someone new.';
    case 'stranger_left':
      return 'The stranger left the conversation.';
    case 'stranger_disconnected':
      return 'The stranger disconnected.';
    case 'blocked':
      return 'User blocked. You will not be matched with them again.';
    case 'reported_and_blocked':
      return 'Report submitted and user blocked.';
  }
}

export function useTwoStrangers({ profile, topics, mode, onSyncProfile }: UseTwoStrangersOptions) {
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [stats, setStats] = useState<CommunityStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  // Auth token stays strictly in React memory (never localStorage/sessionStorage).
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [directory, setDirectory] = useState<OnlineDirectoryUser[]>([]);

  const [chatPhase, setChatPhase] = useState<ChatPhase>('idle');
  const [searchStartedAt, setSearchStartedAt] = useState<number | null>(null);
  const [partner, setPartner] = useState<PartnerInfo | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [endReason, setEndReason] = useState<ChatEndReason | null>(null);
  const [canReportLast, setCanReportLast] = useState(false);
  const [blockedCount, setBlockedCount] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);
  const [connectionFlash, setConnectionFlash] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const unmountedRef = useRef(false);
  const pendingReportResolverRef = useRef<((result: ReportResult) => void) | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const typingTimeoutRef = useRef<number | null>(null);
  const partnerTypingTimeoutRef = useRef<number | null>(null);

  const profileRef = useRef(profile);
  const topicsRef = useRef(topics);
  const modeRef = useRef(mode);
  const partnerRef = useRef(partner);
  const authTokenRef = useRef(authToken);
  const onSyncProfileRef = useRef(onSyncProfile);

  profileRef.current = profile;
  topicsRef.current = topics;
  modeRef.current = mode;
  partnerRef.current = partner;
  authTokenRef.current = authToken;
  onSyncProfileRef.current = onSyncProfile;

  const sendRaw = useCallback((event: ClientEvent): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    ws.send(JSON.stringify(event));
    return true;
  }, []);

  const fetchStatsSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/stats', { cache: 'no-store' });
      if (!res.ok) throw new Error('Unable to load live stats.');
      const data = (await res.json()) as CommunityStats;
      if (!unmountedRef.current) {
        setStats(data);
        setStatsError(null);
      }
    } catch {
      if (!unmountedRef.current) {
        setStatsError('Live stats unavailable.');
      }
    } finally {
      if (!unmountedRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  const handleServerEvent = useCallback(
    (event: ServerEvent) => {
      switch (event.type) {
        case 'session:ready': {
          setSessionId(event.sessionId);
          setStats(event.stats);
          setStatsLoading(false);
          setStatsError(null);
          setBlockedCount(event.blockedCount);
          if (authTokenRef.current) {
            sendRaw({ type: 'auth:identify', token: authTokenRef.current });
          } else {
            sendRaw({ type: 'profile:update', profile: profileRef.current });
          }
          break;
        }

        case 'auth:verified': {
          setAuthUser(event.user);
          setBlockedCount(event.blockedCount);
          onSyncProfileRef.current?.(event.user.profile);
          break;
        }

        case 'auth:cleared': {
          setAuthUser(null);
          setBlockedCount(0);
          setPartner(null);
          setChatPhase('idle');
          break;
        }

        case 'stats:update': {
          setStats(event.stats);
          setStatsLoading(false);
          setStatsError(null);
          break;
        }

        case 'directory:update': {
          setDirectory(event.users);
          break;
        }

        case 'match:searching': {
          setLastError(null);
          setPartner(null);
          setPartnerTyping(false);
          setEndReason(null);
          setChatPhase('searching');
          setSearchStartedAt(Date.parse(event.startedAt) || Date.now());
          break;
        }

        case 'match:cancelled': {
          setSearchStartedAt(null);
          setChatPhase('idle');
          break;
        }

        case 'match:found': {
          seenMessageIdsRef.current.clear();
          setLastError(null);
          setSearchStartedAt(null);
          setEndReason(null);
          setPartnerTyping(false);
          setCanReportLast(true);
          setPartner({
            userId: event.partnerUserId,
            username: event.partnerUsername,
            roomId: event.roomId,
            profile: event.partner,
            topics: event.partnerTopics,
            sharedTopics: event.sharedTopics,
            connectedAt: event.connectedAt,
            online: true,
          });
          const introText =
            event.sharedTopics.length > 0
              ? `Connected. Shared topics: ${event.sharedTopics.join(', ')}.`
              : `Connected with @${event.partnerUsername}. Say hello!`;
          setMessages([
            {
              id: `sys-connect-${event.roomId}`,
              sender: 'system',
              text: introText,
              timestamp: event.connectedAt,
            },
          ]);
          setChatPhase('connected');
          setConnectionFlash(true);
          window.setTimeout(() => setConnectionFlash(false), 1600);
          break;
        }

        case 'chat:message': {
          if (seenMessageIdsRef.current.has(event.id)) return;
          seenMessageIdsRef.current.add(event.id);
          if (event.sender === 'stranger') {
            setPartnerTyping(false);
            if (partnerTypingTimeoutRef.current) {
              window.clearTimeout(partnerTypingTimeoutRef.current);
            }
          }
          setMessages((prev) => [
            ...prev,
            {
              id: event.id,
              sender: event.sender,
              text: event.text,
              timestamp: event.timestamp,
            },
          ]);
          break;
        }

        case 'chat:typing': {
          setPartnerTyping(event.isTyping);
          if (partnerTypingTimeoutRef.current) {
            window.clearTimeout(partnerTypingTimeoutRef.current);
          }
          if (event.isTyping) {
            partnerTypingTimeoutRef.current = window.setTimeout(() => {
              setPartnerTyping(false);
            }, 4500);
          }
          break;
        }

        case 'chat:ended': {
          setPartnerTyping(false);
          if (partnerTypingTimeoutRef.current) {
            window.clearTimeout(partnerTypingTimeoutRef.current);
          }
          setPartner((prev) => (prev ? { ...prev, online: false } : prev));
          setEndReason(event.reason);
          setCanReportLast(event.canReportLast);
          if (event.reason !== 'you_next') {
            setChatPhase('ended');
            setMessages((prev) => [
              ...prev,
              {
                id: `sys-end-${Date.now()}`,
                sender: 'system',
                text: formatSystemMessage(event.reason),
                timestamp: new Date().toISOString(),
              },
            ]);
          }
          break;
        }

        case 'safety:blocked': {
          setBlockedCount(event.blockedCount);
          break;
        }

        case 'safety:blocks_cleared': {
          setBlockedCount(event.blockedCount);
          break;
        }

        case 'safety:report_ack': {
          setBlockedCount(event.blockedCount);
          if (pendingReportResolverRef.current) {
            pendingReportResolverRef.current({
              ok: event.ok,
              reportId: event.reportId,
              error: event.error,
            });
            pendingReportResolverRef.current = null;
          }
          break;
        }

        case 'error': {
          if (event.code === 'invalid_token') {
            setAuthToken(null);
            setAuthUser(null);
          }
          setLastError(event.message);
          break;
        }
      }
    },
    [sendRaw],
  );

  const connect = useCallback(() => {
    if (unmountedRef.current) return;
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    const existing = wsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setSocketStatus(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) {
        ws.close();
        return;
      }
      reconnectAttemptRef.current = 0;
      setSocketStatus('open');
      setLastError(null);
    };

    ws.onmessage = (evt) => {
      try {
        const data = JSON.parse(String(evt.data)) as ServerEvent;
        handleServerEvent(data);
      } catch {
        setLastError('Received an unexpected server message.');
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      wsRef.current = null;
      setPartner((prev) => (prev ? { ...prev, online: false } : prev));
      setPartnerTyping(false);

      const attempt = reconnectAttemptRef.current;
      reconnectAttemptRef.current += 1;
      const delay = Math.min(1000 * Math.pow(1.6, attempt), MAX_RECONNECT_DELAY_MS);
      setSocketStatus(attempt >= 3 ? 'error' : 'reconnecting');
      setStatsError('Reconnecting to live server…');

      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };

    ws.onerror = () => {
      if (!unmountedRef.current) {
        setSocketStatus('error');
      }
    };
  }, [handleServerEvent]);

  useEffect(() => {
    unmountedRef.current = false;
    void fetchStatsSnapshot();
    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (partnerTypingTimeoutRef.current) window.clearTimeout(partnerTypingTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, fetchStatsSnapshot]);

  const registerAccount = useCallback(
    async (username: string, password: string, initialProfile: PublicProfile): Promise<AuthResult> => {
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, profile: initialProfile }),
        });
        const data = (await res.json()) as { ok: boolean; token?: string; user?: AuthUser; error?: string };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Could not create account.' };
        }
        setAuthToken(data.token);
        setAuthUser(data.user);
        setBlockedCount(data.user.blockedCount);
        onSyncProfileRef.current?.(data.user.profile);
        sendRaw({ type: 'auth:identify', token: data.token });
        return { ok: true, user: data.user };
      } catch {
        return { ok: false, error: 'Network error. Please try again.' };
      }
    },
    [sendRaw],
  );

  const loginAccount = useCallback(
    async (username: string, password: string): Promise<AuthResult> => {
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = (await res.json()) as { ok: boolean; token?: string; user?: AuthUser; error?: string };
        if (!res.ok || !data.ok || !data.token || !data.user) {
          return { ok: false, error: data.error || 'Invalid username or password.' };
        }
        setAuthToken(data.token);
        setAuthUser(data.user);
        setBlockedCount(data.user.blockedCount);
        onSyncProfileRef.current?.(data.user.profile);
        sendRaw({ type: 'auth:identify', token: data.token });
        return { ok: true, user: data.user };
      } catch {
        return { ok: false, error: 'Network error. Please try again.' };
      }
    },
    [sendRaw],
  );

  const signOut = useCallback(async () => {
    const token = authTokenRef.current;
    sendRaw({ type: 'auth:signout' });
    setAuthToken(null);
    setAuthUser(null);
    setPartner(null);
    setMessages([]);
    setChatPhase('idle');
    setBlockedCount(0);
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Ignore network errors on logout.
      }
    }
  }, [sendRaw]);

  const saveAccountProfile = useCallback(
    async (nextProfile: PublicProfile): Promise<AuthResult> => {
      const token = authTokenRef.current;
      if (token) {
        try {
          const res = await fetch('/api/auth/profile', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(nextProfile),
          });
          const data = (await res.json()) as { ok: boolean; user?: AuthUser; error?: string };
          if (!res.ok || !data.ok || !data.user) {
            return { ok: false, error: data.error || 'Could not update profile.' };
          }
          setAuthUser(data.user);
          onSyncProfileRef.current?.(data.user.profile);
          return { ok: true, user: data.user };
        } catch {
          return { ok: false, error: 'Network error while saving profile.' };
        }
      }
      sendRaw({ type: 'profile:update', profile: nextProfile });
      onSyncProfileRef.current?.(nextProfile);
      return { ok: true };
    },
    [sendRaw],
  );

  const manualReconnect = useCallback(() => {
    reconnectAttemptRef.current = 0;
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    void fetchStatsSnapshot();
    connect();
  }, [connect, fetchStatsSnapshot]);

  const startMatching = useCallback(
    (override?: { mode?: MatchMode; topics?: string[] }) => {
      setLastError(null);
      const nextMode = override?.mode ?? modeRef.current;
      const nextTopics = override?.topics ?? topicsRef.current;
      const sent = sendRaw({
        type: 'match:start',
        mode: nextMode,
        topics: nextTopics,
        profile: profileRef.current,
      });
      if (!sent) {
        setLastError('Not connected to server yet. Reconnecting…');
        manualReconnect();
      }
    },
    [manualReconnect, sendRaw],
  );

  const connectToUser = useCallback(
    (targetUserId: string) => {
      setLastError(null);
      sendRaw({ type: 'direct:connect', targetUserId });
    },
    [sendRaw],
  );

  const updateSearchingCriteria = useCallback(
    (nextMode: MatchMode, nextTopics: string[]) => {
      if (chatPhase === 'searching') {
        sendRaw({ type: 'match:update_mode', mode: nextMode, topics: nextTopics });
      }
    },
    [chatPhase, sendRaw],
  );

  const cancelMatching = useCallback(() => {
    sendRaw({ type: 'match:cancel' });
    setChatPhase('idle');
    setSearchStartedAt(null);
  }, [sendRaw]);

  const nextStranger = useCallback(
    (override?: { mode?: MatchMode; topics?: string[] }) => {
      setLastError(null);
      const nextMode = override?.mode ?? modeRef.current;
      const nextTopics = override?.topics ?? topicsRef.current;
      const sent = sendRaw({
        type: 'match:next',
        mode: nextMode,
        topics: nextTopics,
        profile: profileRef.current,
      });
      if (!sent) {
        setLastError('Connection lost. Reconnecting…');
        manualReconnect();
      }
    },
    [manualReconnect, sendRaw],
  );

  const sendMessage = useCallback(
    (text: string): boolean => {
      const current = partnerRef.current;
      const trimmed = text.trim();
      if (!current || !current.online || !trimmed) return false;
      const sent = sendRaw({
        type: 'chat:message',
        roomId: current.roomId,
        clientMessageId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        text: trimmed,
      });
      if (sent) {
        sendRaw({ type: 'chat:typing', roomId: current.roomId, isTyping: false });
      } else {
        setLastError('Message could not be sent because the connection dropped.');
      }
      return sent;
    },
    [sendRaw],
  );

  const notifyTyping = useCallback(
    (isTyping: boolean) => {
      const current = partnerRef.current;
      if (!current || !current.online) return;
      if (typingTimeoutRef.current) {
        window.clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      sendRaw({ type: 'chat:typing', roomId: current.roomId, isTyping });
      if (isTyping) {
        typingTimeoutRef.current = window.setTimeout(() => {
          const latest = partnerRef.current;
          if (latest?.online) {
            sendRaw({ type: 'chat:typing', roomId: latest.roomId, isTyping: false });
          }
        }, 2800);
      }
    },
    [sendRaw],
  );

  const endChat = useCallback(() => {
    const current = partnerRef.current;
    if (!current || !current.online) {
      setChatPhase('idle');
      return;
    }
    sendRaw({ type: 'chat:end', roomId: current.roomId });
  }, [sendRaw]);

  const blockStranger = useCallback(() => {
    const current = partnerRef.current;
    sendRaw({ type: 'safety:block', roomId: current?.roomId ?? '' });
  }, [sendRaw]);

  const clearBlocks = useCallback(() => {
    sendRaw({ type: 'safety:unblock_all' });
  }, [sendRaw]);

  const submitReport = useCallback(
    async (reason: ReportReason, details: string, alsoBlock: boolean): Promise<ReportResult> => {
      const current = partnerRef.current;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        return await new Promise<ReportResult>((resolve) => {
          const timeout = window.setTimeout(() => {
            if (pendingReportResolverRef.current) {
              pendingReportResolverRef.current = null;
              resolve({ ok: false, error: 'Report request timed out.' });
            }
          }, 6000);
          pendingReportResolverRef.current = (result) => {
            window.clearTimeout(timeout);
            resolve(result);
          };
          sendRaw({
            type: 'safety:report',
            roomId: current?.roomId ?? null,
            reason,
            details,
            alsoBlock,
          });
        });
      }

      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authTokenRef.current) {
          headers.Authorization = `Bearer ${authTokenRef.current}`;
        }
        const res = await fetch('/api/reports', {
          method: 'POST',
          headers,
          body: JSON.stringify({ sessionId, reason, details }),
        });
        const data = (await res.json()) as { ok: boolean; reportId?: string; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Could not submit report.' };
        return { ok: true, reportId: data.reportId };
      } catch {
        return { ok: false, error: 'Network error while submitting report.' };
      }
    },
    [sendRaw, sessionId],
  );

  return {
    socketStatus,
    sessionId,
    stats,
    statsLoading,
    statsError,
    authUser,
    directory,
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
    clearError: () => setLastError(null),
    manualReconnect,
    registerAccount,
    loginAccount,
    signOut,
    saveAccountProfile,
    startMatching,
    connectToUser,
    updateSearchingCriteria,
    cancelMatching,
    nextStranger,
    sendMessage,
    notifyTyping,
    endChat,
    blockStranger,
    clearBlocks,
    submitReport,
  };
}
