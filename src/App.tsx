import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Building2,
  CalendarClock,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Handshake,
  Home,
  IndianRupee,
  LayoutGrid,
  List,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ClientCard } from './components/ClientCard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const ClientModal = lazy(() =>
  import('./components/ClientModal').then((m) => ({ default: m.ClientModal }))
);
const ClientTable = lazy(() =>
  import('./components/ClientTable').then((m) => ({ default: m.ClientTable }))
);
const DeleteAccountModal = lazy(() =>
  import('./components/DeleteAccountModal').then((m) => ({ default: m.DeleteAccountModal }))
);
const DeleteModal = lazy(() =>
  import('./components/DeleteModal').then((m) => ({ default: m.DeleteModal }))
);
const FollowUpDrawer = lazy(() =>
  import('./components/FollowUpDrawer').then((m) => ({ default: m.FollowUpDrawer }))
);
const OwnerDashboardView = lazy(() =>
  import('./components/OwnerDashboardView').then((m) => ({ default: m.OwnerDashboardView }))
);
const PackagesView = lazy(() =>
  import('./components/PackagesView').then((m) => ({ default: m.PackagesView }))
);
const PlayStoreModal = lazy(() =>
  import('./components/PlayStoreModal').then((m) => ({ default: m.PlayStoreModal }))
);
const ReminderModal = lazy(() =>
  import('./components/ReminderModal').then((m) => ({ default: m.ReminderModal }))
);
const RestoreModal = lazy(() =>
  import('./components/RestoreModal').then((m) => ({ default: m.RestoreModal }))
);
const SiteVisitsView = lazy(() =>
  import('./components/SiteVisitsView').then((m) => ({ default: m.SiteVisitsView }))
);
const SmartMatchesView = lazy(() =>
  import('./components/SmartMatchesView').then((m) => ({ default: m.SmartMatchesView }))
);
import { useBrokerSettings } from './hooks/useBrokerSettings';
import { useClients } from './hooks/useClients';
import { useOwnerBrokers } from './hooks/useOwnerBrokers';
import { useReminders } from './hooks/useReminders';
import { BROKER_PACKAGES, useSubscription } from './hooks/useSubscription';
import {
  buildBrokerWhatsAppReminderUrl,
  buildTelHref,
  buildWhatsAppVisitReminderUrl,
  computeSmartMatches,
  exportClientsToCSV,
  formatINR,
  formatVisitDateTime,
  getReminderTimingState,
  sanitizeClientPayload,
} from './lib/crmUtils';
import { deleteBrokerAccount, signInWithGoogle, signOutBroker } from './lib/firebase';
import {
  ActiveTab,
  ClientFormValues,
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  PropertyType,
  SiteVisitReminder,
  SiteVisitReminderInput,
  SiteVisitReminderStatus,
  ViewMode,
} from './types/client';

const VISIT_ALERTS_STORAGE_KEY = 'proptrack_visit_alerts_enabled_v1';

function CRMWorkspace() {
  const {
    user,
    authReady,
    isCloudSynced,
    clients,
    loading,
    hasMore: hasMoreClients,
    loadMoreClients,
    localDraftCount,
    createClient,
    updateClient,
    removeClient,
    seedSampleClients,
    restoreClients,
    syncLocalToCloud,
  } = useClients();

  const {
    subscription,
    ownerPaymentConfig,
    paymentReceipts,
    isOwner,
    daysRemaining,
    activatePackage,
    saveOwnerPaymentConfig,
    verifyPaymentReceipt,
  } = useSubscription();

  const {
    reminders,
    pendingReminders,
    loading: remindersLoading,
    hasMore: hasMoreReminders,
    loadMoreReminders,
    createReminder,
    rescheduleReminder,
    updateReminderStatus,
    removeReminder,
    restoreReminders,
  } = useReminders();

  const {
    brokerWhatsapp,
    autoPromptBrokerWhatsapp,
    settingsSaving,
    saveBrokerWhatsapp,
  } = useBrokerSettings();

  const [activeTab, setActiveTab] = useState<ActiveTab>('all');

  const {
    brokers: ownerBrokers,
    subscriptionsByUid: ownerSubscriptionsByUid,
    loading: ownerBrokersLoading,
    error: ownerBrokersError,
    refreshBrokers: refreshOwnerBrokers,
  } = useOwnerBrokers(isOwner, activeTab === 'owner');

  const pendingPaymentsCount = useMemo(
    () => paymentReceipts.filter((r) => r.status === 'submitted').length,
    [paymentReceipts]
  );
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [dealFilter, setDealFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [followUpClient, setFollowUpClient] = useState<ClientRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [playStoreModalOpen, setPlayStoreModalOpen] = useState(false);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);

  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [reminderClient, setReminderClient] = useState<ClientRecord | null>(null);
  const [editingReminder, setEditingReminder] = useState<SiteVisitReminder | null>(null);
  const [reminderDefaultLocation, setReminderDefaultLocation] = useState('');
  const [reminderDefaultNote, setReminderDefaultNote] = useState('');

  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(VISIT_ALERTS_STORAGE_KEY) === '1';
      return (
        saved &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      );
    } catch {
      return false;
    }
  });

  const [pendingRestore, setPendingRestore] = useState<{
    records: ClientFormValues[];
    reminders: Array<Partial<SiteVisitReminderInput> & { status?: SiteVisitReminderStatus }>;
    fileName: string;
  } | null>(null);

  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  useEffect(() => {
    if (!alertsEnabled) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const checkDueReminders = () => {
      const horizonMs = Date.now() + 60 * 60 * 1000;
      for (const rem of pendingReminders) {
        if (rem.visitAtMs <= horizonMs && !notifiedIdsRef.current.has(rem.id)) {
          notifiedIdsRef.current.add(rem.id);
          const timing = getReminderTimingState(rem.visitAtMs, rem.status);
          const prefix =
            timing === 'overdue' ? 'Overdue Site Visit Contact' : 'Upcoming Site Visit';
          try {
            new Notification(`${prefix}: ${rem.clientName}`, {
              body: `${formatVisitDateTime(rem.visitAtMs)} · ${rem.propertyLocation} (${rem.clientPhone})`,
              tag: `proptrack-visit-${rem.id}`,
            });
          } catch {
            // Ignore Notification constructor errors in restricted webviews
          }
        }
      }
    };

    checkDueReminders();
    const interval = window.setInterval(checkDueReminders, 30000);
    return () => window.clearInterval(interval);
  }, [alertsEnabled, pendingReminders]);

  const sellersCount = useMemo(
    () => clients.filter((c) => c.role === ClientRole.SELLER).length,
    [clients]
  );
  const buyersCount = useMemo(
    () => clients.filter((c) => c.role === ClientRole.BUYER).length,
    [clients]
  );
  const smartMatches = useMemo(() => computeSmartMatches(clients), [clients]);

  const closedCommissionStats = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    let total = 0;
    let thisMonth = 0;
    let closedCount = 0;
    for (const c of clients) {
      if (c.status === LeadStatus.CLOSED) {
        closedCount++;
        const fee = Number(c.commissionAmount) || 0;
        if (fee > 0) {
          total += fee;
          const updated = new Date(c.updatedAtMs);
          if (updated.getFullYear() === curYear && updated.getMonth() === curMonth) {
            thisMonth += fee;
          }
        }
      }
    }
    return { total, thisMonth, closedCount };
  }, [clients]);

  const nextRemindersByClientId = useMemo(() => {
    const map: Record<string, SiteVisitReminder> = {};
    for (const rem of pendingReminders) {
      if (!map[rem.clientId]) {
        map[rem.clientId] = rem;
      }
    }
    return map;
  }, [pendingReminders]);

  const dueVisitReminders = useMemo(() => {
    const horizonMs = Date.now() + 24 * 60 * 60 * 1000;
    return pendingReminders.filter((rem) => rem.visitAtMs <= horizonMs);
  }, [pendingReminders]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return clients.filter((c) => {
      if (activeTab === 'seller' && c.role !== ClientRole.SELLER) return false;
      if (activeTab === 'buyer' && c.role !== ClientRole.BUYER) return false;
      if (dealFilter !== 'all' && (c.dealType || DealType.SELL) !== dealFilter) return false;
      if (typeFilter !== 'all' && c.propertyType !== typeFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (q) {
        const haystack = `${c.name} ${c.phone} ${c.location} ${c.config} ${c.notes}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [activeTab, clients, dealFilter, searchQuery, statusFilter, typeFilter]);

  const handleOpenCreate = () => {
    if (!isCloudSynced || !user) {
      showToast('Please sign in with Google first to add a client.', true);
      return;
    }
    setEditingClient(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (client: ClientRecord) => {
    setEditingClient(client);
    setModalOpen(true);
  };

  const handleOpenScheduleReminder = (
    client: ClientRecord | null,
    options?: { location?: string; note?: string }
  ) => {
    setEditingReminder(null);
    setReminderClient(client);
    setReminderDefaultLocation(options?.location || '');
    setReminderDefaultNote(options?.note || '');
    setReminderModalOpen(true);
  };

  const handleOpenRescheduleReminder = (reminder: SiteVisitReminder) => {
    setEditingReminder(reminder);
    setReminderClient(null);
    setReminderDefaultLocation('');
    setReminderDefaultNote('');
    setReminderModalOpen(true);
  };

  const handleScheduleMatchVisit = (buyer: ClientRecord, seller: ClientRecord) => {
    handleOpenScheduleReminder(buyer, {
      location: seller.location,
      note: `Site visit for ${seller.name}'s ${seller.propertyType} (${seller.location})`,
    });
  };

  const handleToggleAlerts = async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      try {
        localStorage.setItem(VISIT_ALERTS_STORAGE_KEY, '0');
      } catch {
        // Ignore storage errors
      }
      showToast('Browser site visit alerts paused.');
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported on this device.', true);
      return;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
      try {
        permission = await Notification.requestPermission();
      } catch {
        permission = 'denied';
      }
    }

    if (permission !== 'granted') {
      showToast('Please allow notifications in your browser settings to receive site visit alerts.', true);
      return;
    }

    setAlertsEnabled(true);
    try {
      localStorage.setItem(VISIT_ALERTS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    showToast('Browser alerts enabled for upcoming site visits.');
  };

  const handleCompleteReminder = async (id: string) => {
    try {
      await updateReminderStatus(id, 'completed');
      showToast('Site visit contact marked completed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update reminder.', true);
    }
  };

  const handleDeleteReminder = async (id: string) => {
    try {
      await removeReminder(id);
      showToast('Site visit reminder deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete reminder.', true);
    }
  };

  const handleDuplicateAsActive = async (client: ClientRecord) => {
    try {
      await createClient({
        role: client.role,
        dealType: client.dealType || DealType.SELL,
        name: client.name,
        phone: client.phone,
        propertyType: client.propertyType,
        config: client.config,
        location: client.location,
        price: client.price,
        status: LeadStatus.ACTIVE,
        notes: client.notes,
        commissionAmount: client.commissionAmount || 0,
        photoUrl: client.photoUrl || '',
        mapUrl: client.mapUrl || '',
      });
      showToast(`Created new active lead from ${client.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to duplicate client.', true);
    }
  };

  const handleSaveClient = async (values: ClientFormValues, editingId?: string) => {
    if (editingId) {
      await updateClient(editingId, values);
      showToast('Client details updated.');
    } else {
      await createClient(values);
      showToast('New client saved.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await removeClient(deleteTarget.id);
      showToast('Client deleted.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to delete client.', true);
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleSeedSamples = async () => {
    try {
      await seedSampleClients();
      showToast('Sample clients loaded.');
      setMobileMenuOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load sample data.', true);
    }
  };

  const handleExportCSV = () => {
    if (clients.length === 0) {
      showToast('No clients available to export.', true);
      return;
    }
    exportClientsToCSV(clients);
    showToast(`Exported ${clients.length} ${clients.length === 1 ? 'client' : 'clients'} to CSV.`);
  };

  const handleExportBackup = () => {
    if (clients.length === 0 && reminders.length === 0) {
      showToast('No data available to backup.', true);
      return;
    }
    const payload = {
      app: 'PropTrack Broker CRM',
      version: 2,
      exportedAt: new Date().toISOString(),
      count: clients.length,
      reminderCount: reminders.length,
      brokerWhatsapp: brokerWhatsapp || '',
      clients: clients.map(({ id: _id, ownerId: _ownerId, ...rest }) => rest),
      reminders: reminders.map(({ id: _id, ownerId: _ownerId, ...rest }) => rest),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proptrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(
      `Downloaded backup (${clients.length} clients, ${reminders.length} reminders).`
    );
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Backup file is too large (max 5 MB).', true);
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result || ''));
        const rawArray = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.clients)
          ? parsed.clients
          : null;

        if (!rawArray) {
          showToast('Invalid backup file format.', true);
          return;
        }

        const validRecords = rawArray
          .slice(0, 450)
          .filter(
            (item: unknown) =>
              item &&
              typeof item === 'object' &&
              typeof (item as ClientFormValues).name === 'string' &&
              (item as ClientFormValues).name.trim() !== '' &&
              typeof (item as ClientFormValues).phone === 'string' &&
              (item as ClientFormValues).phone.trim() !== '' &&
              ((item as ClientFormValues).role === ClientRole.SELLER ||
                (item as ClientFormValues).role === ClientRole.BUYER)
          )
          .map((item: Partial<ClientFormValues>) => sanitizeClientPayload(item));

        if (validRecords.length === 0) {
          showToast('No valid client records found in JSON.', true);
          return;
        }

        const rawReminders: Array<
          Partial<SiteVisitReminderInput> & { status?: SiteVisitReminderStatus }
        > = Array.isArray(parsed?.reminders)
          ? parsed.reminders
              .slice(0, 450)
              .filter(
                (r: Partial<SiteVisitReminderInput> & { status?: SiteVisitReminderStatus }) =>
                  r &&
                  typeof r === 'object' &&
                  r.status !== 'completed' &&
                  r.status !== 'cancelled'
              )
          : [];

        setPendingRestore({
          records: validRecords,
          reminders: rawReminders,
          fileName: file.name,
        });
      } catch {
        showToast('Could not read JSON file. Please check file integrity.', true);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleExecuteRestore = async (mode: 'merge' | 'replace') => {
    if (!pendingRestore) return;
    const { records, reminders: backupReminders } = pendingRestore;
    setPendingRestore(null);
    try {
      const count = await restoreClients(records, mode);
      let remCount = 0;
      if (backupReminders.length > 0) {
        remCount = await restoreReminders(backupReminders);
      }
      const remNote = remCount > 0 ? ` and ${remCount} ${remCount === 1 ? 'reminder' : 'reminders'}` : '';
      showToast(
        mode === 'replace'
          ? `Replaced list with ${count} clients${remNote}.`
          : `Merged ${count} new ${count === 1 ? 'client' : 'clients'}${remNote}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error restoring backup.', true);
    }
  };

  const handleGoogleSignIn = async () => {
    if (signingIn) return;
    setSigningIn(true);
    try {
      await signInWithGoogle();
      showToast('Signed in with Google. You can now add and manage clients.');
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-blocked') {
        showToast('Pop-up was blocked by your browser. Please allow pop-ups and try again.', true);
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        showToast('Google sign-in was cancelled before completion.', true);
      } else if (code === 'auth/unauthorized-domain') {
        showToast('This domain is not authorized for Google Sign-In in Firebase Console.', true);
      } else {
        showToast(err instanceof Error ? err.message : 'Google sign-in failed.', true);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutBroker();
      showToast('Signed out. Sign in with Google to add or view your clients.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sign-out failed.', true);
    }
  };

  const handleSyncLocal = async () => {
    try {
      const count = await syncLocalToCloud();
      showToast(`Synced ${count} local ${count === 1 ? 'lead' : 'leads'} to cloud.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to sync local leads.', true);
    }
  };

  const handleCopyBrokerId = async () => {
    const idText = user?.uid || 'local-workspace';
    try {
      await navigator.clipboard.writeText(idText);
      showToast('Broker ID copied.');
    } catch {
      showToast('Could not copy Broker ID.', true);
    }
  };

  const activeTabTitle =
    activeTab === 'all'
      ? 'All Clients'
      : activeTab === 'seller'
      ? 'Sellers (Inventory)'
      : activeTab === 'buyer'
      ? 'Buyers (Demand)'
      : activeTab === 'matches'
      ? 'Smart Matches'
      : activeTab === 'reminders'
      ? 'Site Visits & Reminders'
      : activeTab === 'owner'
      ? 'Owner Dashboard'
      : 'Broker Packages';

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    dealFilter !== 'all' ||
    typeFilter !== 'all' ||
    statusFilter !== 'all';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      id: 'all',
      label: 'All Clients',
      count: clients.length,
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'seller',
      label: 'Sellers',
      count: sellersCount,
      icon: <Home className="w-4 h-4" />,
    },
    {
      id: 'buyer',
      label: 'Buyers',
      count: buyersCount,
      icon: <Search className="w-4 h-4" />,
    },
    {
      id: 'matches',
      label: 'Smart Matches',
      count: smartMatches.length,
      icon: <Handshake className="w-4 h-4" />,
    },
    {
      id: 'reminders',
      label: 'Site Visits',
      count: pendingReminders.length,
      icon: <CalendarClock className="w-4 h-4" />,
    },
  ];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            PropTrack
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden w-8 h-8 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        <nav aria-label="Portfolio views" className="space-y-1">
          <p className="px-3 text-xs font-semibold text-slate-400 mb-2">Portfolio</p>
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                <span
                  className={`font-mono tabular-nums text-xs ${
                    active ? 'text-indigo-700 font-semibold' : 'text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="pt-4 border-t border-slate-200 space-y-1">
          <p className="px-3 text-xs font-semibold text-slate-400 mb-2">
            Membership
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveTab('packages');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
              activeTab === 'packages'
                ? 'bg-indigo-50 text-indigo-700 font-semibold'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="w-4 h-4" />
              <span>Broker Packages</span>
            </span>
            <span className="font-mono tabular-nums text-xs text-slate-500">
              {subscription && subscription.status === 'active'
                ? `${daysRemaining}d`
                : subscription?.status === 'pending_verification'
                ? 'Pending'
                : 'Trial'}
            </span>
          </button>

          <PWAInstallButton variant="sidebar" />

          {isOwner && (
            <>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('owner');
                  setMobileMenuOpen(false);
                }}
                className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
                  activeTab === 'owner'
                    ? 'bg-indigo-50 text-indigo-700 font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <span>Brokers &amp; Payments</span>
                </span>
                {pendingPaymentsCount > 0 && (
                  <span className="font-mono tabular-nums text-xs font-semibold text-amber-700">
                    {pendingPaymentsCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlayStoreModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
              >
                <Smartphone className="w-4 h-4 text-indigo-600" />
                <span>Play Store App Pack</span>
              </button>
            </>
          )}
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-1">
          <p className="px-3 text-xs font-semibold text-slate-400 mb-2">
            Data &amp; Backups
          </p>
          <button
            type="button"
            onClick={handleExportCSV}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportBackup}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Backup JSON</span>
          </button>
          <button
            type="button"
            onClick={() => restoreInputRef.current?.click()}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-slate-500" />
            <span>Restore JSON</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSeedSamples()}
            className="w-full px-3 py-2 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-slate-500" />
            <span>Load Sample Data</span>
          </button>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleRestoreFileChange}
          />
        </div>
      </div>

      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
        {isCloudSynced && user ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5" />
                  <span>Cloud Synced</span>
                </p>
                <p className="text-xs font-medium text-slate-900 truncate mt-1">
                  {user.displayName || user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                title="Sign out"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>

            {localDraftCount > 0 && (
              <button
                type="button"
                onClick={() => void handleSyncLocal()}
                className="w-full py-1.5 px-3 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors"
              >
                Sync {localDraftCount} Local {localDraftCount === 1 ? 'Lead' : 'Leads'}
              </button>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/80">
              <span className="truncate font-mono">ID: {user.uid}</span>
              <button
                type="button"
                onClick={() => void handleCopyBrokerId()}
                className="text-indigo-600 hover:text-indigo-700 shrink-0"
                title="Copy Broker ID"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>

            {!isOwner && (
              <button
                type="button"
                onClick={() => {
                  setDeleteAccountModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full py-1.5 px-2.5 rounded-lg border border-rose-200/80 bg-white hover:bg-rose-50 text-rose-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account</span>
              </button>
            )}
          </>
        ) : (
          <div className="space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-slate-700">Local Workspace</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Sign in with Google to sync leads across devices.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              className="w-full py-2 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in with Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  const toastBanner = toast ? (
    <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 text-sm font-medium">
      <CheckCircle2
        className={`w-4 h-4 ${
          toast.isError ? 'text-rose-400' : 'text-emerald-400'
        }`}
      />
      <span>{toast.message}</span>
    </div>
  ) : null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col overflow-x-clip">
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              PropTrack
            </span>
          </div>
        </header>
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
            <div className="lg:col-span-7 space-y-4">
              <div className="h-8 w-3/4 bg-slate-200 rounded animate-pulse" />
              <div className="h-4 w-2/3 bg-slate-200 rounded animate-pulse" />
              <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
            <div className="lg:col-span-5 h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
          </div>
        </main>
      </div>
    );
  }

  if (!isCloudSynced || !user) {
    const isUnverifiedSignedIn = Boolean(user && !user.emailVerified);

    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col overflow-x-clip">
        <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-8 flex items-center justify-between gap-3 sm:gap-8">
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
              PropTrack
            </span>
          </div>

          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className="px-3 sm:px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 sm:gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </header>

        <main className="flex-1 flex items-center">
          <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-center space-y-5 sm:space-y-6">
              <div className="space-y-2.5 sm:space-y-3">
                <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-slate-900 text-balance">
                  Sign in to add and manage your property clients
                </h1>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-xl">
                  Keep your seller listings, buyer requirements, smart deal pairings, and site visit reminders synced privately under your verified broker account.
                </p>
              </div>

              <div className="divide-y divide-slate-200 border-y border-slate-200">
                <div className="py-3.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Sellers &amp; Buyers Portfolio
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Add property listings or buyer budgets for Sell, Rent, and Buy deals in seconds.
                  </p>
                </div>
                <div className="py-3.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Instant Smart Matches &amp; WhatsApp Sharing
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Pair matching buyers and properties automatically and pitch details with one tap.
                  </p>
                </div>
                <div className="py-3.5">
                  <p className="text-sm font-semibold text-slate-900">
                    Site Visit Contact Reminders
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Never miss a scheduled follow-up call or property visit with due-visit alerts.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex">
              <section className="w-full bg-white rounded-xl border border-slate-200 p-5 sm:p-8 flex flex-col justify-between gap-6">
                {isUnverifiedSignedIn ? (
                  <>
                    <div className="space-y-2">
                      <h2 className="text-lg font-semibold text-slate-900">
                        Verify Your Google Email
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        The account <span className="font-medium text-slate-900">{user?.email}</span> does not have a verified email address yet. Switch to a verified Google account to add and manage clients.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Switch Google Account</span>
                    </button>
                  </>
                ) : (
                  <>
                    <div className="space-y-2">
                      <h2 className="text-lg font-semibold text-slate-900">
                        Broker Sign In
                      </h2>
                      <p className="text-sm text-slate-600 leading-relaxed">
                        Sign in with Google to open your broker dashboard and start adding clients.
                      </p>
                    </div>

                    <div className="space-y-4">
                      <button
                        type="button"
                        disabled={signingIn}
                        onClick={() => void handleGoogleSignIn()}
                        className="w-full py-3 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <LogIn className="w-4 h-4" />
                        <span>{signingIn ? 'Signing in...' : 'Sign in with Google'}</span>
                      </button>

                      <PWAInstallButton variant="card" />

                      <div className="pt-4 border-t border-slate-100 text-xs text-slate-500 space-y-1.5">
                        <p>
                          Includes a 60-day free trial and cloud sync across mobile and desktop.
                        </p>
                        {localDraftCount > 0 && (
                          <p className="text-indigo-700 font-medium font-mono tabular-nums">
                            {localDraftCount} saved local {localDraftCount === 1 ? 'lead' : 'leads'} ready to sync after login.
                          </p>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        </main>

        <footer className="border-t border-slate-200 bg-white/80 px-4 py-4">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 text-center sm:text-left">
            <nav className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1" aria-label="About, legal, and support">
              <a href="/about" className="hover:text-indigo-700 transition-colors">About</a>
              <a href="/privacy-policy" className="hover:text-indigo-700 transition-colors">Privacy Policy</a>
              <a href="/terms" className="hover:text-indigo-700 transition-colors">Terms</a>
              <a href="/refund-policy" className="hover:text-indigo-700 transition-colors">Refund Policy</a>
              <a href="/support" className="hover:text-indigo-700 transition-colors">Support</a>
            </nav>
            <span className="break-words">
              <a href="mailto:jpenter9050@gmail.com" className="hover:text-indigo-700 transition-colors">
                jpenter9050@gmail.com
              </a>{' '}
              ·{' '}
              <a href="tel:+917039249050" className="font-medium text-slate-700 hover:text-indigo-700 whitespace-nowrap">
                +91 70392 49050
              </a>{' '}
              ·{' '}
              <a
                href="https://wa.me/917039249050"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-700 hover:text-indigo-700 whitespace-nowrap"
              >
                WhatsApp
              </a>
            </span>
          </div>
        </footer>

        <OfflineIndicator />
        {toastBanner}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 text-slate-700 flex items-center justify-center shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <div className="lg:hidden w-7 h-7 rounded-md bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Building2 className="w-3.5 h-3.5" />
              </div>
              <span className="hidden min-[400px]:inline font-bold tracking-tight text-slate-900 text-sm sm:text-base lg:text-sm lg:font-medium lg:text-slate-400 whitespace-nowrap shrink-0">
                PropTrack
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="hidden sm:block text-sm font-semibold text-slate-900 truncate">
                {activeTabTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {activeTab !== 'matches' && activeTab !== 'reminders' && activeTab !== 'packages' && activeTab !== 'owner' && (
              <div className="hidden sm:flex items-center p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    viewMode === 'grid'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>Table</span>
                </button>
              </div>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={() => setActiveTab('owner')}
                className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                  activeTab === 'owner'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
                }`}
                aria-current={activeTab === 'owner' ? 'page' : undefined}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Brokers</span>
                {pendingPaymentsCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] font-semibold text-amber-700">
                    ({pendingPaymentsCount})
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('packages')}
              className={`px-2.5 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 border ${
                activeTab === 'packages'
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:text-slate-900'
              }`}
              aria-current={activeTab === 'packages' ? 'page' : undefined}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Packages</span>
              {subscription?.status === 'pending_verification' && (
                <span className="hidden md:inline font-mono tabular-nums text-[11px] font-medium text-amber-700">
                  · Pending
                </span>
              )}
              {subscription?.status === 'active' && (
                <span className="hidden md:inline font-mono tabular-nums text-[11px] font-medium text-emerald-700">
                  · {daysRemaining}d
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-2.5 sm:px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1 sm:gap-2 transition-colors whitespace-nowrap shrink-0"
              aria-label="Add Client"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Add Client</span>
              <span className="sm:hidden">Add</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1320px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6">
          {activeTab !== 'packages' &&
            activeTab !== 'owner' &&
            (!subscription || subscription.status !== 'active') && (
            <section
              className={`bg-white rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                subscription?.status === 'pending_verification'
                  ? 'border-amber-200'
                  : 'border-indigo-200'
              }`}
            >
              <div className="text-xs sm:text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Broker Package:</span>{' '}
                {subscription?.status === 'pending_verification'
                  ? 'Your UPI payment is pending owner verification.'
                  : !subscription?.trialUsed
                  ? 'Activate your 60-day free trial or choose 6 Months (₹1,200/-) · 1 Year (₹2,200).'
                  : 'Your trial has ended. Renew with 6 Months (₹1,200/-) or 1 Year (₹2,200).'}
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                {!subscription?.trialUsed && subscription?.status !== 'pending_verification' && (
                  <button
                    type="button"
                    onClick={() => {
                      void activatePackage(BROKER_PACKAGES[0])
                        .then(() => showToast('60-day free trial activated.'))
                        .catch((err) =>
                          showToast(
                            err instanceof Error ? err.message : 'Unable to activate trial.',
                            true
                          )
                        );
                    }}
                    className="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors text-center"
                  >
                    Activate 60-Day Free Trial
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('packages')}
                  className="flex-1 sm:flex-initial justify-center px-3 py-2 sm:py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors text-center whitespace-nowrap"
                >
                  View Plans
                </button>
              </div>
            </section>
          )}

          {/* Due / Overdue Site Visit Contact Strip */}
          {dueVisitReminders.length > 0 &&
            activeTab !== 'reminders' &&
            activeTab !== 'packages' &&
            activeTab !== 'owner' && (() => {
              const nextDue = dueVisitReminders[0];
              const isOverdue =
                getReminderTimingState(nextDue.visitAtMs, nextDue.status) === 'overdue';
              return (
                <section
                  className={`bg-white rounded-xl border px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                    isOverdue ? 'border-rose-200' : 'border-amber-200'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <BellRing
                      className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                        isOverdue ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    />
                    <div className="min-w-0 text-xs sm:text-sm text-slate-700">
                      <span
                        className={`font-semibold ${
                          isOverdue ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {isOverdue ? 'Overdue Contact:' : 'Site Visit Due:'}
                      </span>{' '}
                      <span className="font-semibold text-slate-900">
                        {nextDue.clientName}
                      </span>{' '}
                      <span className="text-slate-300" aria-hidden="true">·</span>{' '}
                      <span className="font-mono tabular-nums text-slate-800">
                        {formatVisitDateTime(nextDue.visitAtMs)}
                      </span>{' '}
                      <span className="text-slate-300" aria-hidden="true">·</span>{' '}
                      <span className="text-slate-600">{nextDue.propertyLocation}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
                    <a
                      href={buildTelHref(nextDue.clientPhone)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Call</span>
                    </a>
                    <a
                      href={buildBrokerWhatsAppReminderUrl(brokerWhatsapp, nextDue)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>My WhatsApp</span>
                    </a>
                    <a
                      href={buildWhatsAppVisitReminderUrl(nextDue)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Client WA</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCompleteReminder(nextDue.id)}
                      className="px-3 py-2 sm:py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Done</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('reminders')}
                      className="col-span-2 sm:col-span-1 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors whitespace-nowrap font-mono tabular-nums text-center"
                    >
                      View All ({dueVisitReminders.length})
                    </button>
                  </div>
                </section>
              );
            })()}

          {/* KPI Summary Row */}
          {activeTab !== 'packages' && activeTab !== 'reminders' && activeTab !== 'owner' && (
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 truncate">Total Leads</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {clients.length}
                </p>
              </div>
              <Users className="w-4 h-4 sm:w-5 sm:h-5 text-slate-400 shrink-0" />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-700 truncate">Sellers</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {sellersCount}
                </p>
              </div>
              <Home className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-sky-700 truncate">Buyers</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {buyersCount}
                </p>
              </div>
              <Search className="w-4 h-4 sm:w-5 sm:h-5 text-sky-600 shrink-0" />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('matches')}
              className="bg-white rounded-xl border border-slate-200 hover:border-indigo-300 p-3.5 sm:p-4 flex items-center justify-between gap-2 text-left transition-colors"
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-indigo-700 truncate">Smart Matches</p>
                <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-indigo-600 mt-1">
                  {smartMatches.length}
                </p>
              </div>
              <Handshake className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-600 shrink-0" />
            </button>

            <div className="col-span-2 lg:col-span-1 bg-white rounded-xl border border-slate-200 p-3.5 sm:p-4 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-700">Closed Brokerage</p>
                <p className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 mt-1 truncate">
                  {formatINR(closedCommissionStats.total)}
                </p>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {formatINR(closedCommissionStats.thisMonth)} this month
                </p>
              </div>
              <IndianRupee className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
            </div>
          </section>
          )}

          {/* Segmented Mobile Tabs + Search/Filter Toolbar */}
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {navItems.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setActiveTab('packages')}
                  className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                    activeTab === 'packages'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Packages
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('owner')}
                    className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                      activeTab === 'owner'
                        ? 'bg-white text-slate-900 shadow-sm font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Brokers{pendingPaymentsCount > 0 ? ` (${pendingPaymentsCount})` : ''}
                  </button>
                )}
              </div>

              {activeTab !== 'matches' && activeTab !== 'reminders' && activeTab !== 'packages' && activeTab !== 'owner' && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1 md:max-w-xl">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search name, phone, location, notes..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by transaction type"
                      value={dealFilter}
                      onChange={(e) => setDealFilter(e.target.value)}
                      className="w-full sm:w-32 px-2.5 sm:px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    >
                      <option value="all">Sell / Rent / Buy</option>
                      <option value={DealType.SELL}>Sell</option>
                      <option value={DealType.RENT}>Rent</option>
                      <option value={DealType.BUY}>Buy</option>
                    </select>

                    <select
                      aria-label="Filter by property type"
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value)}
                      className="w-full sm:w-32 px-2.5 sm:px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    >
                      <option value="all">All Types</option>
                      <option value={PropertyType.APARTMENT}>Apartment</option>
                      <option value={PropertyType.VILLA}>Villa</option>
                      <option value={PropertyType.PLOT}>Plot</option>
                      <option value={PropertyType.COMMERCIAL}>Commercial</option>
                    </select>

                    <select
                      aria-label="Filter by deal status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className={`${hasActiveFilters ? 'col-span-1' : 'col-span-2'} sm:w-32 w-full px-2.5 sm:px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500`}
                    >
                      <option value="all">All Status</option>
                      <option value={LeadStatus.ACTIVE}>Active</option>
                      <option value={LeadStatus.NEGOTIATING}>Negotiating</option>
                      <option value={LeadStatus.CLOSED}>Closed</option>
                    </select>

                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setDealFilter('all');
                          setTypeFilter('all');
                          setStatusFilter('all');
                        }}
                        className="w-full sm:w-auto px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg whitespace-nowrap text-center"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Content Area */}
          <section>
            {activeTab === 'owner' && isOwner ? (
              <Suspense
                fallback={
                  <div className="space-y-4">
                    <div className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                    <div className="h-64 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                  </div>
                }
              >
                <OwnerDashboardView
                  brokers={ownerBrokers}
                  subscriptionsByUid={ownerSubscriptionsByUid}
                  paymentReceipts={paymentReceipts}
                  loading={ownerBrokersLoading}
                  error={ownerBrokersError}
                  onRefresh={refreshOwnerBrokers}
                  onVerifyPaymentReceipt={verifyPaymentReceipt}
                  onToast={showToast}
                />
              </Suspense>
            ) : activeTab === 'packages' ? (
              <Suspense
                fallback={
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="h-64 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                    ))}
                  </div>
                }
              >
                <PackagesView
                  subscription={subscription}
                  ownerPaymentConfig={ownerPaymentConfig}
                  paymentReceipts={paymentReceipts}
                  isCloudSynced={isCloudSynced}
                  isOwner={isOwner}
                  daysRemaining={daysRemaining}
                  onGoogleSignIn={handleGoogleSignIn}
                  onActivatePackage={activatePackage}
                  onSaveOwnerPaymentConfig={saveOwnerPaymentConfig}
                  onVerifyPaymentReceipt={verifyPaymentReceipt}
                  onToast={showToast}
                />
              </Suspense>
            ) : activeTab === 'reminders' ? (
              remindersLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse"
                    />
                  ))}
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div className="space-y-3">
                      {[1, 2].map((n) => (
                        <div key={n} className="h-28 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                      ))}
                    </div>
                  }
                >
                  <SiteVisitsView
                    reminders={reminders}
                    hasClients={clients.length > 0}
                    hasMore={hasMoreReminders}
                    onLoadMore={loadMoreReminders}
                    alertsEnabled={alertsEnabled}
                    brokerWhatsapp={brokerWhatsapp}
                    autoPromptBrokerWhatsapp={autoPromptBrokerWhatsapp}
                    settingsSaving={settingsSaving}
                    onSaveBrokerWhatsapp={saveBrokerWhatsapp}
                    onToggleAlerts={handleToggleAlerts}
                    onOpenSchedule={() => handleOpenScheduleReminder(clients[0] || null)}
                    onReschedule={handleOpenRescheduleReminder}
                    onComplete={handleCompleteReminder}
                    onDelete={handleDeleteReminder}
                    onToast={showToast}
                  />
                </Suspense>
              )
            ) : loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-52 bg-white rounded-xl border border-slate-200 p-5 animate-pulse space-y-4"
                  >
                    <div className="h-3 w-32 bg-slate-200 rounded" />
                    <div className="h-5 w-48 bg-slate-200 rounded" />
                    <div className="h-12 bg-slate-100 rounded" />
                  </div>
                ))}
              </div>
            ) : activeTab === 'matches' ? (
              smartMatches.length === 0 ? (
                <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center max-w-lg mx-auto my-6">
                  <div className="w-12 h-12 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                    <Handshake className="w-6 h-6" />
                  </div>
                  <h2 className="text-base font-semibold text-slate-900">
                    No Smart Matches Yet
                  </h2>
                  <p className="text-sm text-slate-600 mt-1 mb-5">
                    Add active Sellers and Buyers with matching property types, locations, and budgets to see automatic deal pairings.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenCreate}
                      className="w-full sm:w-auto px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
                    >
                      Add Client
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSeedSamples()}
                      className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Load Sample Data
                    </button>
                  </div>
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div className="space-y-3">
                      {[1, 2].map((n) => (
                        <div key={n} className="h-32 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                      ))}
                    </div>
                  }
                >
                  <SmartMatchesView
                    matches={smartMatches}
                    onScheduleMatchVisit={handleScheduleMatchVisit}
                  />
                </Suspense>
              )
            ) : filteredClients.length === 0 ? (
              <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center max-w-lg mx-auto my-6">
                <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center mx-auto mb-3">
                  <FolderOpen className="w-6 h-6" />
                </div>
                <h2 className="text-base font-semibold text-slate-900">
                  {clients.length === 0 ? 'No clients yet' : 'No matching clients'}
                </h2>
                <p className="text-sm text-slate-600 mt-1 mb-5">
                  {clients.length === 0
                    ? 'Add your property sellers and buyers to manage leads and discover instant deal pairings.'
                    : 'Clear your search query or adjust property type and status filters.'}
                </p>
                {clients.length === 0 ? (
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenCreate}
                      className="w-full sm:w-auto px-4 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
                    >
                      Add First Client
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSeedSamples()}
                      className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                    >
                      Load Sample Data
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setDealFilter('all');
                      setTypeFilter('all');
                      setStatusFilter('all');
                    }}
                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            ) : viewMode === 'table' ? (
              <div className="space-y-4">
                <Suspense
                  fallback={
                    <div className="h-52 bg-white rounded-xl border border-slate-200 p-5 animate-pulse" />
                  }
                >
                  <ClientTable
                    clients={filteredClients}
                    nextRemindersByClientId={nextRemindersByClientId}
                    onEdit={handleOpenEdit}
                    onDuplicateAsActive={(c) => void handleDuplicateAsActive(c)}
                    onScheduleReminder={(c) => handleOpenScheduleReminder(c)}
                    onOpenFollowUps={setFollowUpClient}
                    onDelete={setDeleteTarget}
                  />
                </Suspense>
                {hasMoreClients && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={loadMoreClients}
                      className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                    >
                      Load More Clients
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredClients.map((client) => (
                    <ClientCard
                      key={client.id}
                      client={client}
                      nextReminder={nextRemindersByClientId[client.id]}
                      onEdit={handleOpenEdit}
                      onDuplicateAsActive={(c) => void handleDuplicateAsActive(c)}
                      onScheduleReminder={(c) => handleOpenScheduleReminder(c)}
                      onOpenFollowUps={setFollowUpClient}
                      onDelete={setDeleteTarget}
                    />
                  ))}
                </div>
                {hasMoreClients && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={loadMoreClients}
                      className="px-5 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                    >
                      Load More Clients
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </main>

        <footer className="border-t border-slate-200 bg-white px-3 sm:px-6 lg:px-8 py-4 mt-auto">
          <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 text-center sm:text-left">
            <nav className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1" aria-label="About, legal, and support">
              <a href="/about" className="hover:text-indigo-700 transition-colors">About</a>
              <a href="/privacy-policy" className="hover:text-indigo-700 transition-colors">Privacy Policy</a>
              <a href="/terms" className="hover:text-indigo-700 transition-colors">Terms</a>
              <a href="/refund-policy" className="hover:text-indigo-700 transition-colors">Refund Policy</a>
              <a href="/support" className="hover:text-indigo-700 transition-colors">Support</a>
            </nav>
            <span className="break-words">
              © 2026 PropTrack ·{' '}
              <a href="mailto:jpenter9050@gmail.com" className="hover:text-indigo-700 transition-colors">
                jpenter9050@gmail.com
              </a>{' '}
              ·{' '}
              <a href="tel:+917039249050" className="hover:text-indigo-700 transition-colors whitespace-nowrap">
                +91 70392 49050
              </a>{' '}
              ·{' '}
              <a
                href="https://wa.me/917039249050"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-indigo-700 transition-colors whitespace-nowrap"
              >
                WhatsApp
              </a>
            </span>
          </div>
        </footer>
      </div>

      {/* Modals (lazy-loaded only when opened) */}
      <Suspense fallback={null}>
        {modalOpen && (
          <ClientModal
            isOpen={modalOpen}
            editingClient={editingClient}
            existingClients={clients}
            onClose={() => setModalOpen(false)}
            onSave={handleSaveClient}
            onToast={showToast}
          />
        )}

        {followUpClient && (
          <FollowUpDrawer
            client={followUpClient}
            onClose={() => setFollowUpClient(null)}
            onToast={showToast}
          />
        )}

        {deleteTarget && (
          <DeleteModal
            client={deleteTarget}
            onCancel={() => setDeleteTarget(null)}
            onConfirm={handleConfirmDelete}
          />
        )}

        {pendingRestore && (
          <RestoreModal
            pendingRecords={pendingRestore.records}
            reminderCount={pendingRestore.reminders.length}
            fileName={pendingRestore.fileName}
            onCancel={() => setPendingRestore(null)}
            onExecute={handleExecuteRestore}
          />
        )}

        {reminderModalOpen && (
          <ReminderModal
            isOpen={reminderModalOpen}
            clients={clients}
            preselectedClient={reminderClient}
            editingReminder={editingReminder}
            defaultLocation={reminderDefaultLocation}
            defaultNote={reminderDefaultNote}
            brokerWhatsapp={brokerWhatsapp}
            autoPromptBrokerWhatsapp={autoPromptBrokerWhatsapp}
            onClose={() => setReminderModalOpen(false)}
            onSaveCreate={createReminder}
            onSaveReschedule={rescheduleReminder}
            onToast={showToast}
          />
        )}

        {playStoreModalOpen && (
          <PlayStoreModal
            isOpen={playStoreModalOpen}
            onClose={() => setPlayStoreModalOpen(false)}
            onToast={showToast}
          />
        )}

        {deleteAccountModalOpen && (
          <DeleteAccountModal
            isOpen={deleteAccountModalOpen}
            userEmail={user?.email || ''}
            leadCount={clients.length}
            reminderCount={reminders.length}
            onBackupFirst={handleExportBackup}
            onClose={() => setDeleteAccountModalOpen(false)}
            onConfirmDelete={async (onProgress) => {
              if (!user) throw new Error('Please sign in first.');
              await deleteBrokerAccount(user, onProgress);
              showToast('Your broker account and data have been permanently deleted.');
            }}
          />
        )}
      </Suspense>

      <OfflineIndicator />

      {/* Toast Notification */}
      {toastBanner}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CRMWorkspace />
    </ErrorBoundary>
  );
}
