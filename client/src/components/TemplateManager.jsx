import { useState, useEffect, useCallback, useMemo, useRef, cloneElement, isValidElement } from 'react';
import { getTemplates, saveTemplate, updateTemplate, reorderTemplates, deleteTemplate, getSettings, saveSettings } from '../api';
import { Plus, HardDrive, Trash2, Tag, Copy, Sparkles, Edit2, Eye, Code, List, ListOrdered, Braces, Play, HelpCircle, CheckCircle2, AlertTriangle, GripVertical } from 'lucide-react';
import toast from 'react-hot-toast';
import { findLogicBlocks, interpolateTemplate, validateTemplateLogic } from '../utils/templateEngine';

export function extractPlaceholders(text = '') {
  const matches = text.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches.map(m => m.slice(1, -1)))];
}

export function cleanCitationArtifacts(text = '') {
  if (!text) return '';
  return text
    .replace(/\s+([a-zA-Z0-9_\-\.]+\s*\(\d+\)\.(?:pdf|docx|txt)|[a-zA-Z0-9_\-]+\.(?:pdf|docx|txt))\s*$/gi, '')
    .replace(/\s*\[[a-zA-Z0-9_\-\.\s]+\.(?:pdf|docx|txt)\]\s*$/gi, '');
}

export function textToHtmlWithLists(raw = '') {
  if (!raw) return '';
  const lines = raw.split(/\r?\n/);
  const result = [];
  let currentList = null;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) {
      if (currentList) {
        result.push(currentList === 'ul' ? '</ul>' : '</ol>');
        currentList = null;
      }
      continue;
    }

    line = cleanCitationArtifacts(line);

    line = line
      .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
      .replace(/\*(.*?)\*/g, '<i>$1</i>');

    const bulletMatch = line.match(/^([•\*\-]\s*|\u2022\s*)(.+)$/);
    const numberedMatch = line.match(/^(\d+)[\.\)]\s*(.+)$/);

    if (bulletMatch) {
      if (currentList !== 'ul') {
        if (currentList) result.push(currentList === 'ul' ? '</ul>' : '</ol>');
        result.push('<ul>');
        currentList = 'ul';
      }
      result.push(`<li>${bulletMatch[2]}</li>`);
    } else if (numberedMatch) {
      if (currentList !== 'ol') {
        if (currentList) result.push(currentList === 'ul' ? '</ul>' : '</ol>');
        result.push('<ol>');
        currentList = 'ol';
      }
      result.push(`<li>${numberedMatch[2]}</li>`);
    } else {
      if (currentList) {
        result.push(currentList === 'ul' ? '</ul>' : '</ol>');
        currentList = null;
      }
      result.push(`<p>${line}</p>`);
    }
  }

  if (currentList) {
    result.push(currentList === 'ul' ? '</ul>' : '</ol>');
  }

  return result.join('');
}

export const FONT_OPTIONS = [
  { label: 'Default Font', value: 'Default' },
  { label: 'Plus Jakarta Sans', value: "'Plus Jakarta Sans', system-ui, sans-serif" },
  { label: 'Calibri', value: "Calibri, Helvetica, sans-serif" },
  { label: 'Aptos', value: "Aptos, Calibri, sans-serif" },
  { label: 'Arial', value: "Arial, Helvetica, sans-serif" },
  { label: 'Segoe UI', value: "'Segoe UI', Roboto, sans-serif" },
  { label: 'Georgia', value: "Georgia, serif" },
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Garamond', value: "Garamond, Georgia, serif" },
  { label: 'Trebuchet MS', value: "'Trebuchet MS', sans-serif" },
  { label: 'JetBrains Mono', value: "'JetBrains Mono', monospace" },
];

export function stripOuterFontWrappers(html = '') {
  if (!html) return '';
  let s = html.trim();
  let changed = true;
  while (changed) {
    changed = false;
    const spanMatch = s.match(/^<span\s+style=["'][^"']*font-family:[^"']*["']>([\s\S]*)<\/span>$/i);
    if (spanMatch) {
      s = spanMatch[1].trim();
      changed = true;
      continue;
    }
    const divMatch = s.match(/^<div\s+style=["'][^"']*font-family:[^"']*["']>([\s\S]*)<\/div>$/i);
    if (divMatch) {
      s = divMatch[1].trim();
      changed = true;
      continue;
    }
    const fontMatch = s.match(/^<font\s+[^>]*face=["'][^"']*["'][^>]*>([\s\S]*)<\/font>$/i);
    if (fontMatch) {
      s = fontMatch[1].trim();
      changed = true;
      continue;
    }
    const leadingSpanMatch = s.match(/^<(?:span|div)\s+style=["'][^"']*font-family:[^"']*["']>\s*/i);
    if (leadingSpanMatch) {
      if (s.endsWith('</span>') || s.endsWith('</div>')) {
        s = s.replace(/^<(?:span|div)\s+style=["'][^"']*font-family:[^"']*["']>\s*/i, '');
        s = s.replace(/\s*<\/(?:span|div)>\s*$/i, '');
        s = s.trim();
        changed = true;
        continue;
      }
    }
  }
  return s;
}

export function detectFontFromBody(html = '') {
  if (!html) return null;
  const styleMatch = html.match(/font-family\s*:\s*([^;"]+)/i);
  if (styleMatch) {
    const val = styleMatch[1].trim();
    const found = FONT_OPTIONS.find(f => f.value.toLowerCase().includes(val.toLowerCase()) || f.label.toLowerCase() === val.toLowerCase());
    if (found) return found.value;
  }
  const faceMatch = html.match(/<font[^>]*face=["']([^"']+)["']/i);
  if (faceMatch) {
    const val = faceMatch[1].trim();
    const found = FONT_OPTIONS.find(f => f.value.toLowerCase().includes(val.toLowerCase()) || f.label.toLowerCase() === val.toLowerCase());
    if (found) return found.value;
  }
  return null;
}

export function sanitizeEmailHtml(rawHtml = '') {
  if (!rawHtml) return '';
  let s = rawHtml;

  // 0. Protect [[ ... ]] C-logic blocks before HTML sanitization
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

export function plainToHtml(str = '') {
  if (!str) return '';
  let s = str;

  if (s.includes('font-family') || s.includes('<font') || s.includes('--tw-') || s.includes('source-footnote') || s.includes('sources-carousel')) {
    s = sanitizeEmailHtml(s);
  }

  if (s.includes('<p>') || s.includes('<div>') || s.includes('<ul') || s.includes('<ol>') || s.includes('<br')) {
    return s;
  }
  return textToHtmlWithLists(s);
}

const DEFAULT_TEMPLATES = [
  {
    _id: 'default-1',
    title: 'Outreach',
    subject: 'Partnership opportunity with {Company}',
    body: `<p>Hi {FirstName},</p><p>I came across your work at {Company} and was really impressed by your recent projects.</p><p>We help teams scale their workflows, and I would love to connect for 10 minutes this week to share some ideas that could benefit {Company}.</p><p>Are you available for a quick chat?</p><p>Best regards,<br />Your Name</p>`,
    fontFamily: 'Default',
  },
  {
    _id: 'default-2',
    title: 'Follow Up',
    subject: 'Following up on our conversation, {FirstName}',
    body: `<p>Hi {FirstName},</p><p>Just wanted to quickly follow up on my previous note regarding {Company}.</p><p>I understand you might be busy, but I'd love to ensure you had a chance to review the details.</p><p>Looking forward to hearing from you,<br />Your Name</p>`,
    fontFamily: 'Default',
  },
  {
    _id: 'default-3',
    title: 'Job Offer',
    subject: 'Offer of Employment: {JobTitle} at {Company}',
    body: `<p>Dear {FirstName},</p><p>We are thrilled to offer you the position of {JobTitle} at {Company}!</p><p>Your tentative start date is {StartDate}, reporting to {ManagerName}.</p><p>Please review the attached offer letter and let us know if you have any questions.</p><p>Congratulations,<br />HR Team</p>`,
    fontFamily: 'Default',
  },
];

function dedupeTemplatesByTitle(list = []) {
  const seenTitles = new Set();
  const unique = [];
  list.forEach(t => {
    if (!t) return;
    const norm = (t.title || '').toLowerCase().trim();
    if (norm && !seenTitles.has(norm)) {
      seenTitles.add(norm);
      unique.push(t);
    }
  });
  return unique;
}

function applyTemplateOrder(list = [], orderIds = []) {
  if (!Array.isArray(orderIds) || orderIds.length === 0) return list;
  const byId = new Map(list.map(t => [String(t._id), t]));
  const ordered = [];
  const used = new Set();
  orderIds.forEach(id => {
    const key = String(id);
    if (byId.has(key) && !used.has(key)) {
      ordered.push(byId.get(key));
      used.add(key);
    }
  });
  list.forEach(t => {
    const key = String(t._id);
    if (!used.has(key)) {
      ordered.push(t);
    }
  });
  return ordered;
}

export default function TemplateManager({
  subject,
  setSubject,
  body,
  setBody,
  customColumns = [],
  rows = [],
  onPlaceholdersChange,
  onActiveTemplateTitleChange,
  dispatchSlot,
}) {
  const editorRef = useRef(null);
  const lastFocusedRef = useRef('editor');
  const [viewMode, setViewMode] = useState('visual');
  const [currentFont, setCurrentFont] = useState('Default');
  const [previewRowIdx, setPreviewRowIdx] = useState(0);
  const [showLogicHelp, setShowLogicHelp] = useState(false);
  const [draggedTabId, setDraggedTabId] = useState(null);
  const [dragOverTabId, setDragOverTabId] = useState(null);

  const [templates, setTemplates] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_saved_templates');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const clean = dedupeTemplatesByTitle(parsed).map(t => {
            const detectedFont = t.fontFamily || detectFontFromBody(t.body) || 'Default';
            return {
              ...t,
              fontFamily: detectedFont,
              body: stripOuterFontWrappers(sanitizeEmailHtml(t.body || ''))
            };
          });
          if (clean.length > 0) {
            try {
              const savedOrder = JSON.parse(localStorage.getItem('bulkmail_template_order') || '[]');
              return applyTemplateOrder(clean, savedOrder);
            } catch {
              return clean;
            }
          }
        }
      }
    } catch {}
    return DEFAULT_TEMPLATES;
  });

  const [activeId, setActiveId] = useState(() => {
    try {
      const savedId = localStorage.getItem('bulkmail_active_template_id');
      if (savedId) return savedId;
      const cached = localStorage.getItem('bulkmail_saved_templates');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed[0]._id;
      }
    } catch {}
    return DEFAULT_TEMPLATES[0]._id;
  });

  const [saving, setSaving] = useState(false);
  const [editingTitleId, setEditingTitleId] = useState(null);
  const [tempTitle, setTempTitle] = useState('');

  const activeTemplate = useMemo(() => {
    return templates.find(t => t._id === activeId) || templates[0];
  }, [templates, activeId]);

  useEffect(() => {
    if (activeTemplate?.title) {
      onActiveTemplateTitleChange?.(activeTemplate.title);
    }
  }, [activeTemplate?.title, onActiveTemplateTitleChange]);

  useEffect(() => {
    if (activeTemplate) {
      const tmplFont = activeTemplate.fontFamily || detectFontFromBody(activeTemplate.body) || 'Default';
      setCurrentFont(tmplFont);
      if (editorRef.current) {
        editorRef.current.style.fontFamily = tmplFont !== 'Default' ? tmplFont : '';
      }
    }
  }, [activeId, activeTemplate]);

  const fontStyle = useMemo(() => {
    if (!currentFont || currentFont === 'Default') return {};
    return { fontFamily: currentFont };
  }, [currentFont]);

  const persistTemplateOrder = useCallback((orderedList) => {
    const orderedIds = orderedList.map(t => t._id);
    try {
      localStorage.setItem('bulkmail_saved_templates', JSON.stringify(orderedList));
      localStorage.setItem('bulkmail_template_order', JSON.stringify(orderedIds));
    } catch {}
    saveSettings({ templateOrder: orderedIds }).catch(() => {});
    reorderTemplates(orderedIds).catch(() => {});
  }, []);

  useEffect(() => {
    if (editorRef.current && viewMode === 'visual') {
      const formatted = plainToHtml(body);
      if (editorRef.current.innerHTML !== formatted) {
        editorRef.current.innerHTML = formatted;
      }
    }
  }, [body, viewMode]);

  useEffect(() => {
    const handleSelectTab = (e) => {
      const { titleOrId } = e.detail || {};
      if (!titleOrId) return;
      const found = templates.find(t =>
        t._id === titleOrId ||
        t.title.toLowerCase().includes(String(titleOrId).toLowerCase())
      );
      if (found) {
        setActiveId(found._id);
        const nextFont = found.fontFamily || detectFontFromBody(found.body) || 'Default';
        setCurrentFont(nextFont);
        setSubject(found.subject || '');
        const cleanBody = stripOuterFontWrappers(found.body || '');
        const formatted = plainToHtml(cleanBody);
        setBody(formatted);
        if (editorRef.current && viewMode === 'visual') {
          editorRef.current.innerHTML = formatted;
          editorRef.current.style.fontFamily = nextFont !== 'Default' ? nextFont : '';
        }
        try {
          localStorage.setItem('bulkmail_active_template_id', found._id);
          localStorage.setItem('bulkmail_active_template_title', found.title || '');
        } catch {}
        saveSettings({
          activeTemplateId: found._id,
          activeTemplateTitle: found.title || '',
        }).catch(() => {});
      }
    };
    window.addEventListener('select-template-tab', handleSelectTab);
    return () => window.removeEventListener('select-template-tab', handleSelectTab);
  }, [templates, setSubject, setBody, viewMode]);

  useEffect(() => {
    const handleRestoreFromVault = async (e) => {
      const detail = e.detail || {};
      const rawTitle = detail.title || 'Restored Template';

      let newTitle = rawTitle;
      let counter = 1;
      while (templates.some(t => (t.title || '').trim().toLowerCase() === newTitle.trim().toLowerCase())) {
        newTitle = `${rawTitle} (${counter++})`;
      }

      const newSubject = detail.subject || 'Application';
      const cleanBody = stripOuterFontWrappers(detail.body || '');
      const newBody = plainToHtml(cleanBody);
      const newFont = detail.fontFamily || detectFontFromBody(newBody) || 'Default';

      let newTmpl = {
        _id: `tmpl-${Date.now()}`,
        title: newTitle,
        subject: newSubject,
        body: newBody,
        fontFamily: newFont,
      };

      try {
        const created = await saveTemplate({
          title: newTitle,
          subject: newSubject,
          body: newBody,
          fontFamily: newFont,
        });
        if (created?._id) {
          newTmpl = created;
        }
      } catch (err) {
        console.warn('[TemplateManager] Restored template locally:', err.message);
      }

      const updated = [...templates, newTmpl];
      setTemplates(updated);
      persistTemplateOrder(updated);
      setActiveId(newTmpl._id);
      setCurrentFont(newFont);
      setSubject(newTmpl.subject);
      setBody(newTmpl.body);
      if (editorRef.current && viewMode === 'visual') {
        editorRef.current.innerHTML = newTmpl.body;
        editorRef.current.style.fontFamily = newFont !== 'Default' ? newFont : '';
      }
      toast.success(`📋 Added "${newTmpl.title}" to your Template tabs!`, { icon: '📋' });
    };

    window.addEventListener('create-template-from-vault', handleRestoreFromVault);
    return () => window.removeEventListener('create-template-from-vault', handleRestoreFromVault);
  }, [templates, setSubject, setBody, viewMode, persistTemplateOrder]);

  const loadTemplatesFromApi = useCallback(async () => {
    try {
      const [data, settings] = await Promise.all([
        getTemplates(),
        getSettings().catch(() => null),
      ]);

      if (Array.isArray(data) && data.length > 0) {

        const normalized = dedupeTemplatesByTitle(data).map(t => {
          const detectedFont = t.fontFamily || detectFontFromBody(t.body) || 'Default';
          return {
            ...t,
            fontFamily: detectedFont,
            body: stripOuterFontWrappers(sanitizeEmailHtml(t.body || ''))
          };
        });

        let orderIds = Array.isArray(settings?.templateOrder) && settings.templateOrder.length > 0
          ? settings.templateOrder
          : [];
        if (orderIds.length === 0) {
          try {
            const localOrder = JSON.parse(localStorage.getItem('bulkmail_template_order') || '[]');
            if (Array.isArray(localOrder) && localOrder.length > 0) orderIds = localOrder;
          } catch {}
        }

        const unique = applyTemplateOrder(normalized, orderIds);
        setTemplates(unique);
        try {
          localStorage.setItem('bulkmail_saved_templates', JSON.stringify(unique));
          if (orderIds.length > 0) {
            localStorage.setItem('bulkmail_template_order', JSON.stringify(unique.map(t => t._id)));
          }
        } catch {}

        let found = null;
        if (settings?.activeTemplateId) {
          found = unique.find(t => t._id === settings.activeTemplateId);
        }
        if (!found && settings?.activeTemplateTitle) {
          const normTitle = settings.activeTemplateTitle.toLowerCase().trim();
          found = unique.find(t => (t.title || '').toLowerCase().trim() === normTitle);
        }
        if (!found) {
          try {
            const localTitle = localStorage.getItem('bulkmail_active_template_title');
            if (localTitle) {
              const normLocal = localTitle.toLowerCase().trim();
              found = unique.find(t => (t.title || '').toLowerCase().trim() === normLocal);
            }
          } catch {}
        }

        const currentActive = found || unique[0];
        setActiveId(currentActive._id);
        const activeTmplFont = currentActive?.fontFamily || detectFontFromBody(currentActive?.body) || 'Default';
        setCurrentFont(activeTmplFont);
        if (editorRef.current) {
          editorRef.current.style.fontFamily = activeTmplFont !== 'Default' ? activeTmplFont : '';
        }
        try {
          localStorage.setItem('bulkmail_active_template_id', currentActive._id);
          localStorage.setItem('bulkmail_active_template_title', currentActive.title || '');
        } catch {}

        setSubject(currentActive?.subject ?? '');
        const cleanBody = stripOuterFontWrappers(currentActive?.body ?? '');
        setBody(plainToHtml(cleanBody));
        onActiveTemplateTitleChange?.(currentActive?.title || 'Outreach');
      }
    } catch (err) {
      console.warn('[TemplateManager] Using local cached templates:', err.message);
    }
  }, [setSubject, setBody, onActiveTemplateTitleChange]);

  useEffect(() => {
    loadTemplatesFromApi();
  }, [loadTemplatesFromApi]);

  const availablePlaceholders = useMemo(() => {
    const set = new Set();

    if (Array.isArray(customColumns)) {
      customColumns.forEach(c => {
        if (c && c !== 'email') set.add(c);
      });
    }

    const inText = extractPlaceholders(`${subject || ''} ${body || ''}`);
    inText.forEach(p => {
      if (p && p !== 'email') set.add(p);
    });

    if (set.size === 0) {
      set.add('FirstName');
      set.add('Company');
    }
    return Array.from(set);
  }, [customColumns, subject, body]);

  const placeholders = availablePlaceholders;

  useEffect(() => {
    onPlaceholdersChange?.(availablePlaceholders);
  }, [availablePlaceholders, onPlaceholdersChange]);

  const autoSaveTimerRef = useRef(null);
  const isInitialLoadRef = useRef(true);

  const flushCurrentTemplate = useCallback((idToFlush, subj, bdy, fontVal) => {
    if (!idToFlush) return;
    setTemplates(prev => {
      const active = prev.find(t => t._id === idToFlush);
      const titleToSave = active?.title || 'Template';
      const effectiveFont = fontVal || active?.fontFamily || 'Default';
      const cleanBdy = stripOuterFontWrappers(bdy);
      const updated = prev.map(t =>
        t._id === idToFlush ? { ...t, subject: subj, body: cleanBdy, fontFamily: effectiveFont } : t
      );
      try { localStorage.setItem('bulkmail_saved_templates', JSON.stringify(updated)); } catch {}

      updateTemplate(idToFlush, { title: titleToSave, subject: subj, body: cleanBdy, fontFamily: effectiveFont }).catch(() => {});
      return updated;
    });
  }, []);

  const handleSelectTemplate = (tmpl) => {
    if (tmpl._id === activeId) return;

    if (activeId) {
      flushCurrentTemplate(activeId, subject, body, currentFont);
    }

    setActiveId(tmpl._id);
    setSubject(tmpl.subject ?? '');

    const nextFont = tmpl.fontFamily || detectFontFromBody(tmpl.body) || 'Default';
    setCurrentFont(nextFont);

    const cleanBody = stripOuterFontWrappers(tmpl.body ?? '');
    const formatted = plainToHtml(cleanBody);
    setBody(formatted);
    if (editorRef.current && viewMode === 'visual') {
      editorRef.current.innerHTML = formatted;
      editorRef.current.style.fontFamily = nextFont !== 'Default' ? nextFont : '';
    }

    try {
      localStorage.setItem('bulkmail_active_template_id', tmpl._id || '');
      localStorage.setItem('bulkmail_active_template_title', tmpl.title || '');
    } catch {}
    saveSettings({
      activeTemplateId: tmpl._id,
      activeTemplateTitle: tmpl.title || '',
    }).catch(() => {});

    onActiveTemplateTitleChange?.(tmpl.title);
  };

  useEffect(() => {
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }
    if (!activeId) return;

    setSaving(true);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(async () => {
      try {
        const active = templates.find(t => t._id === activeId);
        const titleToSave = active?.title || 'Template';
        const cleanBdy = stripOuterFontWrappers(body);

        setTemplates(prev => {
          const updated = prev.map(t =>
            t._id === activeId ? { ...t, subject, body: cleanBdy, fontFamily: currentFont } : t
          );
          try { localStorage.setItem('bulkmail_saved_templates', JSON.stringify(updated)); } catch {}
          return updated;
        });

        await updateTemplate(activeId, { title: titleToSave, subject, body: cleanBdy, fontFamily: currentFont });
      } catch (err) {
        console.warn('[TemplateManager] Local auto-save notice:', err.message);
      } finally {
        setSaving(false);
      }
    }, 400);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [subject, body, activeId, currentFont]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('local-saving-state', { detail: { saving } }));
    }
  }, [saving]);

  const handleAddNew = async () => {
    const newTitle = `Template ${templates.length + 1}`;
    const newSubject = 'New Email Subject {FirstName}';
    const newBody = `<p>Hi {FirstName},</p><p>Enter your message body here...</p><p>Best,<br />Your Name</p>`;

    let newTmpl = {
      _id: `tmpl-${Date.now()}`,
      title: newTitle,
      subject: newSubject,
      body: newBody,
      fontFamily: 'Default',
    };

    try {
      const created = await saveTemplate({
        title: newTitle,
        subject: newSubject,
        body: newBody,
        fontFamily: 'Default',
      });
      if (created?._id) {
        newTmpl = created;
      }
    } catch (err) {
      console.warn('[TemplateManager] Created template locally:', err.message);
    }

    const updated = [...templates, newTmpl];
    setTemplates(updated);
    persistTemplateOrder(updated);
    setActiveId(newTmpl._id);
    setCurrentFont('Default');
    setSubject(newTmpl.subject);
    setBody(newTmpl.body);
    if (editorRef.current && viewMode === 'visual') {
      editorRef.current.innerHTML = newTmpl.body;
      editorRef.current.style.fontFamily = '';
    }
    toast.success(`Created "${newTmpl.title}"`);
  };

  const handleDelete = async (idToDelete) => {
    if (templates.length <= 1) {
      return toast.error('You must keep at least one template');
    }
    const target = templates.find(t => t._id === idToDelete);
    if (!confirm(`Delete template "${target?.title}"?`)) return;

    try {
      await deleteTemplate(idToDelete);
    } catch (err) {
      console.warn('[TemplateManager] Delete template error:', err.message);
    }

    const filtered = templates.filter(t => t._id !== idToDelete);
    setTemplates(filtered);
    persistTemplateOrder(filtered);
    const next = filtered[0];
    setActiveId(next._id);
    const nextFont = next.fontFamily || detectFontFromBody(next.body) || 'Default';
    setCurrentFont(nextFont);
    setSubject(next.subject ?? '');
    const cleanBody = stripOuterFontWrappers(next.body ?? '');
    setBody(plainToHtml(cleanBody));
    if (editorRef.current && viewMode === 'visual') {
      editorRef.current.innerHTML = plainToHtml(cleanBody);
      editorRef.current.style.fontFamily = nextFont !== 'Default' ? nextFont : '';
    }
    toast.success('Template deleted');
  };

  const startRename = (t) => {
    setEditingTitleId(t._id);
    setTempTitle(t.title);
  };

  const finishRename = async (id) => {
    if (tempTitle.trim()) {
      const trimmed = tempTitle.trim();
      const updated = templates.map(t => (t._id === id ? { ...t, title: trimmed } : t));
      setTemplates(updated);
      try { localStorage.setItem('bulkmail_saved_templates', JSON.stringify(updated)); } catch {}
      try {
        const tmpl = updated.find(t => t._id === id);
        await updateTemplate(id, { title: trimmed, subject: tmpl?.subject, body: tmpl?.body, fontFamily: tmpl?.fontFamily || 'Default' });
      } catch {}
    }
    setEditingTitleId(null);
  };

  const handleEditorInput = () => {
    if (editorRef.current) {
      setBody(editorRef.current.innerHTML);
    }
  };

  const insertHtmlAtCursor = (htmlToInsert) => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !editorRef.current.contains(sel.anchorNode)) {
      if (editorRef.current) {
        editorRef.current.innerHTML += htmlToInsert;
      }
      return;
    }

    const range = sel.getRangeAt(0);
    range.deleteContents();

    const template = document.createElement('template');
    template.innerHTML = htmlToInsert.trim();
    const fragment = template.content;
    const lastNode = fragment.lastChild;

    range.insertNode(fragment);

    if (lastNode) {
      const newRange = document.createRange();
      newRange.setStartAfter(lastNode);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
    }
  };

  const handleEditorPaste = (e) => {
    e.preventDefault();
    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) return;

    const html = clipboardData.getData('text/html');
    const text = clipboardData.getData('text/plain');

    let cleanHtml = '';

    if (html && (html.includes('<ul') || html.includes('<ol') || html.includes('<li') || html.includes('<p') || html.includes('<div') || html.includes('<b>') || html.includes('<strong>'))) {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(html, 'text/html');

        doc.querySelectorAll('script, style, meta, link, svg, button').forEach(el => el.remove());

        doc.querySelectorAll('[class*="citation"], [data-citation], source-footnote, sources-carousel-inline, source-inline-chip').forEach(el => el.remove());

        doc.querySelectorAll('font').forEach(fontEl => {
          const parent = fontEl.parentNode;
          if (parent) {
            while (fontEl.firstChild) {
              parent.insertBefore(fontEl.firstChild, fontEl);
            }
            parent.removeChild(fontEl);
          }
        });

        doc.querySelectorAll('*').forEach(el => {
          const toRemove = [];
          for (let i = 0; i < el.attributes.length; i++) {
            const attr = el.attributes[i].name;
            if (attr.startsWith('data-') || ['style', 'class', 'id', 'face', 'size', 'color', 'dir', 'align'].includes(attr.toLowerCase())) {
              toRemove.push(attr);
            }
          }
          toRemove.forEach(a => el.removeAttribute(a));
        });

        doc.querySelectorAll('span').forEach(spanEl => {
          if (spanEl.attributes.length === 0) {
            const parent = spanEl.parentNode;
            if (parent) {
              while (spanEl.firstChild) {
                parent.insertBefore(spanEl.firstChild, spanEl);
              }
              parent.removeChild(spanEl);
            }
          }
        });

        let bodyContent = doc.body.innerHTML.trim();

        bodyContent = cleanCitationArtifacts(bodyContent);

        const hasTextBullets = /[•\*\-]\s+\S+|\u2022\s+\S+/.test(text);
        const hasHtmlLists = /<ul|<ol|<li/i.test(bodyContent);

        if (hasTextBullets && !hasHtmlLists) {

          cleanHtml = textToHtmlWithLists(text);
        } else {

          cleanHtml = bodyContent
            .replace(/<p>\s*<\/p>/gi, '')
            .replace(/<div>\s*<\/div>/gi, '');

          if (!cleanHtml) {
            cleanHtml = textToHtmlWithLists(text);
          }
        }
      } catch {
        cleanHtml = textToHtmlWithLists(text);
      }
    } else {

      const isSingleInlineText = text && !text.includes('\n') && !/^[•\*\-\u2022]\s+/.test(text.trim()) && !/^\d+[\.\)]\s+/.test(text.trim());
      if (isSingleInlineText) {
        if (editorRef.current) {
          editorRef.current.focus();
          document.execCommand('insertText', false, cleanCitationArtifacts(text));
          handleEditorInput();
          toast.success('Pasted inline text!', { duration: 1200, icon: '📋' });
        }
        return;
      }
      cleanHtml = textToHtmlWithLists(text);
    }

    if (cleanHtml) {
      insertHtmlAtCursor(cleanHtml);
      handleEditorInput();
      toast.success('Pasted with clean font & list formatting!', { duration: 1500, icon: '📋' });
    }
  };

  const handleFormatCommand = (e, command) => {
    e.preventDefault();
    if (viewMode === 'visual') {
      editorRef.current?.focus();
      document.execCommand(command, false, null);
      handleEditorInput();
    }
  };

  const handleFontChange = (fontValue) => {
    setCurrentFont(fontValue);

    setTemplates(prev => {
      const updated = prev.map(t =>
        t._id === activeId ? { ...t, fontFamily: fontValue } : t
      );
      try { localStorage.setItem('bulkmail_saved_templates', JSON.stringify(updated)); } catch {}
      return updated;
    });

    const active = templates.find(t => t._id === activeId);
    const titleToSave = active?.title || 'Template';
    const cleanBdy = stripOuterFontWrappers(body);
    updateTemplate(activeId, { title: titleToSave, subject, body: cleanBdy, fontFamily: fontValue }).catch(() => {});

    if (viewMode === 'visual' && editorRef.current) {
      editorRef.current.focus();
      const sel = window.getSelection();
      const hasSelection = sel && sel.rangeCount > 0 && !sel.isCollapsed && editorRef.current.contains(sel.anchorNode);
      if (hasSelection) {
        if (fontValue === 'Default') {
          document.execCommand('removeFormat', false, null);
        } else {
          document.execCommand('fontName', false, fontValue);
        }
        handleEditorInput();
      } else {
        editorRef.current.style.fontFamily = fontValue !== 'Default' ? fontValue : '';
      }
    }

    const displayName = fontValue === 'Default' ? 'Default' : fontValue.split(',')[0].replace(/['"]/g, '');
    toast.success(`Font set to ${displayName}`, { icon: '🔤', duration: 1500 });
  };

  const handleEditorKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        document.execCommand('bold', false, null);
        handleEditorInput();
      } else if (k === 'i') {
        e.preventDefault();
        document.execCommand('italic', false, null);
        handleEditorInput();
      } else if (k === 'u') {
        e.preventDefault();
        document.execCommand('underline', false, null);
        handleEditorInput();
      }
    }
  };

  const insertPlaceholder = (ph) => {
    const textToInsert = `{${ph}}`;

    if (lastFocusedRef.current === 'subject') {
      const subjectInput = document.getElementById('template-subject');
      if (subjectInput) {
        const start = subjectInput.selectionStart ?? (subject || '').length;
        const end = subjectInput.selectionEnd ?? (subject || '').length;
        const nextSubject = (subject || '').slice(0, start) + textToInsert + (subject || '').slice(end);
        setSubject(nextSubject);
        setTimeout(() => {
          subjectInput.focus();
          const newPos = start + textToInsert.length;
          subjectInput.setSelectionRange(newPos, newPos);
        }, 0);
      } else {
        setSubject(prev => `${prev ? prev + ' ' : ''}${textToInsert}`);
      }
      toast.success(`Inserted {${ph}} into Subject`, { duration: 1200 });
      return;
    }

    if (viewMode === 'visual' && editorRef.current) {
      editorRef.current.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && editorRef.current.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const textNode = document.createTextNode(textToInsert);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.setEndAfter(textNode);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        editorRef.current.innerHTML += ` ${textToInsert} `;
      }
      handleEditorInput();
    } else {
      const textarea = document.getElementById('template-body');
      if (textarea) {
        const start = textarea.selectionStart ?? (body || '').length;
        const end = textarea.selectionEnd ?? (body || '').length;
        const nextBody = (body || '').slice(0, start) + textToInsert + (body || '').slice(end);
        setBody(nextBody);
        setTimeout(() => {
          textarea.focus();
          const newPos = start + textToInsert.length;
          textarea.setSelectionRange(newPos, newPos);
        }, 0);
      } else {
        setBody(prev => `${prev ? prev + ' ' : ''}${textToInsert}`);
      }
    }
    toast.success(`Inserted {${ph}} into Email Body`, { duration: 1200 });
  };

  const logicValidation = useMemo(() => validateTemplateLogic(subject, body), [subject, body]);

  const previewRows = useMemo(() => {
    const filled = (rows || []).filter(r =>
      r && ((r.email && r.email.trim()) || Object.keys(r).some(k => !['rowId', 'status'].includes(k) && String(r[k] || '').trim()))
    );
    if (filled.length > 0) return filled;
    return [
      { rowId: 'sample-1', email: 'hr@example.com', FirstName: 'Alex', Company: 'Acme Corp', JobID: 'R5050', JobLink: 'https://careers.example.com/R5050' },
      { rowId: 'sample-2', email: 'recruiter@example.com', FirstName: 'Sam', Company: 'TechCorp', JobID: '', JobLink: '' },
    ];
  }, [rows]);

  const activePreviewRow = previewRows[Math.min(previewRowIdx, Math.max(0, previewRows.length - 1))] || {};

  const previewEvaluated = useMemo(() => {
    return {
      subject: interpolateTemplate(subject || '', activePreviewRow, { isHtml: false }),
      body: interpolateTemplate(body || '', activePreviewRow, { isHtml: true }),
    };
  }, [subject, body, activePreviewRow]);

  const insertLogicBlock = (e) => {
    if (e) e.preventDefault();
    const defaultCol = availablePlaceholders.find(p => /jobid/i.test(p))
      || availablePlaceholders.find(p => /joblink/i.test(p))
      || availablePlaceholders[0]
      || 'JobID';

    if (viewMode === 'preview') {
      setViewMode('visual');
    }

    if (viewMode === 'visual' && editorRef.current) {
      editorRef.current.focus();
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && !sel.isCollapsed && editorRef.current.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        const tmp = document.createElement('div');
        tmp.appendChild(range.cloneContents());
        let selectedHtml = tmp.innerHTML.trim();
        selectedHtml = selectedHtml.replace(/^<li[^>]*>([\s\S]*)<\/li>$/i, '$1').trim();
        const phMatch = selectedHtml.match(/\{([A-Za-z_]\w*)\}/);
        const condField = phMatch ? phMatch[1] : defaultCol;
        const wrappedHtml = `[[ if ((${condField}) != "") { cout &lt;&lt; "${selectedHtml}"; } ]]`;
        insertHtmlAtCursor(wrappedHtml);
        handleEditorInput();
        toast.success(`Wrapped selection in [[ if ((${condField}) != "") ]]`, { duration: 1800, icon: '⚡' });
        return;
      }

      const snippetHtml = `[[ if ((${defaultCol}) != "") { cout &lt;&lt; "<b>${defaultCol}:</b> {${defaultCol}}"; } ]]`;
      insertHtmlAtCursor(snippetHtml);
      handleEditorInput();
      toast.success('Inserted [[ C-Logic ]] block!', { duration: 1500, icon: '⚡' });
      return;
    }

    const textarea = document.getElementById('template-body');
    const codeSnippet = `[[ if ((${defaultCol}) != "") { cout << "<b>${defaultCol}:</b> {${defaultCol}}"; } ]]`;
    if (textarea) {
      const start = textarea.selectionStart ?? (body || '').length;
      const end = textarea.selectionEnd ?? (body || '').length;
      const nextBody = (body || '').slice(0, start) + codeSnippet + (body || '').slice(end);
      setBody(nextBody);
      setTimeout(() => {
        textarea.focus();
        const newPos = start + codeSnippet.length;
        textarea.setSelectionRange(newPos, newPos);
      }, 0);
    } else {
      setBody(prev => `${prev ? prev + '\n' : ''}${codeSnippet}`);
    }
    toast.success('Inserted [[ C-Logic ]] block!', { duration: 1500, icon: '⚡' });
  };

  const handleTabDrop = (targetId) => {
    const sourceId = draggedTabId;
    setDraggedTabId(null);
    setDragOverTabId(null);
    if (!sourceId || sourceId === targetId) return;

    const fromIdx = templates.findIndex(t => t._id === sourceId);
    const toIdx = templates.findIndex(t => t._id === targetId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

    const next = [...templates];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);

    setTemplates(next);
    persistTemplateOrder(next);
    toast.success('Template order saved!', { icon: '💾', duration: 1200 });
  };

  return (
    <div className="flex flex-col gap-4">

      <div
        className="rounded-2xl px-4 py-2.5 flex items-center justify-between gap-4 overflow-x-auto shadow-xs border border-[#A4CFCE]"
        style={{ backgroundColor: '#BCDDDC' }}
      >
        <div className="flex items-center gap-3.5 flex-1 overflow-x-auto py-1 scrollbar-thin">

          <div className="flex items-center gap-3 pr-3.5 border-r border-[#9EC7C6] flex-shrink-0">
            <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-black shadow-md border border-black select-none">
              <Sparkles className="w-4 h-4 fill-[#FFCE1B] text-[#FFCE1B] flex-shrink-0" />
              <span
                className="text-[15.5px] font-black uppercase tracking-wider text-white leading-none"
                style={{ color: '#FFFFFF' }}
              >
                Templates
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-nowrap">
            {templates.map(tmpl => {
              const isActive = tmpl._id === activeId;
              const isEditing = editingTitleId === tmpl._id;
              const isDragging = draggedTabId === tmpl._id;
              const isDragOver = dragOverTabId === tmpl._id && draggedTabId !== tmpl._id;

              return (
                <div
                  key={tmpl._id}
                  draggable={!isEditing}
                  onDragStart={(e) => {
                    if (isEditing) {
                      e.preventDefault();
                      return;
                    }
                    setDraggedTabId(tmpl._id);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', tmpl._id);
                  }}
                  onDragOver={(e) => {
                    if (!draggedTabId) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverTabId !== tmpl._id) {
                      setDragOverTabId(tmpl._id);
                    }
                  }}
                  onDragLeave={() => {
                    if (dragOverTabId === tmpl._id) {
                      setDragOverTabId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleTabDrop(tmpl._id);
                  }}
                  onDragEnd={() => {
                    setDraggedTabId(null);
                    setDragOverTabId(null);
                  }}
                  title={isEditing ? undefined : 'Click to open • Drag to reorder'}
                  className={`group relative flex items-center gap-1.5 pl-2.5 pr-3.5 py-2 rounded-xl text-[13.5px] font-bold transition-all select-none shadow-xs ${
                    isEditing ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
                  } ${
                    isActive
                      ? 'bg-gradient-to-r from-[#BE5103] to-[#B7410E] text-white shadow-md shadow-[#BE5103]/25 ring-1 ring-[#BE5103]/40'
                      : 'bg-[#FFFDFB] hover:bg-[#FDF6F0] text-[#2D1E16] border border-[#E2D4C9] hover:border-[#BE5103]/40'
                  } ${isDragging ? 'opacity-45 scale-95' : ''} ${
                    isDragOver ? 'ring-2 ring-[#069494] ring-offset-1 scale-[1.03]' : ''
                  }`}
                  onClick={() => !isEditing && handleSelectTemplate(tmpl)}
                >
                  {!isEditing && (
                    <GripVertical
                      className={`w-3.5 h-3.5 flex-shrink-0 transition-opacity ${
                        isActive ? 'text-white/70 group-hover:text-white' : 'text-[#A89689] opacity-50 group-hover:opacity-100'
                      }`}
                    />
                  )}
                  {isEditing ? (
                    <input
                      autoFocus
                      type="text"
                      value={tempTitle}
                      onChange={e => setTempTitle(e.target.value)}
                      onBlur={() => finishRename(tmpl._id)}
                      onKeyDown={e => e.key === 'Enter' && finishRename(tmpl._id)}
                      className="w-28 bg-white text-[#2D1E16] px-1.5 py-0.5 rounded-lg text-[13px] font-bold outline-none border border-[#BE5103]"
                      onClick={e => e.stopPropagation()}
                    />
                  ) : (
                    <span className="truncate max-w-[170px] leading-tight">{tmpl.title}</span>
                  )}

                  {isActive && !isEditing && (
                    <button
                      type="button"
                      title="Rename template"
                      onClick={e => {
                        e.stopPropagation();
                        startRename(tmpl);
                      }}
                      className="opacity-80 hover:opacity-100 p-0.5 transition-opacity"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {templates.length > 1 && (
                    <button
                      type="button"
                      title="Delete template"
                      onClick={e => {
                        e.stopPropagation();
                        handleDelete(tmpl._id);
                      }}
                      className={`p-0.5 rounded transition-opacity ${
                        isActive
                          ? 'opacity-80 hover:opacity-100 text-white hover:bg-white/20'
                          : 'opacity-0 group-hover:opacity-100 text-[#8C7769] hover:text-[#B7410E]'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            id="add-template-tab-btn"
            onClick={handleAddNew}
            className="flex-shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-[13px] font-bold
                       bg-white text-[#BE5103] border border-[#F7D0BA] hover:bg-[#FDF6F0] hover:border-[#BE5103]/40 transition-all shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 text-[#BE5103]" />
            New Template
          </button>
        </div>
      </div>

      <div className="glass-card p-4 shadow-sm border border-[#F0E5DC] flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="template-subject" className="text-xs font-bold uppercase tracking-wider text-[#5C4537]">
            Email Subject
          </label>
          <span className="text-[11px] text-[#8C7769]">
            Placeholders like <code className="text-[#BE5103] bg-[#FDF6F0] px-1 py-0.5 rounded font-mono font-semibold">{"{FirstName}"}</code> supported in subject
          </span>
        </div>
        <input
          id="template-subject"
          type="text"
          value={subject}
          onChange={e => setSubject(e.target.value)}
          onFocus={() => { lastFocusedRef.current = 'subject'; }}
          placeholder="e.g. Partnership opportunity with {Company}"
          style={fontStyle}
          className="input text-lg font-semibold py-3 px-4 bg-white border border-[#E8DDD5] focus:border-[#BE5103] rounded-xl text-[#2D1E16] shadow-sm tracking-tight transition-all"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-stretch">

        <div className="glass-card p-4 shadow-sm border border-[#F0E5DC] flex flex-col justify-between gap-3 h-full">
          <div className="flex flex-col gap-2 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <label htmlFor="template-body-editor" className="text-xs font-bold uppercase tracking-wider text-[#5C4537]">
                  Email Body
                </label>

                <div className="inline-flex items-center gap-0.5 bg-[#FDF6F0] p-0.5 rounded-lg border border-[#F7D0BA]">
                  <button
                    type="button"
                    onMouseDown={(e) => handleFormatCommand(e, 'bold')}
                    title="Bold (Ctrl+B) — Makes font visually bold"
                    className="w-6 h-6 rounded flex items-center justify-center font-extrabold text-xs text-[#BE5103] hover:bg-white hover:shadow-sm transition-all cursor-pointer"
                  >
                    B
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => handleFormatCommand(e, 'italic')}
                    title="Italic (Ctrl+I)"
                    className="w-6 h-6 rounded flex items-center justify-center italic font-serif text-xs text-[#6E594D] hover:text-[#BE5103] hover:bg-white hover:shadow-sm transition-all cursor-pointer"
                  >
                    I
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => handleFormatCommand(e, 'underline')}
                    title="Underline (Ctrl+U)"
                    className="w-6 h-6 rounded flex items-center justify-center underline text-xs text-[#6E594D] hover:text-[#BE5103] hover:bg-white hover:shadow-sm transition-all cursor-pointer"
                  >
                    U
                  </button>
                  <div className="w-[1px] h-3.5 bg-[#E8DDD5] mx-0.5" />
                  <button
                    type="button"
                    onMouseDown={(e) => handleFormatCommand(e, 'insertUnorderedList')}
                    title="Bullet List (•) — Adds clean bullet points"
                    className="w-6 h-6 rounded flex items-center justify-center text-xs text-[#6E594D] hover:text-[#BE5103] hover:bg-white hover:shadow-sm transition-all cursor-pointer"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => handleFormatCommand(e, 'insertOrderedList')}
                    title="Numbered List (1, 2, 3)"
                    className="w-6 h-6 rounded flex items-center justify-center text-xs text-[#6E594D] hover:text-[#BE5103] hover:bg-white hover:shadow-sm transition-all cursor-pointer"
                  >
                    <ListOrdered className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-[1px] h-3.5 bg-[#E8DDD5] mx-0.5" />
                  <button
                    type="button"
                    onMouseDown={insertLogicBlock}
                    title="Insert C-Logic Conditional [[ if (...) { cout << &quot;...&quot;; } ]] — or highlight formatted text first to wrap it!"
                    className="h-6 px-2 rounded flex items-center gap-1 font-mono text-[11px] font-bold text-[#057A7A] bg-[#EBF8F8] border border-[#ACE3E3] hover:bg-[#D5F1F1] hover:border-[#069494] transition-all cursor-pointer shadow-2xs"
                  >
                    <Braces className="w-3 h-3" />
                    <span>[[ if ]]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLogicHelp(v => !v)}
                    title="C-Logic [[ ... ]] Syntax Cheat Sheet"
                    className={`w-6 h-6 rounded flex items-center justify-center transition-all cursor-pointer ${
                      showLogicHelp ? 'bg-[#069494] text-white' : 'text-[#6E594D] hover:text-[#057A7A] hover:bg-white'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-[1px] h-3.5 bg-[#E8DDD5] mx-0.5" />
                  <select
                    aria-label="Font Family"
                    title="Font Family — Select font for highlighted text or entire email (MS Word style)"
                    value={currentFont}
                    onChange={(e) => handleFontChange(e.target.value)}
                    className="h-6 px-1.5 py-0 text-xs font-medium bg-white text-[#5C4537] rounded border border-[#E8DDD5] hover:border-[#BE5103] focus:outline-none focus:border-[#BE5103] cursor-pointer transition-all shadow-xs"
                  >
                    {FONT_OPTIONS.map((f) => (
                      <option key={f.label} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1 bg-[#F7F2EE] p-0.5 rounded-lg border border-[#E8DDD5]">
                <button
                  type="button"
                  onClick={() => setViewMode('visual')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === 'visual'
                      ? 'bg-white text-[#BE5103] shadow-sm'
                      : 'text-[#6E594D] hover:text-[#2D1E16]'
                  }`}
                  title="Visual WYSIWYG Mode (Bold displays as actual bold font, no HTML tags)"
                >
                  <Eye className="w-3 h-3 text-[#BE5103]" />
                  <span>Visual</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('code')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === 'code'
                      ? 'bg-white text-[#BE5103] shadow-sm'
                      : 'text-[#6E594D] hover:text-[#2D1E16]'
                  }`}
                  title="HTML Source Code Mode"
                >
                  <Code className="w-3 h-3 text-[#069494]" />
                  <span>HTML Source</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === 'preview'
                      ? 'bg-white text-[#057A7A] shadow-sm'
                      : 'text-[#6E594D] hover:text-[#2D1E16]'
                  }`}
                  title="Test & Preview final rendered email with [[ ... ]] C-logic executed against spreadsheet rows"
                >
                  <Play className="w-3 h-3 text-[#069494]" />
                  <span>Preview</span>
                </button>
              </div>
            </div>

            {viewMode === 'visual' ? (
              <div
                id="template-body-editor"
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onFocus={() => { lastFocusedRef.current = 'editor'; }}
                onInput={handleEditorInput}
                onKeyDown={handleEditorKeyDown}
                onPaste={handleEditorPaste}
                style={fontStyle}
                className="rich-editor flex-1 min-h-[260px] max-h-[460px] overflow-y-auto text-[15.5px] leading-relaxed transition-all"
                data-placeholder="Hi {FirstName}, enter your email message here... Use [[ if ((JobID) != &quot;&quot;) { cout << &quot;...&quot;; } ]] for conditional logic."
              />
            ) : viewMode === 'code' ? (
              <textarea
                id="template-body"
                value={body}
                onChange={e => setBody(e.target.value)}
                onFocus={() => { lastFocusedRef.current = 'editor'; }}
                rows={11}
                placeholder="<p>Hi {FirstName},</p>"
                style={fontStyle}
                className="textarea text-[14.5px] leading-relaxed p-4 bg-white border border-[#E8DDD5] focus:border-[#BE5103] rounded-xl resize-y flex-1 min-h-[260px] text-[#2D1E16] transition-all"
              />
            ) : (
              <div className="flex flex-col gap-2.5 flex-1 min-h-[260px] max-h-[460px] bg-white border border-[#ACE3E3] rounded-xl p-4 overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE6DE]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#057A7A] flex items-center gap-1.5">
                    <Play className="w-3.5 h-3.5" />
                    Live Rendered Output
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[#6E594D] font-medium">Test with row:</span>
                    <select
                      value={Math.min(previewRowIdx, Math.max(0, previewRows.length - 1))}
                      onChange={e => setPreviewRowIdx(Number(e.target.value))}
                      className="text-xs px-2 py-1 rounded-lg border border-[#E8DDD5] bg-[#FFFDFB] text-[#2D1E16] font-medium focus:outline-none focus:border-[#069494] cursor-pointer max-w-[260px]"
                    >
                      {previewRows.map((r, idx) => (
                        <option key={r.rowId || idx} value={idx}>
                          Row {idx + 1}: {r.email || r.FirstName || r.HRName || r.Company || 'Untitled'}
                          {r.JobID ? ` (${r.JobID})` : ' (No JobID)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="text-xs bg-[#FAF6F2] px-3 py-2 rounded-lg border border-[#EFE6DE]">
                  <span className="font-bold text-[#8C7769] mr-1.5">Subject:</span>
                  <span className="font-semibold text-[#2D1E16]">{previewEvaluated.subject || '(Empty subject)'}</span>
                </div>
                <div
                  style={fontStyle}
                  className="rich-editor !border-0 !shadow-none !p-1 !min-h-[160px] text-[15px] leading-relaxed [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_a]:text-[#BE5103] [&_a]:underline"
                  dangerouslySetInnerHTML={{
                    __html: previewEvaluated.body || '<span class="text-[#A89689] italic">Output evaluated to empty for this row.</span>',
                  }}
                />
              </div>
            )}

            {logicValidation.hasLogic && (
              <div
                className={`px-3 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-2 flex-wrap ${
                  logicValidation.valid
                    ? 'bg-[#EBF8F8] border-[#ACE3E3] text-[#057A7A]'
                    : 'bg-red-50 border-red-300 text-red-800'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {logicValidation.valid ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#069494] flex-shrink-0" />
                      <span>
                        C-Logic Active ({logicValidation.blockCount} block{logicValidation.blockCount > 1 ? 's' : ''}) — syntax valid
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 flex-shrink-0" />
                      <span>{logicValidation.errors[0].message}</span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {viewMode !== 'preview' && (
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className="text-[11px] font-bold underline cursor-pointer hover:opacity-80"
                    >
                      Test Output
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowLogicHelp(v => !v)}
                    className="text-[11px] font-bold underline cursor-pointer hover:opacity-80"
                  >
                    {showLogicHelp ? 'Hide Guide' : 'Syntax Guide'}
                  </button>
                </div>
              </div>
            )}

            {showLogicHelp && (
              <div className="p-3 rounded-xl bg-[#FAF6F2] border border-[#E8DDD5] text-[11.5px] text-[#4D3A2F] flex flex-col gap-1.5 animate-fade-in">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#2D1E16] flex items-center gap-1.5">
                    <Braces className="w-3.5 h-3.5 text-[#069494]" />
                    C-Logic Quick Guide (<code className="font-mono text-[#057A7A]">[[ ... ]]</code>)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowLogicHelp(false)}
                    className="text-[11px] font-bold text-[#8C7769] hover:text-[#2D1E16] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <div className="font-mono text-[11px] bg-white p-2 rounded-lg border border-[#EFE6DE] overflow-x-auto leading-relaxed">
                  {'[[ if ((JobID) != "" && (JobLink) != "") { cout << "'}<b>Job ID / Link:</b>{' {JobID} ({JobLink})"; } else if ((JobID) != "") { cout << "'}<b>Job ID:</b>{' {JobID}"; } ]]'}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#6E594D]">
                  <span>• Condition placeholders: <code className="font-mono text-[#057A7A]">(JobID)</code> or <code className="font-mono text-[#057A7A]">{'{JobID}'}</code></span>
                  <span>• Output with formatting: <code className="font-mono text-[#BE5103]">cout &lt;&lt; "..."</code> (paste bold, bullets, links directly inside quotes)</span>
                  <span>• Supported: <code className="font-mono">if / else if / else</code>, <code className="font-mono">&amp;&amp; || ! == !=</code>, <code className="font-mono">for / while</code>, <code className="font-mono">.empty()</code>, <code className="font-mono">.contains("...")</code>, <code className="font-mono">endl</code></span>
                </div>
              </div>
            )}
          </div>

          <div className="pt-2.5 border-t border-[#F0E5DC] flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-[#5C4537] flex items-center gap-1 mr-1">
              <Tag className="w-3.5 h-3.5 text-[#069494]" /> Placeholders (click to insert):
            </span>
            {availablePlaceholders.length === 0 ? (
              <span className="text-xs text-[#8C7769] italic">
                Add columns in the spreadsheet below (e.g. FirstName, Company, Role, HRName) to use them as placeholders.
              </span>
            ) : (
              availablePlaceholders.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => insertPlaceholder(p)}
                  title={`Click to insert {${p}} at cursor into ${lastFocusedRef.current === 'subject' ? 'Subject' : 'Email Body'}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold
                             bg-[#EBF8F8] text-[#057A7A] border border-[#ACE3E3] hover:bg-[#D5F1F1]
                             hover:border-[#069494] transition-all active:scale-95 cursor-pointer shadow-sm group"
                >
                  <span className="font-mono font-bold">{`{${p}}`}</span>
                  <span className="text-[10px] text-[#069494] opacity-75 group-hover:opacity-100">+ Insert</span>
                </button>
              ))
            )}
          </div>
        </div>

        {dispatchSlot && (
          <div className="flex flex-col h-full">
            {isValidElement(dispatchSlot)
              ? cloneElement(dispatchSlot, {
                  templateTitle: templates.find(t => t._id === activeId)?.title || 'Template',
                  templateFont: currentFont,
                })
              : dispatchSlot}
          </div>
        )}
      </div>
    </div>
  );
}
