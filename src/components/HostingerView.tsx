import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Globe,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { auth } from '../lib/firebase';

interface HostingerConfigStatus {
  configured: boolean;
  appUrl: string;
  firebaseProjectId: string;
  firebaseAuthDomain: string;
}

interface HostingerWebsite {
  id?: string | number;
  domain?: string;
  type?: string;
  status?: string;
  vhost?: string;
  is_enabled?: boolean;
  created_at?: string;
}

interface HostingerDomain {
  id?: string | number;
  domain?: string;
  status?: string;
  expires_at?: string;
  is_privacy_protection_enabled?: boolean;
}

interface HostingerDnsRecord {
  name?: string;
  type?: string;
  ttl?: number;
  records?: Array<{ content?: string; is_disabled?: boolean }>;
  content?: string;
}

interface DomainVerificationResult {
  domain: string;
  dnsResolved: boolean;
  ipv4: string[];
  cnames: string[];
  httpsReachable: boolean;
  httpStatus: number | null;
  note: string;
}

interface HostingerViewProps {
  isCloudSynced: boolean;
  onGoogleSignIn: () => Promise<void>;
  onToast: (message: string, isError?: boolean) => void;
}

const DOMAIN_PATTERN =
  /^(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

export function HostingerView({
  isCloudSynced,
  onGoogleSignIn,
  onToast,
}: HostingerViewProps) {
  const [config, setConfig] = useState<HostingerConfigStatus | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [websites, setWebsites] = useState<HostingerWebsite[]>([]);
  const [domains, setDomains] = useState<HostingerDomain[]>([]);
  const [overviewWarnings, setOverviewWarnings] = useState<string[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState('');

  const [selectedDnsDomain, setSelectedDnsDomain] = useState<string>('');
  const [dnsRecords, setDnsRecords] = useState<HostingerDnsRecord[]>([]);
  const [loadingDns, setLoadingDns] = useState(false);
  const [dnsError, setDnsError] = useState('');

  const [checkDomainInput, setCheckDomainInput] = useState('');
  const [checkingDomain, setCheckingDomain] = useState(false);
  const [verificationResult, setVerificationResult] = useState<DomainVerificationResult | null>(null);

  const [copiedKey, setCopiedKey] = useState<string>('');

  const fetchConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await fetch('/api/hostinger/config');
      if (res.ok) {
        const data = (await res.json()) as HostingerConfigStatus;
        setConfig(data);
      }
    } catch {
      // Ignore network hiccup; view falls back cleanly
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  const getAuthToken = async (): Promise<string | null> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return null;
    return currentUser.getIdToken();
  };

  const fetchOverview = useCallback(async () => {
    const token = await getAuthToken();
    if (!token) return;

    setLoadingOverview(true);
    setOverviewError('');
    try {
      const res = await fetch('/api/hostinger/overview', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json()) as {
        websites?: HostingerWebsite[];
        domains?: HostingerDomain[];
        warnings?: string[];
        error?: string;
      };
      if (!res.ok) {
        setOverviewError(payload.error || 'Could not load Hostinger sites.');
        return;
      }
      setWebsites(payload.websites || []);
      setDomains(payload.domains || []);
      setOverviewWarnings(payload.warnings || []);
    } catch {
      setOverviewError('Network error while connecting to Hostinger proxy.');
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void fetchConfig();
  }, [fetchConfig]);

  useEffect(() => {
    if (isCloudSynced && config?.configured) {
      void fetchOverview();
    }
  }, [config?.configured, fetchOverview, isCloudSynced]);

  const handleLoadDns = async (domain: string) => {
    const cleaned = domain.trim().toLowerCase().replace(/\.$/, '');
    if (!DOMAIN_PATTERN.test(cleaned)) {
      onToast('Enter a valid domain name first.', true);
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      onToast('Sign in with Google first to inspect DNS zones.', true);
      return;
    }

    setSelectedDnsDomain(cleaned);
    setLoadingDns(true);
    setDnsError('');
    try {
      const res = await fetch(`/api/hostinger/dns/${encodeURIComponent(cleaned)}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = (await res.json()) as {
        records?: HostingerDnsRecord[];
        error?: string;
      };
      if (!res.ok) {
        setDnsRecords([]);
        setDnsError(payload.error || 'Unable to load DNS records.');
        return;
      }
      setDnsRecords(payload.records || []);
    } catch {
      setDnsError('Failed to fetch DNS zone records.');
    } finally {
      setLoadingDns(false);
    }
  };

  const handleVerifyDomain = async (domainToTest: string) => {
    const cleaned = domainToTest.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!DOMAIN_PATTERN.test(cleaned)) {
      onToast('Enter a valid domain (for example, crm.yourdomain.com).', true);
      return;
    }

    const token = await getAuthToken();
    if (!token) {
      onToast('Sign in with Google to run live domain verification.', true);
      return;
    }

    setCheckDomainInput(cleaned);
    setCheckingDomain(true);
    try {
      const res = await fetch('/api/hostinger/verify-domain', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ domain: cleaned }),
      });
      const payload = (await res.json()) as DomainVerificationResult & { error?: string };
      if (!res.ok) {
        onToast(payload.error || 'Domain verification failed.', true);
        return;
      }
      setVerificationResult(payload);
      onToast(payload.httpsReachable ? `${cleaned} is live on HTTPS.` : `${cleaned} checked.`);
    } catch {
      onToast('Could not verify domain reachability.', true);
    } finally {
      setCheckingDomain(false);
    }
  };

  const handleCopyText = async (key: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onToast(`${label} copied.`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? '' : prev));
      }, 2000);
    } catch {
      onToast(`Unable to copy ${label}.`, true);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Connection Status */}
      <section className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                Hostinger Hosting &amp; Custom Domain
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Connect your Hostinger account to view live websites, inspect DNS zones, and publish PropTrack to <span className="font-mono text-xs text-slate-800">public_html/</span> or Node hosting.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <span
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                loadingConfig
                  ? 'bg-slate-50 border-slate-200 text-slate-600'
                  : config?.configured
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              {loadingConfig
                ? 'Checking server config...'
                : config?.configured
                ? 'Hostinger Token Active'
                : 'Token Setup Needed'}
            </span>

            {isCloudSynced && config?.configured && (
              <button
                type="button"
                onClick={() => void fetchOverview()}
                disabled={loadingOverview}
                className="px-3.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingOverview ? 'animate-spin' : ''}`} />
                <span>Refresh Account</span>
              </button>
            )}
          </div>
        </div>

        {/* Setup Requirements Banner */}
        {(!isCloudSynced || !config?.configured) && (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Server API Secret
              </p>
              <p className="text-sm text-slate-700">
                Generate a token in <span className="font-semibold">Hostinger hPanel → Profile → API</span>, then save it as{' '}
                <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200 text-slate-900">
                  HOSTINGER_API_TOKEN
                </code>{' '}
                inside <span className="font-semibold">Settings → Secrets</span>.
              </p>
              <a
                href="https://hpanel.hostinger.com/profile/api"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 pt-1"
              >
                <span>Open Hostinger hPanel API</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Broker Authentication
              </p>
              {isCloudSynced ? (
                <p className="text-sm text-emerald-700 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Google account signed in. Live Hostinger requests authorized.</span>
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-slate-700">
                    Sign in with Google so the server can verify your broker session before calling Hostinger.
                  </p>
                  <button
                    type="button"
                    onClick={() => void onGoogleSignIn()}
                    className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors"
                  >
                    Sign in with Google
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Live Hostinger Account Overview */}
      {isCloudSynced && config?.configured && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Websites */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Server className="w-4 h-4 text-indigo-600" />
                <span>Hostinger Websites ({websites.length})</span>
              </h3>
            </div>

            {overviewError && (
              <div className="p-3 rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{overviewError}</span>
              </div>
            )}

            {overviewWarnings.length > 0 && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                {overviewWarnings.join(' · ')}
              </p>
            )}

            {websites.length === 0 && !loadingOverview && !overviewError ? (
              <p className="text-sm text-slate-500 py-4">
                No websites returned for this Hostinger token yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {websites.map((site, idx) => {
                  const domainName = site.domain || site.vhost || `Site #${idx + 1}`;
                  return (
                    <div
                      key={String(site.id ?? domainName)}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate font-mono">
                          {domainName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {site.type || 'Hosting'} ·{' '}
                          <span className="text-slate-700 font-medium">
                            {site.status || (site.is_enabled ? 'Active' : 'Configured')}
                          </span>
                        </p>
                      </div>
                      {site.domain && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleLoadDns(site.domain!)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                          >
                            DNS Records
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleVerifyDomain(site.domain!)}
                            className="px-2.5 py-1.5 rounded-md bg-indigo-50 hover:bg-indigo-100 text-xs font-semibold text-indigo-700"
                          >
                            Check Live
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Domains */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="w-4 h-4 text-emerald-600" />
              <span>Domain Portfolio ({domains.length})</span>
            </h3>

            {domains.length === 0 && !loadingOverview && !overviewError ? (
              <p className="text-sm text-slate-500 py-4">
                No domains found in your Hostinger portfolio.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                {domains.map((dom, idx) => {
                  const domainName = dom.domain || `Domain #${idx + 1}`;
                  return (
                    <div
                      key={String(dom.id ?? domainName)}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-white"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate font-mono">
                          {domainName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {dom.status || 'Active'}
                          {dom.expires_at ? ` · Expires ${dom.expires_at.slice(0, 10)}` : ''}
                        </p>
                      </div>
                      {dom.domain && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleLoadDns(dom.domain!)}
                            className="px-2.5 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                          >
                            Inspect DNS
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleVerifyDomain(dom.domain!)}
                            className="px-2.5 py-1.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700"
                          >
                            Verify SSL
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* DNS Records Inspector */}
      {selectedDnsDomain && (
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">
              DNS Zone Records — <span className="font-mono text-indigo-700">{selectedDnsDomain}</span>
            </h3>
            <button
              type="button"
              onClick={() => void handleLoadDns(selectedDnsDomain)}
              disabled={loadingDns}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              {loadingDns ? 'Loading...' : 'Reload'}
            </button>
          </div>

          {dnsError ? (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {dnsError}
            </p>
          ) : loadingDns ? (
            <p className="text-xs text-slate-500 py-2">Loading DNS records from Hostinger...</p>
          ) : dnsRecords.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">No DNS records returned for this zone.</p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Type</th>
                    <th className="px-3 py-2 font-semibold">Host</th>
                    <th className="px-3 py-2 font-semibold">Value</th>
                    <th className="px-3 py-2 font-semibold">TTL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {dnsRecords.map((rec, i) => {
                    const valueText =
                      rec.records?.map((r) => r.content).filter(Boolean).join(', ') ||
                      rec.content ||
                      '—';
                    return (
                      <tr key={`${rec.type || 'REC'}-${rec.name || i}-${i}`}>
                        <td className="px-3 py-2 font-semibold text-indigo-700">
                          {rec.type || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-900">{rec.name || '@'}</td>
                        <td className="px-3 py-2 text-slate-600 break-all">{valueText}</td>
                        <td className="px-3 py-2 text-slate-500 tabular-nums">
                          {rec.ttl ?? '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Custom Domain Reachability Verifier & Deploy Kit */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Live Domain Check */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600" />
              <span>Verify Hostinger Custom Domain</span>
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Check public DNS propagation and HTTPS status after pointing your Hostinger domain or subdomain.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerifyDomain(checkDomainInput);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              type="text"
              value={checkDomainInput}
              onChange={(e) => setCheckDomainInput(e.target.value)}
              placeholder="e.g. crm.yourdomain.com"
              className="flex-1 px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={checkingDomain || !isCloudSynced}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              {checkingDomain ? 'Checking...' : 'Check Domain'}
            </button>
          </form>

          {!isCloudSynced && (
            <p className="text-xs text-slate-500">
              Sign in with Google above to verify custom domains.
            </p>
          )}

          {verificationResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-900">
                  {verificationResult.domain}
                </span>
                <span
                  className={`font-semibold ${
                    verificationResult.httpsReachable
                      ? 'text-emerald-700'
                      : verificationResult.dnsResolved
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {verificationResult.httpsReachable
                    ? `Live HTTPS (${verificationResult.httpStatus})`
                    : verificationResult.dnsResolved
                    ? 'DNS Active'
                    : 'Not Resolving'}
                </span>
              </div>
              <p className="text-slate-600">{verificationResult.note}</p>
              {verificationResult.ipv4.length > 0 && (
                <p className="font-mono text-slate-700">
                  A: {verificationResult.ipv4.join(', ')}
                </p>
              )}
              {verificationResult.cnames.length > 0 && (
                <p className="font-mono text-slate-700">
                  CNAME: {verificationResult.cnames.join(', ')}
                </p>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-slate-200 text-xs text-slate-600 space-y-1">
            <p className="font-semibold text-slate-800">Google Sign-In Domain Checklist</p>
            <p>
              After connecting your Hostinger domain, add it under{' '}
              <span className="font-semibold">
                Firebase Console → Authentication → Settings → Authorized domains
              </span>{' '}
              for project{' '}
              <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">
                {config?.firebaseProjectId || 'caramel-blend-7drm3'}
              </code>
              .
            </p>
          </div>
        </div>

        {/* Deployment Tools */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Terminal className="w-4 h-4 text-slate-700" />
                <span>Deploy to Hostinger</span>
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                SPA routing (<code className="font-mono">public/.htaccess</code>) is bundled automatically inside <code className="font-mono">dist/</code> on build.
              </p>
            </div>
            <a
              href="/api/hostinger/htaccess"
              download=".htaccess"
              className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>.htaccess</span>
            </a>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Option A — Hostinger Web Hosting (public_html)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      'build',
                      'npm run build',
                      'Build command'
                    )
                  }
                  className="text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 font-medium"
                >
                  {copiedKey === 'build' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-2 overflow-x-auto">
                npm run build
              </pre>
              <p className="text-slate-600">
                Upload the contents of <code className="font-mono">dist/</code> (including{' '}
                <code className="font-mono">.htaccess</code>) into{' '}
                <code className="font-mono">public_html/</code> in Hostinger File Manager or run{' '}
                <code className="font-mono">npx hostinger up</code>.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">
                  Option B — Hostinger Node.js / VPS Hosting
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(
                      'start',
                      'npm install && npm run build && NODE_ENV=production npm start',
                      'Node deploy command'
                    )
                  }
                  className="text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 font-medium"
                >
                  {copiedKey === 'start' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>Copy</span>
                </button>
              </div>
              <pre className="font-mono text-[11px] text-slate-800 bg-white border border-slate-200 rounded px-2.5 py-2 overflow-x-auto">
                npm install &amp;&amp; npm run build &amp;&amp; NODE_ENV=production npm start
              </pre>
              <p className="text-slate-600">
                Set <code className="font-mono">HOSTINGER_API_TOKEN</code> in your Hostinger Node app environment variables to keep server-side Hostinger integration active in production.
              </p>
            </div>

            <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1.5">
              <p className="font-semibold text-amber-900">
                Fixing 403 Forbidden on Hostinger Preview
              </p>
              <ul className="list-disc pl-4 space-y-1 text-amber-900/90">
                <li>
                  Upload the <strong>files inside</strong> <code className="font-mono">dist/</code> directly into <code className="font-mono">public_html/</code> so <code className="font-mono">public_html/index.html</code> exists (do not upload a <code className="font-mono">public_html/dist/</code> subfolder).
                </li>
                <li>
                  Include the updated <code className="font-mono">.htaccess</code> above (sets <code className="font-mono">DirectoryIndex index.html</code>).
                </li>
                <li>
                  In Hostinger hPanel, run <strong>Fix File Ownership</strong> (folders <code className="font-mono">755</code>, files <code className="font-mono">644</code>) and test in a private browser window.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
