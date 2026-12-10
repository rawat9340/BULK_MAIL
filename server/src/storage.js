import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { findLogicBlocks } from '../../client/src/utils/templateEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const TEMPLATES_FILE = path.join(DATA_DIR, 'templates.json');
const RECIPIENTS_FILE = path.join(DATA_DIR, 'recipients.json');
const VAULT_FILE = path.join(DATA_DIR, 'outreach_vault.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

const INITIAL_TEMPLATES = [
  {
    _id: 'default-1',
    title: 'Outreach',
    subject: 'Partnership opportunity with {Company}',
    body: `<p>Hi {FirstName},</p><p>I came across your work at {Company} and was really impressed by your recent projects.</p><p>We help teams scale their workflows, and I would love to connect for 10 minutes this week to share some ideas that could benefit {Company}.</p><p>Are you available for a quick chat?</p><p>Best regards,<br />Your Name</p>`,
    userEmail: 'default',
    createdAt: new Date().toISOString(),
  },
  {
    _id: 'default-2',
    title: 'Follow Up',
    subject: 'Following up on our conversation, {FirstName}',
    body: `<p>Hi {FirstName},</p><p>Just wanted to quickly follow up on my previous note regarding {Company}.</p><p>I understand you might be busy, but I'd love to ensure you had a chance to review the details.</p><p>Looking forward to hearing from you,<br />Your Name</p>`,
    userEmail: 'default',
    createdAt: new Date().toISOString(),
  },
  {
    _id: 'default-3',
    title: 'Job Offer',
    subject: 'Offer of Employment: {JobTitle} at {Company}',
    body: `<p>Dear {FirstName},</p><p>We are thrilled to offer you the position of {JobTitle} at {Company}!</p><p>Your tentative start date is {StartDate}, reporting to {ManagerName}.</p><p>Please review the attached offer letter and let us know if you have any questions.</p><p>Congratulations,<br />HR Team</p>`,
    userEmail: 'default',
    createdAt: new Date().toISOString(),
  },
];

function readFileJSON(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.warn(`[Storage] Failed to read ${filePath}:`, err.message);
  }
  return fallback;
}

function writeFileJSON(filePath, data) {
  try {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.warn(`[Storage] Failed to write ${filePath}:`, err.message);
  }
}

export function cleanHtmlFormatting(rawHtml) {
  if (!rawHtml) return '';
  let s = rawHtml;

  const savedBlocks = [];
  const blocks = findLogicBlocks(s);
  if (blocks.length > 0) {
    let rebuilt = '';
    let cursor = 0;
    blocks.forEach((blk, idx) => {
      rebuilt += s.slice(cursor, blk.start);
      rebuilt += `__BULKMAIL_LOGIC_BLK_${idx}__`;
      savedBlocks.push(s.slice(blk.start, blk.end));
      cursor = blk.end;
    });
    rebuilt += s.slice(cursor);
    s = rebuilt;
  }

  s = s.replace(/<!--[\s\S]*?-->/g, '');

  s = s.replace(/<(style|script|meta|link)[^>]*>[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<(?:style|script|meta|link)[^>]*>/gi, '');

  s = s.replace(/<source-footnote[\s\S]*?<\/source-footnote>/gi, '');
  s = s.replace(/<sources-carousel-inline[\s\S]*?<\/sources-carousel-inline>/gi, '');
  s = s.replace(/<source-inline-chip[\s\S]*?<\/source-inline-chip>/gi, '');
  s = s.replace(/<\/?(?:source-footnote|sources-carousel-inline|source-inline-chip|response-element|link-block)[^>]*>/gi, '');

  const ALLOWED_TAGS = new Set(['p', 'br', 'div', 'b', 'strong', 'i', 'em', 'u', 'a', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'font', 'span', 'table', 'thead', 'tbody', 'tr', 'td', 'th']);

  s = s.replace(/<\/([a-zA-Z0-9\-]+)>/gi, (match, tag) => {
    const lower = tag.toLowerCase();
    return ALLOWED_TAGS.has(lower) ? `</${lower}>` : '';
  });

  s = s.replace(/<([a-zA-Z0-9\-]+)([^>]*)>/gi, (match, tag, attrs) => {
    const lower = tag.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) return '';
    if (lower === 'a') {
      const hrefMatch = attrs.match(/\bhref=(?:"([^"]*)"|'([^']*)')/i);
      const targetMatch = attrs.match(/\btarget=(?:"([^"]*)"|'([^']*)')/i);
      const href = hrefMatch ? (hrefMatch[1] || hrefMatch[2]) : '';
      const target = targetMatch ? (targetMatch[1] || targetMatch[2]) : '_blank';
      return href ? `<a href="${href}" target="${target}" rel="noopener noreferrer">` : '<a>';
    }
    if (lower === 'font') {
      const faceMatch = attrs.match(/\bface=(?:"([^"]*)"|'([^']*)')/i);
      return faceMatch ? `<font face="${faceMatch[1] || faceMatch[2]}">` : '<font>';
    }
    if (lower === 'span' || lower === 'div') {
      const fontMatch = attrs.match(/\bfont-family\s*:\s*([^;"]+)/i);
      if (fontMatch) {
        return `<${lower} style="font-family: ${fontMatch[1].trim()}">`;
      }
      return `<${lower}>`;
    }
    return `<${lower}>`;
  });

  let prev;
  do {
    prev = s;
    s = s.replace(/<span>([\s\S]*?)<\/span>/gi, '$1');
    s = s.replace(/<font>([\s\S]*?)<\/font>/gi, '$1');
    s = s.replace(/<(p|div|b|strong|i|em|u)>\s*<\/\1>/gi, '');
  } while (s !== prev);

  s = s.replace(/(?:<br\s*\/?>\s*){3,}/gi, '<br><br>');

  if (savedBlocks.length > 0) {
    savedBlocks.forEach((rawBlk, idx) => {
      s = s.replace(`__BULKMAIL_LOGIC_BLK_${idx}__`, rawBlk);
    });
  }

  return s.trim();
}

function deduplicateTemplates(list = []) {
  const seenTitles = new Set();
  const clean = [];
  for (const t of list) {
    if (!t) continue;
    const norm = (t.title || '').toLowerCase().trim();
    if (norm && !seenTitles.has(norm)) {
      seenTitles.add(norm);
      clean.push(t);
    }
  }
  return clean;
}

export async function getAllTemplates(_userEmail = 'default') {
  const fileTemplates = readFileJSON(TEMPLATES_FILE, INITIAL_TEMPLATES);
  const cleanList = deduplicateTemplates(fileTemplates);

  let modified = false;
  const normalized = cleanList.map(t => {
    if (t.body && (t.body.includes('font-family') || t.body.includes('<font') || t.body.includes('--tw-') || t.body.includes('source-footnote'))) {
      modified = true;
      return { ...t, body: cleanHtmlFormatting(t.body) };
    }
    return t;
  });

  if (modified || cleanList.length !== fileTemplates.length || !fs.existsSync(TEMPLATES_FILE)) {
    writeFileJSON(TEMPLATES_FILE, normalized);
  }
  return normalized;
}

export async function createTemplate({ title, subject = '', body, fontFamily, userEmail = 'default' }) {
  const list = deduplicateTemplates(readFileJSON(TEMPLATES_FILE, INITIAL_TEMPLATES));
  const trimmedTitle = (title || 'New Template').trim();
  const sanitizedBody = body !== undefined ? cleanHtmlFormatting(body) : body;

  const existingIdx = list.findIndex(t => t.title?.toLowerCase().trim() === trimmedTitle.toLowerCase());
  if (existingIdx !== -1) {
    list[existingIdx] = {
      ...list[existingIdx],
      ...(subject !== undefined ? { subject: subject.trim() } : {}),
      ...(sanitizedBody !== undefined ? { body: sanitizedBody } : {}),
      ...(fontFamily !== undefined ? { fontFamily } : {}),
      updatedAt: new Date().toISOString(),
    };
    writeFileJSON(TEMPLATES_FILE, list);
    return list[existingIdx];
  }

  const newId = `tmpl-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
  const templateObj = {
    _id: newId,
    title: trimmedTitle,
    subject: subject.trim(),
    body: sanitizedBody,
    fontFamily: fontFamily || 'Default',
    userEmail,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  list.push(templateObj);
  writeFileJSON(TEMPLATES_FILE, list);

  return templateObj;
}

export async function updateTemplateById(id, { title, subject, body, fontFamily }) {
  const list = deduplicateTemplates(readFileJSON(TEMPLATES_FILE, INITIAL_TEMPLATES));
  const sanitizedBody = body !== undefined ? cleanHtmlFormatting(body) : undefined;

  let idx = list.findIndex(t => String(t._id) === String(id));

  if (idx === -1 && title) {
    idx = list.findIndex(t => t.title?.toLowerCase().trim() === title.toLowerCase().trim());
  }

  if (idx !== -1) {
    list[idx] = {
      ...list[idx],
      ...(title !== undefined ? { title: title.trim() } : {}),
      ...(subject !== undefined ? { subject: subject.trim() } : {}),
      ...(sanitizedBody !== undefined ? { body: sanitizedBody } : {}),
      ...(fontFamily !== undefined ? { fontFamily } : {}),
      updatedAt: new Date().toISOString(),
    };
    writeFileJSON(TEMPLATES_FILE, list);
    return list[idx];
  }

  return null;
}

export async function deleteTemplateById(id) {
  const list = readFileJSON(TEMPLATES_FILE, INITIAL_TEMPLATES);
  const filtered = list.filter(t => String(t._id) !== String(id));
  writeFileJSON(TEMPLATES_FILE, filtered);

  return { message: 'Deleted', id };
}

export async function reorderTemplates(orderedIds = []) {
  const list = deduplicateTemplates(readFileJSON(TEMPLATES_FILE, INITIAL_TEMPLATES));
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) return list;

  const byId = new Map(list.map(t => [String(t._id), t]));
  const reordered = [];
  const used = new Set();

  for (const id of orderedIds) {
    const key = String(id);
    if (byId.has(key) && !used.has(key)) {
      reordered.push(byId.get(key));
      used.add(key);
    }
  }

  for (const t of list) {
    const key = String(t._id);
    if (!used.has(key)) {
      reordered.push(t);
    }
  }

  writeFileJSON(TEMPLATES_FILE, reordered);
  return reordered;
}

const DEFAULT_SHEET = {
  name: 'Main Recipient Sheet',
  userEmail: 'default',
  customColumns: ['FirstName', 'Company'],
  rows: [
    { rowId: 'row-1', email: 'alex.rivera@example.com', FirstName: 'Alex', Company: 'Acme Corp' },
    { rowId: 'row-2', email: 'taylor.kim@techstart.io', FirstName: 'Taylor', Company: 'TechStart Inc' },
    { rowId: 'row-3', email: 'jordan.lee@enterprise.net', FirstName: 'Jordan', Company: 'Enterprise Group' },
  ],
  updatedAt: new Date().toISOString(),
};

export async function getRecipientSheet(_userEmail = 'default') {
  const fileSheet = readFileJSON(RECIPIENTS_FILE, DEFAULT_SHEET);
  if (!fs.existsSync(RECIPIENTS_FILE)) {
    writeFileJSON(RECIPIENTS_FILE, fileSheet);
  }
  return { ...fileSheet, source: 'local_disk' };
}

export async function saveRecipientSheet({ rows, customColumns, userEmail = 'default', name = 'Main Recipient Sheet' }) {
  const cleanedRows = (Array.isArray(rows) ? rows : []).map(r => {
    if (r && typeof r === 'object' && 'ag-Grid-SelectionColumn' in r) {
      const { ['ag-Grid-SelectionColumn']: _, ...rest } = r;
      return rest;
    }
    return r;
  });

  const sheetObj = {
    name,
    userEmail,
    customColumns: Array.isArray(customColumns) ? customColumns.filter(c => c !== 'ag-Grid-SelectionColumn') : ['FirstName', 'Company'],
    rows: cleanedRows,
    updatedAt: new Date().toISOString(),
  };

  writeFileJSON(RECIPIENTS_FILE, sheetObj);
  return { ...sheetObj, source: 'local_disk' };
}

function purgeExpiredRecords(records) {
  const now = Date.now();
  let changed = false;
  const valid = records.filter(item => {
    if (!item.sentAt) return true;
    const itemTime = new Date(item.sentAt).getTime();
    if (isNaN(itemTime)) return true;
    const isExpired = (now - itemTime) > SIXTY_DAYS_MS;
    if (isExpired) {
      changed = true;
      return false;
    }
    return true;
  });

  if (changed) {
    console.log(`[Vault] Auto-purged expired records older than 60 days.`);
    writeFileJSON(VAULT_FILE, valid);
  }
  return valid;
}

export async function getAllVaultRecords(userEmail = 'default', triggerDays) {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);

  let listModified = false;
  valid.forEach(r => {
    const isSubjectRe = r.subject && /^re:/i.test(r.subject.trim());
    if (isSubjectRe && r.status !== 'completed' && r.status !== 'replied' && r.status !== 'dismissed') {
      r.status = 'completed';
      r.followUpCount = Math.max(1, r.followUpCount || 1);
      listModified = true;
    }
  });
  if (listModified) {
    writeFileJSON(VAULT_FILE, valid);
  }

  const filtered = userEmail && userEmail !== 'default'
    ? valid.filter(r => !r.userEmail || r.userEmail === userEmail || r.userEmail === 'default')
    : valid;

  filtered.sort((a, b) => {
    const timeA = new Date(a.scheduledDeliveryTime || a.sentAt || 0).getTime();
    const timeB = new Date(b.scheduledDeliveryTime || b.sentAt || 0).getTime();
    return timeB - timeA;
  });

  let effectiveDays = triggerDays ? Number(triggerDays) : null;
  if (!effectiveDays || isNaN(effectiveDays)) {
    const settings = readFileJSON(SETTINGS_FILE, DEFAULT_SETTINGS);
    effectiveDays = Number(settings.followUpTriggerDays) || 5;
  }

  const now = Date.now();
  const triggerMs = (Math.max(1, effectiveDays)) * 24 * 60 * 60 * 1000;
  let dueCount = 0;
  let waitingCount = 0;
  let completedCount = 0;

  filtered.forEach(item => {
    const deliveryTime = item.scheduledDeliveryTime
      ? new Date(item.scheduledDeliveryTime).getTime()
      : new Date(item.sentAt || 0).getTime();
    const ageMs = now - deliveryTime;
    const isDispatched = now >= deliveryTime;
    const isActive =
      item.status !== 'completed' &&
      item.status !== 'replied' &&
      item.status !== 'dismissed';

    if (item.status === 'completed' || item.status === 'replied') {
      completedCount++;
    } else if (isActive && isDispatched && ageMs >= triggerMs && (item.followUpCount || 0) < 1) {
      dueCount++;
    } else if (isActive) {
      waitingCount++;
    }
  });

  return {
    records: filtered,
    stats: {
      total: filtered.length,
      dueCount,
      waitingCount,
      completedCount,
    },
    triggerDays: effectiveDays,
    retentionDays: 60,
  };
}

export async function recordSentEmails(items = [], userEmail = 'default') {
  if (!Array.isArray(items) || items.length === 0) return [];

  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const now = new Date().toISOString();

  const addedRecords = [];

  for (const item of items) {
    if (!item || !item.recipientEmail) continue;

    const emailTrimmed = item.recipientEmail.trim().toLowerCase();
    const isFollowUpEmail = Boolean(
      item.isFollowUp ||
      item.vaultId ||
      item.isFromVault ||
      (item.subject && /^re:/i.test(item.subject.trim())) ||
      item.status === 'completed'
    );

    if (isFollowUpEmail) {
      let matched = false;
      valid.forEach(r => {
        const matchesId = item.vaultId && String(r.id) === String(item.vaultId);
        const matchesEmail = r.recipientEmail === emailTrimmed && r.status !== 'completed' && r.status !== 'replied' && r.status !== 'dismissed';
        if (matchesId || matchesEmail) {
          r.status = 'completed';
          r.followUpCount = Math.max(1, (r.followUpCount || 0) + 1);
          r.lastFollowUpAt = now;
          if (item.scheduledDeliveryTime) {
            r.followUpScheduledTime = item.scheduledDeliveryTime;
          }
          r.updatedAt = now;
          matched = true;
        }
      });
      if (matched && item.vaultId) {
        addedRecords.push(valid.find(r => String(r.id) === String(item.vaultId)));
        continue;
      }
    }

    const newRecord = {
      id: `vlt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      userEmail: userEmail || 'default',
      recipientEmail: emailTrimmed,
      recipientName: (item.recipientName || '').trim(),
      company: (item.company || '').trim(),
      jobTitle: (item.jobTitle || item.role || '').trim(),
      templateTitle: (item.templateTitle || (isFollowUpEmail ? 'Threaded Follow-Up' : 'Direct Outreach')).trim(),
      subject: item.subject || '',
      body: item.body || '',
      placeholders: item.placeholders || {},
      sentAt: item.sentAt || now,
      scheduledDeliveryTime: item.scheduledDeliveryTime || null,
      followUpCount: isFollowUpEmail ? 1 : 0,
      lastFollowUpAt: isFollowUpEmail ? now : null,
      status: isFollowUpEmail ? 'completed' : (item.status || 'awaiting'),
      notes: '',
    };

    valid.unshift(newRecord);
    addedRecords.push(newRecord);
  }

  writeFileJSON(VAULT_FILE, valid);
  return addedRecords;
}

export async function updateVaultRecord(id, updates = {}) {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const idx = valid.findIndex(r => String(r.id) === String(id));

  if (idx !== -1) {
    valid[idx] = {
      ...valid[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    writeFileJSON(VAULT_FILE, valid);
    return valid[idx];
  }
  return null;
}

export async function markFollowUpCompleted(id) {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const idx = valid.findIndex(r => String(r.id) === String(id));

  if (idx !== -1) {
    const prevCount = valid[idx].followUpCount || 0;
    valid[idx] = {
      ...valid[idx],
      followUpCount: prevCount + 1,
      lastFollowUpAt: new Date().toISOString(),
      status: 'completed',
      updatedAt: new Date().toISOString(),
    };
    writeFileJSON(VAULT_FILE, valid);
    return valid[idx];
  }
  return null;
}

export async function deleteVaultRecord(id) {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const filtered = valid.filter(r => String(r.id) !== String(id));
  writeFileJSON(VAULT_FILE, filtered);
  return { success: true, id };
}

export async function cleanCompletedVault(userEmail = 'default') {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const remaining = valid.filter(r => r.status !== 'completed' && r.status !== 'dismissed' && r.status !== 'replied');
  writeFileJSON(VAULT_FILE, remaining);
  return { success: true, count: valid.length - remaining.length };
}

export async function getLatestScheduledDeliveryTime(_userEmail = 'default') {
  const list = readFileJSON(VAULT_FILE, []);
  const valid = purgeExpiredRecords(list);
  const now = Date.now();
  let maxTime = null;
  for (const r of valid) {
    const candidateTimes = [r.scheduledDeliveryTime, r.followUpScheduledTime].filter(Boolean);
    for (const rawTime of candidateTimes) {
      const t = new Date(rawTime).getTime();
      if (!isNaN(t) && t > now) {
        if (!maxTime || t > maxTime) {
          maxTime = t;
        }
      }
    }
  }
  return maxTime ? new Date(maxTime).toISOString() : null;
}

const DEFAULT_SETTINGS = {
  followUpTriggerDays: 5,
  defaultFollowUpTemplateId: '',
  minDelaySec: 0,
  maxDelaySec: 180,
  dispatchMinDelaySec: 0,
  dispatchMaxDelaySec: 180,
  followUpMinDelaySec: 15,
  followUpMaxDelaySec: 90,
  jobStatuses: {},
  activeTemplateId: '',
  activeTemplateTitle: 'Outreach',
  templateOrder: [],
  completionSound: 'zen-koi',
  completionSoundVolume: 65,
  scheduleStartTime: '08:30',
  scheduleBatchGapMinMin: 5,
  scheduleBatchGapMaxMin: 12,
  scheduleEmailDelayMinSec: 30,
  scheduleEmailDelayMaxSec: 90,
  updatedAt: new Date().toISOString(),
};

export async function getSettings() {
  const current = readFileJSON(SETTINGS_FILE, DEFAULT_SETTINGS);
  if (!fs.existsSync(SETTINGS_FILE)) {
    writeFileJSON(SETTINGS_FILE, DEFAULT_SETTINGS);
  }
  return { ...DEFAULT_SETTINGS, ...current };
}

export async function saveSettings(updates = {}) {
  const current = await getSettings();
  const merged = {
    ...current,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
  writeFileJSON(SETTINGS_FILE, merged);
  return merged;
}
