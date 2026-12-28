import type { AuthUser } from '../shared/protocol';

interface TopBarProps {
  authUser: AuthUser | null;
  onGoHome: () => void;
  onStartTalking: () => void;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
}

export function TopBar({ authUser, onGoHome, onStartTalking, onOpenProfile, onOpenAuth }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#151515]/95 backdrop-blur-sm">
      <div className="h-[2px] w-full bg-[#A5FF69]" aria-hidden="true" />
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-3 font-display text-sm font-bold uppercase tracking-wider text-[#F2F2EE] whitespace-nowrap shrink-0 transition-colors hover:text-[#A5FF69] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A5FF69] sm:text-base"
        >
          <span>TwoStrangers</span>
          <span className="hidden font-mono text-[10px] tracking-[0.25em] text-[#A5FF69] sm:inline" aria-hidden="true">
            × × ×
          </span>
        </button>

        <div className="flex items-center gap-3 shrink-0 sm:gap-5">
          {authUser ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="hidden font-mono text-xs font-medium uppercase tracking-widest text-[#A5FF69] whitespace-nowrap shrink-0 transition-colors hover:text-white sm:inline-block"
            >
              @{authUser.username}
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden font-mono text-xs font-medium uppercase tracking-widest text-[#B5B5B5] whitespace-nowrap shrink-0 transition-colors hover:text-[#A5FF69] sm:inline-block"
            >
              Sign In
            </button>
          )}

          <button
            type="button"
            onClick={onStartTalking}
            className="cyber-btn-lime inline-flex h-9 items-center justify-center px-3.5 font-display text-xs font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors active:translate-y-[1px] sm:px-4"
          >
            Start Talking
          </button>
        </div>
      </div>
    </header>
  );
}
