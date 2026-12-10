import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const router = express.Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATS_FILE = path.join(__dirname, '../../data/stats.json');
const VAULT_FILE = path.join(__dirname, '../../data/outreach_vault.json');

const ROLLING_WINDOW_MS = 24 * 60 * 60 * 1000;

function readStatsState() {
  let state = { rolling: [], scheduled: [], backfilledFromVault: false };
  try {
    if (fs.existsSync(STATS_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATS_FILE, 'utf-8'));
      state = {
        rolling: Array.isArray(data.rolling) ? data.rolling.filter(ts => Number.isFinite(Number(ts))).map(Number) : [],
        scheduled: Array.isArray(data.scheduled) ? data.scheduled.filter(ts => Number.isFinite(Number(ts))).map(Number) : [],
        backfilledFromVault: Boolean(data.backfilledFromVault),
      };
    }
  } catch {}
  return state;
}

function writeStatsState(state) {
  try {
    const dir = path.dirname(STATS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    let existing = {};
    if (fs.existsSync(STATS_FILE)) {
      try { existing = JSON.parse(fs.readFileSync(STATS_FILE, 'utf-8')); } catch {}
    }
    const next = {
      ...existing,
      rolling: state.rolling,
      scheduled: state.scheduled,
      backfilledFromVault: Boolean(state.backfilledFromVault),
    };
    fs.writeFileSync(STATS_FILE, JSON.stringify(next, null, 2), 'utf-8');
  } catch (e) {
    console.warn('[Stats] Fallback write error:', e.message);
  }
}

function ensureBackfillAndPrune(now = Date.now()) {
  const cutoff = now - ROLLING_WINDOW_MS;
  const state = readStatsState();
  let dirty = false;

  if (!state.backfilledFromVault) {
    try {
      if (fs.existsSync(VAULT_FILE)) {
        const vault = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf-8'));
        if (Array.isArray(vault)) {
          const existingSet = new Set(state.scheduled);
          for (const rec of vault) {
            const rawTimes = [rec?.scheduledDeliveryTime, rec?.followUpScheduledTime].filter(Boolean);
            for (const raw of rawTimes) {
              const t = new Date(raw).getTime();
              if (Number.isFinite(t) && t > cutoff && !existingSet.has(t)) {
                state.scheduled.push(t);
                existingSet.add(t);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('[Stats] Vault backfill warning:', e.message);
    }
    state.backfilledFromVault = true;
    dirty = true;
  }

  const prunedRolling = state.rolling.filter(ts => ts > cutoff);
  const prunedScheduled = state.scheduled.filter(ts => ts > cutoff);
  if (prunedRolling.length !== state.rolling.length || prunedScheduled.length !== state.scheduled.length) {
    dirty = true;
  }

  const nextState = {
    rolling: prunedRolling,
    scheduled: prunedScheduled,
    backfilledFromVault: state.backfilledFromVault,
  };
  if (dirty) {
    writeStatsState(nextState);
  }
  return nextState;
}

function summarizeTimestamps(timestamps, now) {
  const cutoff = now - ROLLING_WINDOW_MS;
  let deliveredCount = 0;
  let scheduledUpcoming = 0;
  let nextDeliveryMs = null;

  for (const ts of timestamps) {
    if (ts > now) {
      scheduledUpcoming++;
      if (nextDeliveryMs === null || ts < nextDeliveryMs) {
        nextDeliveryMs = ts;
      }
    } else if (ts > cutoff) {
      deliveredCount++;
    }
  }

  return {
    count: deliveredCount,
    scheduledUpcoming,
    combinedTotal: deliveredCount + scheduledUpcoming,
    nextDeliveryMs,
    timestamps: [...timestamps].sort((a, b) => a - b),
  };
}

router.get('/count', async (_req, res) => {
  const now = Date.now();
  const state = ensureBackfillAndPrune(now);
  const fileSummary = summarizeTimestamps([...state.rolling, ...state.scheduled], now);
  return res.json({ ...fileSummary, source: 'file' });
});

router.post('/increment', async (req, res) => {
  const now = Date.now();
  const cutoff = now - ROLLING_WINDOW_MS;
  const rawDelivery = req.body?.deliveryTimestamp;
  const parsedDelivery = rawDelivery ? new Date(rawDelivery).getTime() : NaN;
  const isScheduledEntry = Number.isFinite(parsedDelivery);
  const targetTs = isScheduledEntry ? parsedDelivery : now;

  const state = ensureBackfillAndPrune(now);
  if (targetTs > cutoff) {
    if (isScheduledEntry) state.scheduled.push(targetTs);
    else state.rolling.push(targetTs);
    writeStatsState(state);
  }

  const fileSummary = summarizeTimestamps([...state.rolling, ...state.scheduled], now);
  return res.json({ success: true, ...fileSummary, source: 'file' });
});

export default router;
