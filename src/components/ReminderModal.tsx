import React, { useEffect, useState } from 'react';
import { CalendarClock, CalendarPlus, Check, Download, MapPin, MessageCircle, Send, X } from 'lucide-react';
import {
  buildBrokerWhatsAppReminderUrl,
  buildGoogleCalendarVisitUrl,
  buildWhatsAppVisitReminderUrl,
  downloadVisitICS,
  formatVisitDateTime,
} from '../lib/crmUtils';
import {
  ClientRecord,
  ClientRole,
  REMINDER_LIMITS,
  SiteVisitReminder,
  SiteVisitReminderInput,
} from '../types/client';

interface ReminderModalProps {
  isOpen: boolean;
  clients: ClientRecord[];
  preselectedClient: ClientRecord | null;
  editingReminder: SiteVisitReminder | null;
  defaultLocation?: string;
  defaultNote?: string;
  brokerWhatsapp: string;
  autoPromptBrokerWhatsapp: boolean;
  onClose: () => void;
  onSaveCreate: (input: SiteVisitReminderInput) => Promise<void>;
  onSaveReschedule: (
    id: string,
    updates: { visitAtMs: number; propertyLocation: string; note: string }
  ) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

interface SavedReminderSummary {
  clientName: string;
  clientPhone: string;
  clientRole: ClientRole;
  propertyLocation: string;
  visitAtMs: number;
  note: string;
}

function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function getPresetMs(kind: '1h' | 'today_5pm' | 'tomorrow_1030' | 'tomorrow_4pm'): number {
  const now = new Date();
  if (kind === '1h') {
    return now.getTime() + 60 * 60 * 1000;
  }
  if (kind === 'today_5pm') {
    const d = new Date(now);
    d.setHours(17, 0, 0, 0);
    if (d.getTime() <= now.getTime()) {
      d.setDate(d.getDate() + 1);
    }
    return d.getTime();
  }
  if (kind === 'tomorrow_1030') {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(10, 30, 0, 0);
    return d.getTime();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(16, 0, 0, 0);
  return d.getTime();
}

export const ReminderModal: React.FC<ReminderModalProps> = ({
  isOpen,
  clients,
  preselectedClient,
  editingReminder,
  defaultLocation,
  defaultNote,
  brokerWhatsapp,
  autoPromptBrokerWhatsapp,
  onClose,
  onSaveCreate,
  onSaveReschedule,
  onToast,
}) => {
  const [selectedClientId, setSelectedClientId] = useState('');
  const [visitDateTime, setVisitDateTime] = useState('');
  const [location, setLocation] = useState('');
  const [note, setNote] = useState('');
  const [sendBrokerWhatsapp, setSendBrokerWhatsapp] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savedSummary, setSavedSummary] = useState<SavedReminderSummary | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSavedSummary(null);
    setSendBrokerWhatsapp(autoPromptBrokerWhatsapp);

    if (editingReminder) {
      setSelectedClientId(editingReminder.clientId);
      setVisitDateTime(toDateTimeLocalValue(editingReminder.visitAtMs));
      setLocation(editingReminder.propertyLocation);
      setNote(editingReminder.note || '');
      return;
    }

    const targetClient = preselectedClient || clients[0] || null;
    setSelectedClientId(targetClient?.id || '');
    setVisitDateTime(toDateTimeLocalValue(getPresetMs('tomorrow_1030')));
    setLocation(defaultLocation || targetClient?.location || '');
    setNote(defaultNote || '');
  }, [
    autoPromptBrokerWhatsapp,
    clients,
    defaultLocation,
    defaultNote,
    editingReminder,
    isOpen,
    preselectedClient,
  ]);

  if (!isOpen) return null;

  const activeClient =
    clients.find((c) => c.id === selectedClientId) || preselectedClient || null;

  const handleClientChange = (nextId: string) => {
    setSelectedClientId(nextId);
    const chosen = clients.find((c) => c.id === nextId);
    if (chosen && !defaultLocation) {
      setLocation(chosen.location);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const visitAtMs = new Date(visitDateTime).getTime();
    if (!Number.isFinite(visitAtMs) || visitAtMs <= 0) {
      onToast('Please choose a valid date and time for the site visit.', true);
      return;
    }

    const cleanLocation = location.trim();
    if (!cleanLocation) {
      onToast('Site visit location is required.', true);
      return;
    }

    setSubmitting(true);
    try {
      let summary: SavedReminderSummary;
      if (editingReminder) {
        await onSaveReschedule(editingReminder.id, {
          visitAtMs,
          propertyLocation: cleanLocation,
          note,
        });
        summary = {
          clientName: editingReminder.clientName,
          clientPhone: editingReminder.clientPhone,
          clientRole: editingReminder.clientRole,
          propertyLocation: cleanLocation,
          visitAtMs,
          note: note.trim(),
        };
        onToast('Site visit reminder rescheduled.');
      } else {
        if (!activeClient) {
          onToast('Please add or select a client first.', true);
          return;
        }
        await onSaveCreate({
          clientId: activeClient.id,
          clientName: activeClient.name,
          clientPhone: activeClient.phone,
          clientRole: activeClient.role,
          propertyLocation: cleanLocation,
          visitAtMs,
          note,
        });
        summary = {
          clientName: activeClient.name,
          clientPhone: activeClient.phone,
          clientRole: activeClient.role,
          propertyLocation: cleanLocation,
          visitAtMs,
          note: note.trim(),
        };
        onToast(`Site visit reminder set for ${activeClient.name}.`);
      }

      if (sendBrokerWhatsapp) {
        setSavedSummary(summary);
      } else {
        onClose();
      }
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not save site visit reminder.',
        true
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative w-full sm:max-w-lg bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="reminder-modal-title" className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2 min-w-0 leading-snug">
            <CalendarClock className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              {savedSummary
                ? 'Send Reminder to Your WhatsApp'
                : editingReminder
                ? 'Reschedule Site Visit Reminder'
                : 'Schedule Site Visit Reminder'}
            </span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 shrink-0 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {savedSummary ? (
          <div className="p-4 sm:p-6 space-y-5">
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-800">
                Reminder saved in PropTrack
              </p>
              <p className="text-sm font-semibold text-slate-900">
                {savedSummary.clientName}{' '}
                <span className="font-mono font-normal text-xs text-slate-600">
                  · {savedSummary.clientPhone}
                </span>
              </p>
              <p className="text-xs text-slate-700 font-mono tabular-nums">
                {formatVisitDateTime(savedSummary.visitAtMs)} · {savedSummary.propertyLocation}
              </p>
            </div>

            <div className="space-y-2.5">
              <a
                href={buildBrokerWhatsAppReminderUrl(brokerWhatsapp, savedSummary)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="w-full py-3 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 text-center leading-snug transition-colors"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>
                  {brokerWhatsapp
                    ? `Send to My WhatsApp (${brokerWhatsapp})`
                    : 'Choose My Chat in WhatsApp'}
                </span>
              </a>

              <a
                href={buildWhatsAppVisitReminderUrl(savedSummary)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Also Remind Client on WhatsApp</span>
              </a>

              <div className="grid grid-cols-2 gap-2">
                <a
                  href={buildGoogleCalendarVisitUrl(savedSummary)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Google Calendar</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    downloadVisitICS(savedSummary);
                    onToast('Calendar reminder (.ics) downloaded.');
                  }}
                  className="py-2 px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Download .ics</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2 px-4 rounded-lg text-slate-600 hover:bg-slate-100 text-xs font-medium transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-4 sm:p-6 space-y-4 max-h-[85vh] sm:max-h-[82vh] overflow-y-auto">
            {editingReminder ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                <p className="text-xs text-slate-500">Client</p>
                <p className="text-sm font-semibold text-slate-900">
                  {editingReminder.clientName}{' '}
                  <span className="font-mono font-normal text-xs text-slate-500">
                    · {editingReminder.clientPhone}
                  </span>
                </p>
              </div>
            ) : (
              <div>
                <label htmlFor="reminder-client" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Client to Contact *
                </label>
                <select
                  id="reminder-client"
                  required
                  value={selectedClientId}
                  onChange={(e) => handleClientChange(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  {clients.length === 0 ? (
                    <option value="">No clients available</option>
                  ) : (
                    clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.role === 'seller' ? 'Seller' : 'Buyer'} · {c.phone})
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            <div>
              <label htmlFor="reminder-datetime" className="block text-xs font-medium text-slate-700 mb-1.5">
                Contact / Site Visit Date &amp; Time *
              </label>
              <input
                id="reminder-datetime"
                type="datetime-local"
                required
                value={visitDateTime}
                onChange={(e) => setVisitDateTime(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 mt-2">
                <button
                  type="button"
                  onClick={() => setVisitDateTime(toDateTimeLocalValue(getPresetMs('1h')))}
                  className="px-2.5 py-1.5 sm:py-1 text-xs font-medium text-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  In 1 Hour
                </button>
                <button
                  type="button"
                  onClick={() => setVisitDateTime(toDateTimeLocalValue(getPresetMs('today_5pm')))}
                  className="px-2.5 py-1.5 sm:py-1 text-xs font-medium text-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Today 5:00 PM
                </button>
                <button
                  type="button"
                  onClick={() => setVisitDateTime(toDateTimeLocalValue(getPresetMs('tomorrow_1030')))}
                  className="px-2.5 py-1.5 sm:py-1 text-xs font-medium text-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Tomorrow 10:30 AM
                </button>
                <button
                  type="button"
                  onClick={() => setVisitDateTime(toDateTimeLocalValue(getPresetMs('tomorrow_4pm')))}
                  className="px-2.5 py-1.5 sm:py-1 text-xs font-medium text-center bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  Tomorrow 4:00 PM
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reminder-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                Site Visit Property / Location *
              </label>
              <div className="relative">
                <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="reminder-location"
                  type="text"
                  required
                  maxLength={REMINDER_LIMITS.LOCATION_MAX}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Baner, Pune — 2 BHK East Facing"
                  className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="reminder-note" className="text-xs font-medium text-slate-700">
                  Reminder Note
                </label>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {note.length}/{REMINDER_LIMITS.NOTE_MAX}
                </span>
              </div>
              <textarea
                id="reminder-note"
                rows={2}
                maxLength={REMINDER_LIMITS.NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Call client 30 mins before visit to confirm keys & gate entry"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50/70 border border-emerald-200/80 cursor-pointer">
              <input
                type="checkbox"
                checked={sendBrokerWhatsapp}
                onChange={(e) => setSendBrokerWhatsapp(e.target.checked)}
                className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold text-slate-900">
                  Send this reminder to my WhatsApp
                </span>{' '}
                after saving
                {brokerWhatsapp ? (
                  <span className="font-mono text-emerald-700"> ({brokerWhatsapp})</span>
                ) : (
                  <span className="text-slate-500"> (you can set your number in Site Visits)</span>
                )}
              </span>
            </label>

            <div className="pt-3 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 sm:gap-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-center text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (!editingReminder && !activeClient)}
                className="px-4 sm:px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Saving...' : 'Save Reminder'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
