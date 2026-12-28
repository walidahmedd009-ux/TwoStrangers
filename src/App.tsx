import { useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { ChatWorkspace } from './components/ChatWorkspace';
import { LandingPage } from './components/LandingPage';
import { ProfileModal } from './components/ProfileModal';
import { BlockConfirmModal, ReportModal } from './components/SafetyModals';
import { TopBar } from './components/TopBar';
import { useTwoStrangers } from './hooks/useTwoStrangers';
import type { MatchMode, PublicProfile } from './shared/protocol';

const PROFILE_STORAGE_KEY = 'twostrangers_profile_v1';
const TOPICS_STORAGE_KEY = 'twostrangers_topics_v1';
const MODE_STORAGE_KEY = 'twostrangers_mode_v1';

const DEFAULT_PROFILE: PublicProfile = {
  nickname: '',
  avatarId: 'nebula',
  countryCode: '',
  bio: '',
};

function loadProfile(): PublicProfile {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<PublicProfile>;
    return {
      nickname: typeof parsed.nickname === 'string' ? parsed.nickname.slice(0, 24) : '',
      avatarId:
        parsed.avatarId === 'nebula' ||
        parsed.avatarId === 'ocean' ||
        parsed.avatarId === 'twilight' ||
        parsed.avatarId === 'aurora' ||
        parsed.avatarId === 'initials'
          ? parsed.avatarId
          : 'nebula',
      countryCode: typeof parsed.countryCode === 'string' ? parsed.countryCode : '',
      bio: typeof parsed.bio === 'string' ? parsed.bio.slice(0, 140) : '',
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

function loadTopics(): string[] {
  try {
    const raw = window.localStorage.getItem(TOPICS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((t): t is string => typeof t === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

function loadMode(): MatchMode {
  try {
    return window.localStorage.getItem(MODE_STORAGE_KEY) === 'interests' ? 'interests' : 'anyone';
  } catch {
    return 'anyone';
  }
}

export default function App() {
  const [view, setView] = useState<'landing' | 'chat'>('landing');
  const [profile, setProfile] = useState<PublicProfile>(loadProfile);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(loadTopics);
  const [mode, setMode] = useState<MatchMode>(loadMode);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingStartChat, setPendingStartChat] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [blockModalOpen, setBlockModalOpen] = useState(false);

  const live = useTwoStrangers({
    profile,
    topics: selectedTopics,
    mode,
    onSyncProfile: setProfile,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors in private browsing.
    }
  }, [profile]);

  useEffect(() => {
    try {
      window.localStorage.setItem(TOPICS_STORAGE_KEY, JSON.stringify(selectedTopics));
    } catch {
      // Ignore storage errors.
    }
  }, [selectedTopics]);

  useEffect(() => {
    try {
      window.localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage errors.
    }
  }, [mode]);

  const handleToggleTopic = (topic: string) => {
    setSelectedTopics((prev) => {
      let next: string[];
      if (prev.includes(topic)) {
        next = prev.filter((item) => item !== topic);
      } else if (prev.length >= 6) {
        next = [...prev.slice(1), topic];
      } else {
        next = [...prev, topic];
      }
      live.updateSearchingCriteria(mode, next);
      return next;
    });
  };

  const handleModeChange = (nextMode: MatchMode) => {
    setMode(nextMode);
    live.updateSearchingCriteria(nextMode, selectedTopics);
  };

  const handleOpenAuth = () => {
    setPendingStartChat(false);
    setAuthModalOpen(true);
  };

  const handleStartTalking = () => {
    if (!live.authUser) {
      setPendingStartChat(true);
      setAuthModalOpen(true);
      return;
    }
    setView('chat');
  };

  const handleAuthSuccess = () => {
    if (pendingStartChat) {
      setPendingStartChat(false);
      setView('chat');
    }
  };

  const handleSignOut = () => {
    void live.signOut();
    setView('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoHome = () => {
    if (live.chatPhase === 'connected') {
      live.endChat();
    } else if (live.chatPhase === 'searching') {
      live.cancelMatching();
    }
    setView('landing');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const partnerName = live.partner?.profile.nickname.trim() || 'Stranger';

  return (
    <div className="min-h-[100dvh] bg-[#151515] text-[#F2F2EE]">
      {view === 'landing' ? (
        <>
          <TopBar
            authUser={live.authUser}
            onGoHome={handleGoHome}
            onStartTalking={handleStartTalking}
            onOpenProfile={() => setProfileModalOpen(true)}
            onOpenAuth={handleOpenAuth}
          />
          <LandingPage
            authUser={live.authUser}
            stats={live.stats}
            statsLoading={live.statsLoading}
            statsError={live.statsError}
            socketStatus={live.socketStatus}
            onStartTalking={handleStartTalking}
            onOpenProfile={() => setProfileModalOpen(true)}
            onOpenAuth={handleOpenAuth}
            onRetryConnection={live.manualReconnect}
          />
        </>
      ) : (
        <ChatWorkspace
          socketStatus={live.socketStatus}
          stats={live.stats}
          authUser={live.authUser}
          directory={live.directory}
          profile={profile}
          mode={mode}
          selectedTopics={selectedTopics}
          chatPhase={live.chatPhase}
          searchStartedAt={live.searchStartedAt}
          partner={live.partner}
          messages={live.messages}
          partnerTyping={live.partnerTyping}
          endReason={live.endReason}
          canReportLast={live.canReportLast}
          blockedCount={live.blockedCount}
          lastError={live.lastError}
          connectionFlash={live.connectionFlash}
          onModeChange={handleModeChange}
          onToggleTopic={handleToggleTopic}
          onStartMatching={live.startMatching}
          onConnectToUser={live.connectToUser}
          onCancelMatching={live.cancelMatching}
          onNextStranger={() => live.nextStranger({ mode, topics: selectedTopics })}
          onSendMessage={live.sendMessage}
          onNotifyTyping={live.notifyTyping}
          onEndChat={live.endChat}
          onOpenReport={() => setReportModalOpen(true)}
          onOpenBlock={() => setBlockModalOpen(true)}
          onOpenProfile={() => (live.authUser ? setProfileModalOpen(true) : handleOpenAuth())}
          onClearError={live.clearError}
          onRetryConnection={live.manualReconnect}
          onGoHome={handleGoHome}
        />
      )}

      <AuthModal
        open={authModalOpen}
        defaultProfile={profile}
        onLogin={live.loginAccount}
        onRegister={live.registerAccount}
        onSuccess={handleAuthSuccess}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingStartChat(false);
        }}
      />

      <ProfileModal
        open={profileModalOpen}
        authUser={live.authUser}
        profile={profile}
        blockedCount={live.blockedCount}
        onSave={live.saveAccountProfile}
        onSignOut={handleSignOut}
        onClearBlocks={live.clearBlocks}
        onClose={() => setProfileModalOpen(false)}
      />

      <ReportModal
        open={reportModalOpen}
        partnerName={partnerName}
        onSubmit={live.submitReport}
        onClose={() => setReportModalOpen(false)}
      />

      <BlockConfirmModal
        open={blockModalOpen}
        partnerName={partnerName}
        onConfirm={live.blockStranger}
        onClose={() => setBlockModalOpen(false)}
      />
    </div>
  );
}

