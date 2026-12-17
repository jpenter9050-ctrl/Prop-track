import React from 'react';
import { Trash2 } from 'lucide-react';
import { ClientRecord } from '../types/client';

interface DeleteModalProps {
  client: ClientRecord | null;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteModal: React.FC<DeleteModalProps> = ({
  client,
  onCancel,
  onConfirm,
}) => {
  if (!client) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onCancel}
      />

      <div className="relative bg-white rounded-xl max-w-sm w-full p-6 border border-slate-200 shadow-xl text-center">
        <div className="w-11 h-11 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <Trash2 className="w-5 h-5" />
        </div>
        <h2 id="delete-modal-title" className="text-base font-semibold text-slate-900">
          Delete Client Record?
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 mb-6">
          Remove <span className="font-medium text-slate-900">{client.name}</span> from your portfolio? This action cannot be undone.
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2 px-4 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void onConfirm()}
            className="flex-1 py-2 px-4 text-sm font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
};
