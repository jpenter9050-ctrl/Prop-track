import React from 'react';
import {
  CalendarPlus,
  CopyPlus,
  History,
  Image as ImageIcon,
  Map as MapIcon,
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

interface ClientTableProps {
  clients: ClientRecord[];
  nextRemindersByClientId: Record<string, SiteVisitReminder>;
  onEdit: (client: ClientRecord) => void;
  onDuplicateAsActive: (client: ClientRecord) => void;
  onScheduleReminder: (client: ClientRecord) => void;
  onOpenFollowUps: (client: ClientRecord) => void;
  onDelete: (client: ClientRecord) => void;
}

export const ClientTable: React.FC<ClientTableProps> = ({
  clients,
  nextRemindersByClientId,
  onEdit,
  onDuplicateAsActive,
  onScheduleReminder,
  onOpenFollowUps,
  onDelete,
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Client</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Deal</th>
              <th className="py-3 px-4">Property</th>
              <th className="py-3 px-4">Location</th>
              <th className="py-3 px-4 text-right">Price / Budget</th>
              <th className="py-3 px-4">Status / Visit</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {clients.map((client) => {
              const isSeller = client.role === ClientRole.SELLER;
              const isClosed = client.status === LeadStatus.CLOSED;
              const nextRem = nextRemindersByClientId[client.id];
              const remState = nextRem
                ? getReminderTimingState(nextRem.visitAtMs, nextRem.status)
                : null;

              return (
                <tr
                  key={client.id}
                  className="hover:bg-slate-50/80 transition-colors"
                >
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{client.name}</p>
                    <p className="text-xs font-mono tabular-nums text-slate-500">
                      {client.phone}
                    </p>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`text-xs font-medium ${
                        isSeller ? 'text-emerald-700' : 'text-sky-700'
                      }`}
                    >
                      {isSeller ? 'Seller' : 'Buyer'}
                    </span>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="text-xs font-medium text-indigo-700">
                      {client.dealType || (isSeller ? DealType.SELL : DealType.BUY)}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <p className="text-slate-800 text-xs font-medium">
                      {client.propertyType}
                    </p>
                    {client.config && (
                      <p className="text-xs text-slate-500">{client.config}</p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700 max-w-[220px]">
                    <p className="truncate">{client.location}</p>
                    {((client.photoUrl && isSafeHttpUrl(client.photoUrl)) ||
                      (client.mapUrl && isSafeHttpUrl(client.mapUrl))) && (
                      <div className="flex items-center gap-2.5 mt-0.5 text-[11px] font-medium">
                        {client.photoUrl && isSafeHttpUrl(client.photoUrl) && (
                          <a
                            href={client.photoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-700"
                          >
                            <ImageIcon className="w-3 h-3" />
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
                            <MapIcon className="w-3 h-3" />
                            <span>Map</span>
                          </a>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span className="font-mono tabular-nums font-semibold text-slate-900">
                      {formatClientPrice(client.price, client.dealType || DealType.SELL)}
                    </span>
                    {client.commissionAmount && client.commissionAmount > 0 ? (
                      <p className="text-[11px] font-mono tabular-nums text-emerald-700 mt-0.5">
                        Fee: {formatINR(client.commissionAmount)}
                      </p>
                    ) : null}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p
                      className={`text-xs font-medium ${
                        client.status === LeadStatus.ACTIVE
                          ? 'text-amber-700'
                          : client.status === LeadStatus.NEGOTIATING
                          ? 'text-indigo-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {client.status}
                    </p>
                    {nextRem && (
                      <p
                        className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                          remState === 'overdue'
                            ? 'text-rose-700'
                            : remState === 'due_soon'
                            ? 'text-amber-700'
                            : 'text-indigo-700'
                        }`}
                      >
                        {formatVisitDateTime(nextRem.visitAtMs)}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <a
                        href={buildTelHref(client.phone)}
                        title="Call client"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href={buildWhatsAppChatUrl(client)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="WhatsApp chat"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 inline-flex items-center justify-center transition-colors"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href={buildWhatsAppShareUrl(client)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Share via WhatsApp"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenFollowUps(client)}
                        title="Follow-up timeline"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onScheduleReminder(client)}
                        title="Schedule site visit reminder"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                      </button>
                      {isClosed ? (
                        <button
                          type="button"
                          onClick={() => onDuplicateAsActive(client)}
                          title="Duplicate closed deal as active"
                          className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onEdit(client)}
                          title="Edit client"
                          className="w-8 h-8 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 inline-flex items-center justify-center transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(client)}
                        title="Delete client"
                        className="w-8 h-8 rounded-lg text-slate-600 hover:text-rose-600 hover:bg-rose-50 inline-flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

