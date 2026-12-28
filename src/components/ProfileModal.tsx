import { useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, LogOut, ShieldCheck, X } from 'lucide-react';
import { AVATAR_OPTIONS } from '../data/assets';
import type { AuthResult } from '../hooks/useTwoStrangers';
import { COUNTRIES, type AuthUser, type AvatarId, type PublicProfile } from '../shared/protocol';
import { Avatar } from './Avatar';

interface ProfileModalProps {
  open: boolean;
  authUser: AuthUser | null;
  profile: PublicProfile;
  blockedCount: number;
  onSave: (profile: PublicProfile) => Promise<AuthResult>;
  onSignOut: () => void;
  onClearBlocks: () => void;
  onClose: () => void;
}

export function ProfileModal({
  open,
  authUser,
  profile,
  blockedCount,
  onSave,
  onSignOut,
  onClearBlocks,
  onClose,
}: ProfileModalProps) {
  const [nickname, setNickname] = useState(profile.nickname);
  const [avatarId, setAvatarId] = useState<AvatarId>(profile.avatarId);
  const [countryCode, setCountryCode] = useState(profile.countryCode);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setNickname(profile.nickname);
      setAvatarId(profile.avatarId);
      setCountryCode(profile.countryCode);
      setBio(profile.bio);
      setSaving(false);
      setError(null);
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, open, saving]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    const result = await onSave({
      nickname: nickname.trim().slice(0, 24),
      avatarId,
      countryCode,
      bio: bio.trim().slice(0, 140),
    });
    setSaving(false);
    if (result.ok) {
      onClose();
    } else {
      setError(result.error || 'Could not save profile.');
    }
  };

  const handleSignOut = () => {
    onSignOut();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={() => !saving && onClose()}
    >
      <div
        className="cyber-card animate-fade-up w-full max-w-lg p-6 shadow-2xl max-h-[92dvh] overflow-y-auto chat-scroll sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#3A3A3A] pb-4">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#A5FF69]">
              Profile × × ×
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h2 id="profile-modal-title" className="font-display text-lg font-bold uppercase text-[#F2F2EE]">
                Your Card
              </h2>
              {authUser && (
                <span className="border border-[#A5FF69]/60 bg-[#151515] px-2 py-0.5 font-mono text-[11px] text-[#A5FF69]">
                  @{authUser.username}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close profile editor"
            className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#3A3A3A] bg-[#151515] text-[#F2F2EE] hover:border-[#A5FF69] hover:text-[#A5FF69] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          <div className="flex items-center gap-4">
            <Avatar avatarId={avatarId} nickname={nickname || 'Stranger'} size="xl" />
            <div className="min-w-0">
              <p className="truncate font-display text-sm font-bold uppercase text-[#F2F2EE]">
                {nickname.trim() || authUser?.username || 'Stranger'}
              </p>
              <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-[#9E9E9E]">
                Select Avatar
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {AVATAR_OPTIONS.map((option) => {
                  const active = option.id === avatarId;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setAvatarId(option.id)}
                      aria-label={option.label}
                      aria-pressed={active}
                      className={`relative p-[2px] border transition-colors ${
                        active ? 'border-[#A5FF69]' : 'border-[#3A3A3A] opacity-70 hover:opacity-100'
                      }`}
                    >
                      <Avatar avatarId={option.id} nickname={nickname || 'TS'} size="sm" />
                      {active && (
                        <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center bg-[#A5FF69] text-[#151515]">
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="profile-nickname" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                Nickname
              </label>
              <input
                id="profile-nickname"
                type="text"
                maxLength={24}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Optional (Stranger)"
                className="mt-1.5 h-11 w-full border border-[#3A3A3A] bg-[#151515] px-3.5 font-mono text-sm text-[#F2F2EE] placeholder:text-[#707070] focus:border-[#A5FF69] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="profile-country" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                Country
              </label>
              <select
                id="profile-country"
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                className="mt-1.5 h-11 w-full border border-[#3A3A3A] bg-[#151515] px-3.5 font-mono text-sm text-[#F2F2EE] focus:border-[#A5FF69] focus:outline-none"
              >
                {COUNTRIES.map((country) => (
                  <option key={country.code || 'none'} value={country.code} className="bg-[#151515] text-[#F2F2EE]">
                    {country.flag ? `${country.flag}  ${country.label}` : country.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="profile-bio" className="block font-mono text-[11px] uppercase tracking-wider text-[#B5B5B5]">
                Short Bio
              </label>
              <span className="font-mono text-[11px] tabular-nums text-[#7F7F7F]">{bio.length}/140</span>
            </div>
            <textarea
              id="profile-bio"
              rows={3}
              maxLength={140}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Optional line about what you're into…"
              className="mt-1.5 w-full resize-none border border-[#3A3A3A] bg-[#151515] px-3.5 py-2.5 font-mono text-sm text-[#F2F2EE] placeholder:text-[#707070] focus:border-[#A5FF69] focus:outline-none"
            />
          </div>

          <div className="flex items-start gap-2.5 border border-[#333333] bg-[#151515] px-3.5 py-3 font-mono text-[11px] text-[#B5B5B5]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#A5FF69]" />
            <div className="flex-1 space-y-1">
              <p>Only these optional fields and your @username are visible to others.</p>
              {blockedCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[#9E9E9E]">
                  <span>{blockedCount} blocked</span>
                  <button
                    type="button"
                    onClick={onClearBlocks}
                    className="font-bold uppercase text-[#A5FF69] underline underline-offset-2"
                  >
                    Clear Blocks
                  </button>
                </div>
              )}
            </div>
          </div>

          {error && (
            <p role="alert" className="border border-[#FF6B6B]/70 bg-[#2A1919] px-3.5 py-2.5 font-mono text-xs text-[#FF9B9B]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            {authUser ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleSignOut}
                className="inline-flex h-11 items-center gap-2 border border-[#FF6B6B]/60 bg-[#2A1919] px-4 font-mono text-xs uppercase tracking-wider text-[#FF9B9B] hover:border-[#FF6B6B] disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="h-11 border border-[#3A3A3A] bg-[#151515] px-5 font-mono text-xs uppercase tracking-wider text-[#F2F2EE] hover:border-[#F2F2EE] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="cyber-btn-lime inline-flex h-11 items-center gap-2 px-6 font-display text-xs font-bold uppercase tracking-wider disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Save Profile</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

