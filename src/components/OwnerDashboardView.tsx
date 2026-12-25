import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import {
  BrokerPlanId,
  BrokerProfileRecord,
  BrokerSubscriptionSummary,
  UpiPaymentReceipt,
} from '../types/client';

interface OwnerDashboardViewProps {
  brokers: BrokerProfileRecord[];
  subscriptionsByUid: Record<string, BrokerSubscriptionSummary | null>;
  paymentReceipts: UpiPaymentReceipt[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onVerifyPaymentReceipt: (paymentId: string) => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDateOnly(ms: number): string {
  return new Date(ms).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function getPlanLabel(sub: BrokerSubscriptionSummary | null | undefined): {
  label: string;
  tone: string;
  detail: string;
} {
  if (!sub) {
    return {
      label: 'No Plan Yet',
      tone: 'text-slate-500',
      detail: 'Free login only',
    };
  }
  if (sub.status === 'pending_verification') {
    return {
      label: sub.planLabel || 'Paid Plan',
      tone: 'text-amber-700',
      detail: 'Pending verification',
    };
  }
  if (sub.status === 'expired') {
    return {
      label: sub.planLabel || 'Expired Plan',
      tone: 'text-rose-700',
      detail: `Expired ${formatDateOnly(sub.expiresAtMs)}`,
    };
  }
  const isTrial = sub.planId === BrokerPlanId.TRIAL_15D || sub.priceINR === 0;
  return {
    label: sub.planLabel || (isTrial ? '60-Day Free Trial' : 'Paid Plan'),
    tone: isTrial ? 'text-indigo-700' : 'text-emerald-700',
    detail: `Valid till ${formatDateOnly(sub.expiresAtMs)}`,
  };
}

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  brokers,
  subscriptionsByUid,
  paymentReceipts,
  loading,
  error,
  onRefresh,
  onVerifyPaymentReceipt,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const paidStatsByUid = useMemo(() => {
    const map: Record<string, { verifiedINR: number; pendingINR: number; count: number }> = {};
    for (const rec of paymentReceipts) {
      if (!map[rec.ownerId]) {
        map[rec.ownerId] = { verifiedINR: 0, pendingINR: 0, count: 0 };
      }
      map[rec.ownerId].count += 1;
      if (rec.status === 'verified') {
        map[rec.ownerId].verifiedINR += rec.amountINR;
      } else {
        map[rec.ownerId].pendingINR += rec.amountINR;
      }
    }
    return map;
  }, [paymentReceipts]);

  const kpis = useMemo(() => {
    const totalVerifiedINR = paymentReceipts
      .filter((r) => r.status === 'verified')
      .reduce((sum, r) => sum + r.amountINR, 0);
    const pendingCount = paymentReceipts.filter((r) => r.status === 'submitted').length;
    const activePaidBrokers = Object.values(subscriptionsByUid).filter(
      (s) => s && s.status === 'active' && s.priceINR > 0
    ).length;
    return {
      totalBrokers: brokers.length,
      activePaidBrokers,
      pendingCount,
      totalVerifiedINR,
    };
  }, [brokers.length, paymentReceipts, subscriptionsByUid]);

  const filteredBrokers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return brokers;
    return brokers.filter(
      (b) =>
        b.displayName.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.ownerId.toLowerCase().includes(q)
    );
  }, [brokers, search]);

  const handleVerify = async (paymentId: string) => {
    setVerifyingId(paymentId);
    try {
      await onVerifyPaymentReceipt(paymentId);
      onToast('Payment verified and broker membership activated.');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to verify payment.', true);
    } finally {
      setVerifyingId(null);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Banner */}
      <section className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-indigo-700 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Owner Admin View</span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900">
            Brokers Logins &amp; Membership Payments
          </h2>
          <p className="text-xs sm:text-sm text-slate-600">
            Track verified Google logins, active trials or paid plans, and verify incoming UPI membership payments.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void onRefresh()}
          className="w-full sm:w-auto px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{loading ? 'Refreshing...' : 'Refresh List'}</span>
        </button>
      </section>

      {/* Owner KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">Total Brokers</p>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {kpis.totalBrokers}
            </p>
          </div>
          <Users className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 shrink-0" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-emerald-700 truncate">Active Paid Plans</p>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {kpis.activePaidBrokers}
            </p>
          </div>
          <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-amber-700 truncate">Pending Approvals</p>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {kpis.pendingCount}
            </p>
          </div>
          <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-600 shrink-0" />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-indigo-700 truncate">Verified Paid Total</p>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              ₹{kpis.totalVerifiedINR.toLocaleString('en-IN')}
            </p>
          </div>
          <IndianRupee className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 shrink-0" />
        </div>
      </section>

      {/* Registered Brokers Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-indigo-600 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Broker Logins &amp; Active Memberships
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              ({filteredBrokers.length})
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {error && (
          <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        {loading && brokers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500">
            Loading broker login records...
          </div>
        ) : filteredBrokers.length === 0 ? (
          <div className="p-6 sm:p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-900">
              {brokers.length === 0 ? 'No broker logins recorded yet' : 'No matching brokers'}
            </p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              {brokers.length === 0
                ? 'Whenever a broker signs in with Google, their name, email, login time, and plan appear here automatically.'
                : 'Try clearing your search filter to see all registered brokers.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Broker</th>
                  <th className="py-2.5 px-4 font-semibold">First Login</th>
                  <th className="py-2.5 px-4 font-semibold">Last Login</th>
                  <th className="py-2.5 px-4 font-semibold">Membership</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Paid Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBrokers.map((broker) => {
                  const sub = subscriptionsByUid[broker.ownerId];
                  const planInfo = getPlanLabel(sub);
                  const paid = paidStatsByUid[broker.ownerId] || {
                    verifiedINR: 0,
                    pendingINR: 0,
                    count: 0,
                  };
                  return (
                    <tr key={broker.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{broker.displayName}</p>
                        <p className="text-slate-500 break-all">{broker.email}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {formatDateOnly(broker.firstLoginAtMs)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="text-slate-700">{formatDateTime(broker.lastLoginAtMs)}</p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-400">
                          {broker.loginCount} {broker.loginCount === 1 ? 'session' : 'sessions'}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className={`font-semibold ${planInfo.tone}`}>{planInfo.label}</p>
                        <p className="text-[11px] text-slate-500">{planInfo.detail}</p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <p className="font-mono tabular-nums font-semibold text-slate-900">
                          ₹{paid.verifiedINR.toLocaleString('en-IN')}
                        </p>
                        {paid.pendingINR > 0 && (
                          <p className="text-[11px] font-mono tabular-nums text-amber-700">
                            +₹{paid.pendingINR.toLocaleString('en-IN')} pending
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* UPI Membership Payments Table */}
      <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-indigo-600 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900">
              Membership UPI Payments
            </h3>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            {paymentReceipts.length} {paymentReceipts.length === 1 ? 'payment' : 'payments'}
          </span>
        </div>

        {paymentReceipts.length === 0 ? (
          <div className="p-6 sm:p-8 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-900">
              No UPI payment submissions yet
            </p>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              When a broker pays for the 6 Months (₹1,200) or 1 Year (₹2,200) plan and enters their UTR reference, it appears here for verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-4 font-semibold">Broker</th>
                  <th className="py-2.5 px-4 font-semibold">Plan</th>
                  <th className="py-2.5 px-4 font-semibold">From UPI ID</th>
                  <th className="py-2.5 px-4 font-semibold">App / UTR</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paymentReceipts.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{rec.clientName || 'Broker'}</p>
                      <p className="text-slate-500 break-all">{rec.clientEmail}</p>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                      {rec.planLabel}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {rec.payerUpiId}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-slate-700">{rec.paymentApp}</p>
                      <p className="font-mono text-slate-500">{rec.utrRef}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      ₹{rec.amountINR.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`font-semibold ${
                          rec.status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {rec.status === 'verified' ? 'Verified' : 'Submitted'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {rec.status === 'submitted' ? (
                        <button
                          type="button"
                          disabled={verifyingId === rec.id}
                          onClick={() => void handleVerify(rec.id)}
                          className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold transition-colors disabled:opacity-50"
                        >
                          {verifyingId === rec.id ? 'Activating...' : 'Verify & Activate'}
                        </button>
                      ) : (
                        <span className="text-slate-400">Done</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
