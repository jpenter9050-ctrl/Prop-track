import { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  BrokerPlanId,
  BrokerProfileRecord,
  BrokerSubscriptionSummary,
  SubscriptionStatus,
} from '../types/client';

function toMillis(val: unknown, fallback: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function resolveStatus(
  rawStatus: unknown,
  expiresAtMs: number,
  now: number
): SubscriptionStatus {
  if (rawStatus === 'pending_verification') return 'pending_verification';
  return expiresAtMs > now ? 'active' : 'expired';
}

export function useOwnerBrokers(isOwner: boolean, enabled: boolean) {
  const [brokers, setBrokers] = useState<BrokerProfileRecord[]>([]);
  const [subscriptionsByUid, setSubscriptionsByUid] = useState<
    Record<string, BrokerSubscriptionSummary | null>
  >({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBrokers = useCallback(async () => {
    if (!isOwner) {
      setBrokers([]);
      setSubscriptionsByUid({});
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const snap = await getDocs(query(collection(db, 'brokers'), limit(200)));
      const now = Date.now();
      const list: BrokerProfileRecord[] = snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          ownerId: String(data.ownerId || docSnap.id),
          email: String(data.email || ''),
          displayName: String(data.displayName || 'Broker'),
          firstLoginAtMs: toMillis(data.firstLoginAt, now),
          lastLoginAtMs: toMillis(data.lastLoginAt, now),
          loginCount: Number(data.loginCount) || 1,
        };
      });

      list.sort((a, b) => b.lastLoginAtMs - a.lastLoginAtMs);
      setBrokers(list);

      // Load current membership snapshot once per visible broker (bounded to 100 docs, no per-item listeners).
      const subTargets = list.slice(0, 100);
      const subEntries = await Promise.allSettled(
        subTargets.map(async (broker) => {
          const subSnap = await getDoc(doc(db, 'users', broker.ownerId, 'subscription', 'current'));
          if (!subSnap.exists()) {
            return [broker.ownerId, null] as const;
          }
          const sub = subSnap.data();
          const expiresAtMs = Number(sub.expiresAtMs) || now;
          const summary: BrokerSubscriptionSummary = {
            planId: sub.planId as BrokerPlanId,
            planLabel: String(sub.planLabel || ''),
            priceINR: Number(sub.priceINR) || 0,
            status: resolveStatus(sub.status, expiresAtMs, now),
            trialUsed: Boolean(sub.trialUsed),
            expiresAtMs,
          };
          return [broker.ownerId, summary] as const;
        })
      );

      const nextMap: Record<string, BrokerSubscriptionSummary | null> = {};
      for (const entry of subEntries) {
        if (entry.status === 'fulfilled') {
          nextMap[entry.value[0]] = entry.value[1];
        }
      }
      setSubscriptionsByUid(nextMap);
    } catch (err) {
      setError('Could not load broker login records right now.');
      console.error('Firestore owner broker list error:', err);
    } finally {
      setLoading(false);
    }
  }, [isOwner]);

  useEffect(() => {
    if (!isOwner || !enabled) return;
    void loadBrokers();
  }, [enabled, isOwner, loadBrokers]);

  return {
    brokers,
    subscriptionsByUid,
    loading,
    error,
    refreshBrokers: loadBrokers,
  };
}
