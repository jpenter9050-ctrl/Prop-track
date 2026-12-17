import React, { useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  FolderOpen,
  Handshake,
  Home,
  LayoutGrid,
  List,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ClientCard } from './components/ClientCard';
import { ClientModal } from './components/ClientModal';
import { ClientTable } from './components/ClientTable';
import { DeleteModal } from './components/DeleteModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HostingerView } from './components/HostingerView';
import { PackagesView } from './components/PackagesView';
import { RestoreModal } from './components/RestoreModal';
import { SmartMatchesView } from './components/SmartMatchesView';
import { useClients } from './hooks/useClients';
import { BROKER_PACKAGES, useSubscription } from './hooks/useSubscription';
import { computeSmartMatches, sanitizeClientPayload } from './lib/crmUtils';
import { signInWithGoogle, signOutBroker } from './lib/firebase';
import {
  ActiveTab,
  ClientFormValues,
  ClientRecord,
  ClientRole,
  DealType,
  LeadStatus,
  PropertyType,
  ViewMode,
} from './types/client';

function CRMWorkspace() {
  const {
    user,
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
  } = useClients();

  const {
    subscription,
    daysRemaining,
    activatePackage,
  } = useSubscription();

  const [activeTab, setActiveTab] = useState<ActiveTab>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [dealFilter, setDealFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClientRecord | null>(null);

  const [pendingRestore, setPendingRestore] = useState<{
    records: ClientFormValues[];
    fileName: string;
  } | null>(null);

  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  };

  const sellersCount = useMemo(
    () => clients.filter((c) => c.role === ClientRole.SELLER).length,
    [clients]
  );
  const buyersCount = useMemo(
    () => clients.filter((c) => c.role === ClientRole.BUYER).length,
    [clients]
  );
  const smartMatches = useMemo(() => computeSmartMatches(clients), [clients]);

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
    setEditingClient(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (client: ClientRecord) => {
    setEditingClient(client);
    setModalOpen(true);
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

  const handleExportBackup = () => {
    if (clients.length === 0) {
      showToast('No clients available to backup.', true);
      return;
    }
    const payload = {
      app: 'PropTrack Broker CRM',
      exportedAt: new Date().toISOString(),
      count: clients.length,
      clients: clients.map(({ id: _id, ownerId: _ownerId, ...rest }) => rest),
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
    showToast(`Downloaded backup (${clients.length} clients).`);
  };

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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

        setPendingRestore({ records: validRecords, fileName: file.name });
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
    const { records } = pendingRestore;
    setPendingRestore(null);
    try {
      const count = await restoreClients(records, mode);
      showToast(
        mode === 'replace'
          ? `Replaced list with ${count} clients.`
          : `Merged ${count} new ${count === 1 ? 'client' : 'clients'}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error restoring backup.', true);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      await signInWithGoogle();
      showToast('Signed in with Google. Cloud sync enabled.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Google sign-in failed.', true);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutBroker();
      showToast('Signed out. Switched to local mode.');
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
      : activeTab === 'hostinger'
      ? 'Hostinger Connect'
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
                : 'Trial'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('hostinger');
              setMobileMenuOpen(false);
            }}
            className={`w-full px-3 py-2 rounded-lg text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
              activeTab === 'hostinger'
                ? 'bg-indigo-50 text-indigo-700 font-semibold'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Server className="w-4 h-4" />
              <span>Hostinger Connect</span>
            </span>
          </button>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-1">
          <p className="px-3 text-xs font-semibold text-slate-400 mb-2">
            Data &amp; Backups
          </p>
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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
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
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-9 h-9 rounded-lg border border-slate-200 text-slate-700 flex items-center justify-center"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">PropTrack</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{activeTabTitle}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab !== 'matches' && activeTab !== 'packages' && activeTab !== 'hostinger' && (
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

            <button
              type="button"
              onClick={handleOpenCreate}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1320px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
          {activeTab !== 'packages' &&
            activeTab !== 'hostinger' &&
            (!subscription || subscription.status !== 'active') && (
            <section className="bg-white rounded-xl border border-indigo-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm text-slate-700">
                <span className="font-semibold text-slate-900">Broker Package:</span>{' '}
                {!subscription?.trialUsed
                  ? 'Activate your 15-day free trial or choose 6 Months (₹1,200/-) · 1 Year (₹2,200).'
                  : 'Your trial has ended. Renew with 6 Months (₹1,200/-) or 1 Year (₹2,200).'}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!subscription?.trialUsed && (
                  <button
                    type="button"
                    onClick={() => {
                      void activatePackage(BROKER_PACKAGES[0])
                        .then(() => showToast('15-day free trial activated.'))
                        .catch((err) =>
                          showToast(
                            err instanceof Error ? err.message : 'Unable to activate trial.',
                            true
                          )
                        );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    Activate 15-Day Free Trial
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveTab('packages')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
                >
                  View Plans
                </button>
              </div>
            </section>
          )}

          {/* KPI Summary Row */}
          {activeTab !== 'packages' && activeTab !== 'hostinger' && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500">Total Leads</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {clients.length}
                </p>
              </div>
              <Users className="w-5 h-5 text-slate-400" />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-700">Sellers (Inventory)</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {sellersCount}
                </p>
              </div>
              <Home className="w-5 h-5 text-emerald-600" />
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-sky-700">Buyers (Demand)</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {buyersCount}
                </p>
              </div>
              <Search className="w-5 h-5 text-sky-600" />
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('matches')}
              className="bg-white rounded-xl border border-slate-200 hover:border-indigo-300 p-4 flex items-center justify-between text-left transition-colors"
            >
              <div>
                <p className="text-xs font-medium text-indigo-700">Smart Matches</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-indigo-600 mt-1">
                  {smartMatches.length}
                </p>
              </div>
              <Handshake className="w-5 h-5 text-indigo-600" />
            </button>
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
                <button
                  type="button"
                  onClick={() => setActiveTab('hostinger')}
                  className={`px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                    activeTab === 'hostinger'
                      ? 'bg-white text-slate-900 shadow-sm font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hostinger
                </button>
              </div>

              {activeTab !== 'matches' && activeTab !== 'packages' && activeTab !== 'hostinger' && (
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

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Filter by transaction type"
                      value={dealFilter}
                      onChange={(e) => setDealFilter(e.target.value)}
                      className="flex-1 sm:w-32 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                      className="flex-1 sm:w-32 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                      className="flex-1 sm:w-32 px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
                        className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg whitespace-nowrap"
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
            {activeTab === 'hostinger' ? (
              <HostingerView
                isCloudSynced={isCloudSynced}
                onGoogleSignIn={handleGoogleSignIn}
                onToast={showToast}
              />
            ) : activeTab === 'packages' ? (
              <PackagesView
                subscription={subscription}
                daysRemaining={daysRemaining}
                onActivatePackage={activatePackage}
                onToast={showToast}
              />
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
                <SmartMatchesView matches={smartMatches} />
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
              <ClientTable
                clients={filteredClients}
                onEdit={handleOpenEdit}
                onDuplicateAsActive={(c) => void handleDuplicateAsActive(c)}
                onDelete={setDeleteTarget}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredClients.map((client) => (
                  <ClientCard
                    key={client.id}
                    client={client}
                    onEdit={handleOpenEdit}
                    onDuplicateAsActive={(c) => void handleDuplicateAsActive(c)}
                    onDelete={setDeleteTarget}
                  />
                ))}
              </div>
            )}
          </section>
        </main>
      </div>

      {/* Modals */}
      <ClientModal
        isOpen={modalOpen}
        editingClient={editingClient}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveClient}
        onToast={showToast}
      />

      <DeleteModal
        client={deleteTarget}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />

      <RestoreModal
        pendingRecords={pendingRestore?.records ?? null}
        fileName={pendingRestore?.fileName ?? ''}
        onCancel={() => setPendingRestore(null)}
        onExecute={handleExecuteRestore}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 text-sm font-medium">
          <CheckCircle2
            className={`w-4 h-4 ${
              toast.isError ? 'text-rose-400' : 'text-emerald-400'
            }`}
          />
          <span>{toast.message}</span>
        </div>
      )}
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
