import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Download, ExternalLink, Smartphone, X } from 'lucide-react';

interface PlayStoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  onToast: (message: string, isError?: boolean) => void;
}

const APP_ORIGIN =
  'https://ais-pre-qsnws6wodkduqyyortxkmh-1028192376851.asia-east1.run.app';
const BUBBLEWRAP_INIT_CMD = `npx @bubblewrap/cli init --manifest ${APP_ORIGIN}/manifest.webmanifest && npx @bubblewrap/cli build`;

export const PlayStoreModal: React.FC<PlayStoreModalProps> = ({
  isOpen,
  onClose,
  onToast,
}) => {
  const [shaStatus, setShaStatus] = useState<'checking' | 'placeholder' | 'configured'>('checking');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setShaStatus('checking');
    fetch('/.well-known/assetlinks.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.text() : ''))
      .then((text) => {
        if (cancelled) return;
        if (!text || text.includes('REPLACE_WITH_GOOGLE_PLAY_APP_SIGNING_SHA256_FINGERPRINT')) {
          setShaStatus('placeholder');
        } else {
          setShaStatus('configured');
        }
      })
      .catch(() => {
        if (!cancelled) setShaStatus('placeholder');
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied.`);
    } catch {
      onToast(`Could not copy ${label}.`, true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="play-store-modal-title"
    >
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px]"
        onClick={onClose}
      />

      <div className="relative w-full sm:max-w-xl bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="play-store-modal-title" className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-indigo-600" />
            <span>Google Play Store App Pack</span>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto text-xs text-slate-600">
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              Configured Play Store Package
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
              <div>
                <p className="text-[11px] text-slate-500">Android Package ID</p>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">
                  com.proptrack.crm
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">App Launcher Name</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  PropTrack
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[11px] text-slate-500">Web Manifest URL</p>
                <p className="font-mono text-slate-800 break-all mt-0.5">
                  {APP_ORIGIN}/manifest.webmanifest
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-900">
              Included Play Store Assets
            </p>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-800 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>512×512 Maskable Play Store Icon (PNG)</span>
                </span>
                <a
                  href="/pwa-maskable-512x512.png"
                  download="proptrack-playstore-512x512.png"
                  className="text-indigo-600 hover:text-indigo-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-800 font-medium">
                  {shaStatus === 'configured' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>
                    Digital Asset Links{' '}
                    {shaStatus === 'placeholder'
                      ? '(Needs Play SHA-256)'
                      : shaStatus === 'configured'
                      ? '(SHA-256 Configured)'
                      : '(Checking...)'}
                  </span>
                </span>
                <a
                  href="/.well-known/assetlinks.json"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-indigo-600 hover:text-indigo-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <span>View</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-slate-800 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Offline Service Worker &amp; Standalone Display</span>
                </span>
                <span className="text-emerald-700 font-semibold whitespace-nowrap">Ready</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                Build Android App Bundle (.aab)
              </p>
              <button
                type="button"
                onClick={() => void handleCopy(BUBBLEWRAP_INIT_CMD, 'Bubblewrap CLI command')}
                className="text-indigo-600 hover:text-indigo-700 font-semibold inline-flex items-center gap-1 whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Command</span>
              </button>
            </div>
            <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg font-mono text-[11px] overflow-x-auto">
              {BUBBLEWRAP_INIT_CMD}
            </pre>
            <ol className="space-y-1.5 text-xs text-slate-600 leading-relaxed list-decimal list-inside pt-1">
              <li>
                Package the live Shared App URL into an <span className="font-mono">.aab</span> using <span className="font-semibold text-slate-900">PWABuilder.com</span> or the Bubblewrap command above.
              </li>
              <li>
                Upload the signed <span className="font-mono">.aab</span> to Google Play Console, then copy your Play App Signing <span className="font-mono">SHA-256</span> fingerprint into <span className="font-mono">public/.well-known/assetlinks.json</span> so the browser bar stays hidden.
              </li>
              <li>
                Add the same Play App Signing SHA-256 and shared domain in Firebase Console Authentication settings for seamless Google Sign-In inside the Android app.
              </li>
            </ol>
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
            <a
              href="https://www.pwabuilder.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Open PWABuilder</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
