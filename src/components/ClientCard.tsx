import React from 'react';
import {
  CalendarClock,
  CalendarPlus,
  CopyPlus,
  History,
  Image as ImageIcon,
  Lock,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  buildTelHref,
  buildWhatsAppChatUrl,
  buildWhatsAppShareUrl,
  formatClientPrice,
  formatINR,
  formatVisitDateTime,
  getReminderTimingState,
  isSafeHttpUrl,
} from '../lib/crmUtils';
import {
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  SiteVisitReminder,
} from '../types/client';

interface ClientCardProps {
  client: ClientRecord;
  nextReminder?: SiteVisitReminder;
  onEdit: (client: ClientRecord) => void;
  onDuplicateAsActive: (client: ClientRecord) => void;
  onScheduleReminder: (client: ClientRecord) => void;
  onOpenFollowUps: (client: ClientRecord) => void;
  onDelete: (client: ClientRecord) => void;
}

export const ClientCard: React.FC<ClientCardProps> = ({
  client,
  nextReminder,
  onEdit,
  onDuplicateAsActive,
  onScheduleReminder,
  onOpenFollowUps,
  onDelete,
}) => {
  const isSeller = client.role === ClientRole.SELLER;
  const isClosed = client.status === LeadStatus.CLOSED;

  const roleColor = isSeller ? 'text-emerald-700' : 'text-sky-700';
  const statusColor =
    client.status === LeadStatus.ACTIVE
      ? 'text-amber-700'
      : client.status === LeadStatus.NEGOTIATING
      ? 'text-indigo-700'
      : 'text-slate-500';

  const reminderState = nextReminder
    ? getReminderTimingState(nextReminder.visitAtMs, nextReminder.status)
    : null;

  return (
    <article className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-3.5 sm:gap-4 hover:border-slate-300 transition-colors">
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs font-medium">
              <span className={roleColor}>{isSeller ? 'Seller' : 'Buyer'}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-indigo-700">
                {client.dealType || (isSeller ? DealType.SELL : DealType.BUY)}
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className={statusColor}>{client.status}</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-600">{client.propertyType}</span>
              {client.config && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="text-slate-500 truncate">{client.config}</span>
                </>
              )}
            </div>

            <h3 className="text-base font-semibold text-slate-900 mt-1.5 truncate">
              {client.name}
            </h3>
            <p className="text-xs font-mono tabular-nums text-slate-500 mt-0.5">
              {client.phone}
            </p>
          </div>

          <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onOpenFollowUps(client)}
              title="Follow-up timeline"
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 flex items-center justify-center transition-colors"
            >
              <History className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onScheduleReminder(client)}
              title="Schedule site visit reminder"
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 flex items-center justify-center transition-colors"
            >
              <CalendarPlus className="w-4 h-4" />
            </button>
            {isClosed ? (
              <button
                type="button"
                onClick={() => onDuplicateAsActive(client)}
                title="Deal closed — duplicate as new active lead"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 flex items-center justify-center transition-colors"
              >
                <CopyPlus className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onEdit(client)}
                title="Edit client"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 flex items-center justify-center transition-colors"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onDelete(client)}
              title="Delete client"
              className="w-8 h-8 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap sm:flex-nowrap items-baseline justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-600 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="truncate">{client.location}</span>
          </div>
          <div className="text-right shrink-0">
            <p className="text-base font-semibold font-mono tabular-nums text-slate-900">
              {formatClientPrice(client.price, client.dealType || DealType.SELL)}
            </p>
            <p className="text-[11px] text-slate-500">
              {client.dealType === DealType.RENT
                ? isSeller
                  ? 'Monthly Rent'
                  : 'Rent Budget'
                : isSeller
                ? 'Asking Price'
                : 'Max Budget'}
            </p>
            {client.commissionAmount && client.commissionAmount > 0 ? (
              <p className="text-[11px] font-mono tabular-nums text-emerald-700 font-medium mt-0.5">
                Brokerage: {formatINR(client.commissionAmount)}
              </p>
            ) : null}
          </div>
        </div>

        {client.notes ? (
          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
            {client.notes}
          </p>
        ) : (
          <p className="text-xs text-slate-400 italic">No property notes added</p>
        )}

        {(client.photoUrl && isSafeHttpUrl(client.photoUrl)) ||
        (client.mapUrl && isSafeHttpUrl(client.mapUrl)) ? (
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            {client.photoUrl && isSafeHttpUrl(client.photoUrl) && (
              <a
                href={client.photoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Photo</span>
              </a>
            )}
            {client.mapUrl && isSafeHttpUrl(client.mapUrl) && (
              <a
                href={client.mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Map</span>
              </a>
            )}
          </div>
        ) : null}

        {nextReminder && (
          <div className="flex items-center gap-1.5 text-xs">
            <CalendarClock
              className={`w-3.5 h-3.5 shrink-0 ${
                reminderState === 'overdue'
                  ? 'text-rose-600'
                  : reminderState === 'due_soon'
                  ? 'text-amber-600'
                  : 'text-indigo-600'
              }`}
            />
            <span
              className={`font-medium ${
                reminderState === 'overdue'
                  ? 'text-rose-700'
                  : reminderState === 'due_soon'
                  ? 'text-amber-700'
                  : 'text-indigo-700'
              }`}
            >
              {reminderState === 'overdue' ? 'Visit Overdue' : 'Site Visit'}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-slate-700">
              {formatVisitDateTime(nextReminder.visitAtMs)}
            </span>
          </div>
        )}

        {isClosed && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock className="w-3 h-3" />
            <span>Closed deal locked for record integrity</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-3 border-t border-slate-100">
        <a
          href={buildTelHref(client.phone)}
          className="py-2 px-1.5 sm:px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
        >
          <Phone className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span>Call</span>
        </a>
        <a
          href={buildWhatsAppChatUrl(client)}
          target="_blank"
          rel="noopener noreferrer"
          className="py-2 px-1.5 sm:px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>Chat</span>
        </a>
        <a
          href={buildWhatsAppShareUrl(client)}
          target="_blank"
          rel="noopener noreferrer"
          className="py-2 px-1.5 sm:px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium flex items-center justify-center gap-1 sm:gap-1.5 transition-colors whitespace-nowrap"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>Share</span>
        </a>
      </div>
    </article>
  );
};

