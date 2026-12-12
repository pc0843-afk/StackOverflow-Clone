import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { PORT, ROOT_DIR, UPLOADS_DIR } from './config.js';
import { initSchema, seedIfEmpty } from './db.js';
import { attachSession } from './middleware/auth.js';

import authRoutes from './routes/auth.js';
import languageRoutes from './routes/language.js';
import userRoutes from './routes/users.js';
import questionRoutes from './routes/questions.js';
import feedRoutes from './routes/feed.js';
import reputationRoutes from './routes/reputation.js';
import subscriptionRoutes from './routes/subscriptions.js';
import notificationsRoutes from './routes/notifications.js';
import adminRoutes from './routes/admin.js';

initSchema();
seedIfEmpty();

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(attachSession);

// Seeded vector architecture diagram for image post showcase
app.get('/api/assets/architecture-preview.svg', (_req, res) => {
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 360" fill="none">
    <rect width="800" height="360" rx="16" fill="#0f172a"/>
    <rect x="40" y="45" width="200" height="80" rx="12" fill="#1e293b" stroke="#f97316" stroke-width="2"/>
    <text x="140" y="80" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">React + i18n Client</text>
    <text x="140" y="102" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="12">6 Languages + Infinite Feed</text>
    <rect x="300" y="45" width="200" height="80" rx="12" fill="#1e293b" stroke="#38bdf8" stroke-width="2"/>
    <text x="400" y="80" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">Auth &amp; Session Guard</text>
    <text x="400" y="102" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="12">OTP + Device Trust + Timeout</text>
    <rect x="560" y="45" width="200" height="80" rx="12" fill="#1e293b" stroke="#22c55e" stroke-width="2"/>
    <text x="660" y="80" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">SQLite WAL Engine</text>
    <text x="660" y="102" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="12">ACID Ledger &amp; Keyset Feed</text>
    <rect x="170" y="210" width="210" height="90" rx="12" fill="#1e293b" stroke="#a855f7" stroke-width="2"/>
    <text x="275" y="248" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">Reputation Ledger</text>
    <text x="275" y="270" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="12">Privileges &amp; P2P Transfers</text>
    <rect x="430" y="210" width="210" height="90" rx="12" fill="#1e293b" stroke="#eab308" stroke-width="2"/>
    <text x="535" y="248" text-anchor="middle" fill="#f8fafc" font-family="sans-serif" font-size="15" font-weight="bold">Razorpay &amp; Invoices</text>
    <text x="535" y="270" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="12">Bronze / Silver / Gold + PDF</text>
    <path d="M240 85 H300 M500 85 H560 M400 125 V170 H275 V210 M400 170 H535 V210" stroke="#64748b" stroke-width="2"/>
  </svg>`);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/language', languageRoutes);
app.use('/api/users', userRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/reputation', reputationRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/admin', adminRoutes);

// Serve built client in production if dist exists
const clientDist = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`StackOverflow Community API running on http://localhost:${PORT}`);
});
