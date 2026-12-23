import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { app, scoutingEngine } from './src/server/apiApp.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const PORT = 3000;

async function startServer() {
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      const assetsPath = path.resolve(distPath, 'assets');
      if (fs.existsSync(assetsPath)) {
        app.use(
          '/assets',
          express.static(assetsPath, {
            maxAge: '365d',
            immutable: true,
            etag: true,
          })
        );
      }
      app.use(
        express.static(distPath, {
          maxAge: '5m',
          etag: true,
          setHeaders(res, filePath) {
            if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 RadarNBA Server running on http://0.0.0.0:${PORT}`);
    if (typeof scoutingEngine?.startAutoDailyChronicleScheduler === 'function') {
      scoutingEngine.startAutoDailyChronicleScheduler();
    }
  });

  const gracefulShutdown = (signal: string) => {
    console.log(`[RadarNBA] ${signal} received, closing HTTP server...`);
    httpServer.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5000).unref();
  };

  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

export default app;
