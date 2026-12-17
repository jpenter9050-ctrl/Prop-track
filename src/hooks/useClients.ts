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

function saveLocalClients(clients: ClientRecord[]) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(clients));
  } catch (err) {
    console.error('Failed to save local clients:', err);
  }
}

export function useClients() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [localDraftCount, setLocalDraftCount] = useState(0);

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
      local.sort((a, b) => b.createdAtMs - a.createdAtMs);
      setClients(local);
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
      limit(200)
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
            ownerId: String(data.ownerId ?? user.uid),
            createdAtMs: toMillis(data.createdAt, now),
            updatedAtMs: toMillis(data.updatedAt, now),
          };
        });
        docs.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setClients(docs);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, collectionPath);
      }
    );

    return unsubscribe;
  }, [authReady, isCloudSynced, user]);

  const createClient = useCallback(
    async (values: ClientFormValues) => {
      const sanitized = sanitizeClientPayload(values);
      if (!sanitized.name || !sanitized.phone || !sanitized.location) {
        throw new Error('Name, phone number, and location are required.');
      }

      if (isCloudSynced && user) {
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
      } else {
        const now = Date.now();
        const next: ClientRecord = {
          ...sanitized,
          id: `local_${now}_${Math.random().toString(36).slice(2, 7)}`,
          createdAtMs: now,
          updatedAtMs: now,
        };
        setClients((prev) => {
          const updated = [next, ...prev];
          saveLocalClients(updated);
          setLocalDraftCount(updated.length);
          return updated;
        });
      }
    },
    [isCloudSynced, user]
  );

  const updateClient = useCallback(
    async (id: string, values: ClientFormValues) => {
      const sanitized = sanitizeClientPayload(values);
      if (!sanitized.name || !sanitized.phone || !sanitized.location) {
        throw new Error('Name, phone number, and location are required.');
      }

      if (isCloudSynced && user) {
        const path = `users/${user.uid}/clients/${id}`;
        try {
          await updateDoc(doc(db, 'users', user.uid, 'clients', id), {
            ...sanitized,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      } else {
        setClients((prev) => {
          const updated = prev.map((c) =>
            c.id === id ? { ...c, ...sanitized, updatedAtMs: Date.now() } : c
          );
          saveLocalClients(updated);
          return updated;
        });
      }
    },
    [isCloudSynced, user]
  );

  const removeClient = useCallback(
    async (id: string) => {
      if (isCloudSynced && user) {
        const path = `users/${user.uid}/clients/${id}`;
        try {
          await deleteDoc(doc(db, 'users', user.uid, 'clients', id));
        } catch (error) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
      } else {
        setClients((prev) => {
          const updated = prev.filter((c) => c.id !== id);
          saveLocalClients(updated);
          setLocalDraftCount(updated.length);
          return updated;
        });
      }
    },
    [isCloudSynced, user]
  );

  const seedSampleClients = useCallback(async () => {
    if (isCloudSynced && user) {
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
    } else {
      const now = Date.now();
      const seeded: ClientRecord[] = SAMPLE_CLIENTS.map((item, idx) => ({
        ...sanitizeClientPayload(item),
        id: `sample_${now}_${idx}`,
        createdAtMs: now - idx * 1000,
        updatedAtMs: now - idx * 1000,
      }));
      setClients((prev) => {
        const updated = [...seeded, ...prev];
        saveLocalClients(updated);
        setLocalDraftCount(updated.length);
        return updated;
      });
    }
  }, [isCloudSynced, user]);

  const restoreClients = useCallback(
    async (records: ClientFormValues[], mode: 'merge' | 'replace'): Promise<number> => {
      const sanitizedRecords = records.map((r) => sanitizeClientPayload(r));

      if (isCloudSynced && user) {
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
      } else {
        const now = Date.now();
        let added = 0;
        if (mode === 'replace') {
          const next = sanitizedRecords.map((rec, idx) => ({
            ...rec,
            id: `restored_${now}_${idx}`,
            createdAtMs: now - idx,
            updatedAtMs: now,
          }));
          setClients(next);
          saveLocalClients(next);
          setLocalDraftCount(next.length);
          return next.length;
        }

        setClients((prev) => {
          const existingKeys = new Set(
            prev.map((c) => `${c.name.toLowerCase().trim()}|${c.phone.replace(/\D/g, '')}`)
          );
          const toAdd: ClientRecord[] = [];
          sanitizedRecords.forEach((rec, idx) => {
            const key = `${rec.name.toLowerCase().trim()}|${rec.phone.replace(/\D/g, '')}`;
            if (!existingKeys.has(key)) {
              existingKeys.add(key);
              toAdd.push({
                ...rec,
                id: `restored_${now}_${idx}`,
                createdAtMs: now - idx,
                updatedAtMs: now,
              });
              added++;
            }
          });
          const updated = [...toAdd, ...prev];
          saveLocalClients(updated);
          setLocalDraftCount(updated.length);
          return updated;
        });
        return added;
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
    localDraftCount,
    createClient,
    updateClient,
    removeClient,
    seedSampleClients,
    restoreClients,
    syncLocalToCloud,
  };
}
