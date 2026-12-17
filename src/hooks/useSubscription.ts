import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isOwnerAccount,
  OperationType,
} from '../lib/firebase';
import {
  BrokerPackageOption,
  BrokerPlanId,
  BrokerSubscription,
  OwnerPaymentConfig,
  PAYMENT_LIMITS,
  UpiPaymentChannel,
  UpiPaymentReceipt,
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

export interface ActivatePackageOptions {
  utrRef?: string;
  payerUpiId?: string;
  paymentApp?: UpiPaymentChannel;
}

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
  const [ownerPaymentConfig, setOwnerPaymentConfig] = useState<OwnerPaymentConfig | null>(null);
  const [paymentReceipts, setPaymentReceipts] = useState<UpiPaymentReceipt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const isCloudSynced = Boolean(user && user.emailVerified);
  const isOwner = isOwnerAccount(user);

  // Sync broker subscription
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
            payerUpiId: String(data.payerUpiId || ''),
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

  // Sync owner's receiving UPI configuration
  useEffect(() => {
    if (!authReady) return;

    if (!isCloudSynced || !user) {
      setOwnerPaymentConfig(null);
      return;
    }

    const docPath = 'appConfig/payment';
    const configRef = doc(db, 'appConfig', 'payment');

    const unsubscribe = onSnapshot(
      configRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          setOwnerPaymentConfig(null);
        } else {
          const data = docSnap.data();
          setOwnerPaymentConfig({
            upiId: String(data.upiId || ''),
            payeeName: String(data.payeeName || 'PropTrack CRM'),
            updatedBy: String(data.updatedBy || ''),
            updatedAtMs: toMillis(data.updatedAt, Date.now()),
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, docPath);
      }
    );

    return unsubscribe;
  }, [authReady, isCloudSynced, user]);

  // Sync client UPI payment receipts (all receipts for owner, own receipts for clients)
  useEffect(() => {
    if (!authReady) return;

    if (!isCloudSynced || !user) {
      setPaymentReceipts([]);
      return;
    }

    const colPath = 'payments';
    const paymentsQuery = isOwner
      ? query(collection(db, 'payments'), limit(100))
      : query(
          collection(db, 'payments'),
          where('ownerId', '==', user.uid),
          limit(50)
        );

    const unsubscribe = onSnapshot(
      paymentsQuery,
      (snapshot) => {
        const list: UpiPaymentReceipt[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const now = Date.now();
          return {
            id: docSnap.id,
            ownerId: String(data.ownerId || ''),
            clientEmail: String(data.clientEmail || ''),
            clientName: String(data.clientName || ''),
            planId:
              data.planId === BrokerPlanId.PRO_1Y
                ? BrokerPlanId.PRO_1Y
                : BrokerPlanId.PRO_6M,
            planLabel: String(data.planLabel || ''),
            amountINR: Number(data.amountINR) || 0,
            payerUpiId: String(data.payerUpiId || ''),
            ownerUpiId: String(data.ownerUpiId || ''),
            paymentApp:
              data.paymentApp === 'Google Pay' ? 'Google Pay' : 'Any UPI App',
            utrRef: String(data.utrRef || ''),
            status: data.status === 'verified' ? 'verified' : 'submitted',
            createdAtMs: toMillis(data.createdAt, now),
            verifiedAtMs: data.verifiedAt
              ? toMillis(data.verifiedAt, now)
              : undefined,
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPaymentReceipts(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
    );

    return unsubscribe;
  }, [authReady, isCloudSynced, isOwner, user]);

  const saveOwnerPaymentConfig = useCallback(
    async (upiId: string, payeeName: string) => {
      if (!isCloudSynced || !user || !isOwner) {
        throw new Error('Only the signed-in owner account can update receiving UPI settings.');
      }
      const cleanUpi = upiId.trim().slice(0, PAYMENT_LIMITS.UPI_MAX);
      const cleanName = (payeeName.trim() || 'PropTrack CRM').slice(
        0,
        PAYMENT_LIMITS.PAYEE_NAME_MAX
      );

      if (
        cleanUpi.length < PAYMENT_LIMITS.UPI_MIN ||
        !PAYMENT_LIMITS.UPI_VPA_PATTERN.test(cleanUpi)
      ) {
        throw new Error('Enter a valid owner UPI ID (e.g., name@okaxis or mobile@ybl).');
      }

      const docPath = 'appConfig/payment';
      try {
        await setDoc(doc(db, 'appConfig', 'payment'), {
          upiId: cleanUpi,
          payeeName: cleanName,
          updatedBy: user.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, docPath);
      }
    },
    [isCloudSynced, isOwner, user]
  );

  const verifyPaymentReceipt = useCallback(
    async (paymentId: string) => {
      if (!isCloudSynced || !user || !isOwner) {
        throw new Error('Only the owner account can verify client payments.');
      }
      const docPath = `payments/${paymentId}`;
      try {
        await updateDoc(doc(db, 'payments', paymentId), {
          status: 'verified',
          verifiedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
    },
    [isCloudSynced, isOwner, user]
  );

  const activatePackage = useCallback(
    async (pkg: BrokerPackageOption, options?: ActivatePackageOptions) => {
      if (pkg.id === BrokerPlanId.TRIAL_15D && subscription?.trialUsed) {
        throw new Error('The 15-day free trial has already been activated on this account.');
      }

      const isPaid = pkg.id !== BrokerPlanId.TRIAL_15D;
      const cleanUtr = (options?.utrRef || '').trim().slice(0, PAYMENT_LIMITS.UTR_MAX);
      const cleanPayerUpi = (options?.payerUpiId || '')
        .trim()
        .slice(0, PAYMENT_LIMITS.UPI_MAX);
      const paymentApp: UpiPaymentChannel =
        options?.paymentApp === 'Google Pay' ? 'Google Pay' : 'Any UPI App';

      if (isPaid) {
        if (!isCloudSynced || !user) {
          throw new Error('Sign in with Google first to submit UPI payment and activate your plan.');
        }
        if (!ownerPaymentConfig?.upiId) {
          throw new Error('Owner receiving UPI ID is not configured yet.');
        }
        if (
          cleanPayerUpi.length < PAYMENT_LIMITS.UPI_MIN ||
          !PAYMENT_LIMITS.UPI_VPA_PATTERN.test(cleanPayerUpi)
        ) {
          throw new Error('Enter your valid Google Pay / UPI ID (e.g., yourname@okaxis).');
        }
        if (cleanUtr.length < PAYMENT_LIMITS.UTR_MIN) {
          throw new Error('Enter your UPI UTR / transaction reference number (min 6 characters).');
        }
      }

      const now = Date.now();
      const baseMs =
        subscription && subscription.expiresAtMs > now && isPaid
          ? subscription.expiresAtMs
          : now;
      const expiresAtMs = baseMs + pkg.durationDays * 24 * 60 * 60 * 1000;
      const nextTrialUsed =
        Boolean(subscription?.trialUsed) || pkg.id === BrokerPlanId.TRIAL_15D;
      const cleanPaymentRef = isPaid ? `UPI:${cleanUtr}`.slice(0, PAYMENT_LIMITS.UTR_MAX) : '';

      if (isCloudSynced && user) {
        if (isPaid && ownerPaymentConfig?.upiId) {
          try {
            await addDoc(collection(db, 'payments'), {
              ownerId: user.uid,
              clientEmail: (user.email || '').slice(0, 160),
              clientName: (user.displayName || user.email || 'Client').slice(0, 120),
              planId: pkg.id,
              planLabel: pkg.name,
              amountINR: pkg.priceINR,
              payerUpiId: cleanPayerUpi,
              ownerUpiId: ownerPaymentConfig.upiId,
              paymentApp,
              utrRef: cleanUtr,
              status: 'submitted',
              createdAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, 'payments');
          }
        }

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
            paymentRef: cleanPaymentRef,
            payerUpiId: cleanPayerUpi,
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
          paymentRef: cleanPaymentRef,
          payerUpiId: cleanPayerUpi,
          activatedAtMs: now,
          expiresAtMs,
        };
        saveLocalSubscription(nextSub);
        setSubscription(nextSub);
      }
    },
    [isCloudSynced, ownerPaymentConfig, subscription, user]
  );

  const daysRemaining = subscription
    ? Math.max(0, Math.ceil((subscription.expiresAtMs - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;

  return {
    subscription,
    ownerPaymentConfig,
    paymentReceipts,
    isOwner,
    loading,
    daysRemaining,
    activatePackage,
    saveOwnerPaymentConfig,
    verifyPaymentReceipt,
  };
}
