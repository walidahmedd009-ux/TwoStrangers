import { RefreshCw, User } from 'lucide-react';
import type { SocketStatus } from '../hooks/useTwoStrangers';
import type { AuthUser, CommunityStats } from '../shared/protocol';
import { PixelGlobe } from './PixelGlobe';

interface LandingPageProps {
  authUser: AuthUser | null;
  stats: CommunityStats | null;
  statsLoading: boolean;
  statsError: string | null;
  socketStatus: SocketStatus;
  onStartTalking: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onRetryConnection: () => void;
}

export function LandingPage({
  authUser,
  stats,
  statsLoading,
  statsError,
  socketStatus,
  onStartTalking,
  onOpenProfile,
  onOpenAuth,
  onRetryConnection,
}: LandingPageProps) {
  return (
    <main className="flex min-h-[calc(100dvh-3.625rem)] flex-col overflow-hidden">
      <section className="pixel-grid-bg relative flex flex-1 flex-col justify-between pt-8 sm:pt-12">
        <div className="pixel-mosaic-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-start">
            <div className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-[#B5B5B5]">
              <span>Live Chat</span>
              <span className="text-[#A5FF69]" aria-hidden="true">× × ×</span>
            </div>
            <p className="max-w-sm font-mono text-[11px] uppercase leading-relaxed tracking-wider text-[#B5B5B5] sm:text-right">
              Meet someone new. Share ideas. Discover different perspectives.
            </p>
          </div>

          <div className="mt-8 max-w-5xl sm:mt-11">
            <h1
              className="font-display font-bold uppercase tracking-tight text-[#F2F2EE] [text-wrap:balance]"
              style={{ fontSize: 'clamp(1.65rem, 5.1vw, 3.85rem)', lineHeight: 1.08 }}
            >
              The world is full of strangers.{' '}
              <span className="text-[#A5FF69]">Start a conversation.</span>
            </h1>
          </div>
        </div>

        <div className="relative z-10 mx-auto mt-10 w-full max-w-3xl px-2 sm:mt-12 sm:px-6">
          <PixelGlobe className="mx-auto w-full max-w-[740px]" />
        </div>
      </section>

      <section className="lime-grid-bg relative border-t-2 border-[#151515] px-4 pb-12 pt-8 text-[#151515] sm:px-6 sm:pb-16 sm:pt-10 lg:px-8">
        <div className="relative z-20 mx-auto -mt-16 max-w-4xl rounded-[22px] border-[4px] border-[#0C0C0C] bg-[#151515] p-1.5 shadow-[0_24px_50px_rgba(0,0,0,0.45)] sm:-mt-24 sm:rounded-[26px] sm:p-2">
          <div className="pixel-grid-bg rounded-[16px] border border-[#323232] p-5 sm:rounded-[18px] sm:p-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="cyber-card px-5 py-4 md:min-w-[260px]">
                <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.2em] text-[#9E9E9E]">
                  <span>Active Attendance</span>
                  <span className="text-[#A5FF69]" aria-hidden="true">■</span>
                </div>

                <div className="mt-2.5 flex items-baseline gap-3">
                  {statsLoading && !stats ? (
                    <span className="h-7 w-24 animate-pulse bg-white/10" />
                  ) : stats && socketStatus !== 'error' ? (
                    <>
                      <span className="font-display text-3xl font-bold tabular-nums text-[#A5FF69] sm:text-4xl">
                        {stats.onlineCount}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-wider text-[#F2F2EE]">
                        <span className="animate-pixel-blink inline-block h-2 w-2 bg-[#A5FF69]" aria-hidden="true" />
                        Active Now
                      </span>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase text-[#B5B5B5]">
                      <span>{statsError || 'Offline'}</span>
                      <button
                        type="button"
                        onClick={onRetryConnection}
                        className="inline-flex items-center gap-1.5 text-[#A5FF69] underline underline-offset-4 hover:text-white"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Retry</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={onStartTalking}
                  className="cyber-btn-lime inline-flex h-12 items-center justify-center px-6 font-display text-sm font-bold uppercase tracking-wider whitespace-nowrap transition-transform active:translate-y-[1px]"
                >
                  {`<Start Talking>`}
                </button>

                <button
                  type="button"
                  onClick={authUser ? onOpenProfile : onOpenAuth}
                  className="inline-flex h-12 items-center justify-center gap-2 border border-[#444444] bg-[#242424] px-5 font-mono text-xs font-medium uppercase tracking-widest text-[#F2F2EE] whitespace-nowrap transition-colors hover:border-[#A5FF69] hover:text-[#A5FF69]"
                >
                  <User className="h-4 w-4 text-[#A5FF69]" />
                  <span className="max-w-[160px] truncate">
                    {authUser ? `@${authUser.username}` : 'Sign In'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
