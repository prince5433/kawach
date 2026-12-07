import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import authRoutes from './routes/authRoutes.js';
import fileRoutes from './routes/fileRoutes.js';
import printRoutes from './routes/printRoutes.js';

const defaultFrontendDirectory = fileURLToPath(new URL('../client/dist/', import.meta.url));

export function createApp({
  serveFrontend = process.env.NODE_ENV === 'production',
  frontendDirectory = defaultFrontendDirectory,
} = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan('tiny'));

  app.get('/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ status: connected ? 'ok' : 'database unavailable' });
  });
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/file', fileRoutes);
  app.use('/api/v1/print', printRoutes);
  // Unknown API URLs must never fall through to the React HTML page.
  app.use('/api', (req, res) => res.status(404).json({ message: 'API endpoint not found' }));

  if (serveFrontend) {
    const index = path.join(frontendDirectory, 'index.html');
    if (!existsSync(index)) throw new Error('Frontend build missing. Run npm run build in client first.');
    app.use(express.static(frontendDirectory));
    // Direct QR links and browser refreshes must reach React Router.
    app.get('*', (req, res, next) => {
      if (path.extname(req.path)) return next();
      res.set('Cache-Control', 'no-store');
      res.sendFile(index);
    });
  } else {
    app.get('/', (req, res) => res.json({ message: 'Welcome to Kawach API' }));
  }
  app.use((req, res) => res.status(404).json({ message: 'Page not found' }));
  return app;
}
