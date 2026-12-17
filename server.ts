import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const PORT = Number(process.env.PORT) || 3000;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

async function createAppServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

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
