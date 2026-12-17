import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Pencil,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { BROKER_PACKAGES } from '../hooks/useSubscription';
import {
  BrokerPackageOption,
  BrokerPlanId,
  BrokerSubscription,
} from '../types/client';

const MERCHANT_UPI_STORAGE_KEY = 'proptrack_merchant_upi_v1';

interface MerchantUpiConfig {
  upiId: string;
  payeeName: string;
}

function loadMerchantUpi(): MerchantUpiConfig {
  try {
    const raw = localStorage.getItem(MERCHANT_UPI_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MerchantUpiConfig>;
      return {
        upiId: String(parsed.upiId || '').trim(),
        payeeName: String(parsed.payeeName || 'PropTrack CRM').trim(),
      };
    }
  } catch {
    // ignore storage errors
  }
  return { upiId: '', payeeName: 'PropTrack CRM' };
}

function saveMerchantUpi(config: MerchantUpiConfig) {
  try {
    localStorage.setItem(MERCHANT_UPI_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage errors
  }
}

interface PackagesViewProps {
  subscription: BrokerSubscription | null;
  daysRemaining: number;
  onActivatePackage: (pkg: BrokerPackageOption, paymentRef?: string) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

export const PackagesView: React.FC<PackagesViewProps> = ({
  subscription,
  daysRemaining,
  onActivatePackage,
  onToast,
}) => {
  const [selectedPaidPkg, setSelectedPaidPkg] = useState<BrokerPackageOption | null>(null);
  const [paymentRef, setPaymentRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [merchantUpi, setMerchantUpi] = useState<MerchantUpiConfig>(() => loadMerchantUpi());
  const [editingUpi, setEditingUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState(merchantUpi.upiId);
  const [payeeDraft, setPayeeDraft] = useState(merchantUpi.payeeName);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const isValidUpiId = useMemo(
    () => /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(merchantUpi.upiId.trim()),
    [merchantUpi.upiId]
  );

  const upiUri = useMemo(() => {
    if (!selectedPaidPkg || !isValidUpiId) return '';
    const params = new URLSearchParams({
      pa: merchantUpi.upiId.trim(),
      pn: merchantUpi.payeeName.trim() || 'PropTrack CRM',
      am: String(selectedPaidPkg.priceINR),
      cu: 'INR',
      tn: `PropTrack ${selectedPaidPkg.name}`,
    });
    return `upi://pay?${params.toString()}`;
  }, [isValidUpiId, merchantUpi.payeeName, merchantUpi.upiId, selectedPaidPkg]);

  useEffect(() => {
    let cancelled = false;
    if (!upiUri) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(upiUri, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [upiUri]);

  const handleSaveMerchantUpi = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = upiDraft.trim();
    const trimmedName = payeeDraft.trim() || 'PropTrack CRM';
    if (!/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(trimmedId)) {
      onToast('Enter a valid UPI ID (e.g., name@okaxis or number@ybl).', true);
      return;
    }
    const nextConfig = { upiId: trimmedId, payeeName: trimmedName };
    setMerchantUpi(nextConfig);
    saveMerchantUpi(nextConfig);
    setEditingUpi(false);
    onToast('Merchant UPI ID saved.');
  };

  const handleCopyUpi = async () => {
    if (!merchantUpi.upiId) return;
    try {
      await navigator.clipboard.writeText(merchantUpi.upiId);
      onToast('UPI ID copied to clipboard.');
    } catch {
      onToast('Could not copy UPI ID.', true);
    }
  };

  const handleActivateTrial = async (pkg: BrokerPackageOption) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onActivatePackage(pkg);
      onToast('15-day free trial activated for your broker workspace.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to activate trial.', true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaidPkg || submitting) return;
    const cleanRef = paymentRef.trim();
    if (cleanRef.length < 6) {
      onToast('Enter your UPI UTR / transaction reference number (min 6 characters).', true);
      return;
    }
    setSubmitting(true);
    try {
      await onActivatePackage(selectedPaidPkg, `UPI:${cleanRef}`);
      onToast(`${selectedPaidPkg.name} activated via UPI.`);
      setSelectedPaidPkg(null);
      setPaymentRef('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to activate package.', true);
    } finally {
      setSubmitting(false);
    }
  };

  const formatExpiry = (ms: number) =>
    new Date(ms).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  return (
    <div className="space-y-6">
      {/* Current Plan Summary */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>Broker Membership Status</span>
          </div>
          {subscription ? (
            <>
              <h2 className="text-lg font-semibold text-slate-900">
                {subscription.planLabel}
              </h2>
              <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span
                  className={`font-semibold ${
                    subscription.status === 'active'
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {subscription.status === 'active' ? 'Active' : 'Expired'}
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} remaining
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>Valid until {formatExpiry(subscription.expiresAtMs)}</span>
                {subscription.paymentRef && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono">{subscription.paymentRef}</span>
                  </>
                )}
              </p>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold text-slate-900">
                No Active Package
              </h2>
              <p className="text-xs text-slate-600">
                Start with a 15-day free trial activation or pay via UPI for the 6-month (₹1,200/-) or 1-year (₹2,200/-) package.
              </p>
            </>
          )}
        </div>

        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          {subscription && (
            <div className="text-left sm:text-right">
              <p className="text-xs text-slate-500">Current Plan Rate</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {subscription.priceINR === 0
                  ? '₹0 (Trial)'
                  : `₹${subscription.priceINR.toLocaleString('en-IN')}/-`}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setUpiDraft(merchantUpi.upiId);
              setPayeeDraft(merchantUpi.payeeName);
              setEditingUpi((prev) => !prev);
            }}
            className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1.5"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>
              {isValidUpiId
                ? `Receiving UPI: ${merchantUpi.upiId}`
                : 'Configure Receiver UPI ID'}
            </span>
            <Pencil className="w-3 h-3" />
          </button>
        </div>
      </section>

      {/* Receiver UPI Configuration Panel */}
      {editingUpi && (
        <section className="bg-white rounded-xl border border-indigo-200 p-5">
          <form onSubmit={handleSaveMerchantUpi} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  UPI Payment Receiver Settings
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Payments via QR code and UPI apps will be addressed to this VPA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUpi(false)}
                className="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                aria-label="Close UPI settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="merchant-upi-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Merchant / Receiver UPI ID (VPA) *
                </label>
                <input
                  id="merchant-upi-id"
                  type="text"
                  required
                  value={upiDraft}
                  onChange={(e) => setUpiDraft(e.target.value)}
                  placeholder="e.g., brokername@okaxis"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="merchant-payee-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Payee Display Name
                </label>
                <input
                  id="merchant-payee-name"
                  type="text"
                  value={payeeDraft}
                  onChange={(e) => setPayeeDraft(e.target.value)}
                  placeholder="PropTrack CRM"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUpi(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg"
              >
                Save UPI ID
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 3 Package Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {BROKER_PACKAGES.map((pkg) => {
          const isTrial = pkg.id === BrokerPlanId.TRIAL_15D;
          const isCurrent = subscription?.planId === pkg.id && subscription.status === 'active';
          const trialDisabled = isTrial && Boolean(subscription?.trialUsed);
          const isBestValue = pkg.id === BrokerPlanId.PRO_1Y;

          return (
            <article
              key={pkg.id}
              className={`bg-white rounded-xl border p-6 flex flex-col justify-between gap-6 ${
                isBestValue ? 'border-indigo-300' : 'border-slate-200'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">
                      {pkg.name}
                    </h3>
                    {pkg.savingsNote && (
                      <span className="text-xs font-semibold text-indigo-700">
                        {pkg.savingsNote}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">{pkg.targetAudience}</p>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {pkg.priceINR === 0
                      ? '₹0'
                      : `₹${pkg.priceINR.toLocaleString('en-IN')}/-`}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>{pkg.billingLabel}</span>
                  </p>
                </div>

                <ul className="space-y-2.5 pt-2">
                  {pkg.features.map((feat) => (
                    <li
                      key={feat}
                      className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed"
                    >
                      <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-100">
                {isTrial ? (
                  <button
                    type="button"
                    disabled={trialDisabled || submitting}
                    onClick={() => void handleActivateTrial(pkg)}
                    className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                      trialDisabled
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {isCurrent
                      ? 'Trial Active'
                      : trialDisabled
                      ? 'Trial Already Used'
                      : 'Activate 15-Day Free Trial'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSelectedPaidPkg(pkg);
                      setPaymentRef('');
                      setUpiDraft(merchantUpi.upiId);
                      setPayeeDraft(merchantUpi.payeeName);
                    }}
                    className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center justify-center gap-2 ${
                      isBestValue
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <QrCode className="w-4 h-4" />
                    <span>
                      {isCurrent
                        ? `Renew via UPI (₹${pkg.priceINR.toLocaleString('en-IN')}/-)`
                        : `Pay ₹${pkg.priceINR.toLocaleString('en-IN')}/- via UPI`}
                    </span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* UPI Checkout & Activation Modal */}
      {selectedPaidPkg && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="activate-package-title"
        >
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
            onClick={() => setSelectedPaidPkg(null)}
          />

          <div className="relative bg-white rounded-t-2xl sm:rounded-xl max-w-md w-full border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 id="activate-package-title" className="text-base font-semibold text-slate-900">
                Pay via UPI · {selectedPaidPkg.name}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPaidPkg(null)}
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[84vh] overflow-y-auto">
              <div className="bg-slate-50 rounded-lg border border-slate-200 p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500">Amount Payable</p>
                  <p className="text-sm font-semibold text-slate-900">
                    {selectedPaidPkg.name} ({selectedPaidPkg.durationDays} days)
                  </p>
                </div>
                <p className="text-2xl font-bold font-mono tabular-nums text-indigo-700">
                  ₹{selectedPaidPkg.priceINR.toLocaleString('en-IN')}/-
                </p>
              </div>

              {!isValidUpiId ? (
                <form onSubmit={handleSaveMerchantUpi} className="space-y-3 bg-amber-50/70 border border-amber-200 rounded-lg p-4">
                  <p className="text-xs font-semibold text-amber-900">
                    Enter your Receiving UPI ID (VPA) to generate a live UPI QR code
                  </p>
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      required
                      value={upiDraft}
                      onChange={(e) => setUpiDraft(e.target.value)}
                      placeholder="e.g., yourname@okaxis or 9820123456@ybl"
                      className="w-full px-3 py-2 text-sm font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      value={payeeDraft}
                      onChange={(e) => setPayeeDraft(e.target.value)}
                      placeholder="Payee Name (PropTrack CRM)"
                      className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-full py-2 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                  >
                    Generate UPI QR &amp; Pay Link
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col items-center text-center space-y-3 py-2">
                    {qrDataUrl && (
                      <div className="p-3 bg-white border border-slate-200 rounded-xl">
                        <img
                          src={qrDataUrl}
                          alt={`UPI QR code for ${selectedPaidPkg.priceINR} INR`}
                          className="w-44 h-44"
                        />
                      </div>
                    )}
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">
                        Scan with GPay, PhonePe, Paytm, or BHIM
                      </p>
                      <div className="inline-flex items-center gap-2 text-xs font-mono text-slate-800 bg-slate-100 px-3 py-1.5 rounded-lg">
                        <span>{merchantUpi.upiId}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyUpi()}
                          title="Copy UPI ID"
                          className="text-indigo-600 hover:text-indigo-800"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={upiUri}
                      className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Open UPI App</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setMerchantUpi({ upiId: '', payeeName: merchantUpi.payeeName });
                        setUpiDraft('');
                      }}
                      className="py-2.5 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap"
                    >
                      Change UPI ID
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => void handleConfirmPaid(e)}
                    className="pt-4 border-t border-slate-200 space-y-3"
                  >
                    <div>
                      <label htmlFor="payment-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Enter UPI UTR / Transaction Reference No. *
                      </label>
                      <div className="relative">
                        <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="payment-ref"
                          type="text"
                          required
                          minLength={6}
                          maxLength={100}
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="e.g., 432198765432"
                          className="w-full pl-9 pr-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setSelectedPaidPkg(null)}
                        className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors inline-flex items-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{submitting ? 'Activating...' : 'Confirm & Activate'}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

