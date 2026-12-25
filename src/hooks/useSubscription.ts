import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isOwnerAccount,
  OperationType,
} from '../lib/firebase';
import {
  BROKER_PROFILE_LIMITS,
  BrokerPackageOption,
  BrokerPlanId,
  BrokerSubscription,
  OwnerPaymentConfig,
  PAYMENT_LIMITS,
  SubscriptionStatus,
  UpiPaymentChannel,
  UpiPaymentReceipt,
} from '../types/client';

export const BROKER_PACKAGES: BrokerPackageOption[] = [
  {
    id: BrokerPlanId.TRIAL_15D,
    name: '60-Day Free Trial',
    targetAudience: 'For new brokers evaluating PropTrack',
    priceINR: 0,
    billingLabel: '60 days free activation',
    durationDays: 60,
    features: [
      'Up to 200+ active Seller & Buyer leads',
      'Smart BHK, location & budget matching',
      'One-tap Call, WhatsApp, Calendar & CSV export',
      'JSON portfolio & reminder backup',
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
      'Follow-up timeline & commission tracker',
      'Owner-verified UPI activation & cloud sync',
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
      'Full CSV, JSON & reminder portability anytime',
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

function resolveSubscriptionStatus(
  rawStatus: unknown,
  expiresAtMs: number,
  now: number
): SubscriptionStatus {
  if (rawStatus === 'pending_verification') return 'pending_verification';
  return expiresAtMs > now ? 'active' : 'expired';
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
      setSubscription(null);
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
            durationDays: Number(data.durationDays) || 60,
            status: resolveSubscriptionStatus(data.status, expiresAtMs, now),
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

  // Record verified broker sign-in once per browser session for the owner's dashboard
  useEffect(() => {
    if (!authReady || !isCloudSynced || !user || !user.email) return;

    const email = user.email;
    if (
      email.length < BROKER_PROFILE_LIMITS.EMAIL_MIN ||
      email.length > BROKER_PROFILE_LIMITS.EMAIL_MAX
    ) {
      return;
    }

    const sessionKey = `proptrack_login_recorded_${user.uid}`;
    try {
      if (sessionStorage.getItem(sessionKey) === '1') {
        return;
      }
    } catch {
      // Ignore storage access errors in restricted modes.
    }

    let cancelled = false;
    const brokerRef = doc(db, 'brokers', user.uid);
    const displayName = (user.displayName?.trim() || email.split('@')[0] || 'Broker').slice(
      0,
      BROKER_PROFILE_LIMITS.DISPLAY_NAME_MAX
    );

    const recordLogin = async () => {
      try {
        const snap = await getDoc(brokerRef);
        if (cancelled) return;
        if (!snap.exists()) {
          await setDoc(brokerRef, {
            ownerId: user.uid,
            email,
            displayName,
            firstLoginAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
            loginCount: 1,
          });
        } else {
          const currentCount = Number(snap.data().loginCount) || 1;
          const nextCount = Math.min(
            Math.max(1, currentCount + 1),
            BROKER_PROFILE_LIMITS.LOGIN_COUNT_MAX
          );
          if (nextCount > currentCount) {
            await updateDoc(brokerRef, {
              email,
              displayName,
              lastLoginAt: serverTimestamp(),
              loginCount: nextCount,
            });
          }
        }
        try {
          sessionStorage.setItem(sessionKey, '1');
        } catch {
          // Ignore storage errors.
        }
      } catch (error) {
        // Log non-fatal profile tracking errors without blocking broker CRM usage.
        console.warn('Could not record broker login profile:', error);
      }
    };

    void recordLogin();
    return () => {
      cancelled = true;
    };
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

  // Atomically verify a submitted UPI receipt AND activate the payer's paid plan (owner-only)
  const verifyPaymentReceipt = useCallback(
    async (paymentId: string) => {
      if (!isCloudSynced || !user || !isOwner) {
        throw new Error('Only the owner account can verify client payments.');
      }
      const receipt = paymentReceipts.find((r) => r.id === paymentId);
      if (!receipt) {
        throw new Error('Payment receipt not found.');
      }
      const pkg =
        BROKER_PACKAGES.find((p) => p.id === receipt.planId) || BROKER_PACKAGES[1];

      const docPath = `payments/${paymentId}`;
      try {
        const subRef = doc(db, 'users', receipt.ownerId, 'subscription', 'current');
        const subSnap = await getDoc(subRef);
        const now = Date.now();
        const existingData = subSnap.exists() ? subSnap.data() : null;
        const existingExpires = existingData ? Number(existingData.expiresAtMs) || now : now;
        const existingTrialUsed = Boolean(existingData?.trialUsed);
        const baseMs = existingExpires > now ? existingExpires : now;
        const nextExpiresAtMs = baseMs + pkg.durationDays * 24 * 60 * 60 * 1000;

        const batch = writeBatch(db);
        batch.update(doc(db, 'payments', paymentId), {
          status: 'verified',
          verifiedAt: serverTimestamp(),
        });

        const subPayload: Record<string, unknown> = {
          planId: pkg.id,
          planLabel: pkg.name,
          priceINR: pkg.priceINR,
          durationDays: pkg.durationDays,
          status: 'active',
          trialUsed: existingTrialUsed,
          paymentRef: `UPI:${receipt.utrRef}`.slice(0, PAYMENT_LIMITS.UTR_MAX),
          payerUpiId: receipt.payerUpiId,
          ownerId: receipt.ownerId,
          expiresAtMs: nextExpiresAtMs,
          activatedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!existingData) {
          subPayload.createdAt = serverTimestamp();
        }
        batch.set(subRef, subPayload, { merge: Boolean(existingData) });

        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, docPath);
      }
    },
    [isCloudSynced, isOwner, paymentReceipts, user]
  );

  const activatePackage = useCallback(
    async (pkg: BrokerPackageOption, options?: ActivatePackageOptions) => {
      if (!isCloudSynced || !user) {
        throw new Error('Sign in with Google first to activate or manage your broker plan.');
      }

      if (pkg.id === BrokerPlanId.TRIAL_15D) {
        if (subscription?.trialUsed) {
          throw new Error('The 60-day free trial has already been activated on this account.');
        }

        const now = Date.now();
        const expiresAtMs = now + pkg.durationDays * 24 * 60 * 60 * 1000;
        const docPath = `users/${user.uid}/subscription/current`;
        const subRef = doc(db, 'users', user.uid, 'subscription', 'current');
        try {
          await setDoc(subRef, {
            planId: pkg.id,
            planLabel: pkg.name,
            priceINR: 0,
            durationDays: 60,
            status: 'active',
            trialUsed: true,
            paymentRef: '',
            payerUpiId: '',
            ownerId: user.uid,
            expiresAtMs,
            activatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.WRITE, docPath);
        }
        return;
      }

      // Paid plans require owner verification — never self-activate client-side!
      const cleanUtr = (options?.utrRef || '').trim().slice(0, PAYMENT_LIMITS.UTR_MAX);
      const cleanPayerUpi = (options?.payerUpiId || '')
        .trim()
        .slice(0, PAYMENT_LIMITS.UPI_MAX);
      const paymentApp: UpiPaymentChannel =
        options?.paymentApp === 'Google Pay' ? 'Google Pay' : 'Any UPI App';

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

      const cleanPaymentRef = `UPI:${cleanUtr}`.slice(0, PAYMENT_LIMITS.UTR_MAX);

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

      const docPath = `users/${user.uid}/subscription/current`;
      const subRef = doc(db, 'users', user.uid, 'subscription', 'current');
      try {
        if (subscription) {
          // Preserve existing expiresAtMs and activatedAt until owner verifies payment
          await setDoc(
            subRef,
            {
              planId: pkg.id,
              planLabel: pkg.name,
              priceINR: pkg.priceINR,
              durationDays: pkg.durationDays,
              status: 'pending_verification',
              paymentRef: cleanPaymentRef,
              payerUpiId: cleanPayerUpi,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          // No prior trial/sub: set expiresAtMs to now (no free active days before approval)
          await setDoc(subRef, {
            planId: pkg.id,
            planLabel: pkg.name,
            priceINR: pkg.priceINR,
            durationDays: pkg.durationDays,
            status: 'pending_verification',
            trialUsed: false,
            paymentRef: cleanPaymentRef,
            payerUpiId: cleanPayerUpi,
            ownerId: user.uid,
            expiresAtMs: Date.now() - 1000,
            activatedAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, docPath);
      }
    },
    [isCloudSynced, ownerPaymentConfig, subscription, user]
  );

  const daysRemaining =
    subscription && subscription.status === 'active'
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
