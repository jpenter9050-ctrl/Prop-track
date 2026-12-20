import React, { useEffect, useState } from 'react';
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  CalendarClock,
  History,
  MessageCircle,
  Phone,
  Plus,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  ClientFollowUp,
  ClientRecord,
  FOLLOWUP_LIMITS,
  FollowUpKind,
} from '../types/client';

interface FollowUpDrawerProps {
  client: ClientRecord | null;
  onClose: () => void;
  onToast: (message: string, isError?: boolean) => void;
}

const KIND_OPTIONS: Array<{
  id: FollowUpKind;
  label: string;
  icon: React.ReactNode;
  badgeClass: string;
}> = [
  {
    id: 'call',
    label: 'Call',
    icon: <Phone className="w-3.5 h-3.5" />,
    badgeClass: 'text-indigo-700 bg-indigo-50',
  },
  {
    id: 'visit',
    label: 'Site Visit',
    icon: <CalendarClock className="w-3.5 h-3.5" />,
    badgeClass: 'text-amber-700 bg-amber-50',
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    icon: <MessageCircle className="w-3.5 h-3.5" />,
    badgeClass: 'text-emerald-700 bg-emerald-50',
  },
  {
    id: 'note',
    label: 'Note',
    icon: <StickyNote className="w-3.5 h-3.5" />,
    badgeClass: 'text-slate-700 bg-slate-100',
  },
];

function toMillis(val: unknown, fallback: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function formatFollowUpTime(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export const FollowUpDrawer: React.FC<FollowUpDrawerProps> = ({
  client,
  onClose,
  onToast,
}) => {
  const [entries, setEntries] = useState<ClientFollowUp[]>([]);
  const [loading, setLoading] = useState(false);
  const [kind, setKind] = useState<FollowUpKind>('call');
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    if (!client) {
      setEntries([]);
      return;
    }

    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      setEntries([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const path = `users/${user.uid}/clients/${client.id}/followUps`;
    const followUpsQuery = query(
      collection(db, 'users', user.uid, 'clients', client.id, 'followUps'),
      where('ownerId', '==', user.uid),
      limit(50)
    );

    const unsubscribe = onSnapshot(
      followUpsQuery,
      (snapshot) => {
        const docs: ClientFollowUp[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const validKind: FollowUpKind =
            data.kind === 'call' ||
            data.kind === 'visit' ||
            data.kind === 'whatsapp' ||
            data.kind === 'note'
              ? data.kind
              : 'note';
          return {
            id: docSnap.id,
            clientId: String(data.clientId ?? client.id),
            kind: validKind,
            text: String(data.text ?? ''),
            ownerId: String(data.ownerId ?? user.uid),
            createdAtMs: toMillis(data.createdAt, Date.now()),
          };
        });
        docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setEntries(docs);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );

    return unsubscribe;
  }, [client]);

  useEffect(() => {
    if (client) {
      setKind('call');
      setText('');
    }
  }, [client]);

  if (!client) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanText = text.trim().slice(0, FOLLOWUP_LIMITS.TEXT_MAX);
    if (cleanText.length < FOLLOWUP_LIMITS.TEXT_MIN) {
      onToast('Please enter a short follow-up summary.', true);
      return;
    }

    const user = auth.currentUser;
    if (!user || !user.emailVerified) {
      onToast('Please sign in with Google to save follow-ups.', true);
      return;
    }

    setSubmitting(true);
    const path = `users/${user.uid}/clients/${client.id}/followUps`;
    try {
      await addDoc(
        collection(db, 'users', user.uid, 'clients', client.id, 'followUps'),
        {
          clientId: client.id,
          kind,
          text: cleanText,
          ownerId: user.uid,
          createdAt: serverTimestamp(),
        }
      );
      setText('');
      onToast('Follow-up logged.');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (entryId: string) => {
    if (deletingId) return;
    const user = auth.currentUser;
    if (!user || !user.emailVerified) return;

    setDeletingId(entryId);
    const path = `users/${user.uid}/clients/${client.id}/followUps/${entryId}`;
    try {
      await deleteDoc(
        doc(db, 'users', user.uid, 'clients', client.id, 'followUps', entryId)
      );
      onToast('Follow-up entry removed.');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="followup-drawer-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <aside className="relative w-full max-w-md h-full bg-white border-l border-slate-200 shadow-xl flex flex-col">
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold">
              <History className="w-3.5 h-3.5" />
              <span>Follow-Up Timeline</span>
            </div>
            <h2
              id="followup-drawer-title"
              className="text-base font-semibold text-slate-900 truncate mt-0.5"
            >
              {client.name}
            </h2>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {client.phone} · {client.location}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close follow-up timeline"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Add Follow-up Form */}
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="p-4 border-b border-slate-200 space-y-3 bg-white"
        >
          <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {KIND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`py-1.5 px-2 rounded-md text-xs font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                  kind === opt.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.icon}
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            ))}
          </div>

          <div>
            <textarea
              rows={2}
              required
              maxLength={FOLLOWUP_LIMITS.TEXT_MAX}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={`Log ${kind} update (e.g., "Requested 2nd visit on Saturday morning")...`}
              className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <div className="flex items-center justify-between mt-2">
              <span className="text-[11px] font-mono tabular-nums text-slate-400">
                {text.length}/{FOLLOWUP_LIMITS.TEXT_MAX}
              </span>
              <button
                type="submit"
                disabled={submitting || text.trim().length === 0}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{submitting ? 'Saving...' : 'Add Entry'}</span>
              </button>
            </div>
          </div>
        </form>

        {/* Timeline List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-20 bg-white rounded-xl border border-slate-200 animate-pulse"
                />
              ))}
            </div>
          ) : entries.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-8 text-center">
              <History className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800">
                No follow-ups logged yet
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Record calls, site visits, WhatsApp updates, or negotiation notes to build a history for {client.name}.
              </p>
            </div>
          ) : (
            entries.map((entry) => {
              const meta =
                KIND_OPTIONS.find((k) => k.id === entry.kind) || KIND_OPTIONS[3];
              return (
                <article
                  key={entry.id}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.icon}
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 truncate">
                        {formatFollowUpTime(entry.createdAtMs)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === entry.id}
                      onClick={() => void handleDelete(entry.id)}
                      title="Delete entry"
                      className="w-7 h-7 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {entry.text}
                  </p>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
};
