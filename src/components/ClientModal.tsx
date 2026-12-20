import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building,
  Check,
  Contact,
  Home,
  KeyRound,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import {
  formatClientPrice,
  formatINR,
  isSafeHttpUrl,
  normalizePhoneDigits,
  parseVCFContact,
} from '../lib/crmUtils';
import {
  CLIENT_LIMITS,
  ClientFormValues,
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  PropertyType,
} from '../types/client';

interface ClientModalProps {
  isOpen: boolean;
  editingClient: ClientRecord | null;
  existingClients?: ClientRecord[];
  onClose: () => void;
  onSave: (values: ClientFormValues, editingId?: string) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

interface NavigatorWithContacts extends Navigator {
  contacts?: {
    select: (
      properties: string[],
      options?: { multiple?: boolean }
    ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
  };
}

export const ClientModal: React.FC<ClientModalProps> = ({
  isOpen,
  editingClient,
  existingClients = [],
  onClose,
  onSave,
  onToast,
}) => {
  const [role, setRole] = useState<ClientRole>(ClientRole.SELLER);
  const [dealType, setDealType] = useState<DealType>(DealType.SELL);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [propertyType, setPropertyType] = useState<PropertyType>(PropertyType.APARTMENT);
  const [config, setConfig] = useState('');
  const [location, setLocation] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [commissionInput, setCommissionInput] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [mapUrl, setMapUrl] = useState('');
  const [status, setStatus] = useState<LeadStatus>(LeadStatus.ACTIVE);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const vcfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingClient) {
      const nextRole = editingClient.role;
      const nextDeal =
        editingClient.dealType === DealType.RENT
          ? DealType.RENT
          : nextRole === ClientRole.SELLER
          ? DealType.SELL
          : DealType.BUY;
      setRole(nextRole);
      setDealType(nextDeal);
      setName(editingClient.name);
      setPhone(editingClient.phone);
      setPropertyType(editingClient.propertyType);
      setConfig(editingClient.config || '');
      setLocation(editingClient.location);
      setPriceInput(editingClient.price > 0 ? String(editingClient.price) : '');
      setCommissionInput(
        editingClient.commissionAmount && editingClient.commissionAmount > 0
          ? String(editingClient.commissionAmount)
          : ''
      );
      setPhotoUrl(editingClient.photoUrl || '');
      setMapUrl(editingClient.mapUrl || '');
      setStatus(editingClient.status);
      setNotes(editingClient.notes || '');
    } else {
      setRole(ClientRole.SELLER);
      setDealType(DealType.SELL);
      setName('');
      setPhone('');
      setPropertyType(PropertyType.APARTMENT);
      setConfig('');
      setLocation('');
      setPriceInput('');
      setCommissionInput('');
      setPhotoUrl('');
      setMapUrl('');
      setStatus(LeadStatus.ACTIVE);
      setNotes('');
    }
  }, [editingClient, isOpen]);

  const duplicateClient = useMemo(() => {
    const normalized = normalizePhoneDigits(phone);
    if (normalized.length < 7) return null;
    return (
      existingClients.find(
        (c) =>
          c.id !== editingClient?.id &&
          normalizePhoneDigits(c.phone) === normalized
      ) || null
    );
  }, [editingClient?.id, existingClients, phone]);

  if (!isOpen) return null;

  const parsedPrice = Number(priceInput) || 0;
  const parsedCommission = Number(commissionInput) || 0;
  const photoUrlInvalid = photoUrl.trim() !== '' && !isSafeHttpUrl(photoUrl.trim());
  const mapUrlInvalid = mapUrl.trim() !== '' && !isSafeHttpUrl(mapUrl.trim());

  const handlePickPhoneBook = async () => {
    const nav = navigator as NavigatorWithContacts;
    if (nav.contacts && 'ContactsManager' in window) {
      try {
        const picked = await nav.contacts.select(['name', 'tel'], { multiple: false });
        if (picked && picked.length > 0) {
          const contact = picked[0];
          if (contact.name?.[0]) setName(contact.name[0]);
          if (contact.tel?.[0]) setPhone(contact.tel[0].replace(/[\s\-()]/g, ''));
          onToast('Contact imported from phone book.');
          return;
        }
      } catch {
        // Fallback to vCard upload
      }
    }
    onToast('Select a shared contact (.vcf) file to import.');
    vcfInputRef.current?.click();
  };

  const handleVCFChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      const parsed = parseVCFContact(content);
      if (parsed.name) setName(parsed.name);
      if (parsed.phone) setPhone(parsed.phone);
      onToast('Contact imported from vCard.');
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (photoUrlInvalid) {
      onToast('Photo link must start with https:// or http://', true);
      return;
    }
    if (mapUrlInvalid) {
      onToast('Map pin link must start with https:// or http://', true);
      return;
    }
    setSubmitting(true);
    try {
      await onSave(
        {
          role,
          dealType,
          name,
          phone,
          propertyType,
          config,
          location,
          price: parsedPrice,
          commissionAmount: parsedCommission,
          photoUrl: photoUrl.trim(),
          mapUrl: mapUrl.trim(),
          status,
          notes,
        },
        editingClient?.id
      );
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save client.', true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="client-modal-title" className="text-base font-semibold text-slate-900">
            {editingClient ? 'Edit Client Details' : 'Add New Client'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
          <div className="space-y-3">
            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                Client Role *
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setRole(ClientRole.SELLER);
                    if (dealType === DealType.BUY) setDealType(DealType.SELL);
                  }}
                  className={`py-2 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    role === ClientRole.SELLER
                      ? 'bg-white text-emerald-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Home className="w-4 h-4" />
                  <span>Seller (Has Property)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRole(ClientRole.BUYER);
                    if (dealType === DealType.SELL) setDealType(DealType.BUY);
                  }}
                  className={`py-2 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-2 transition-colors ${
                    role === ClientRole.BUYER
                      ? 'bg-white text-sky-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Search className="w-4 h-4" />
                  <span>Buyer (Looking)</span>
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-600 mb-1.5">
                {role === ClientRole.SELLER ? 'Listing Type *' : 'Requirement Type *'}
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                {role === ClientRole.SELLER ? (
                  <button
                    type="button"
                    onClick={() => setDealType(DealType.SELL)}
                    className={`py-2 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      dealType === DealType.SELL
                        ? 'bg-white text-indigo-700 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Building className="w-4 h-4" />
                    <span>Sell</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setDealType(DealType.BUY)}
                    className={`py-2 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                      dealType === DealType.BUY
                        ? 'bg-white text-indigo-700 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Buy</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDealType(DealType.RENT)}
                  className={`py-2 px-3 rounded-md text-sm font-medium flex items-center justify-center gap-1.5 transition-colors ${
                    dealType === DealType.RENT
                      ? 'bg-white text-indigo-700 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  <span>Rent</span>
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="client-name" className="text-xs font-medium text-slate-700">
                  Client Full Name *
                </label>
                <button
                  type="button"
                  onClick={handlePickPhoneBook}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
                >
                  <Contact className="w-3.5 h-3.5" />
                  <span>Phone Book</span>
                </button>
              </div>
              <input
                id="client-name"
                type="text"
                required
                maxLength={CLIENT_LIMITS.NAME_MAX}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Ramesh Patil"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              <input
                ref={vcfInputRef}
                type="file"
                accept=".vcf,text/vcard"
                className="hidden"
                onChange={handleVCFChange}
              />
            </div>

            <div>
              <label htmlFor="client-phone" className="block text-xs font-medium text-slate-700 mb-1.5">
                Mobile / WhatsApp No. *
              </label>
              <input
                id="client-phone"
                type="tel"
                required
                minLength={CLIENT_LIMITS.PHONE_MIN}
                maxLength={CLIENT_LIMITS.PHONE_MAX}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., +91 98201 23456"
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {duplicateClient && (
                <p className="mt-1.5 text-xs text-amber-700 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Possible duplicate: <span className="font-semibold">{duplicateClient.name}</span> ({duplicateClient.role === ClientRole.SELLER ? 'Seller' : 'Buyer'}, {duplicateClient.location}) already uses this number.
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="property-type" className="block text-xs font-medium text-slate-700 mb-1.5">
                Property Type *
              </label>
              <select
                id="property-type"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value as PropertyType)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value={PropertyType.APARTMENT}>Apartment / Flat</option>
                <option value={PropertyType.VILLA}>Villa / Independent House</option>
                <option value={PropertyType.PLOT}>Plot / Open Land</option>
                <option value={PropertyType.COMMERCIAL}>Commercial / Shop / Office</option>
              </select>
            </div>

            <div>
              <label htmlFor="property-config" className="block text-xs font-medium text-slate-700 mb-1.5">
                Size / BHK / Area
              </label>
              <input
                id="property-config"
                type="text"
                maxLength={CLIENT_LIMITS.CONFIG_MAX}
                value={config}
                onChange={(e) => setConfig(e.target.value)}
                placeholder="e.g., 3 BHK, 1450 sq.ft"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="property-location" className="block text-xs font-medium text-slate-700 mb-1.5">
                {role === ClientRole.SELLER
                  ? 'Property Location / Area *'
                  : 'Preferred Location(s) *'}
              </label>
              <input
                id="property-location"
                type="text"
                required
                maxLength={CLIENT_LIMITS.LOCATION_MAX}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Baner, Pune"
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label htmlFor="property-price" className="block text-xs font-medium text-slate-700 mb-1.5">
                {dealType === DealType.RENT
                  ? role === ClientRole.SELLER
                    ? 'Monthly Rent (₹) *'
                    : 'Max Monthly Rent (₹) *'
                  : role === ClientRole.SELLER
                  ? 'Asking Price (₹) *'
                  : 'Max Budget (₹) *'}
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  ₹
                </span>
                <input
                  id="property-price"
                  type="number"
                  required
                  min={0}
                  max={CLIENT_LIMITS.PRICE_MAX}
                  step="any"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder={dealType === DealType.RENT ? 'e.g., 35000' : 'e.g., 8500000'}
                  className="w-full pl-8 pr-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <p className="text-xs font-mono tabular-nums text-indigo-600 mt-1 min-h-4">
                {parsedPrice > 0 ? `≈ ${formatClientPrice(parsedPrice, dealType)}` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lead-status" className="block text-xs font-medium text-slate-700 mb-1.5">
                Deal Status
              </label>
              <select
                id="lead-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value={LeadStatus.ACTIVE}>Active / Hot Lead</option>
                <option value={LeadStatus.NEGOTIATING}>Site Visit / Negotiating</option>
                <option value={LeadStatus.CLOSED}>Deal Closed (Locked)</option>
              </select>
            </div>

            <div>
              <label htmlFor="broker-commission" className="block text-xs font-medium text-slate-700 mb-1.5">
                Expected Brokerage / Fee (₹)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm font-mono">
                  ₹
                </span>
                <input
                  id="broker-commission"
                  type="number"
                  min={CLIENT_LIMITS.COMMISSION_MIN}
                  max={CLIENT_LIMITS.COMMISSION_MAX}
                  step="any"
                  value={commissionInput}
                  onChange={(e) => setCommissionInput(e.target.value)}
                  placeholder="Optional, e.g., 85000"
                  className="w-full pl-8 pr-3.5 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <p className="text-xs font-mono tabular-nums text-emerald-700 mt-1 min-h-4">
                {parsedCommission > 0 ? `Fee: ${formatINR(parsedCommission)}` : ''}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="property-photo-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Property Photo Link (optional)
              </label>
              <input
                id="property-photo-url"
                type="url"
                maxLength={CLIENT_LIMITS.URL_MAX}
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className={`w-full px-3.5 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                  photoUrlInvalid
                    ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                    : 'border-slate-300 focus:ring-indigo-500/20 focus:border-indigo-500'
                }`}
              />
              {photoUrlInvalid && (
                <p className="text-xs text-rose-600 mt-1">Use an https:// or http:// link.</p>
              )}
            </div>

            <div>
              <label htmlFor="property-map-url" className="block text-xs font-medium text-slate-700 mb-1.5">
                Google Maps Pin Link (optional)
              </label>
              <input
                id="property-map-url"
                type="url"
                maxLength={CLIENT_LIMITS.URL_MAX}
                value={mapUrl}
                onChange={(e) => setMapUrl(e.target.value)}
                placeholder="https://maps.google.com/..."
                className={`w-full px-3.5 py-2 text-sm bg-white border rounded-lg focus:outline-none focus:ring-2 ${
                  mapUrlInvalid
                    ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                    : 'border-slate-300 focus:ring-indigo-500/20 focus:border-indigo-500'
                }`}
              />
              {mapUrlInvalid && (
                <p className="text-xs text-rose-600 mt-1">Use an https:// or http:// link.</p>
              )}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="client-notes" className="text-xs font-medium text-slate-700">
                Property Details &amp; Requirements Notes
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {notes.length}/{CLIENT_LIMITS.NOTES_MAX}
              </span>
            </div>
            <textarea
              id="client-notes"
              rows={3}
              maxLength={CLIENT_LIMITS.NOTES_MAX}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Floor preference, facing, parking, urgent sale, loan required, commission terms..."
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="pt-3 flex items-center justify-end gap-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{submitting ? 'Saving...' : 'Save Client'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
