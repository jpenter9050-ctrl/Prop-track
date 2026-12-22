import React, { useState } from 'react';
import { AlertTriangle, Download, Loader2, Trash2, X } from 'lucide-react';

interface DeleteAccountModalProps {
  isOpen: boolean;
  userEmail: string;
  leadCount: number;
  reminderCount: number;
  onBackupFirst: () => void;
  onClose: () => void;
  onConfirmDelete: (onProgress: (stage: string) => void) => Promise<void>;
}

export const DeleteAccountModal: React.FC<DeleteAccountModalProps> = ({
  isOpen,
  userEmail,
  leadCount,
  reminderCount,
  onBackupFirst,
  onClose,
  onConfirmDelete,
}) => {
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const isConfirmed = confirmText.trim().toUpperCase() === 'DELETE';

  const handleClose = () => {
    if (deleting) return;
    setConfirmText('');
    setProgressStage('');
    setErrorMsg('');
    onClose();
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed || deleting) return;

    setDeleting(true);
    setErrorMsg('');
    setProgressStage('Starting account deletion...');
    try {
      await onConfirmDelete((stage) => setProgressStage(stage));
      setConfirmText('');
      setProgressStage('');
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Google confirmation was cancelled. Your account and data were not deleted.');
      } else if (code === 'auth/user-mismatch') {
        setErrorMsg('Please select the same Google account that is currently signed in.');
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to delete account right now. Please try again or contact support.');
      }
      setProgressStage('');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-account-title"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <h2 id="delete-account-title" className="text-base font-semibold text-slate-900">
              Delete Broker Account
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={deleting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleDelete} className="p-5 space-y-4">
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900 space-y-1.5 leading-relaxed">
            <p className="font-semibold">
              This action is permanent and cannot be undone.
            </p>
            <p>
              Deleting <span className="font-mono font-medium">{userEmail || 'your account'}</span> will remove:
            </p>
            <ul className="list-disc pl-4 space-y-0.5">
              <li>
                All <span className="font-semibold">{leadCount}</span> client leads and their follow-up timelines
              </li>
              <li>
                All <span className="font-semibold">{reminderCount}</span> site visit reminders
              </li>
              <li>Your WhatsApp reminder settings &amp; active plan/trial record</li>
              <li>Your PropTrack Google login profile</li>
            </ul>
            <p className="text-[11px] text-rose-800/90 pt-1">
              Note: Any submitted UPI payment receipts are retained solely for billing and financial record-keeping.
            </p>
          </div>

          <button
            type="button"
            onClick={onBackupFirst}
            disabled={deleting}
            className="w-full py-2 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download JSON Backup First</span>
          </button>

          <div className="space-y-1.5">
            <label
              htmlFor="delete-confirm-input"
              className="block text-xs font-medium text-slate-700"
            >
              Type <span className="font-mono font-bold text-rose-700">DELETE</span> to confirm permanent deletion:
            </label>
            <input
              id="delete-confirm-input"
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              disabled={deleting}
              autoComplete="off"
              placeholder="DELETE"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500 disabled:bg-slate-100"
            />
            <p className="text-[11px] text-slate-500">
              Google will ask you to re-confirm your sign-in before any data is erased.
            </p>
          </div>

          {progressStage && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600 shrink-0" />
              <span>{progressStage}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleClose}
              disabled={deleting}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || deleting}
              className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              {deleting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Account</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
