import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  BrokerPackageOption,
  BrokerPlanId,
  BrokerSubscription,
} from '../types/client';

const LOCAL_SUB_KEY = 'proptrack_broker_subscription_v1';

export const BROKER_PACKAGES: BrokerPackageOption[] = [
  {
    id: BrokerPlanId.TRIAL_15D,
    name: '15-Day Free Trial',
    targetAudience: 'For new brokers evaluating PropTrack',
    priceINR: 0,
    billingLabel: '15 days free activation',
    durationDays: 15,
    features: [
      'Up to 200 active Seller & Buyer leads',
      'Instant Smart Buyer–Seller matching',
      'One-tap Call, WhatsApp chat & property share',
      'JSON portfolio backup & restore',
    ],
  },
  {
    id: BrokerPlanId.PRO_6M,
    name: '6 Months Broker Plan',
    targetAudience: 'For independent brokers & active dealmakers',
    priceINR: 1200,
    billingLabel: '₹1,200 / 6 months (₹200/mo)',
    durationDays: 180,
    features: [
      'Full Sell, Rent & Buy portfolio workspace',
      'Unlimited Smart Matches & WhatsApp pitch templates',
      'Google Cloud Sync across phone & desktop',
      'Priority JSON backup & vCard phone book import',
    ],
  },
  {
    id: BrokerPlanId.PRO_1Y,
    name: '1 Year Broker Plan',
    targetAudience: 'For established brokers & property teams',
    priceINR: 2200,
    billingLabel: '₹2,200 / 1 year (₹183/mo)',
    durationDays: 365,
    savingsNote: 'Save ₹200 vs 6-month plan',
    features: [
      'Everything in the 6 Months Broker Plan',
      'Full 365-day uninterrupted cloud sync access',
      'Lowest effective monthly rate at ₹183/mo',
      'Full export & restore portability anytime',
    ],
  },
];

function toMillis(val: unknown, fallback: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function loadLocalSubscription(): BrokerSubscription | null {
  try {
    const raw = localStorage.getItem(LOCAL_SUB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BrokerSubscription;
    if (!parsed || !parsed.planId) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveLocalSubscription(sub: BrokerSubscription) {
  try {
    localStorage.setItem(LOCAL_SUB_KEY, JSON.stringify(sub));
  } catch (err) {
    console.error('Failed to save local subscription:', err);
  }
}

export function useSubscription() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [subscription, setSubscription] = useState<BrokerSubscription | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const isCloudSynced = Boolean(user && user.emailVerified);

  useEffect(() => {
    if (!authReady) return;

    if (!isCloudSynced || !user) {
      setSubscription(loadLocalSubscription());
      setLoading(false);
      return;
    }

    setLoading(true);
    const docPath = `users/${user.uid}/subscription/current`;
    const subRef = doc(db, 'users', user.uid, 'subscription', 'current');

    const unsubscribe = onSnapshot(
      subRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          setSubscription(null);
        } else {
          const data = docSnap.data();
          const now = Date.now();
          const expiresAtMs = Number(data.expiresAtMs) || now;
          setSubscription({
            planId: data.planId as BrokerPlanId,
            planLabel: String(data.planLabel || ''),
            priceINR: Number(data.priceINR) || 0,
            durationDays: Number(data.durationDays) || 15,
            status: expiresAtMs > now ? 'active' : 'expired',
            trialUsed: Boolean(data.trialUsed),
            paymentRef: String(data.paymentRef || ''),
            activatedAtMs: toMillis(data.activatedAt, now),
            expiresAtMs,
          });
        }
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.GET, docPath);
      }
    );

    return unsubscribe;
  }, [authReady, isCloudSynced, user]);

  const activatePackage = useCallback(
    async (pkg: BrokerPackageOption, paymentRef = '') => {
      if (pkg.id === BrokerPlanId.TRIAL_15D && subscription?.trialUsed) {
        throw new Error('The 15-day free trial has already been activated on this account.');
      }

      const now = Date.now();
      const baseMs =
        subscription && subscription.expiresAtMs > now && pkg.id !== BrokerPlanId.TRIAL_15D
          ? subscription.expiresAtMs
          : now;
      const expiresAtMs = baseMs + pkg.durationDays * 24 * 60 * 60 * 1000;
      const cleanRef = paymentRef.trim().slice(0, 100);
      const nextTrialUsed =
        Boolean(subscription?.trialUsed) || pkg.id === BrokerPlanId.TRIAL_15D;

      if (isCloudSynced && user) {
        const docPath = `users/${user.uid}/subscription/current`;
        const subRef = doc(db, 'users', user.uid, 'subscription', 'current');
        try {
          const payload: Record<string, unknown> = {
            planId: pkg.id,
            planLabel: pkg.name,
            priceINR: pkg.priceINR,
            durationDays: pkg.durationDays,
            status: 'active',
            trialUsed: nextTrialUsed,
            paymentRef: cleanRef,
            ownerId: user.uid,
            expiresAtMs,
            activatedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (!subscription) {
            payload.createdAt = serverTimestamp();
          }
          await setDoc(subRef, payload, { merge: Boolean(subscription) });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, docPath);
        }
      } else {
        const nextSub: BrokerSubscription = {
          planId: pkg.id,
          planLabel: pkg.name,
          priceINR: pkg.priceINR,
          durationDays: pkg.durationDays,
          status: 'active',
          trialUsed: nextTrialUsed,
          paymentRef: cleanRef,
          activatedAtMs: now,
          expiresAtMs,
        };
        saveLocalSubscription(nextSub);
        setSubscription(nextSub);
      }
    },
    [isCloudSynced, subscription, user]
  );

  const daysRemaining = subscription
    ? Math.max(0, Math.ceil((subscription.expiresAtMs - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;

  return {
    subscription,
    loading,
    daysRemaining,
    activatePackage,
  };
}
