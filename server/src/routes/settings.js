import express from 'express';
import { getSettings, saveSettings } from '../storage.js';

const router = express.Router();

router.get('/', async (_req, res) => {
  try {
    const settings = await getSettings();
    res.json(settings);
  } catch (err) {
    console.error('[Settings Route] GET error:', err);
    res.status(500).json({ error: 'Failed to retrieve settings from disk' });
  }
});

router.post('/', async (req, res) => {
  try {
    const updated = await saveSettings(req.body);
    res.json({ success: true, settings: updated });
  } catch (err) {
    console.error('[Settings Route] POST error:', err);
    res.status(500).json({ error: 'Failed to save settings to disk' });
  }
});

export default router;
