import React from 'react';
import { FileUp, GitMerge, RefreshCw } from 'lucide-react';
import { ClientFormValues } from '../types/client';

interface RestoreModalProps {
  pendingRecords: ClientFormValues[] | null;
  reminderCount?: number;
  fileName: string;
  onCancel: () => void;
  onExecute: (mode: 'merge' | 'replace') => Promise<void>;
}

export const RestoreModal: React.FC<RestoreModalProps> = ({
  pendingRecords,
  reminderCount = 0,
  fileName,
  onCancel,
  onExecute,
}) => {
  if (!pendingRecords || pendingRecords.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restore-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onCancel}
      />

      <div className="relative bg-white rounded-xl max-w-md w-full p-6 border border-slate-200 shadow-xl">
        <div className="w-11 h-11 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-4">
          <FileUp className="w-5 h-5" />
        </div>
        <h2 id="restore-modal-title" className="text-base font-semibold text-slate-900 text-center">
          Restore Backup
        </h2>
        <p className="text-sm text-slate-600 text-center mt-1.5 mb-5">
          Found <span className="font-mono font-semibold text-slate-900">{pendingRecords.length}</span> valid client{' '}
          {pendingRecords.length === 1 ? 'record' : 'records'}
          {reminderCount > 0 ? (
            <>
              {' '}and <span className="font-mono font-semibold text-slate-900">{reminderCount}</span> site visit{' '}
              {reminderCount === 1 ? 'reminder' : 'reminders'}
            </>
          ) : null}{' '}
          in <span className="font-medium text-slate-800">{fileName}</span>. Choose how to apply them:
        </p>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => void onExecute('merge')}
            className="w-full py-3 px-4 text-left rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-semibold text-indigo-950">Merge with Existing Clients</p>
              <p className="text-xs text-indigo-700 mt-0.5">
                Adds new clients and skips duplicates with the same name and mobile number.
              </p>
            </div>
            <GitMerge className="w-4 h-4 text-indigo-600 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => void onExecute('replace')}
            className="w-full py-3 px-4 text-left rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 transition-colors flex items-center justify-between gap-3"
          >
            <div>
              <p className="text-sm font-semibold text-amber-950">Replace Current Client List</p>
              <p className="text-xs text-amber-700 mt-0.5">
                Removes current records and loads only this backup file.
              </p>
            </div>
            <RefreshCw className="w-4 h-4 text-amber-600 shrink-0" />
          </button>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full mt-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
