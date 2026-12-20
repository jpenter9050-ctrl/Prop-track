import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  CLIENT_LIMITS,
  ClientRole,
  REMINDER_LIMITS,
  SiteVisitReminder,
  SiteVisitReminderInput,
  SiteVisitReminderStatus,
} from '../types/client';

function toMillis(val: unknown, fallback: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function sanitizeReminderInput(input: SiteVisitReminderInput): SiteVisitReminderInput {
  return {
    clientId: String(input.clientId || '').trim().slice(0, 128),
    clientName: String(input.clientName || '').trim().slice(0, CLIENT_LIMITS.NAME_MAX),
    clientPhone: String(input.clientPhone || '').trim().slice(0, CLIENT_LIMITS.PHONE_MAX),
    clientRole: input.clientRole === ClientRole.BUYER ? ClientRole.BUYER : ClientRole.SELLER,
    propertyLocation: String(input.propertyLocation || '')
      .trim()
      .slice(0, REMINDER_LIMITS.LOCATION_MAX),
    visitAtMs:
      Number.isFinite(input.visitAtMs) && input.visitAtMs > 0
        ? Math.round(input.visitAtMs)
        : Date.now() + 60 * 60 * 1000,
    note: String(input.note || '').trim().slice(0, REMINDER_LIMITS.NOTE_MAX),
  };
}

export function useReminders() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [reminders, setReminders] = useState<SiteVisitReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageLimit, setPageLimit] = useState(50);
  const [hasMore, setHasMore] = useState(false);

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
      setReminders([]);
      setHasMore(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    const collectionPath = `users/${user.uid}/reminders`;
    const remindersQuery = query(
      collection(db, 'users', user.uid, 'reminders'),
      where('ownerId', '==', user.uid),
      limit(pageLimit)
    );

    const unsubscribe = onSnapshot(
      remindersQuery,
      (snapshot) => {
        const docs: SiteVisitReminder[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const now = Date.now();
          const status: SiteVisitReminderStatus =
            data.status === 'completed' || data.status === 'cancelled'
              ? data.status
              : 'pending';
          return {
            id: docSnap.id,
            clientId: String(data.clientId || ''),
            clientName: String(data.clientName || ''),
            clientPhone: String(data.clientPhone || ''),
            clientRole:
              data.clientRole === ClientRole.BUYER
                ? ClientRole.BUYER
                : ClientRole.SELLER,
            propertyLocation: String(data.propertyLocation || ''),
            visitAtMs: Number(data.visitAtMs) || now,
            note: String(data.note || ''),
            status,
            ownerId: String(data.ownerId || user.uid),
            createdAtMs: toMillis(data.createdAt, now),
            updatedAtMs: toMillis(data.updatedAt, now),
          };
        });
        docs.sort((a, b) => a.visitAtMs - b.visitAtMs);
        setReminders(docs);
        setHasMore(snapshot.docs.length >= pageLimit);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      }
    );

    return unsubscribe;
  }, [authReady, isCloudSynced, pageLimit, user]);

  const loadMoreReminders = useCallback(() => {
    setPageLimit((prev) => prev + 50);
  }, []);

  const createReminder = useCallback(
    async (input: SiteVisitReminderInput) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to schedule site visit reminders.');
      }

      const sanitized = sanitizeReminderInput(input);
      if (
        !sanitized.clientId ||
        !sanitized.clientName ||
        sanitized.clientPhone.length < CLIENT_LIMITS.PHONE_MIN ||
        !sanitized.propertyLocation
      ) {
        throw new Error('Client, valid phone number, and site visit location are required.');
      }

      const path = `users/${user.uid}/reminders`;
      try {
        await addDoc(collection(db, 'users', user.uid, 'reminders'), {
          ...sanitized,
          status: 'pending',
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, path);
      }
    },
    [isCloudSynced, user]
  );

  const rescheduleReminder = useCallback(
    async (
      id: string,
      updates: { visitAtMs: number; propertyLocation: string; note: string }
    ) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to reschedule site visit reminders.');
      }

      const cleanLocation = updates.propertyLocation
        .trim()
        .slice(0, REMINDER_LIMITS.LOCATION_MAX);
      const cleanNote = updates.note.trim().slice(0, REMINDER_LIMITS.NOTE_MAX);
      const visitAtMs = Math.round(updates.visitAtMs);

      if (!cleanLocation || !Number.isFinite(visitAtMs) || visitAtMs <= 0) {
        throw new Error('Valid site visit time and location are required.');
      }

      const path = `users/${user.uid}/reminders/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'reminders', id), {
          visitAtMs,
          propertyLocation: cleanLocation,
          note: cleanNote,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [isCloudSynced, user]
  );

  const updateReminderStatus = useCallback(
    async (id: string, status: 'completed' | 'cancelled') => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to update site visit reminders.');
      }

      const path = `users/${user.uid}/reminders/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'reminders', id), {
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [isCloudSynced, user]
  );

  const removeReminder = useCallback(
    async (id: string) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to delete site visit reminders.');
      }

      const path = `users/${user.uid}/reminders/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'reminders', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [isCloudSynced, user]
  );

  const restoreReminders = useCallback(
    async (
      records: Array<Partial<SiteVisitReminderInput> & { status?: SiteVisitReminderStatus }>
    ): Promise<number> => {
      if (!isCloudSynced || !user || records.length === 0) return 0;

      const existingKeys = new Set(
        reminders.map((r) => `${r.clientName.toLowerCase().trim()}|${r.visitAtMs}`)
      );

      const path = `users/${user.uid}/reminders`;
      try {
        const colRef = collection(db, 'users', user.uid, 'reminders');
        const batch = writeBatch(db);
        let count = 0;

        for (const raw of records) {
          if (raw.status === 'completed' || raw.status === 'cancelled') {
            continue;
          }
          const sanitized = sanitizeReminderInput({
            clientId: raw.clientId || 'restored',
            clientName: raw.clientName || '',
            clientPhone: raw.clientPhone || '',
            clientRole:
              raw.clientRole === ClientRole.BUYER ? ClientRole.BUYER : ClientRole.SELLER,
            propertyLocation: raw.propertyLocation || '',
            visitAtMs: Number(raw.visitAtMs) || 0,
            note: raw.note || '',
          });
          if (
            !sanitized.clientName ||
            sanitized.clientPhone.length < CLIENT_LIMITS.PHONE_MIN ||
            !sanitized.propertyLocation ||
            !Number.isFinite(raw.visitAtMs) ||
            Number(raw.visitAtMs) <= 0
          ) {
            continue;
          }
          const key = `${sanitized.clientName.toLowerCase().trim()}|${sanitized.visitAtMs}`;
          if (existingKeys.has(key)) continue;

          batch.set(doc(colRef), {
            ...sanitized,
            status: 'pending',
            ownerId: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingKeys.add(key);
          count++;
        }

        if (count > 0) {
          await batch.commit();
        }
        return count;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
        return 0;
      }
    },
    [isCloudSynced, reminders, user]
  );

  const pendingReminders = useMemo(
    () => reminders.filter((r) => r.status === 'pending'),
    [reminders]
  );

  return {
    reminders,
    pendingReminders,
    loading,
    hasMore,
    loadMoreReminders,
    createReminder,
    rescheduleReminder,
    updateReminderStatus,
    removeReminder,
    restoreReminders,
  };
}
