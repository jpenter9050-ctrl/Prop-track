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
}

export interface SmartMatch {
  buyer: ClientRecord;
  seller: ClientRecord;
  isStretch: boolean;
  priceDelta: number;
}

export type ActiveTab = 'all' | 'seller' | 'buyer' | 'matches' | 'packages' | 'hostinger';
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

export interface BrokerSubscription {
  planId: BrokerPlanId;
  planLabel: string;
  priceINR: number;
  durationDays: number;
  status: 'active' | 'expired';
  trialUsed: boolean;
  paymentRef: string;
  activatedAtMs: number;
  expiresAtMs: number;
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
  OWNER_ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
} as const;
