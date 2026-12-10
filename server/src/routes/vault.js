import express from 'express';
import {
  getAllVaultRecords,
  recordSentEmails,
  updateVaultRecord,
  markFollowUpCompleted,
  deleteVaultRecord,
  cleanCompletedVault,
  getLatestScheduledDeliveryTime,
} from '../storage.js';

const router = express.Router();

router.get('/latest-scheduled', async (req, res) => {
  try {
    const userEmail = req.query.userEmail || 'default';
    const latest = await getLatestScheduledDeliveryTime(userEmail);
    res.json({ latestScheduledTime: latest });
  } catch (err) {
    console.error('[Vault Route] GET /latest-scheduled error:', err);
    res.json({ latestScheduledTime: null });
  }
});

router.get('/', async (req, res) => {
  try {
    const userEmail = req.query.userEmail || 'default';
    const triggerDays = req.query.triggerDays ? parseInt(req.query.triggerDays, 10) : undefined;
    const data = await getAllVaultRecords(userEmail, triggerDays);
    res.json(data);
  } catch (err) {
    console.error('[Vault Route] GET error:', err);
    res.status(500).json({ error: 'Failed to retrieve vault records' });
  }
});

router.post('/', async (req, res) => {
  try {
    const items = Array.isArray(req.body.items) ? req.body.items : (req.body ? [req.body] : []);
    const userEmail = req.body.userEmail || 'default';
    const saved = await recordSentEmails(items, userEmail);
    res.status(201).json({ success: true, count: saved.length, records: saved });
  } catch (err) {
    console.error('[Vault Route] POST error:', err);
    res.status(500).json({ error: 'Failed to save sent email records to vault' });
  }
});

router.put('/:id', async (req, res) => {
  try {
    const updated = await updateVaultRecord(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Vault record not found' });
    }
    res.json(updated);
  } catch (err) {
    console.error('[Vault Route] PUT error:', err);
    res.status(500).json({ error: 'Failed to update vault record' });
  }
});

router.post('/:id/follow-up', async (req, res) => {
  try {
    const updated = await markFollowUpCompleted(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Vault record not found' });
    }
    res.json({ success: true, record: updated });
  } catch (err) {
    console.error('[Vault Route] Follow-up mark error:', err);
    res.status(500).json({ error: 'Failed to mark follow-up completed' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await deleteVaultRecord(req.params.id);
    res.json(result);
  } catch (err) {
    console.error('[Vault Route] DELETE error:', err);
    res.status(500).json({ error: 'Failed to delete vault record' });
  }
});

router.post('/clean-completed', async (req, res) => {
  try {
    const result = await cleanCompletedVault(req.body.userEmail || 'default');
    res.json(result);
  } catch (err) {
    console.error('[Vault Route] Clean completed error:', err);
    res.status(500).json({ error: 'Failed to clear completed records' });
  }
});

export default router;
