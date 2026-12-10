import axios from 'axios';

const BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:5000';

const api = axios.create({ baseURL: BASE, withCredentials: true, timeout: 6000 });

export const getHealth = () => api.get('/api/health').then(r => r.data).catch(() => null);

export const getTemplates    = ()       => api.get('/api/templates').then(r => r.data);
export const getTemplate     = (id)     => api.get(`/api/templates/${id}`).then(r => r.data);
export const saveTemplate    = (body)   => api.post('/api/templates', body).then(r => r.data);
export const updateTemplate   = (id, b)      => api.put(`/api/templates/${id}`, b).then(r => r.data);
export const reorderTemplates = (orderedIds) => api.put('/api/templates/reorder', { orderedIds }).then(r => r.data);
export const deleteTemplate   = (id)         => api.delete(`/api/templates/${id}`).then(r => r.data);

export const getRecipientSheet  = (userEmail) =>
  api.get('/api/recipients', { params: { userEmail } }).then(r => r.data);

export const saveRecipientSheet = (payload) =>
  api.post('/api/recipients', payload).then(r => r.data);

export const clearRecipientSheet = (userEmail) =>
  api.delete('/api/recipients', { params: { userEmail } }).then(r => r.data);

export const getRollingSentCount = async () => {
  try {
    const res = await api.get('/api/stats/count');
    return res.data;
  } catch (err) {
    console.warn('[API] Could not fetch rolling sent count:', err.message);
    return { count: 0, scheduledUpcoming: 0, combinedTotal: 0, timestamps: [] };
  }
};

export const incrementRollingSentCount = async (deliveryTimestamp = null) => {
  try {
    const payload = deliveryTimestamp ? { deliveryTimestamp } : {};
    const res = await api.post('/api/stats/increment', payload);
    return res.data;
  } catch (err) {
    console.warn('[API] Could not increment rolling sent count:', err.message);
    return { count: 0, scheduledUpcoming: 0, combinedTotal: 0 };
  }
};

export const getDailySentCount = getRollingSentCount;
export const incrementDailySentCount = incrementRollingSentCount;

export const getVaultRecords = async (userEmail, triggerDays = 5) => {
  try {
    const res = await api.get('/api/vault', { params: { userEmail, triggerDays } });
    return res.data;
  } catch (err) {
    console.warn('[API] Could not fetch vault records:', err.message);
    return { records: [], stats: { total: 0, dueCount: 0, waitingCount: 0, completedCount: 0 } };
  }
};

export const recordSentToVault = async (items = [], userEmail) => {
  try {
    const res = await api.post('/api/vault', { items, userEmail });
    return res.data;
  } catch (err) {
    console.warn('[API] Could not record sent emails to vault:', err.message);
    return null;
  }
};

export const updateVaultStatus = async (id, statusUpdates) => {
  try {
    const res = await api.put(`/api/vault/${id}`, statusUpdates);
    return res.data;
  } catch (err) {
    console.warn(`[API] Could not update vault record ${id}:`, err.message);
    return null;
  }
};

export const markFollowUpSent = async (id) => {
  try {
    const res = await api.post(`/api/vault/${id}/follow-up`);
    return res.data;
  } catch (err) {
    console.warn(`[API] Could not mark follow-up sent for ${id}:`, err.message);
    return null;
  }
};

export const deleteVaultRecord = async (id) => {
  try {
    const res = await api.delete(`/api/vault/${id}`);
    return res.data;
  } catch (err) {
    console.warn(`[API] Could not delete vault record ${id}:`, err.message);
    return null;
  }
};

export const cleanCompletedVault = async (userEmail) => {
  try {
    const res = await api.post('/api/vault/clean-completed', { userEmail });
    return res.data;
  } catch (err) {
    console.warn('[API] Could not clean completed vault records:', err.message);
    return null;
  }
};

export const getLatestScheduledTime = async (userEmail = 'default') => {
  try {
    const res = await api.get('/api/vault/latest-scheduled', { params: { userEmail } });
    return res.data?.latestScheduledTime || null;
  } catch (err) {
    console.warn('[API] Could not fetch latest scheduled time:', err.message);
    return null;
  }
};

export const getSettings = async () => {
  try {
    const res = await api.get('/api/settings');
    return res.data;
  } catch (err) {
    console.warn('[API] Could not fetch settings from disk:', err.message);
    return null;
  }
};

export const saveSettings = async (updates = {}) => {
  try {
    const res = await api.post('/api/settings', updates);
    return res.data?.settings;
  } catch (err) {
    console.warn('[API] Could not save settings to disk:', err.message);
    return null;
  }
};
