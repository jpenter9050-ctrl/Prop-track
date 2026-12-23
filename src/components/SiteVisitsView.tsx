import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  Calendar,
  CalendarClock,
  CalendarPlus,
  CheckCircle2,
  Download,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Send,
  Trash2,
} from 'lucide-react';
import {
  buildBrokerWhatsAppDigestUrl,
  buildBrokerWhatsAppReminderUrl,
  buildGoogleCalendarVisitUrl,
  buildTelHref,
  buildWhatsAppVisitReminderUrl,
  downloadVisitICS,
  formatVisitDateTime,
  getReminderTimingState,
} from '../lib/crmUtils';
import {
  BROKER_WHATSAPP_LIMITS,
  ClientRole,
  SiteVisitReminder,
} from '../types/client';

interface SiteVisitsViewProps {
  reminders: SiteVisitReminder[];
  hasClients: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  alertsEnabled: boolean;
  brokerWhatsapp: string;
  autoPromptBrokerWhatsapp: boolean;
  settingsSaving: boolean;
  onSaveBrokerWhatsapp: (phone: string, autoPrompt: boolean) => Promise<void>;
  onToggleAlerts: () => Promise<void>;
  onOpenSchedule: () => void;
  onReschedule: (reminder: SiteVisitReminder) => void;
  onComplete: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

type ReminderFilter = 'pending' | 'completed' | 'all';

export const SiteVisitsView: React.FC<SiteVisitsViewProps> = ({
  reminders,
  hasClients,
  hasMore = false,
  onLoadMore,
  alertsEnabled,
  brokerWhatsapp,
  autoPromptBrokerWhatsapp,
  settingsSaving,
  onSaveBrokerWhatsapp,
  onToggleAlerts,
  onOpenSchedule,
  onReschedule,
  onComplete,
  onDelete,
  onToast,
}) => {
  const [filter, setFilter] = useState<ReminderFilter>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingPhone, setEditingPhone] = useState(!brokerWhatsapp);
  const [phoneInput, setPhoneInput] = useState(brokerWhatsapp);
  const phoneInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPhoneInput(brokerWhatsapp);
    if (!brokerWhatsapp) {
      setEditingPhone(true);
    }
  }, [brokerWhatsapp]);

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

  const pendingReminders = useMemo(
    () => reminders.filter((r) => r.status === 'pending'),
    [reminders]
  );

  const filteredReminders = useMemo(() => {
    if (filter === 'pending') {
      return pendingReminders;
    }
    if (filter === 'completed') {
      return reminders.filter((r) => r.status === 'completed');
    }
    return reminders;
  }, [filter, pendingReminders, reminders]);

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

  const handleSavePhoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onSaveBrokerWhatsapp(phoneInput, autoPromptBrokerWhatsapp);
      setEditingPhone(false);
      onToast('Your WhatsApp number is saved for site visit reminders.');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not save WhatsApp number.',
        true
      );
    }
  };

  const handleToggleAutoPrompt = async () => {
    if (!brokerWhatsapp) {
      setEditingPhone(true);
      phoneInputRef.current?.focus();
      onToast('Save your WhatsApp number first to enable reminders.', true);
      return;
    }
    try {
      await onSaveBrokerWhatsapp(brokerWhatsapp, !autoPromptBrokerWhatsapp);
      onToast(
        !autoPromptBrokerWhatsapp
          ? 'WhatsApp reminder prompt enabled after saving visits.'
          : 'WhatsApp reminder prompt turned off.'
      );
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not update preference.',
        true
      );
    }
  };

  const focusBrokerWhatsappSetup = () => {
    setEditingPhone(true);
    window.setTimeout(() => phoneInputRef.current?.focus(), 0);
    onToast('Enter and save your WhatsApp number above to receive reminders.');
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">
            Site Visit Follow-Up Reminders
          </h2>
          <p className="text-xs text-slate-600">
            Track scheduled site visits, receive reminders on your WhatsApp, and contact clients before each appointment.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full lg:w-auto lg:shrink-0">
          <div className="grid grid-cols-3 sm:flex p-1 bg-slate-100 rounded-lg">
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
                className={`px-3 py-1.5 rounded-md text-xs font-medium text-center whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => void onToggleAlerts()}
              className={`px-3 py-2 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                alertsEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {alertsEnabled ? (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span>{alertsEnabled ? 'Alerts On' : 'Enable Alerts'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenSchedule}
              disabled={!hasClients}
              className="px-3 sm:px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Schedule Visit</span>
              <span className="hidden sm:inline">Schedule Site Visit</span>
            </button>
          </div>
        </div>
      </section>

      {/* Broker WhatsApp Reminder Delivery Bar */}
      <section className="bg-white rounded-xl border border-emerald-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Broker WhatsApp Reminders
            </h3>
            {brokerWhatsapp && !editingPhone && (
              <span className="text-xs font-mono tabular-nums text-emerald-700 font-semibold">
                {brokerWhatsapp}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Save your WhatsApp number to send site visit reminders and your pending visit schedule straight to your own WhatsApp in one tap.
          </p>
        </div>

        {editingPhone || !brokerWhatsapp ? (
          <form
            onSubmit={(e) => void handleSavePhoneSubmit(e)}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0"
          >
            <input
              ref={phoneInputRef}
              type="tel"
              required
              minLength={BROKER_WHATSAPP_LIMITS.PHONE_MIN}
              maxLength={BROKER_WHATSAPP_LIMITS.PHONE_MAX}
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="e.g., +91 98765 43210"
              aria-label="Broker WhatsApp number"
              className="px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 sm:w-52"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={settingsSaving}
                className="flex-1 sm:flex-none px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                {settingsSaving ? 'Saving...' : 'Save WhatsApp'}
              </button>
              {brokerWhatsapp && (
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput(brokerWhatsapp);
                    setEditingPhone(false);
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0">
            <button
              type="button"
              disabled={settingsSaving}
              onClick={() => void handleToggleAutoPrompt()}
              className={`px-3 py-2 rounded-lg border text-xs font-medium text-center transition-colors whitespace-nowrap ${
                autoPromptBrokerWhatsapp
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {autoPromptBrokerWhatsapp ? 'Prompt on Save: On' : 'Prompt on Save: Off'}
            </button>
            <button
              type="button"
              onClick={() => setEditingPhone(true)}
              className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium text-center transition-colors whitespace-nowrap"
            >
              Edit Number
            </button>
            {pendingReminders.length > 0 && (
              <a
                href={buildBrokerWhatsAppDigestUrl(brokerWhatsapp, pendingReminders)}
                target="_blank"
                rel="noopener noreferrer"
                className="col-span-2 sm:col-span-1 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-center leading-snug transition-colors"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>Send Schedule ({pendingReminders.length}) to My WhatsApp</span>
              </a>
            )}
          </div>
        )}
      </section>

      {/* Reminder Timing Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <p className="text-xs font-medium text-rose-700 truncate">Overdue Contact</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.overdue}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <p className="text-xs font-medium text-amber-700 truncate">Due Within 24h</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.dueSoon}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <p className="text-xs font-medium text-indigo-700 truncate">Upcoming</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {stats.upcoming}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 min-w-0">
          <p className="text-xs font-medium text-emerald-700 truncate">Completed</p>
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
                className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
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

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                  <a
                    href={buildTelHref(reminder.clientPhone)}
                    className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Call</span>
                  </a>
                  {brokerWhatsapp ? (
                    <a
                      href={buildBrokerWhatsAppReminderUrl(brokerWhatsapp, reminder)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>My WhatsApp</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={focusBrokerWhatsappSetup}
                      className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>My WhatsApp</span>
                    </button>
                  )}
                  <a
                    href={buildWhatsAppVisitReminderUrl(reminder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>Client WA</span>
                  </a>
                  <a
                    href={buildGoogleCalendarVisitUrl(reminder)}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Add to Google Calendar"
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                    <span>Google Cal</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      downloadVisitICS(reminder);
                      onToast('Calendar reminder (.ics) downloaded.');
                    }}
                    title="Download .ics calendar alarm"
                    className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    <span>.ics</span>
                  </button>

                  {isPending && (
                    <>
                      <button
                        type="button"
                        onClick={() => onReschedule(reminder)}
                        className="px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5 shrink-0" />
                        <span>Reschedule</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === reminder.id}
                        onClick={() => void handleComplete(reminder.id)}
                        className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Done</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    disabled={busyId === reminder.id}
                    onClick={() => void handleDelete(reminder.id)}
                    title="Delete reminder"
                    aria-label="Delete reminder"
                    className={`${
                      isPending ? 'col-span-1' : 'col-span-2'
                    } sm:col-span-1 px-3 py-2 sm:p-0 sm:w-8 sm:h-8 rounded-lg border border-rose-100 sm:border-transparent bg-rose-50/50 sm:bg-transparent text-rose-600 sm:text-slate-500 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center gap-1.5 text-xs font-medium transition-colors disabled:opacity-50`}
                  >
                    <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                    <span className="sm:hidden">Delete</span>
                  </button>
                </div>
              </article>
            );
          })}

          {hasMore && onLoadMore && (
            <div className="pt-2 flex justify-center">
              <button
                type="button"
                onClick={onLoadMore}
                className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
              >
                Load More Reminders
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
