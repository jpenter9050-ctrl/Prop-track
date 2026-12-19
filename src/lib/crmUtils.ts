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

export function sanitizeClientPayload(input: Partial<ClientFormValues>): ClientFormValues {
  const role = input.role === ClientRole.BUYER ? ClientRole.BUYER : ClientRole.SELLER;
  const dealType =
    input.dealType === DealType.RENT
      ? DealType.RENT
      : input.dealType === DealType.BUY
      ? DealType.BUY
      : input.dealType === DealType.SELL
      ? DealType.SELL
      : role === ClientRole.BUYER
      ? DealType.BUY
      : DealType.SELL;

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
  };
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
      const locMatch =
        !bLoc ||
        !sLoc ||
        bLoc.includes(sLoc) ||
        sLoc.includes(bLoc) ||
        bLoc
          .split(/[\s,]+/)
          .some((word) => word.length > 2 && sLoc.includes(word));

      if (!locMatch) continue;

      const bBudget = Number(buyer.price) || 0;
      const sPrice = Number(seller.price) || 0;

      if (bBudget === 0 || sPrice <= bBudget * 1.15) {
        const isStretch = bBudget > 0 && sPrice > bBudget;
        matches.push({
          buyer,
          seller,
          isStretch,
          priceDelta: sPrice - bBudget,
        });
      }
    }
  }

  return matches.sort((a, b) => Number(a.isStretch) - Number(b.isStretch));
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
  const text = `Hello ${buyer.name}, I found a matching ${seller.config || ''} ${seller.propertyType} for ${isRent ? 'rent' : 'sale'} in ${seller.location} at ${priceText}. Would you like to schedule a site visit?`.replace(/\s+/g, ' ');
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
  },
];
