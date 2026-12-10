import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import templateRoutes from './routes/templates.js';
import recipientRoutes from './routes/recipients.js';
import statsRoutes from './routes/stats.js';
import vaultRoutes from './routes/vault.js';
import settingsRoutes from './routes/settings.js';

const app = express();
const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: '20mb' }));

app.use('/api/templates', templateRoutes);
app.use('/api/recipients', recipientRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/vault', vaultRoutes);
app.use('/api/settings', settingsRoutes);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    storage: 'local_disk',
    timestamp: Date.now(),
  });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Server] Local disk storage ready at: server/data`);
  console.log(`[Server] Listening on http://localhost:${PORT}`);
});
