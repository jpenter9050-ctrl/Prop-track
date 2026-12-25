import { initializeApp } from 'firebase/app';
import {
  deleteUser,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: Pass firestoreDatabaseId explicitly to connect to the provisioned Enterprise database
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const OWNER_EMAIL = 'jpenter9050@gmail.com';

export function isOwnerAccount(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email?.toLowerCase() === OWNER_EMAIL
  );
}

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function signOutBroker() {
  return signOut(auth);
}

async function deleteRefsInBatches(refs: DocumentReference[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < refs.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const ref of refs.slice(i, i + CHUNK_SIZE)) {
      batch.delete(ref);
    }
    await batch.commit();
  }
}

export async function deleteBrokerAccount(
  user: User,
  onProgress?: (stage: string) => void
): Promise<void> {
  if (isOwnerAccount(user)) {
    throw new Error('The platform owner account cannot be deleted from inside the app.');
  }

  const uid = user.uid;

  // Re-authenticate BEFORE deleting any Firestore records so a cancelled/failed popup never wipes data.
  onProgress?.('Confirming your Google sign-in...');
  await reauthenticateWithPopup(user, googleProvider);

  onProgress?.('Removing your clients and follow-up history...');
  while (true) {
    const clientsSnap = await getDocs(
      query(collection(db, 'users', uid, 'clients'), where('ownerId', '==', uid), limit(200))
    );
    if (clientsSnap.empty) break;

    const refsToDelete: DocumentReference[] = [];
    for (const clientDoc of clientsSnap.docs) {
      while (true) {
        const followUpsSnap = await getDocs(
          query(
            collection(db, 'users', uid, 'clients', clientDoc.id, 'followUps'),
            where('ownerId', '==', uid),
            limit(400)
          )
        );
        if (followUpsSnap.empty) break;
        await deleteRefsInBatches(followUpsSnap.docs.map((d) => d.ref));
      }
      refsToDelete.push(clientDoc.ref);
    }
    await deleteRefsInBatches(refsToDelete);
  }

  onProgress?.('Removing site visit reminders...');
  while (true) {
    const remindersSnap = await getDocs(
      query(collection(db, 'users', uid, 'reminders'), where('ownerId', '==', uid), limit(400))
    );
    if (remindersSnap.empty) break;
    await deleteRefsInBatches(remindersSnap.docs.map((d) => d.ref));
  }

  onProgress?.('Removing account settings and plan record...');
  try {
    await deleteDoc(doc(db, 'users', uid, 'settings', 'whatsapp'));
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'permission-denied' && code !== 'not-found') {
      throw err;
    }
  }
  try {
    await deleteDoc(doc(db, 'users', uid, 'subscription', 'current'));
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'permission-denied' && code !== 'not-found') {
      throw err;
    }
  }
  try {
    await deleteDoc(doc(db, 'brokers', uid));
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code !== 'permission-denied' && code !== 'not-found') {
      throw err;
    }
  }

  onProgress?.('Clearing local device storage...');
  try {
    localStorage.removeItem('proptrack_clients_v1');
    localStorage.removeItem('proptrack_visit_alerts_enabled_v1');
    sessionStorage.removeItem(`proptrack_login_recorded_${uid}`);
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }

  onProgress?.('Deleting login account...');
  await deleteUser(user);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: the client is offline.');
    }
  }
}

void testConnection();
