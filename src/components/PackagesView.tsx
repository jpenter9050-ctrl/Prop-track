import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  LogIn,
  Pencil,
  QrCode,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from 'lucide-react';
import { ActivatePackageOptions, BROKER_PACKAGES } from '../hooks/useSubscription';
import {
  BrokerPackageOption,
  BrokerPlanId,
  BrokerSubscription,
  OwnerPaymentConfig,
  PAYMENT_LIMITS,
  UpiPaymentChannel,
  UpiPaymentReceipt,
} from '../types/client';

interface PackagesViewProps {
  subscription: BrokerSubscription | null;
  ownerPaymentConfig: OwnerPaymentConfig | null;
  paymentReceipts: UpiPaymentReceipt[];
  isCloudSynced: boolean;
  isOwner: boolean;
  daysRemaining: number;
  onGoogleSignIn: () => Promise<void>;
  onActivatePackage: (
    pkg: BrokerPackageOption,
    options?: ActivatePackageOptions
  ) => Promise<void>;
  onSaveOwnerPaymentConfig: (upiId: string, payeeName: string) => Promise<void>;
  onVerifyPaymentReceipt: (paymentId: string) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

export const PackagesView: React.FC<PackagesViewProps> = ({
  subscription,
  ownerPaymentConfig,
  paymentReceipts,
  isCloudSynced,
  isOwner,
  daysRemaining,
  onGoogleSignIn,
  onActivatePackage,
  onSaveOwnerPaymentConfig,
  onVerifyPaymentReceipt,
  onToast,
}) => {
  const [selectedPaidPkg, setSelectedPaidPkg] = useState<BrokerPackageOption | null>(null);
  const [payerUpiId, setPayerUpiId] = useState('');
  const [paymentApp, setPaymentApp] = useState<UpiPaymentChannel>('Google Pay');
  const [paymentRef, setPaymentRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingOwnerUpi, setEditingOwnerUpi] = useState(false);
  const [upiDraft, setUpiDraft] = useState('');
  const [payeeDraft, setPayeeDraft] = useState('PropTrack CRM');
  const [savingConfig, setSavingConfig] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const hasValidOwnerUpi = useMemo(
    () =>
      Boolean(
        ownerPaymentConfig?.upiId &&
          PAYMENT_LIMITS.UPI_VPA_PATTERN.test(ownerPaymentConfig.upiId.trim())
      ),
    [ownerPaymentConfig]
  );

  const upiQueryParams = useMemo(() => {
    if (!selectedPaidPkg || !hasValidOwnerUpi || !ownerPaymentConfig) return '';
    const params = new URLSearchParams({
      pa: ownerPaymentConfig.upiId.trim(),
      pn: ownerPaymentConfig.payeeName.trim() || 'PropTrack CRM',
      am: String(selectedPaidPkg.priceINR),
      cu: 'INR',
      tn: `PropTrack ${selectedPaidPkg.name}`,
    });
    return params.toString();
  }, [hasValidOwnerUpi, ownerPaymentConfig, selectedPaidPkg]);

  const gpayUri = upiQueryParams ? `tez://upi/pay?${upiQueryParams}` : '';
  const anyUpiUri = upiQueryParams ? `upi://pay?${upiQueryParams}` : '';

  useEffect(() => {
    let cancelled = false;
    if (!anyUpiUri) {
      setQrDataUrl('');
      return;
    }
    import('qrcode')
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(anyUpiUri, {
          width: 220,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
        })
      )
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [anyUpiUri]);

  const handleSaveOwnerUpi = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingConfig) return;
    setSavingConfig(true);
    try {
      await onSaveOwnerPaymentConfig(upiDraft, payeeDraft);
      setEditingOwnerUpi(false);
      onToast('Owner receiving UPI account saved.');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Unable to save owner UPI account.',
        true
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleCopyOwnerUpi = async () => {
    if (!ownerPaymentConfig?.upiId) return;
    try {
      await navigator.clipboard.writeText(ownerPaymentConfig.upiId);
      onToast('Owner UPI ID copied to clipboard.');
    } catch {
      onToast('Could not copy UPI ID.', true);
    }
  };

  const handleActivateTrial = async (pkg: BrokerPackageOption) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onActivatePackage(pkg);
      onToast('60-day free trial activated for your broker workspace.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to activate trial.', true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPaidPkg || submitting) return;

    const cleanPayerUpi = payerUpiId.trim();
    if (
      cleanPayerUpi.length < PAYMENT_LIMITS.UPI_MIN ||
      !PAYMENT_LIMITS.UPI_VPA_PATTERN.test(cleanPayerUpi)
    ) {
      onToast('Enter your valid Google Pay or UPI ID (e.g., name@okaxis or name@ybl).', true);
      return;
    }

    const cleanRef = paymentRef.trim();
    if (cleanRef.length < PAYMENT_LIMITS.UTR_MIN) {
      onToast('Enter your UPI UTR / transaction reference number (min 6 characters).', true);
      return;
    }

    setSubmitting(true);
    try {
      await onActivatePackage(selectedPaidPkg, {
        utrRef: cleanRef,
        payerUpiId: cleanPayerUpi,
        paymentApp,
      });
      onToast(`Payment submitted for ${selectedPaidPkg.name}. Plan activates once the owner verifies your UPI reference.`);
      setSelectedPaidPkg(null);
      setPaymentRef('');
      setPayerUpiId('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to submit payment.', true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyReceipt = async (paymentId: string) => {
    if (verifyingId) return;
    setVerifyingId(paymentId);
    try {
      await onVerifyPaymentReceipt(paymentId);
      onToast('Payment verified and client plan activated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to verify payment.', true);
    } finally {
      setVerifyingId(null);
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
                      : subscription.status === 'pending_verification'
                      ? 'text-amber-700'
                      : 'text-rose-600'
                  }`}
                >
                  {subscription.status === 'active'
                    ? 'Active'
                    : subscription.status === 'pending_verification'
                    ? 'Pending Owner Verification'
                    : 'Expired'}
                </span>
                {subscription.status === 'active' && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {daysRemaining} {daysRemaining === 1 ? 'day' : 'days'} remaining
                    </span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span>Valid until {formatExpiry(subscription.expiresAtMs)}</span>
                  </>
                )}
                {subscription.payerUpiId && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-mono">From {subscription.payerUpiId}</span>
                  </>
                )}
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
                Start with a 60-day free trial or pay via Google Pay / any UPI ID directly to the owner account.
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

          {isOwner ? (
            <button
              type="button"
              onClick={() => {
                setUpiDraft(ownerPaymentConfig?.upiId || '');
                setPayeeDraft(ownerPaymentConfig?.payeeName || 'PropTrack CRM');
                setEditingOwnerUpi((prev) => !prev);
              }}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1.5"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>
                {hasValidOwnerUpi
                  ? `Owner UPI: ${ownerPaymentConfig?.upiId}`
                  : 'Set Owner Receiving UPI ID'}
              </span>
              <Pencil className="w-3 h-3" />
            </button>
          ) : isCloudSynced && hasValidOwnerUpi ? (
            <p className="text-xs font-mono text-slate-600">
              Owner UPI: {ownerPaymentConfig?.upiId}
            </p>
          ) : null}
        </div>
      </section>

      {/* Owner UPI Account Configuration Panel (Owner Only) */}
      {isOwner && editingOwnerUpi && (
        <section className="bg-white rounded-xl border border-indigo-200 p-5">
          <form onSubmit={(e) => void handleSaveOwnerUpi(e)} className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Owner Receiving UPI Account
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  All clients paying with Google Pay or any UPI app will send payments to this UPI ID.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOwnerUpi(false)}
                className="w-7 h-7 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
                aria-label="Close owner UPI settings"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="owner-upi-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Owner UPI ID (VPA) *
                </label>
                <input
                  id="owner-upi-id"
                  type="text"
                  required
                  minLength={PAYMENT_LIMITS.UPI_MIN}
                  maxLength={PAYMENT_LIMITS.UPI_MAX}
                  value={upiDraft}
                  onChange={(e) => setUpiDraft(e.target.value)}
                  placeholder="e.g., jpenter9050@okaxis or 9820123456@ybl"
                  className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="owner-payee-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Owner / Business Display Name *
                </label>
                <input
                  id="owner-payee-name"
                  type="text"
                  required
                  maxLength={PAYMENT_LIMITS.PAYEE_NAME_MAX}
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
                onClick={() => setEditingOwnerUpi(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingConfig}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg"
              >
                {savingConfig ? 'Saving...' : 'Save Owner UPI Account'}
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
              className={`bg-white rounded-xl border p-4 sm:p-6 flex flex-col justify-between gap-5 sm:gap-6 ${
                isBestValue ? 'border-indigo-300' : 'border-slate-200'
              }`}
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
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
                    className={`w-full py-2.5 px-3 sm:px-4 rounded-lg text-sm font-semibold transition-colors text-center leading-snug ${
                      trialDisabled
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {isCurrent
                      ? 'Trial Active'
                      : trialDisabled
                      ? 'Trial Already Used'
                      : 'Activate 60-Day Free Trial'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSelectedPaidPkg(pkg);
                      setPaymentRef('');
                      setPayerUpiId('');
                      setPaymentApp('Google Pay');
                    }}
                    className={`w-full py-2.5 px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors text-center leading-snug inline-flex items-center justify-center gap-2 ${
                      isBestValue
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <QrCode className="w-4 h-4 shrink-0" />
                    <span>
                      {isCurrent
                        ? `Renew via Google Pay / UPI (₹${pkg.priceINR.toLocaleString('en-IN')}/-)`
                        : `Pay ₹${pkg.priceINR.toLocaleString('en-IN')}/- via Google Pay / UPI`}
                    </span>
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>

      {/* Client Payment Receipts / Owner Incoming Payments Table */}
      {isCloudSynced && (isOwner || paymentReceipts.length > 0) && (
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wallet className="w-4 h-4 text-indigo-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                {isOwner ? 'Client UPI Payments to Owner Account' : 'Your UPI Payment History'}
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {paymentReceipts.length} {paymentReceipts.length === 1 ? 'payment' : 'payments'}
            </span>
          </div>

          {paymentReceipts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-600">
              No UPI payment submissions yet. Open the <span className="font-semibold text-slate-900">Brokers</span> tab in the top bar or sidebar to view all broker logins and payments.
            </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  {isOwner && <th className="py-2.5 px-4 font-semibold">Client</th>}
                  <th className="py-2.5 px-4 font-semibold">Plan</th>
                  <th className="py-2.5 px-4 font-semibold">From UPI ID</th>
                  <th className="py-2.5 px-4 font-semibold">App / UTR</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  {isOwner && <th className="py-2.5 px-4 font-semibold text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentReceipts.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    {isOwner && (
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{rec.clientName || 'Client'}</p>
                        <p className="text-slate-500">{rec.clientEmail}</p>
                      </td>
                    )}
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {rec.planLabel}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700">
                      {rec.payerUpiId}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-slate-700">{rec.paymentApp}</p>
                      <p className="font-mono text-slate-500">{rec.utrRef}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      ₹{rec.amountINR.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          rec.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {rec.status === 'verified' ? 'Verified' : 'Submitted'}
                      </span>
                    </td>
                    {isOwner && (
                      <td className="py-3 px-4 text-right">
                        {rec.status === 'submitted' ? (
                          <button
                            type="button"
                            disabled={verifyingId === rec.id}
                            onClick={() => void handleVerifyReceipt(rec.id)}
                            className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            {verifyingId === rec.id ? 'Activating...' : 'Verify & Activate'}
                          </button>
                        ) : (
                          <span className="text-slate-400">Done</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </section>
      )}

      {/* Client Google Pay / Any UPI Checkout Modal */}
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
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 id="activate-package-title" className="text-sm sm:text-base font-semibold text-slate-900">
                Pay Owner via Google Pay / UPI
              </h3>
              <button
                type="button"
                onClick={() => setSelectedPaidPkg(null)}
                aria-label="Close dialog"
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 max-h-[84vh] overflow-y-auto">
              <div className="bg-slate-50 rounded-lg border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">Amount Payable to Owner</p>
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {selectedPaidPkg.name} ({selectedPaidPkg.durationDays} days)
                  </p>
                </div>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-indigo-700 shrink-0">
                  ₹{selectedPaidPkg.priceINR.toLocaleString('en-IN')}/-
                </p>
              </div>

              {!isCloudSynced ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-900">
                    Sign in with Google to Pay
                  </p>
                  <p className="text-xs text-slate-600">
                    Sign in with your Google account so your UPI payment to the owner account is recorded and your plan syncs across devices.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onGoogleSignIn()}
                    className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sign in with Google</span>
                  </button>
                </div>
              ) : !hasValidOwnerUpi ? (
                isOwner ? (
                  <form
                    onSubmit={(e) => void handleSaveOwnerUpi(e)}
                    className="space-y-3 bg-amber-50/70 border border-amber-200 rounded-lg p-4"
                  >
                    <p className="text-xs font-semibold text-amber-900">
                      Set your Owner Receiving UPI ID so clients can pay you via Google Pay or any UPI app
                    </p>
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        required
                        minLength={PAYMENT_LIMITS.UPI_MIN}
                        maxLength={PAYMENT_LIMITS.UPI_MAX}
                        value={upiDraft}
                        onChange={(e) => setUpiDraft(e.target.value)}
                        placeholder="e.g., jpenter9050@okaxis or 9820123456@ybl"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        required
                        maxLength={PAYMENT_LIMITS.PAYEE_NAME_MAX}
                        value={payeeDraft}
                        onChange={(e) => setPayeeDraft(e.target.value)}
                        placeholder="Owner / Business Name"
                        className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="w-full py-2 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                    >
                      {savingConfig ? 'Saving...' : 'Save Owner UPI ID'}
                    </button>
                  </form>
                ) : (
                  <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-xs text-amber-900 space-y-1">
                    <p className="font-semibold">Owner UPI Account Pending Setup</p>
                    <p>
                      The account owner has not configured a receiving UPI ID yet. Please ask the owner to sign in and save their receiving UPI ID under Broker Packages.
                    </p>
                  </div>
                )
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-col items-center text-center space-y-3 py-1">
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
                      <p className="text-xs text-slate-600 font-medium">
                        Pay to <span className="text-slate-900 font-semibold">{ownerPaymentConfig?.payeeName}</span> via Google Pay, PhonePe, Paytm, BHIM, or any UPI ID
                      </p>
                      <div className="inline-flex items-center gap-2 text-xs font-mono text-slate-800 bg-slate-100 px-3 py-1.5 rounded-lg">
                        <span>{ownerPaymentConfig?.upiId}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyOwnerUpi()}
                          title="Copy Owner UPI ID"
                          className="text-indigo-600 hover:text-indigo-800"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={gpayUri}
                      onClick={() => setPaymentApp('Google Pay')}
                      className="py-2.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Google Pay</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={anyUpiUri}
                      onClick={() => setPaymentApp('Any UPI App')}
                      className="py-2.5 px-3 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>Any UPI App</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <form
                    onSubmit={(e) => void handleConfirmPaid(e)}
                    className="pt-4 border-t border-slate-200 space-y-3"
                  >
                    <div>
                      <span className="block text-xs font-medium text-slate-700 mb-1.5">
                        Paid Using
                      </span>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setPaymentApp('Google Pay')}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors ${
                            paymentApp === 'Google Pay'
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Google Pay
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentApp('Any UPI App')}
                          className={`py-1.5 px-2.5 rounded-md text-xs font-medium transition-colors ${
                            paymentApp === 'Any UPI App'
                              ? 'bg-white text-slate-900 shadow-sm font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Any UPI ID / App
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="payer-upi-id" className="block text-xs font-medium text-slate-700 mb-1.5">
                        Your Paying UPI ID *
                      </label>
                      <input
                        id="payer-upi-id"
                        type="text"
                        required
                        minLength={PAYMENT_LIMITS.UPI_MIN}
                        maxLength={PAYMENT_LIMITS.UPI_MAX}
                        value={payerUpiId}
                        onChange={(e) => setPayerUpiId(e.target.value)}
                        placeholder="e.g., yourname@okicici or mobile@ybl"
                        className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="payment-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
                        UPI UTR / Transaction Reference No. *
                      </label>
                      <div className="relative">
                        <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          id="payment-ref"
                          type="text"
                          required
                          minLength={PAYMENT_LIMITS.UTR_MIN}
                          maxLength={PAYMENT_LIMITS.UTR_MAX}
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
                        <span>{submitting ? 'Submitting...' : 'Submit for Verification'}</span>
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
