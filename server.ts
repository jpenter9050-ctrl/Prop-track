import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import express from 'express';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const DISCOVERY_LINK_HEADER = [
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</sitemap.xml>; rel="sitemap"; type="application/xml"',
  '</index.md>; rel="alternate"; type="text/markdown"',
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
  '</.well-known/mcp/server-card.json>; rel="describedby"; type="application/json"',
].join(', ');

const CONTENT_SIGNAL_HEADER = 'search=yes, ai-input=yes, ai-train=no';

const PUBLIC_ORIGIN = 'https://prop.bookflats.in';

const MCP_TOOLS = [
  {
    name: 'get_proptrack_overview',
    description:
      'Returns public overview details for PropTrack Real Estate Broker CRM, including features, authentication policy, and public URLs.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: 'list_broker_packages',
    description:
      'Lists PropTrack broker subscription packages in INR (60-Day Free Trial, Pro 6 Months, Pro 1 Year). Optionally filter by billing_cycle.',
    inputSchema: {
      type: 'object',
      properties: {
        billing_cycle: {
          type: 'string',
          enum: ['all', 'trial', '6m', '1y'],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'get_support_contact',
    description:
      'Returns official PropTrack support contact email, telephone, WhatsApp link, and support page URL.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
] as const;

const MCP_OVERVIEW = {
  name: 'PropTrack — Real Estate Broker CRM',
  url: `${PUBLIC_ORIGIN}/`,
  parentDomain: 'https://bookflats.in/',
  category: 'Real Estate Broker CRM (Web App & Installable Android PWA)',
  androidPackageId: 'com.proptrack.crm',
  authentication: 'Verified Google Sign-In required to access private broker records.',
  pages: {
    home: `${PUBLIC_ORIGIN}/`,
    about: `${PUBLIC_ORIGIN}/about`,
    support: `${PUBLIC_ORIGIN}/support`,
    privacyPolicy: `${PUBLIC_ORIGIN}/privacy-policy`,
    terms: `${PUBLIC_ORIGIN}/terms`,
    refundPolicy: `${PUBLIC_ORIGIN}/refund-policy`,
    llmsTxt: `${PUBLIC_ORIGIN}/llms.txt`,
    llmsFullTxt: `${PUBLIC_ORIGIN}/llms-full.txt`,
    markdownOverview: `${PUBLIC_ORIGIN}/index.md`,
    sitemap: `${PUBLIC_ORIGIN}/sitemap.xml`,
    mcpServerCard: `${PUBLIC_ORIGIN}/.well-known/mcp/server-card.json`,
  },
};

const MCP_PACKAGES = [
  { id: 'trial_60d', cycle: 'trial', name: '60-Day Free Trial', priceInr: 0, durationDays: 60 },
  { id: 'pro_6m', cycle: '6m', name: 'Pro 6 Months', priceInr: 1200, durationDays: 180 },
  { id: 'pro_1y', cycle: '1y', name: 'Pro 1 Year', priceInr: 2200, durationDays: 365 },
];

const MCP_CONTACT = {
  businessName: 'PropTrack',
  email: 'jpenter9050@gmail.com',
  mailtoUrl: 'mailto:jpenter9050@gmail.com',
  telephone: '+91 70392 49050',
  telUrl: 'tel:+917039249050',
  whatsappUrl: 'https://wa.me/917039249050',
  supportPageUrl: `${PUBLIC_ORIGIN}/support`,
  aboutPageUrl: `${PUBLIC_ORIGIN}/about`,
  languages: ['English', 'Hindi'],
};

function prefersMarkdown(acceptHeader: string | undefined): boolean {
  if (!acceptHeader) return false;
  const parts = acceptHeader.split(',').map((entry) => entry.trim().toLowerCase());
  let mdQuality = -1;
  let htmlQuality = -1;
  for (const part of parts) {
    const [mediaType, ...params] = part.split(';').map((s) => s.trim());
    let quality = 1;
    for (const p of params) {
      if (p.startsWith('q=')) {
        const parsed = Number.parseFloat(p.slice(2));
        if (Number.isFinite(parsed)) quality = parsed;
      }
    }
    if (mediaType === 'text/markdown') mdQuality = Math.max(mdQuality, quality);
    if (mediaType === 'text/html') htmlQuality = Math.max(htmlQuality, quality);
  }
  return mdQuality > 0 && mdQuality >= htmlQuality;
}

function resolvePublicFile(filename: string): string | null {
  const baseDir = process.env.NODE_ENV === 'production' ? DIST_DIR : path.resolve(process.cwd(), 'public');
  const candidate = path.resolve(baseDir, filename);
  if (!candidate.startsWith(baseDir + path.sep) && candidate !== baseDir) {
    return null;
  }
  return fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : null;
}

function sendNotFoundPage(res: express.Response): void {
  const notFoundFile = resolvePublicFile('404.html');
  res.status(404);
  if (notFoundFile) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.sendFile(notFoundFile);
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send('404 Not Found');
}

function isAllowedDevMiddlewarePath(req: express.Request): boolean {
  const reqPath = req.path;
  if (reqPath === '/' || reqPath === '/index.html') return true;
  if (reqPath === '/firebase-applet-config.json' && 'import' in req.query) {
    return true;
  }
  if (
    reqPath.startsWith('/@') ||
    reqPath.startsWith('/src/') ||
    reqPath.startsWith('/node_modules/') ||
    reqPath.startsWith('/assets/') ||
    reqPath.startsWith('/__')
  ) {
    return true;
  }
  if (
    reqPath === '/sw.js' ||
    reqPath === '/dev-sw.js' ||
    reqPath === '/registerSW.js' ||
    reqPath === '/manifest.webmanifest' ||
    reqPath === '/favicon.ico' ||
    /^\/workbox-[\w-]+\.js$/.test(reqPath)
  ) {
    return true;
  }
  const relative = reqPath.replace(/^\/+/, '');
  if (!relative) return true;
  return resolvePublicFile(relative) !== null;
}

async function createAppServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Signal', CONTENT_SIGNAL_HEADER);
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });
  app.use((req, res, next) => {
    const acceptEncoding = req.headers['accept-encoding'] || '';
    if (
      process.env.NODE_ENV !== 'production' ||
      req.method === 'HEAD' ||
      typeof acceptEncoding !== 'string' ||
      !acceptEncoding.includes('gzip')
    ) {
      next();
      return;
    }

    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);
    const chunks: Buffer[] = [];
    let bypassed = false;

    const shouldCompress = () => {
      if (res.getHeader('Content-Encoding')) return false;
      const contentType = String(res.getHeader('Content-Type') || '');
      return /^(text\/|application\/(javascript|json|linkset\+json|xml|manifest\+json)|image\/svg\+xml)/i.test(
        contentType
      );
    };

    res.write = ((chunk: unknown, encoding?: unknown, cb?: unknown) => {
      if (bypassed) {
        return originalWrite(chunk as Buffer, encoding as BufferEncoding, cb as (err?: Error | null) => void);
      }
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'));
      }
      if (typeof cb === 'function') cb();
      return true;
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: unknown, cb?: unknown) => {
      if (bypassed) {
        return originalEnd(chunk as Buffer, encoding as BufferEncoding, cb as () => void);
      }
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), typeof encoding === 'string' ? (encoding as BufferEncoding) : 'utf8'));
      }
      const raw = Buffer.concat(chunks);
      if (raw.length < 1024 || !shouldCompress()) {
        bypassed = true;
        return originalEnd(raw, cb as () => void);
      }
      zlib.gzip(raw, (err, compressed) => {
        bypassed = true;
        if (err) {
          originalEnd(raw, cb as () => void);
          return;
        }
        res.setHeader('Content-Encoding', 'gzip');
        res.append('Vary', 'Accept-Encoding');
        res.removeHeader('Content-Length');
        res.setHeader('Content-Length', compressed.length);
        originalEnd(compressed, cb as () => void);
      });
      return res;
    }) as typeof res.end;

    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 400) {
      if (req.path === '/mcp') {
        res.status(400).json({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Invalid JSON payload.' },
        });
        return;
      }
      res.status(400).json({ error: 'Invalid JSON payload.' });
      return;
    }
    if (err && typeof err === 'object' && 'status' in err && (err as { status?: number }).status === 413) {
      res.status(413).json({ error: 'Payload too large.' });
      return;
    }
    next(err);
  });

  app.get(['/', '/index.html'], (req, res, next) => {
    res.setHeader('Link', DISCOVERY_LINK_HEADER);
    res.append('Vary', 'Accept');
    if (prefersMarkdown(req.headers.accept)) {
      const mdFile = resolvePublicFile('index.md');
      if (mdFile) {
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.sendFile(mdFile);
        return;
      }
    }
    next();
  });

  app.get('/favicon.ico', (_req, res, next) => {
    const iconFile = resolvePublicFile('icon.svg');
    if (!iconFile) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'image/svg+xml');
    res.sendFile(iconFile);
  });

  app.get('/.well-known/api-catalog', (_req, res, next) => {
    const catalogFile = resolvePublicFile(path.join('.well-known', 'api-catalog'));
    if (!catalogFile) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'application/linkset+json; charset=utf-8');
    res.setHeader('Link', DISCOVERY_LINK_HEADER);
    res.sendFile(catalogFile);
  });

  app.get('/.well-known/mcp/server-card.json', (_req, res, next) => {
    const cardFile = resolvePublicFile(path.join('.well-known', 'mcp', 'server-card.json'));
    if (!cardFile) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Link', DISCOVERY_LINK_HEADER);
    res.sendFile(cardFile);
  });

  app.get('/mcp', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
      name: 'in.bookflats.prop/proptrack',
      version: '1.0.0',
      protocolVersion: '2025-06-18',
      serverCard: `${PUBLIC_ORIGIN}/.well-known/mcp/server-card.json`,
      capabilities: { tools: { listChanged: false } },
      tools: MCP_TOOLS,
    });
  });

  app.options('/mcp', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.status(204).end();
  });

  app.post('/mcp', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const rawBody: unknown = req.body;
    const isPlainBody = rawBody !== null && typeof rawBody === 'object' && !Array.isArray(rawBody);
    const body = isPlainBody
      ? (rawBody as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown })
      : null;
    const rawId = body && Object.prototype.hasOwnProperty.call(body, 'id') ? body.id : null;
    const id =
      typeof rawId === 'string' || typeof rawId === 'number' || rawId === null ? rawId : null;
    const method = typeof body?.method === 'string' ? body.method : '';

    if (!body || body.jsonrpc !== '2.0' || !method) {
      res.status(400).json({
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
      return;
    }

    if (method === 'notifications/initialized') {
      res.status(202).end();
      return;
    }

    if (method === 'ping') {
      res.json({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-06-18',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'in.bookflats.prop/proptrack', version: '1.0.0' },
        },
      });
      return;
    }

    if (method === 'tools/list') {
      res.json({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
      return;
    }

    if (method === 'tools/call') {
      const params =
        body.params !== null && typeof body.params === 'object' && !Array.isArray(body.params)
          ? (body.params as Record<string, unknown>)
          : {};
      const toolName = typeof params.name === 'string' ? params.name : '';
      const args =
        params.arguments !== null &&
        typeof params.arguments === 'object' &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (toolName === 'get_proptrack_overview') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(MCP_OVERVIEW, null, 2) }],
          },
        });
        return;
      }

      if (toolName === 'list_broker_packages') {
        const cycle = typeof args.billing_cycle === 'string' ? args.billing_cycle : 'all';
        if (cycle !== 'all' && cycle !== 'trial' && cycle !== '6m' && cycle !== '1y') {
          res.json({
            jsonrpc: '2.0',
            id,
            result: {
              isError: true,
              content: [{ type: 'text', text: JSON.stringify({ error: 'Invalid billing_cycle.' }) }],
            },
          });
          return;
        }
        const packages = cycle === 'all' ? MCP_PACKAGES : MCP_PACKAGES.filter((p) => p.cycle === cycle);
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify({ currency: 'INR', packages }, null, 2) }],
          },
        });
        return;
      }

      if (toolName === 'get_support_contact') {
        res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(MCP_CONTACT, null, 2) }],
          },
        });
        return;
      }

      res.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: ${toolName.slice(0, 64)}` },
      });
      return;
    }

    res.json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method.slice(0, 64)}` },
    });
  });

  app.get('/index.md', (_req, res, next) => {
    const mdFile = resolvePublicFile('index.md');
    if (!mdFile) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.sendFile(mdFile);
  });

  const publicPages: Record<string, string> = {
    '/about': 'about.html',
    '/privacy-policy': 'privacy-policy.html',
    '/terms': 'terms.html',
    '/refund-policy': 'refund-policy.html',
    '/support': 'support.html',
  };
  for (const [routePath, fileName] of Object.entries(publicPages)) {
    app.get(routePath, (_req, res, next) => {
      const htmlFile = resolvePublicFile(fileName);
      if (!htmlFile) {
        next();
        return;
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.sendFile(htmlFile);
    });
  }

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(disableHmr ? { hmr: false, ws: false } : { ws: { server: httpServer } }),
      },
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-client-websocket',
              transform(code, id) {
                const normalizedId = id.replace(/\\/g, '/').split('?')[0];
                if (normalizedId.endsWith('/vite/dist/client/client.mjs')) {
                  return {
                    code: code
                      .replace(
                        'transport.connect(createHMRHandler(handleMessage));',
                        '/* HMR disabled: WebSocket connect skipped */'
                      )
                      .replace(
                        'else throw new SendBeforeConnectError("send was called before connect");',
                        'else return; /* HMR disabled: no-op send */'
                      )
                      .replace(
                        'else throw new SendBeforeConnectError("invoke was called before connect");',
                        'else return; /* HMR disabled: no-op invoke */'
                      ),
                    map: null,
                  };
                }
                return null;
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use((req, res, next) => {
      if ((req.method === 'GET' || req.method === 'HEAD') && !isAllowedDevMiddlewarePath(req)) {
        sendNotFoundPage(res);
        return;
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    app.use('/.well-known', express.static(path.join(DIST_DIR, '.well-known'), { dotfiles: 'allow' }));
    app.use(
      '/assets',
      express.static(path.join(DIST_DIR, 'assets'), {
        dotfiles: 'deny',
        maxAge: '365d',
        immutable: true,
      })
    );
    app.use(
      express.static(DIST_DIR, {
        dotfiles: 'deny',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (/\.(png|svg|ico|webp|woff2?)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000');
          }
        },
      })
    );
    app.use((_req, res) => {
      sendNotFoundPage(res);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PropTrack server listening on http://0.0.0.0:${PORT}`);
  });
}

void createAppServer();
