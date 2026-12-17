import 'dotenv/config';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

interface FirebaseAppletConfig {
  apiKey?: string;
  projectId?: string;
  authDomain?: string;
}

interface VerifiedUser {
  uid: string;
  email: string;
}

interface AuthenticatedRequest extends Request {
  verifiedUser?: VerifiedUser;
}

const PORT = Number(process.env.PORT) || 3000;
const HOSTINGER_API_BASE = 'https://developers.hostinger.com';
const DOMAIN_REGEX =
  /^(?=.{4,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const DIST_DIR = path.resolve(process.cwd(), 'dist');

function loadFirebaseConfig(): FirebaseAppletConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      return JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseAppletConfig;
    }
  } catch {
    // Config missing or unreadable; protected routes will reject requests safely.
  }
  return {};
}

const firebaseConfig = loadFirebaseConfig();

function normalizeDomain(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase().replace(/\.$/, '');
  if (!DOMAIN_REGEX.test(cleaned)) return null;
  return cleaned;
}

function isDisallowedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isDisallowedIp(address: string): boolean {
  const ip = address.trim().toLowerCase();
  const version = net.isIP(ip);
  if (version === 4) {
    return isDisallowedIpv4(ip);
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      return isDisallowedIpv4(ip.slice(7));
    }
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true;
    }
    return false;
  }
  return true;
}

async function verifyFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in with Google to access Hostinger account features.' });
    return;
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  const apiKey = firebaseConfig.apiKey;
  if (!apiKey) {
    res.status(503).json({ error: 'Authentication configuration is unavailable.' });
    return;
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const payload = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId || !user.emailVerified) {
      res.status(403).json({ error: 'A verified Google account is required.' });
      return;
    }

    req.verifiedUser = {
      uid: user.localId,
      email: user.email || '',
    };
    next();
  } catch {
    res.status(502).json({ error: 'Could not verify authentication status.' });
  }
}

function getHostingerToken(): string {
  const raw = process.env.HOSTINGER_API_TOKEN || '';
  return raw
    .trim()
    .replace(/^['"]|['"]$/g, '')
    .replace(/^Bearer\s+/i, '')
    .trim();
}

async function fetchHostingerApi(endpointPath: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const token = getHostingerToken();
  if (!token) {
    return {
      ok: false,
      status: 503,
      data: { error: 'HOSTINGER_API_TOKEN is not configured in server environment.' },
    };
  }

  const upstreamRes = await fetch(`${HOSTINGER_API_BASE}${endpointPath}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'Mozilla/5.0 (compatible; PropTrackCRM/1.0)',
    },
    signal: AbortSignal.timeout(10000),
  });

  const text = await upstreamRes.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text.slice(0, 300) };
  }

  return {
    ok: upstreamRes.ok,
    status: upstreamRes.status,
    data: parsed,
  };
}

function normalizeHostingerList(data: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(data)) {
    return data.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.data)) {
      return obj.data.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
    }
  }
  return [];
}

async function createAppServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/hostinger/config', (_req, res) => {
    res.json({
      configured: Boolean(getHostingerToken()),
      appUrl: process.env.APP_URL || '',
      firebaseProjectId: firebaseConfig.projectId || '',
      firebaseAuthDomain: firebaseConfig.authDomain || '',
    });
  });

  app.get('/api/hostinger/htaccess', (_req, res) => {
    const htaccessPath = path.resolve(PUBLIC_DIR, '.htaccess');
    if (!htaccessPath.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(htaccessPath)) {
      res.status(404).json({ error: '.htaccess template not found.' });
      return;
    }
    res.download(htaccessPath, '.htaccess', { dotfiles: 'allow' });
  });

  app.get('/api/hostinger/overview', verifyFirebaseAuth, async (_req, res) => {
    if (!getHostingerToken()) {
      res.status(503).json({
        error: 'HOSTINGER_API_TOKEN is missing. Add it under Settings -> Secrets to load live Hostinger sites and domains.',
      });
      return;
    }

    try {
      const [websitesRes, domainsRes] = await Promise.all([
        fetchHostingerApi('/api/hosting/v1/websites'),
        fetchHostingerApi('/api/domains/v1/portfolio'),
      ]);

      if (websitesRes.status === 401 || domainsRes.status === 401) {
        res.status(401).json({
          error: 'Hostinger API rejected the configured HOSTINGER_API_TOKEN. Check that your hPanel API token is active and copied without quotes or a "Bearer " prefix.',
        });
        return;
      }

      if (websitesRes.status === 403 && domainsRes.status === 403) {
        res.status(403).json({
          error: 'Hostinger API returned 403 Forbidden. Generate a fresh token in Hostinger hPanel -> Profile -> API with Hosting and Domains permissions and update HOSTINGER_API_TOKEN.',
        });
        return;
      }

      const websites = websitesRes.ok ? normalizeHostingerList(websitesRes.data) : [];
      const domains = domainsRes.ok ? normalizeHostingerList(domainsRes.data) : [];

      res.json({
        websites,
        domains,
        warnings: [
          ...(!websitesRes.ok ? [`Websites API returned HTTP ${websitesRes.status}`] : []),
          ...(!domainsRes.ok ? [`Domains API returned HTTP ${domainsRes.status}`] : []),
        ],
      });
    } catch {
      res.status(502).json({ error: 'Unable to reach Hostinger API right now.' });
    }
  });

  app.get('/api/hostinger/dns/:domain', verifyFirebaseAuth, async (req, res) => {
    const domain = normalizeDomain(req.params.domain);
    if (!domain) {
      res.status(400).json({ error: 'Enter a valid domain name (for example, crm.example.com).' });
      return;
    }

    if (!getHostingerToken()) {
      res.status(503).json({ error: 'HOSTINGER_API_TOKEN is not configured.' });
      return;
    }

    try {
      const dnsRes = await fetchHostingerApi(
        `/api/dns/v1/zones/${encodeURIComponent(domain)}/records`
      );

      if (!dnsRes.ok) {
        const message =
          dnsRes.status === 404
            ? `No Hostinger DNS zone found for ${domain}.`
            : `Hostinger DNS API returned HTTP ${dnsRes.status}.`;
        res.status(dnsRes.status).json({ error: message });
        return;
      }

      res.json({
        domain,
        records: normalizeHostingerList(dnsRes.data),
      });
    } catch {
      res.status(502).json({ error: 'Failed to retrieve DNS records from Hostinger.' });
    }
  });

  app.post('/api/hostinger/verify-domain', verifyFirebaseAuth, async (req, res) => {
    const domain = normalizeDomain((req.body as { domain?: unknown } | undefined)?.domain);
    if (!domain) {
      res.status(400).json({ error: 'Enter a valid public domain name (for example, crm.yourdomain.com).' });
      return;
    }

    try {
      const lookedUp = await dns.lookup(domain, { all: true });
      if (lookedUp.length === 0) {
        res.json({
          domain,
          dnsResolved: false,
          ipv4: [],
          cnames: [],
          httpsReachable: false,
          httpStatus: null,
          note: 'No DNS A/AAAA records found yet.',
        });
        return;
      }

      if (lookedUp.some((entry) => isDisallowedIp(entry.address))) {
        res.status(400).json({ error: 'Domain resolves to a non-public IP address and cannot be checked.' });
        return;
      }

      const [ipv4Result, cnameResult] = await Promise.allSettled([
        dns.resolve4(domain),
        dns.resolveCname(domain),
      ]);

      const ipv4 = ipv4Result.status === 'fulfilled' ? ipv4Result.value : [];
      const cnames = cnameResult.status === 'fulfilled' ? cnameResult.value : [];

      let httpStatus: number | null = null;
      let httpsReachable = false;
      let note = 'DNS resolves cleanly.';

      try {
        const probeHeaders = {
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'User-Agent': 'Mozilla/5.0 (compatible; PropTrackDomainCheck/1.0)',
        };
        let probeRes = await fetch(`https://${domain}/`, {
          method: 'HEAD',
          headers: probeHeaders,
          redirect: 'manual',
          signal: AbortSignal.timeout(5000),
        });
        if (probeRes.status === 403 || probeRes.status === 405) {
          probeRes = await fetch(`https://${domain}/`, {
            method: 'GET',
            headers: probeHeaders,
            redirect: 'manual',
            signal: AbortSignal.timeout(5000),
          });
          await probeRes.body?.cancel();
        }
        httpStatus = probeRes.status;
        httpsReachable = probeRes.status >= 200 && probeRes.status < 400;
        if (httpsReachable) {
          note = 'HTTPS endpoint responded cleanly.';
        } else if (probeRes.status === 403) {
          note =
            'HTTPS returned 403 Forbidden. Make sure dist/ contents (index.html, assets/, .htaccess) are placed directly inside public_html/ and run Fix File Ownership in Hostinger hPanel.';
        } else {
          note = `HTTPS responded with status ${probeRes.status}.`;
        }
      } catch {
        note = 'DNS is active, but the HTTPS site did not respond yet (check SSL or propagation).';
      }

      res.json({
        domain,
        dnsResolved: true,
        ipv4,
        cnames,
        httpsReachable,
        httpStatus,
        note,
      });
    } catch {
      res.json({
        domain,
        dnsResolved: false,
        ipv4: [],
        cnames: [],
        httpsReachable: false,
        httpStatus: null,
        note: 'DNS lookup failed. Records may still be propagating.',
      });
    }
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(DIST_DIR));
    app.get('*', (_req, res) => {
      const indexFile = path.join(DIST_DIR, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(503).send('Production build missing. Run "npm run build" first.');
        return;
      }
      res.sendFile(indexFile);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PropTrack server listening on http://0.0.0.0:${PORT}`);
  });
}

void createAppServer();
