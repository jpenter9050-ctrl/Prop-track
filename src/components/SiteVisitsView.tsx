import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellOff,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Trash2,
} from 'lucide-react';
import {
  buildWhatsAppVisitReminderUrl,
  formatVisitDateTime,
  getReminderTimingState,
} from '../lib/crmUtils';
import { ClientRole, SiteVisitReminder } from '../types/client';

interface SiteVisitsViewProps {
  reminders: SiteVisitReminder[];
  hasClients: boolean;
  alertsEnabled: boolean;
  onToggleAlerts: () => Promise<void>;
  onOpenSchedule: () => void;
  onReschedule: (reminder: SiteVisitReminder) => void;
  onComplete: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

type ReminderFilter = 'pending' | 'completed' | 'all';

export const SiteVisitsView: React.FC<SiteVisitsViewProps> = ({
  reminders,
  hasClients,
  alertsEnabled,
  onToggleAlerts,
  onOpenSchedule,
  onReschedule,
  onComplete,
  onDelete,
}) => {
  const [filter, setFilter] = useState<ReminderFilter>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);

  const nowMs = Date.now();

  const stats = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let upcoming = 0;
    let completed = 0;

    for (const r of reminders) {
      const state = getReminderTimingState(r.visitAtMs, r.status, nowMs);
      if (state === 'overdue') overdue++;
      else if (state === 'due_soon') dueSoon++;
      else if (state === 'upcoming') upcoming++;
      else if (state === 'completed') completed++;
    }
    return { overdue, dueSoon, upcoming, completed };
  }, [nowMs, reminders]);

  const filteredReminders = useMemo(() => {
    if (filter === 'pending') {
      return reminders.filter((r) => r.status === 'pending');
    }
    if (filter === 'completed') {
      return reminders.filter((r) => r.status === 'completed');
    }
    return reminders;
  }, [filter, reminders]);

  const handleComplete = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await onComplete(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (busyId) return;
    setBusyId(id);
    try {
      await onDelete(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Site Visit Follow-Up Reminders
          </h2>
          <p className="text-xs text-slate-600">
            Track scheduled site visits and contact clients via call or WhatsApp before each appointment.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'pending', label: 'Pending' },
                { id: 'completed', label: 'Completed' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void onToggleAlerts()}
            className={`px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              alertsEnabled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {alertsEnabled ? (
              <Bell className="w-3.5 h-3.5" />
            ) : (
              <BellOff className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>{alertsEnabled ? 'Browser Alerts On' : 'Enable Alerts'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSchedule}
            disabled={!hasClients}
            className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Schedule Site Visit</span>
          </button>
        </div>
      </section>

      {/* Reminder Timing Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-rose-700">Overdue Contact</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.overdue}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-amber-700">Due Within 24h</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.dueSoon}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-indigo-700">Upcoming</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.upcoming}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs font-medium text-emerald-700">Completed</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.completed}
          </p>
        </div>
      </section>

      {/* Reminders List */}
      {filteredReminders.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center max-w-lg mx-auto">
          <div className="w-12 h-12 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
            <CalendarClock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-semibold text-slate-900">
            {reminders.length === 0
              ? 'No site visit reminders yet'
              : `No ${filter} reminders`}
          </h3>
          <p className="text-sm text-slate-600 mt-1 mb-5">
            {hasClients
              ? 'Schedule a contact reminder for any buyer or seller so you never miss a property site visit.'
              : 'Add your first buyer or seller client before scheduling a site visit reminder.'}
          </p>
          {hasClients && (
            <button
              type="button"
              onClick={onOpenSchedule}
              className="px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors inline-flex items-center gap-2"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>Schedule Site Visit</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReminders.map((reminder) => {
            const state = getReminderTimingState(
              reminder.visitAtMs,
              reminder.status,
              nowMs
            );
            const isPending = reminder.status === 'pending';
            const stateLabel =
              state === 'overdue'
                ? 'Overdue'
                : state === 'due_soon'
                ? 'Due Soon'
                : state === 'upcoming'
                ? 'Upcoming'
                : state === 'completed'
                ? 'Completed'
                : 'Cancelled';
            const stateColor =
              state === 'overdue'
                ? 'text-rose-700'
                : state === 'due_soon'
                ? 'text-amber-700'
                : state === 'upcoming'
                ? 'text-indigo-700'
                : 'text-emerald-700';

            return (
              <article
                key={reminder.id}
                className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium">
                    <span className={`font-semibold ${stateColor}`}>{stateLabel}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-slate-900 font-semibold">
                      {formatVisitDateTime(reminder.visitAtMs)}
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span
                      className={
                        reminder.clientRole === ClientRole.SELLER
                          ? 'text-emerald-700'
                          : 'text-sky-700'
                      }
                    >
                      {reminder.clientRole === ClientRole.SELLER ? 'Seller' : 'Buyer'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <h3 className="text-base font-semibold text-slate-900">
                      {reminder.clientName}
                    </h3>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {reminder.clientPhone}
                    </span>
                  </div>

                  <p className="text-xs text-slate-700 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{reminder.propertyLocation}</span>
                  </p>

                  {reminder.note && (
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {reminder.note}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                  <a
                    href={`tel:${reminder.clientPhone}`}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Call</span>
                  </a>
                  <a
                    href={buildWhatsAppVisitReminderUrl(reminder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>WhatsApp Remind</span>
                  </a>

                  {isPending && (
                    <>
                      <button
                        type="button"
                        onClick={() => onReschedule(reminder)}
                        className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Reschedule</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === reminder.id}
                        onClick={() => void handleComplete(reminder.id)}
                        className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Done</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={busyId === reminder.id}
                    onClick={() => void handleDelete(reminder.id)}
                    title="Delete reminder"
                    className="w-8 h-8 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
