import express from 'express';
import { getRecipientSheet, saveRecipientSheet } from '../storage.js';

const router = express.Router();

router.get('/', async (req, res) => {
  const userEmail = req.query.userEmail || 'default';
  try {
    const sheet = await getRecipientSheet(userEmail);
    res.json(sheet);
  } catch (err) {
    console.error('[Recipients API] GET error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { rows, customColumns, name, userEmail = 'default' } = req.body;

  if (!Array.isArray(rows)) {
    return res.status(400).json({ error: 'rows must be an array' });
  }

  try {
    const sheet = await saveRecipientSheet({
      rows,
      customColumns: Array.isArray(customColumns) ? customColumns : ['HRName', 'Company', 'RoleName', 'JobLink'],
      userEmail,
      name,
    });
    res.json(sheet);
  } catch (err) {
    console.error('[Recipients API] POST error:', err);
    res.status(500).json({ error: err.message });
  }
});

router.delete('/', async (req, res) => {
  const userEmail = req.query.userEmail || 'default';
  try {
    const cleared = await saveRecipientSheet({
      rows: [],
      customColumns: ['HRName', 'Company', 'RoleName', 'JobLink'],
      userEmail,
    });
    res.json({ message: 'Recipient sheet cleared', sheet: cleared });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
