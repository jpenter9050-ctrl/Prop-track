import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const DISCOVERY_LINK_HEADER = [
  '</llms.txt>; rel="describedby"; type="text/plain"',
  '</sitemap.xml>; rel="sitemap"; type="application/xml"',
  '</index.md>; rel="alternate"; type="text/markdown"',
  '</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"',
].join(', ');

const CONTENT_SIGNAL_HEADER = 'search=yes, ai-input=yes, ai-train=no';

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
  const candidate = path.join(baseDir, filename);
  return fs.existsSync(candidate) ? candidate : null;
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
  app.use(express.json({ limit: '64kb' }));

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

  app.get('/index.md', (_req, res, next) => {
    const mdFile = resolvePublicFile('index.md');
    if (!mdFile) {
      next();
      return;
    }
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.sendFile(mdFile);
  });

  const legalPages: Record<string, string> = {
    '/privacy-policy': 'privacy-policy.html',
    '/terms': 'terms.html',
    '/refund-policy': 'refund-policy.html',
    '/support': 'support.html',
  };
  for (const [routePath, fileName] of Object.entries(legalPages)) {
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
    app.use(vite.middlewares);
  } else {
    app.use('/.well-known', express.static(path.join(DIST_DIR, '.well-known'), { dotfiles: 'allow' }));
    app.use(express.static(DIST_DIR, { dotfiles: 'deny' }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(DIST_DIR, 'index.html');
      if (!fs.existsSync(indexFile)) {
        res.status(503).send('Production build missing. Run "npm run build" first.');
        return;
      }
      res.setHeader('Link', DISCOVERY_LINK_HEADER);
      res.append('Vary', 'Accept');
      res.sendFile(indexFile);
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`PropTrack server listening on http://0.0.0.0:${PORT}`);
  });
}

void createAppServer();
