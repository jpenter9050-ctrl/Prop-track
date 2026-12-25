export enum ClientRole {
  SELLER = 'seller',
  BUYER = 'buyer',
}

export enum DealType {
  SELL = 'Sell',
  RENT = 'Rent',
  BUY = 'Buy',
}

export enum PropertyType {
  APARTMENT = 'Apartment',
  VILLA = 'Villa',
  PLOT = 'Plot',
  COMMERCIAL = 'Commercial',
}

export enum LeadStatus {
  ACTIVE = 'Active',
  NEGOTIATING = 'Negotiating',
  CLOSED = 'Closed',
}

export interface ClientRecord {
  id: string;
  role: ClientRole;
  dealType: DealType;
  name: string;
  phone: string;
  propertyType: PropertyType;
  config: string;
  location: string;
  price: number;
  status: LeadStatus;
  notes: string;
  commissionAmount?: number;
  photoUrl?: string;
  mapUrl?: string;
  ownerId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ClientFormValues {
  role: ClientRole;
  dealType: DealType;
  name: string;
  phone: string;
  propertyType: PropertyType;
  config: string;
  location: string;
  price: number;
  status: LeadStatus;
  notes: string;
  commissionAmount?: number;
  photoUrl?: string;
  mapUrl?: string;
}

export type FollowUpKind = 'call' | 'visit' | 'whatsapp' | 'note';

export interface ClientFollowUp {
  id: string;
  clientId: string;
  kind: FollowUpKind;
  text: string;
  ownerId: string;
  createdAtMs: number;
}

export interface SmartMatch {
  buyer: ClientRecord;
  seller: ClientRecord;
  isStretch: boolean;
  priceDelta: number;
  matchScore: number;
  bhkNote?: string;
}

export type ActiveTab = 'all' | 'seller' | 'buyer' | 'matches' | 'reminders' | 'packages' | 'owner';
export type ViewMode = 'grid' | 'table';

export enum BrokerPlanId {
  TRIAL_15D = 'trial_15d',
  PRO_6M = 'pro_6m',
  PRO_1Y = 'pro_1y',
}

export interface BrokerPackageOption {
  id: BrokerPlanId;
  name: string;
  targetAudience: string;
  priceINR: number;
  billingLabel: string;
  durationDays: number;
  savingsNote?: string;
  features: string[];
}

export type SubscriptionStatus = 'active' | 'pending_verification' | 'expired';

export interface BrokerSubscription {
  planId: BrokerPlanId;
  planLabel: string;
  priceINR: number;
  durationDays: number;
  status: SubscriptionStatus;
  trialUsed: boolean;
  paymentRef: string;
  payerUpiId?: string;
  activatedAtMs: number;
  expiresAtMs: number;
}

export type UpiPaymentChannel = 'Google Pay' | 'Any UPI App';

export interface OwnerPaymentConfig {
  upiId: string;
  payeeName: string;
  updatedBy?: string;
  updatedAtMs?: number;
}

export interface UpiPaymentReceipt {
  id: string;
  ownerId: string;
  clientEmail: string;
  clientName: string;
  planId: BrokerPlanId.PRO_6M | BrokerPlanId.PRO_1Y;
  planLabel: string;
  amountINR: number;
  payerUpiId: string;
  ownerUpiId: string;
  paymentApp: UpiPaymentChannel;
  utrRef: string;
  status: 'submitted' | 'verified';
  createdAtMs: number;
  verifiedAtMs?: number;
}

// Validation constants synchronized verbatim with firebase-blueprint.json
export const CLIENT_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 120,
  PHONE_MIN: 3,
  PHONE_MAX: 32,
  CONFIG_MAX: 120,
  LOCATION_MIN: 1,
  LOCATION_MAX: 160,
  NOTES_MAX: 2000,
  PRICE_MIN: 0,
  PRICE_MAX: 1000000000000,
  COMMISSION_MIN: 0,
  COMMISSION_MAX: 100000000,
  URL_MAX: 500,
  OWNER_ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;

export const FOLLOWUP_LIMITS = {
  TEXT_MIN: 1,
  TEXT_MAX: 500,
} as const;

export const PAYMENT_LIMITS = {
  UPI_MIN: 5,
  UPI_MAX: 100,
  UPI_VPA_PATTERN: /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/,
  PAYEE_NAME_MIN: 1,
  PAYEE_NAME_MAX: 80,
  UTR_MIN: 6,
  UTR_MAX: 100,
  AMOUNT_MIN: 1,
  AMOUNT_MAX: 100000,
} as const;

export type SiteVisitReminderStatus = 'pending' | 'completed' | 'cancelled';

export interface SiteVisitReminder {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientRole: ClientRole;
  propertyLocation: string;
  visitAtMs: number;
  note: string;
  status: SiteVisitReminderStatus;
  ownerId?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SiteVisitReminderInput {
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientRole: ClientRole;
  propertyLocation: string;
  visitAtMs: number;
  note: string;
}

export const REMINDER_LIMITS = {
  NOTE_MAX: 500,
  LOCATION_MIN: 1,
  LOCATION_MAX: 160,
} as const;

export interface BrokerWhatsappSettings {
  brokerWhatsapp: string;
  autoPromptBrokerWhatsapp: boolean;
  ownerId?: string;
  updatedAtMs?: number;
}

export const BROKER_WHATSAPP_LIMITS = {
  PHONE_MIN: 7,
  PHONE_MAX: 32,
} as const;

export interface BrokerProfileRecord {
  id: string;
  ownerId: string;
  email: string;
  displayName: string;
  firstLoginAtMs: number;
  lastLoginAtMs: number;
  loginCount: number;
}

export interface BrokerSubscriptionSummary {
  planId: BrokerPlanId;
  planLabel: string;
  priceINR: number;
  status: SubscriptionStatus;
  trialUsed: boolean;
  expiresAtMs: number;
}

export const BROKER_PROFILE_LIMITS = {
  EMAIL_MIN: 3,
  EMAIL_MAX: 160,
  DISPLAY_NAME_MIN: 1,
  DISPLAY_NAME_MAX: 120,
  LOGIN_COUNT_MIN: 1,
  LOGIN_COUNT_MAX: 1000000,
} as const;
