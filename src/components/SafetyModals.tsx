import { useEffect, useState, type FormEvent } from 'react';
import { Ban, CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { REPORT_REASONS, type ReportReason } from '../shared/protocol';
import type { ReportResult } from '../hooks/useTwoStrangers';

interface ReportModalProps {
  open: boolean;
  partnerName: string;
  onSubmit: (reason: ReportReason, details: string, alsoBlock: boolean) => Promise<ReportResult>;
  onClose: () => void;
}

export function ReportModal({ open, partnerName, onSubmit, onClose }: ReportModalProps) {
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason(REPORT_REASONS[0]);
      setDetails('');
      setAlsoBlock(true);
      setSubmitting(false);
      setError(null);
      setSubmittedId(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, open, submitting]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    const result = await onSubmit(reason, details.trim(), alsoBlock);
    setSubmitting(false);
    if (result.ok) {
      setSubmittedId(result.reportId || 'received');
    } else {
      setError(result.error || 'Could not submit report.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="cyber-card animate-fade-up w-full max-w-md p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#3A3A3A] pb-3.5">
          <div className="flex items-center gap-2.5">
            <Flag className="h-4 w-4 text-[#FF6B6B]" />
            <h2 id="report-modal-title" className="font-display text-sm font-bold uppercase text-[#F2F2EE]">
              Report {partnerName}
            </h2>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close report dialog"
            className="flex h-8 w-8 items-center justify-center border border-[#3A3A3A] bg-[#151515] text-[#F2F2EE] hover:border-[#A5FF69] disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedId ? (
          <div className="mt-6 space-y-5 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-[#A5FF69]" />
            <div>
              <p className="font-display text-sm font-bold uppercase text-[#F2F2EE]">Report Received</p>
              <p className="mt-1.5 font-mono text-xs text-[#9E9E9E]">
                Anonymous report logged. Your private details remain hidden.
              </p>
              <p className="mt-2 font-mono text-[11px] tabular-nums text-[#7F7F7F]">REF: {submittedId}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="cyber-btn-lime h-11 w-full font-display text-xs font-bold uppercase tracking-wider"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="space-y-2">
              {REPORT_REASONS.map((item) => {
                const active = reason === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setReason(item)}
                    className={`flex min-h-[42px] w-full items-center justify-between border px-3.5 py-2 text-left font-mono text-xs transition-colors ${
                      active
                        ? 'border-[#A5FF69] bg-[#151515] text-[#A5FF69]'
                        : 'border-[#3A3A3A] bg-[#151515] text-[#D0D0CC] hover:border-[#666]'
                    }`}
                  >
                    <span>{item}</span>
                    <span className={`h-3 w-3 border ${active ? 'border-[#A5FF69] bg-[#A5FF69]' : 'border-[#666]'}`} />
                  </button>
                );
              })}
            </div>

            <textarea
              id="report-details"
              rows={2}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional details…"
              className="w-full resize-none border border-[#3A3A3A] bg-[#151515] px-3.5 py-2.5 font-mono text-xs text-[#F2F2EE] placeholder:text-[#707070] focus:border-[#A5FF69] focus:outline-none"
            />

            <label className="flex cursor-pointer items-center gap-3 font-mono text-xs text-[#D0D0CC]">
              <input
                type="checkbox"
                checked={alsoBlock}
                onChange={(e) => setAlsoBlock(e.target.checked)}
                className="h-4 w-4 accent-[#A5FF69]"
              />
              <span>Also block and leave chat</span>
            </label>

            {error && (
              <p role="alert" className="border border-[#FF6B6B]/60 bg-[#2A1919] px-3 py-2 font-mono text-xs text-[#FF9B9B]">
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="h-10 border border-[#3A3A3A] bg-[#151515] px-4 font-mono text-xs uppercase text-[#F2F2EE]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex h-10 items-center justify-center gap-2 border border-[#FF6B6B] bg-[#FF4D4D] px-5 font-display text-xs font-bold uppercase text-[#151515] hover:bg-[#FF6666] disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{submitting ? 'Sending…' : 'Submit Report'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface BlockConfirmModalProps {
  open: boolean;
  partnerName: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function BlockConfirmModal({ open, partnerName, onConfirm, onClose }: BlockConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="block-modal-title"
      onClick={onClose}
    >
      <div
        className="cyber-card animate-fade-up w-full max-w-sm p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[#3A3A3A] pb-3.5">
          <Ban className="h-4 w-4 text-[#A5FF69]" />
          <h2 id="block-modal-title" className="font-display text-sm font-bold uppercase text-[#F2F2EE]">
            Block {partnerName}?
          </h2>
        </div>
        <p className="mt-4 font-mono text-xs leading-relaxed text-[#B5B5B5]">
          This ends the chat immediately and prevents re-matching during this session.
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 border border-[#3A3A3A] bg-[#151515] px-4 font-mono text-xs uppercase text-[#F2F2EE]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="cyber-btn-lime h-10 px-5 font-display text-xs font-bold uppercase"
          >
            Block User
          </button>
        </div>
      </div>
    </div>
  );
}
