import express from 'express';
import {
  getAllTemplates,
  createTemplate,
  updateTemplateById,
  deleteTemplateById,
  reorderTemplates,
} from '../storage.js';

const router = express.Router();

router.get('/', async (req, res) => {
  const userEmail = req.query.userEmail || 'default';
  try {
    const list = await getAllTemplates(userEmail);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', async (req, res) => {
  const userEmail = req.query.userEmail || 'default';
  try {
    const list = await getAllTemplates(userEmail);
    const found = list.find(t => String(t._id) === String(req.params.id));
    if (!found) return res.status(404).json({ error: 'Not found' });
    res.json(found);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', async (req, res) => {
  const { title, subject, body, fontFamily, userEmail = 'default' } = req.body;
  if (!title || !body) return res.status(400).json({ error: 'title and body are required' });

  try {
    const created = await createTemplate({ title, subject, body, fontFamily, userEmail });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/reorder', async (req, res) => {
  const { orderedIds } = req.body;
  if (!Array.isArray(orderedIds)) {
    return res.status(400).json({ error: 'orderedIds array is required' });
  }
  try {
    const reordered = await reorderTemplates(orderedIds);
    res.json(reordered);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', async (req, res) => {
  const { title, subject, body, fontFamily } = req.body;
  try {
    const updated = await updateTemplateById(req.params.id, { title, subject, body, fontFamily });
    if (!updated) return res.status(404).json({ error: 'Template not found' });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await deleteTemplateById(req.params.id);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
