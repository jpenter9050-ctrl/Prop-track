import {
  CLIENT_LIMITS,
  ClientFormValues,
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  PropertyType,
  SmartMatch,
} from '../types/client';

export function formatINR(amount: number): string {
  if (!amount || Number.isNaN(amount)) return '₹0';
  if (amount >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2).replace(/\.00$/, '')} Cr`;
  }
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2).replace(/\.00$/, '')} Lac`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatClientPrice(amount: number, dealType: DealType): string {
  const base = formatINR(amount);
  return dealType === DealType.RENT ? `${base}/mo` : base;
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return true;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizePhoneDigits(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function sanitizeClientPayload(input: Partial<ClientFormValues>): ClientFormValues {
  const role = input.role === ClientRole.BUYER ? ClientRole.BUYER : ClientRole.SELLER;
  let dealType: DealType;
  if (input.dealType === DealType.RENT) {
    dealType = DealType.RENT;
  } else if (role === ClientRole.SELLER) {
    dealType = DealType.SELL;
  } else {
    dealType = DealType.BUY;
  }

  const validTypes = Object.values(PropertyType);
  const propertyType = validTypes.includes(input.propertyType as PropertyType)
    ? (input.propertyType as PropertyType)
    : PropertyType.APARTMENT;

  const validStatuses = Object.values(LeadStatus);
  const status = validStatuses.includes(input.status as LeadStatus)
    ? (input.status as LeadStatus)
    : LeadStatus.ACTIVE;

  const name = String(input.name ?? '').trim().slice(0, CLIENT_LIMITS.NAME_MAX);
  const phone = String(input.phone ?? '').trim().slice(0, CLIENT_LIMITS.PHONE_MAX);
  const config = String(input.config ?? '').trim().slice(0, CLIENT_LIMITS.CONFIG_MAX);
  const location = String(input.location ?? '').trim().slice(0, CLIENT_LIMITS.LOCATION_MAX);
  const notes = String(input.notes ?? '').trim().slice(0, CLIENT_LIMITS.NOTES_MAX);

  const rawPrice = Number(input.price);
  const price = Number.isFinite(rawPrice)
    ? Math.min(Math.max(0, rawPrice), CLIENT_LIMITS.PRICE_MAX)
    : 0;

  const rawComm = Number(input.commissionAmount);
  const commissionAmount = Number.isFinite(rawComm)
    ? Math.min(Math.max(0, rawComm), CLIENT_LIMITS.COMMISSION_MAX)
    : 0;

  const rawPhoto = String(input.photoUrl ?? '').trim().slice(0, CLIENT_LIMITS.URL_MAX);
  const photoUrl = rawPhoto && isSafeHttpUrl(rawPhoto) ? rawPhoto : '';

  const rawMap = String(input.mapUrl ?? '').trim().slice(0, CLIENT_LIMITS.URL_MAX);
  const mapUrl = rawMap && isSafeHttpUrl(rawMap) ? rawMap : '';

  return {
    role,
    dealType,
    name,
    phone,
    propertyType,
    config,
    location,
    price,
    status,
    notes,
    commissionAmount,
    photoUrl,
    mapUrl,
  };
}

export function extractBhkCount(config: string): number | null {
  if (!config) return null;
  const match = config.match(/(\d(?:\.\d)?)\s*(?:bhk|rk|br|bed)/i);
  if (match) {
    const val = Number(match[1]);
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (/\bstudio\b/i.test(config)) return 0.5;
  return null;
}

export function computeSmartMatches(clients: ClientRecord[]): SmartMatch[] {
  const sellers = clients.filter(
    (c) => c.role === ClientRole.SELLER && c.status !== LeadStatus.CLOSED
  );
  const buyers = clients.filter(
    (c) => c.role === ClientRole.BUYER && c.status !== LeadStatus.CLOSED
  );

  const matches: SmartMatch[] = [];

  for (const buyer of buyers) {
    for (const seller of sellers) {
      const buyerIsRent = buyer.dealType === DealType.RENT;
      const sellerIsRent = seller.dealType === DealType.RENT;
      if (buyerIsRent !== sellerIsRent) continue;
      if (buyer.propertyType !== seller.propertyType) continue;

      const bLoc = (buyer.location || '').toLowerCase().trim();
      const sLoc = (seller.location || '').toLowerCase().trim();
      const exactLoc = Boolean(bLoc && sLoc && (bLoc === sLoc || bLoc.includes(sLoc) || sLoc.includes(bLoc)));
      const partialLoc =
        !exactLoc &&
        Boolean(
          bLoc &&
            sLoc &&
            bLoc
              .split(/[\s,]+/)
              .some((word) => word.length > 2 && sLoc.includes(word))
        );
      if (bLoc && sLoc && !exactLoc && !partialLoc) continue;

      // BHK / size compatibility check
      const bBhk = extractBhkCount(buyer.config || '');
      const sBhk = extractBhkCount(seller.config || '');
      if (bBhk !== null && sBhk !== null && Math.abs(bBhk - sBhk) > 1) {
        continue;
      }

      const bBudget = Number(buyer.price) || 0;
      const sPrice = Number(seller.price) || 0;

      if (bBudget === 0 || sPrice <= bBudget * 1.15) {
        const isStretch = bBudget > 0 && sPrice > bBudget;

        let score = 20; // Property & deal type match
        score += exactLoc ? 25 : partialLoc ? 15 : 10;
        score += isStretch ? 15 : 30;

        let bhkNote: string | undefined;
        if (bBhk !== null && sBhk !== null) {
          if (Math.abs(bBhk - sBhk) < 0.01) {
            score += 25;
            bhkNote = `Exact ${sBhk === 0.5 ? 'Studio' : `${sBhk} BHK`}`;
          } else {
            score += 10;
            bhkNote = `Close size (${sBhk} vs ${bBhk} BHK)`;
          }
        } else {
          score += 15;
        }

        matches.push({
          buyer,
          seller,
          isStretch,
          priceDelta: sPrice - bBudget,
          matchScore: Math.min(100, score),
          bhkNote,
        });
      }
    }
  }

  return matches.sort(
    (a, b) =>
      b.matchScore - a.matchScore ||
      Number(a.isStretch) - Number(b.isStretch)
  );
}

function normalizeWhatsAppPhone(phone: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildWhatsAppChatUrl(client: ClientRecord): string {
  const waPhone = normalizeWhatsAppPhone(client.phone);
  const isSeller = client.role === ClientRole.SELLER;
  const isRent = client.dealType === DealType.RENT;
  const text = isSeller
    ? `Hello ${client.name}, regarding your ${client.config || ''} ${client.propertyType} for ${isRent ? 'rent' : 'sale'} in ${client.location} listed with us.`.replace(/\s+/g, ' ')
    : `Hello ${client.name}, I have a matching ${client.config || ''} ${client.propertyType} ${isRent ? 'rental' : 'purchase'} option in ${client.location} for you.`.replace(/\s+/g, ' ');
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function buildWhatsAppShareUrl(client: ClientRecord): string {
  const isSeller = client.role === ClientRole.SELLER;
  const isRent = client.dealType === DealType.RENT;
  const headerTitle = isSeller
    ? isRent
      ? '*PROPERTY FOR RENT (OWNER)*'
      : '*PROPERTY AVAILABLE (SELLER)*'
    : isRent
    ? '*TENANT REQUIREMENT (RENT)*'
    : '*BUYER REQUIREMENT*';
  const priceLabel = isSeller
    ? isRent
      ? 'Monthly Rent'
      : 'Asking Price'
    : isRent
    ? 'Rent Budget'
    : 'Budget';

  const lines = [
    headerTitle,
    `• *Client:* ${client.name}`,
    `• *Mobile:* ${client.phone}`,
    `• *Deal Type:* ${client.dealType || DealType.SELL}`,
    `• *Property:* ${client.propertyType}${client.config ? ` (${client.config})` : ''}`,
    `• *Location:* ${client.location}`,
    `• *${priceLabel}:* ${formatClientPrice(client.price, client.dealType || DealType.SELL)}`,
    `• *Status:* ${client.status}`,
    client.notes ? `• *Notes:* ${client.notes}` : '',
    client.photoUrl && isSafeHttpUrl(client.photoUrl) ? `• *Photo:* ${client.photoUrl}` : '',
    client.mapUrl && isSafeHttpUrl(client.mapUrl) ? `• *Map Pin:* ${client.mapUrl}` : '',
    '\n_Shared via PropTrack CRM_',
  ]
    .filter(Boolean)
    .join('\n');

  return `https://api.whatsapp.com/send?text=${encodeURIComponent(lines)}`;
}

export function buildWhatsAppPitchUrl(buyer: ClientRecord, seller: ClientRecord): string {
  const waPhone = normalizeWhatsAppPhone(buyer.phone);
  const isRent = seller.dealType === DealType.RENT;
  const priceText = formatClientPrice(seller.price, seller.dealType || DealType.SELL);
  const extras = [
    seller.photoUrl && isSafeHttpUrl(seller.photoUrl) ? `Photos: ${seller.photoUrl}` : '',
    seller.mapUrl && isSafeHttpUrl(seller.mapUrl) ? `Location: ${seller.mapUrl}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const baseText = `Hello ${buyer.name}, I found a matching ${seller.config || ''} ${seller.propertyType} for ${isRent ? 'rent' : 'sale'} in ${seller.location} at ${priceText}. Would you like to schedule a site visit?`.replace(/\s+/g, ' ');
  const text = extras ? `${baseText}\n${extras}` : baseText;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function formatVisitDateTime(visitAtMs: number): string {
  return new Date(visitAtMs).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function getReminderTimingState(
  visitAtMs: number,
  status: 'pending' | 'completed' | 'cancelled',
  nowMs = Date.now()
): 'completed' | 'cancelled' | 'overdue' | 'due_soon' | 'upcoming' {
  if (status === 'completed') return 'completed';
  if (status === 'cancelled') return 'cancelled';
  if (visitAtMs <= nowMs) return 'overdue';
  if (visitAtMs - nowMs <= 24 * 60 * 60 * 1000) return 'due_soon';
  return 'upcoming';
}

export function buildWhatsAppVisitReminderUrl(reminder: {
  clientName: string;
  clientPhone: string;
  propertyLocation: string;
  visitAtMs: number;
}): string {
  const waPhone = normalizeWhatsAppPhone(reminder.clientPhone);
  const when = formatVisitDateTime(reminder.visitAtMs);
  const text = `Hello ${reminder.clientName}, this is a quick reminder for our property site visit at ${reminder.propertyLocation} scheduled for ${when}. Please let me know if you are on track or need any directions.`;
  return `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`;
}

export function buildBrokerWhatsAppReminderUrl(
  brokerPhone: string,
  reminder: {
    clientName: string;
    clientPhone: string;
    clientRole: ClientRole;
    propertyLocation: string;
    visitAtMs: number;
    note?: string;
  }
): string {
  const waPhone = normalizeWhatsAppPhone(brokerPhone);
  const when = formatVisitDateTime(reminder.visitAtMs);
  const roleLabel = reminder.clientRole === ClientRole.SELLER ? 'Seller' : 'Buyer';
  const lines = [
    '*SITE VISIT REMINDER (BROKER)*',
    `• *When:* ${when}`,
    `• *Client:* ${reminder.clientName} (${roleLabel})`,
    `• *Phone:* ${reminder.clientPhone}`,
    `• *Location:* ${reminder.propertyLocation}`,
    reminder.note ? `• *Note:* ${reminder.note}` : '',
    '\n_Saved from PropTrack CRM_',
  ]
    .filter(Boolean)
    .join('\n');

  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(lines)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(lines)}`;
}

export function buildBrokerWhatsAppDigestUrl(
  brokerPhone: string,
  reminders: Array<{
    clientName: string;
    clientPhone: string;
    clientRole: ClientRole;
    propertyLocation: string;
    visitAtMs: number;
    note?: string;
    status: 'pending' | 'completed' | 'cancelled';
  }>
): string {
  const waPhone = normalizeWhatsAppPhone(brokerPhone);
  const pending = [...reminders]
    .filter((r) => r.status === 'pending')
    .sort((a, b) => a.visitAtMs - b.visitAtMs);

  const nowMs = Date.now();
  const header = `*SITE VISIT SCHEDULE (${pending.length} PENDING)*`;
  const body =
    pending.length === 0
      ? 'No pending site visits right now.'
      : pending
          .slice(0, 15)
          .map((r, idx) => {
            const state = getReminderTimingState(r.visitAtMs, r.status, nowMs);
            const tag =
              state === 'overdue'
                ? '[OVERDUE]'
                : state === 'due_soon'
                ? '[DUE 24H]'
                : '[UPCOMING]';
            const roleLabel = r.clientRole === ClientRole.SELLER ? 'Seller' : 'Buyer';
            const noteLine = r.note ? `\n   Note: ${r.note}` : '';
            return `${idx + 1}. ${tag} ${formatVisitDateTime(r.visitAtMs)}\n   ${r.clientName} (${roleLabel}) · ${r.clientPhone}\n   ${r.propertyLocation}${noteLine}`;
          })
          .join('\n\n');

  const suffix =
    pending.length > 15 ? `\n\n_+${pending.length - 15} more visits in PropTrack CRM_` : '';
  const text = `${header}\n\n${body}${suffix}\n\n_Sent via PropTrack CRM_`;

  return waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
    : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}

function toIcsUtcStamp(ms: number): string {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(val: string): string {
  return (val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function buildGoogleCalendarVisitUrl(reminder: {
  clientName: string;
  clientPhone: string;
  clientRole: ClientRole;
  propertyLocation: string;
  visitAtMs: number;
  note?: string;
}): string {
  const start = toIcsUtcStamp(reminder.visitAtMs);
  const end = toIcsUtcStamp(reminder.visitAtMs + 45 * 60 * 1000);
  const roleLabel = reminder.clientRole === ClientRole.SELLER ? 'Seller' : 'Buyer';
  const title = `Site Visit: ${reminder.clientName} (${roleLabel})`;
  const details = [
    `Client: ${reminder.clientName} (${roleLabel})`,
    `Phone: ${reminder.clientPhone}`,
    `Location: ${reminder.propertyLocation}`,
    reminder.note ? `Note: ${reminder.note}` : '',
    'Scheduled via PropTrack CRM',
  ]
    .filter(Boolean)
    .join('\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${start}/${end}`,
    location: reminder.propertyLocation,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function downloadVisitICS(reminder: {
  id?: string;
  clientName: string;
  clientPhone: string;
  clientRole: ClientRole;
  propertyLocation: string;
  visitAtMs: number;
  note?: string;
}): void {
  const roleLabel = reminder.clientRole === ClientRole.SELLER ? 'Seller' : 'Buyer';
  const uid = `${reminder.id || Date.now()}-${reminder.visitAtMs}@proptrack.crm`;
  const dtStamp = toIcsUtcStamp(Date.now());
  const dtStart = toIcsUtcStamp(reminder.visitAtMs);
  const dtEnd = toIcsUtcStamp(reminder.visitAtMs + 45 * 60 * 1000);
  const summary = `Site Visit: ${reminder.clientName} (${roleLabel})`;
  const description = [
    `Client: ${reminder.clientName} (${roleLabel})`,
    `Phone: ${reminder.clientPhone}`,
    reminder.note ? `Note: ${reminder.note}` : '',
    'Scheduled via PropTrack CRM',
  ]
    .filter(Boolean)
    .join('\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//PropTrack CRM//Site Visits//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `LOCATION:${escapeIcsText(reminder.propertyLocation)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Upcoming ${summary}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const safeName = reminder.clientName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'visit';
  a.download = `proptrack-visit-${safeName}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function buildTelHref(phone: string): string {
  const cleaned = String(phone || '').replace(/[^+\d]/g, '');
  return `tel:${cleaned}`;
}

function escapeCsvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^\s*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function exportClientsToCSV(clients: ClientRecord[]): void {
  const headers = [
    'Name',
    'Phone',
    'Role',
    'Deal Type',
    'Property Type',
    'Size / BHK',
    'Location',
    'Price / Budget (INR)',
    'Status',
    'Commission (INR)',
    'Photo URL',
    'Map URL',
    'Notes',
    'Created Date',
  ];

  const rows = clients.map((c) => [
    c.name,
    c.phone,
    c.role,
    c.dealType,
    c.propertyType,
    c.config,
    c.location,
    c.price,
    c.status,
    c.commissionAmount || 0,
    c.photoUrl || '',
    c.mapUrl || '',
    c.notes,
    new Date(c.createdAtMs).toISOString().slice(0, 10),
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `proptrack-clients-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseVCFContact(text: string): { name?: string; phone?: string } {
  const nameMatch = text.match(/FN:(.*)/i);
  const telMatch = text.match(/TEL[^:]*:(.*)/i);
  return {
    name: nameMatch ? nameMatch[1].trim() : undefined,
    phone: telMatch ? telMatch[1].trim().replace(/[\s\-()]/g, '') : undefined,
  };
}

export const SAMPLE_CLIENTS: ClientFormValues[] = [
  {
    role: ClientRole.SELLER,
    dealType: DealType.SELL,
    name: 'Ramesh Patil',
    phone: '+91 98201 23456',
    propertyType: PropertyType.APARTMENT,
    config: '2 BHK, 1050 sq.ft',
    location: 'Baner, Pune',
    price: 8500000,
    status: LeadStatus.ACTIVE,
    notes: 'East facing, covered car parking, modular kitchen, ready to move.',
    commissionAmount: 85000,
  },
  {
    role: ClientRole.BUYER,
    dealType: DealType.BUY,
    name: 'Sneha Kulkarni',
    phone: '+91 97654 32109',
    propertyType: PropertyType.APARTMENT,
    config: '2 BHK',
    location: 'Baner, Pune',
    price: 8200000,
    status: LeadStatus.ACTIVE,
    notes: 'Pre-approved home loan, looking to finalize within 30 days.',
    commissionAmount: 82000,
  },
  {
    role: ClientRole.SELLER,
    dealType: DealType.RENT,
    name: 'Vikram Deshmukh',
    phone: '+91 99220 11223',
    propertyType: PropertyType.APARTMENT,
    config: '3 BHK, Semi-Furnished',
    location: 'Wakad, Pune',
    price: 38000,
    status: LeadStatus.ACTIVE,
    notes: 'Family preferred, 11-month lease, covered parking included.',
    commissionAmount: 38000,
  },
  {
    role: ClientRole.BUYER,
    dealType: DealType.RENT,
    name: 'Arjun Mehta',
    phone: '+91 98112 44556',
    propertyType: PropertyType.APARTMENT,
    config: '3 BHK',
    location: 'Wakad, Pune',
    price: 40000,
    status: LeadStatus.NEGOTIATING,
    notes: 'Moving next month, prefers gated society near IT park.',
    commissionAmount: 40000,
  },
];
