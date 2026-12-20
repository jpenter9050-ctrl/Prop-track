import { useCallback, useEffect, useState } from 'react';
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
import { SAMPLE_CLIENTS, sanitizeClientPayload } from '../lib/crmUtils';
import {
  CLIENT_LIMITS,
  ClientFormValues,
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  PropertyType,
} from '../types/client';

const LOCAL_STORAGE_KEY = 'proptrack_clients_v1';

function toMillis(val: unknown, fallback: number): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function loadLocalClients(): ClientRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.name === 'string' && typeof item.phone === 'string')
      .map((item) => ({
        ...sanitizeClientPayload(item),
        id: String(item.id || `local_${Date.now()}`),
        createdAtMs: Number(item.createdAtMs) || Date.now(),
        updatedAtMs: Number(item.updatedAtMs) || Date.now(),
      }));
  } catch {
    return [];
  }
}

export function useClients() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [localDraftCount, setLocalDraftCount] = useState(0);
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
      const local = loadLocalClients();
      setClients([]);
      setHasMore(false);
      setLocalDraftCount(local.length);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLocalDraftCount(loadLocalClients().length);

    const collectionPath = `users/${user.uid}/clients`;
    const clientsQuery = query(
      collection(db, 'users', user.uid, 'clients'),
      where('ownerId', '==', user.uid),
      limit(pageLimit)
    );

    const unsubscribe = onSnapshot(
      clientsQuery,
      (snapshot) => {
        const docs: ClientRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const now = Date.now();
          return {
            id: docSnap.id,
            role: data.role === ClientRole.BUYER ? ClientRole.BUYER : ClientRole.SELLER,
            dealType:
              data.dealType === DealType.RENT
                ? DealType.RENT
                : data.dealType === DealType.BUY
                ? DealType.BUY
                : DealType.SELL,
            name: String(data.name ?? ''),
            phone: String(data.phone ?? ''),
            propertyType: Object.values(PropertyType).includes(data.propertyType)
              ? data.propertyType
              : PropertyType.APARTMENT,
            config: String(data.config ?? ''),
            location: String(data.location ?? ''),
            price: Number(data.price) || 0,
            status: Object.values(LeadStatus).includes(data.status)
              ? data.status
              : LeadStatus.ACTIVE,
            notes: String(data.notes ?? ''),
            commissionAmount: Number(data.commissionAmount) || 0,
            photoUrl: String(data.photoUrl ?? ''),
            mapUrl: String(data.mapUrl ?? ''),
            ownerId: String(data.ownerId ?? user.uid),
            createdAtMs: toMillis(data.createdAt, now),
            updatedAtMs: toMillis(data.updatedAt, now),
          };
        });
        docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setClients(docs);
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

  const loadMoreClients = useCallback(() => {
    setPageLimit((prev) => prev + 50);
  }, []);

  const createClient = useCallback(
    async (values: ClientFormValues) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google before adding a client.');
      }

      const sanitized = sanitizeClientPayload(values);
      if (sanitized.name.length < CLIENT_LIMITS.NAME_MIN) {
        throw new Error('Client name is required.');
      }
      if (sanitized.phone.length < CLIENT_LIMITS.PHONE_MIN) {
        throw new Error('Phone number must be at least 3 characters.');
      }
      if (sanitized.location.length < CLIENT_LIMITS.LOCATION_MIN) {
        throw new Error('Property location is required.');
      }

      const path = `users/${user.uid}/clients`;
      try {
        await addDoc(collection(db, 'users', user.uid, 'clients'), {
          ...sanitized,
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

  const updateClient = useCallback(
    async (id: string, values: ClientFormValues) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to update client details.');
      }

      const sanitized = sanitizeClientPayload(values);
      if (sanitized.name.length < CLIENT_LIMITS.NAME_MIN) {
        throw new Error('Client name is required.');
      }
      if (sanitized.phone.length < CLIENT_LIMITS.PHONE_MIN) {
        throw new Error('Phone number must be at least 3 characters.');
      }
      if (sanitized.location.length < CLIENT_LIMITS.LOCATION_MIN) {
        throw new Error('Property location is required.');
      }

      const path = `users/${user.uid}/clients/${id}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'clients', id), {
          ...sanitized,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [isCloudSynced, user]
  );

  const removeClient = useCallback(
    async (id: string) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to delete a client.');
      }

      const path = `users/${user.uid}/clients/${id}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'clients', id));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    },
    [isCloudSynced, user]
  );

  const seedSampleClients = useCallback(async () => {
    if (!isCloudSynced || !user) {
      throw new Error('Please sign in with Google to load sample clients.');
    }

    const path = `users/${user.uid}/clients`;
    try {
      const batch = writeBatch(db);
      const colRef = collection(db, 'users', user.uid, 'clients');
      for (const sample of SAMPLE_CLIENTS) {
        const docRef = doc(colRef);
        batch.set(docRef, {
          ...sanitizeClientPayload(sample),
          ownerId: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }, [isCloudSynced, user]);

  const restoreClients = useCallback(
    async (records: ClientFormValues[], mode: 'merge' | 'replace'): Promise<number> => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to restore client backups.');
      }

      const sanitizedRecords = records
        .map((r) => sanitizeClientPayload(r))
        .filter(
          (r) =>
            r.name.length >= CLIENT_LIMITS.NAME_MIN &&
            r.phone.length >= CLIENT_LIMITS.PHONE_MIN &&
            r.location.length >= CLIENT_LIMITS.LOCATION_MIN
        );

      const path = `users/${user.uid}/clients`;
      try {
        const colRef = collection(db, 'users', user.uid, 'clients');
        const batch = writeBatch(db);
        let count = 0;

        if (mode === 'replace') {
          for (const existing of clients) {
            batch.delete(doc(colRef, existing.id));
          }
          for (const rec of sanitizedRecords) {
            batch.set(doc(colRef), {
              ...rec,
              ownerId: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            count++;
          }
        } else {
          const existingKeys = new Set(
            clients.map(
              (c) => `${c.name.toLowerCase().trim()}|${c.phone.replace(/\D/g, '')}`
            )
          );
          for (const rec of sanitizedRecords) {
            const key = `${rec.name.toLowerCase().trim()}|${rec.phone.replace(/\D/g, '')}`;
            if (!existingKeys.has(key)) {
              batch.set(doc(colRef), {
                ...rec,
                ownerId: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              existingKeys.add(key);
              count++;
            }
          }
        }

        await batch.commit();
        return count;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    [clients, isCloudSynced, user]
  );

  const syncLocalToCloud = useCallback(async () => {
    if (!isCloudSynced || !user) return 0;
    const local = loadLocalClients();
    if (local.length === 0) return 0;
    const added = await restoreClients(local, 'merge');
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    setLocalDraftCount(0);
    return added;
  }, [isCloudSynced, restoreClients, user]);

  return {
    user,
    authReady,
    isCloudSynced,
    clients,
    loading,
    hasMore,
    loadMoreClients,
    localDraftCount,
    createClient,
    updateClient,
    removeClient,
    seedSampleClients,
    restoreClients,
    syncLocalToCloud,
  };
}
