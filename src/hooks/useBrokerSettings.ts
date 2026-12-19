import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  doc,
  getDoc,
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
  BROKER_WHATSAPP_LIMITS,
  BrokerWhatsappSettings,
} from '../types/client';

const DEFAULT_SETTINGS: BrokerWhatsappSettings = {
  brokerWhatsapp: '',
  autoPromptBrokerWhatsapp: true,
};

function toMillis(val: unknown): number | undefined {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return undefined;
}

export function useBrokerSettings() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [settings, setSettings] = useState<BrokerWhatsappSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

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
      setSettings(DEFAULT_SETTINGS);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const docPath = `users/${user.uid}/settings/whatsapp`;

    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'users', user.uid, 'settings', 'whatsapp'));
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data();
          setSettings({
            brokerWhatsapp: String(data.brokerWhatsapp || ''),
            autoPromptBrokerWhatsapp: data.autoPromptBrokerWhatsapp !== false,
            ownerId: String(data.ownerId || user.uid),
            updatedAtMs: toMillis(data.updatedAt),
          });
        } else {
          setSettings(DEFAULT_SETTINGS);
        }
      } catch (error) {
        if (!cancelled) {
          handleFirestoreError(error, OperationType.GET, docPath);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, isCloudSynced, user]);

  const saveBrokerWhatsapp = useCallback(
    async (phone: string, autoPromptBrokerWhatsapp: boolean) => {
      if (!isCloudSynced || !user) {
        throw new Error('Please sign in with Google to save your WhatsApp number.');
      }

      const trimmed = String(phone || '').trim().slice(0, BROKER_WHATSAPP_LIMITS.PHONE_MAX);
      const digits = trimmed.replace(/\D/g, '');
      if (trimmed.length < BROKER_WHATSAPP_LIMITS.PHONE_MIN || digits.length < 7) {
        throw new Error('Please enter a valid WhatsApp mobile number (at least 7 digits).');
      }

      setSaving(true);
      const docPath = `users/${user.uid}/settings/whatsapp`;
      try {
        await setDoc(doc(db, 'users', user.uid, 'settings', 'whatsapp'), {
          brokerWhatsapp: trimmed,
          autoPromptBrokerWhatsapp: Boolean(autoPromptBrokerWhatsapp),
          ownerId: user.uid,
          updatedAt: serverTimestamp(),
        });
        setSettings({
          brokerWhatsapp: trimmed,
          autoPromptBrokerWhatsapp: Boolean(autoPromptBrokerWhatsapp),
          ownerId: user.uid,
          updatedAtMs: Date.now(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, docPath);
      } finally {
        setSaving(false);
      }
    },
    [isCloudSynced, user]
  );

  return {
    brokerWhatsapp: settings.brokerWhatsapp,
    autoPromptBrokerWhatsapp: settings.autoPromptBrokerWhatsapp,
    settingsLoading: loading,
    settingsSaving: saving,
    saveBrokerWhatsapp,
  };
}
