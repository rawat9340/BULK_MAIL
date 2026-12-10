import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useMsal } from '@azure/msal-react';
import { loginRequest, getValidGraphToken, isDemoMode } from '../authConfig';
import {
  getVaultRecords,
  getTemplates,
  updateVaultStatus,
  markFollowUpSent,
  deleteVaultRecord,
  cleanCompletedVault,
  incrementRollingSentCount,
  getSettings,
  saveSettings,
} from '../api';
import {
  X,
  Bell,
  Send,
  Check,
  CheckCircle2,
  Clock,
  Trash2,
  Sparkles,
  RefreshCw,
  FileSpreadsheet,
  Search,
  ShieldCheck,
  ChevronRight,
  MessageSquare,
  Building2,
  Mail,
  User,
  ArrowRight,
  Filter,
  Zap,
  CheckSquare,
  Square,
  Sliders,
  Star,
  Calendar,
  Eye,
  Copy,
} from 'lucide-react';
import ScheduleModal from './ScheduleModal';
import toast from 'react-hot-toast';
import { interpolateTemplate } from '../utils/templateEngine';
import { findSendProblem } from '../utils/sendCheck';

function getDisplayRecipientName(item) {
  if (!item) return 'Recruiter';
  if (item.recipientName && item.recipientName.trim()) return item.recipientName.trim();
  if (item.body) {
    const match = item.body.match(/(?:Hi|Hello|Hey|Dear)\s+([A-Za-z]+)/i);
    if (match && match[1]) return match[1];
  }
  if (item.recipientEmail) {
    const userPart = item.recipientEmail.split('@')[0];
    const parts = userPart.split(/[._-]/).filter(Boolean);
    if (parts.length > 0) {
      return parts.map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ');
    }
  }
  return 'Recruiter';
}

function getDisplayCompany(item) {
  if (!item) return '';
  if (item.company && item.company.trim()) return item.company.trim();
  if (item.templateTitle && item.templateTitle !== 'Direct Outreach' && item.templateTitle !== 'Default') {
    return item.templateTitle.trim();
  }
  if (item.recipientEmail) {
    const domain = item.recipientEmail.split('@')[1];
    if (domain) {
      const name = domain.split('.')[0];
      if (name && !['gmail', 'outlook', 'yahoo', 'hotmail'].includes(name.toLowerCase())) {
        return name.charAt(0).toUpperCase() + name.slice(1);
      }
    }
  }
  return '';
}

function formatDaysAgo(sentAt) {
  if (!sentAt) return 'Unknown';
  const diffMs = Date.now() - new Date(sentAt).getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffDays === 0) {
    if (diffHours === 0) return 'Just now';
    return `${diffHours}h ago`;
  }
  if (diffDays === 1) return 'Yesterday';
  return `${diffDays} days ago`;
}

function formatDate(sentAt) {
  if (!sentAt) return '';
  try {
    return new Date(sentAt).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export default function FollowUpDrawer({
  isOpen,
  onClose,
  userEmail = 'default',
  onPushToSheet,
}) {
  const { instance, accounts } = useMsal();
  const senderName = accounts[0]?.name || accounts[0]?.username || 'Me';
  const [records, setRecords] = useState([]);
  const [stats, setStats] = useState({ total: 0, dueCount: 0, waitingCount: 0, completedCount: 0 });
  const [activeTab, setActiveTab] = useState('due');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());

  const [templates, setTemplates] = useState([]);
  const [defaultTemplateId, setDefaultTemplateId] = useState(() => {
    try {
      return localStorage.getItem('bulkmail_default_followup_template_id') || '';
    } catch {
      return '';
    }
  });
  const [selectedTemplateId, setSelectedTemplateId] = useState(() => {
    try {
      return localStorage.getItem('bulkmail_default_followup_template_id') || '';
    } catch {
      return '';
    }
  });
  const [minDelaySec, setMinDelaySec] = useState(15);
  const [maxDelaySec, setMaxDelaySec] = useState(90);
  const jitterSaveTimerRef = useRef(null);

  const [triggerDays, setTriggerDays] = useState(() => {
    try {
      const stored = localStorage.getItem('bulkmail_followup_trigger_days');
      return stored ? Math.max(1, parseInt(stored, 10)) || 5 : 5;
    } catch {
      return 5;
    }
  });

  const [composingItem, setComposingItem] = useState(null);
  const [viewingEmailItem, setViewingEmailItem] = useState(null);
  const [customComment, setCustomComment] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [persistedSettings, setPersistedSettings] = useState({});

  useEffect(() => {
    getSettings()
      .then(s => {
        if (s) setPersistedSettings(s);
      })
      .catch(() => {});
  }, []);

  const getToken = useCallback(async (forceRefresh = false) => {
    return await getValidGraphToken(instance, accounts, forceRefresh);
  }, [instance, accounts]);

  useEffect(() => {
    let active = true;
    getSettings()
      .then(settings => {
        if (!active || !settings) return;
        if (settings.followUpTriggerDays) {
          const days = Math.max(1, Number(settings.followUpTriggerDays) || 5);
          setTriggerDays(days);
          try {
            localStorage.setItem('bulkmail_followup_trigger_days', String(days));
          } catch {}
        }
        if (settings.defaultFollowUpTemplateId) {
          setDefaultTemplateId(settings.defaultFollowUpTemplateId);
          setSelectedTemplateId(prev => prev || settings.defaultFollowUpTemplateId);
          try {
            localStorage.setItem('bulkmail_default_followup_template_id', settings.defaultFollowUpTemplateId);
          } catch {}
        }
        if (settings.followUpMinDelaySec !== undefined) {
          setMinDelaySec(Number(settings.followUpMinDelaySec) || 15);
        } else if (settings.minDelaySec !== undefined) {
          setMinDelaySec(Number(settings.minDelaySec) || 15);
        }
        if (settings.followUpMaxDelaySec !== undefined) {
          setMaxDelaySec(Number(settings.followUpMaxDelaySec) || 90);
        } else if (settings.maxDelaySec !== undefined) {
          setMaxDelaySec(Number(settings.maxDelaySec) || 90);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      getTemplates().then(data => {
        if (Array.isArray(data) && data.length > 0) {
          setTemplates(data);

          setSelectedTemplateId(prev => {

            if (prev && data.some(t => t._id === prev)) return prev;

            if (defaultTemplateId && data.some(t => t._id === defaultTemplateId)) {
              return defaultTemplateId;
            }

            const followUpTmpl = data.find(t => t.title?.toLowerCase().includes('follow'));
            const initialId = followUpTmpl ? followUpTmpl._id : data[0]._id;

            setDefaultTemplateId(initialId);
            saveSettings({ defaultFollowUpTemplateId: initialId }).catch(() => {});
            return initialId;
          });
        }
      }).catch(() => {});
    }
  }, [isOpen, defaultTemplateId]);

  const activeFollowUpTemplate = useMemo(() => {
    return templates.find(t => t._id === selectedTemplateId) || templates[0];
  }, [templates, selectedTemplateId]);

  const handleSetAsDefault = async () => {
    if (!selectedTemplateId) return;
    try {
      setDefaultTemplateId(selectedTemplateId);
      try {
        localStorage.setItem('bulkmail_default_followup_template_id', selectedTemplateId);
      } catch {}
      await saveSettings({ defaultFollowUpTemplateId: selectedTemplateId });
      const chosen = templates.find(t => t._id === selectedTemplateId);
      toast.success(`⭐ "${chosen?.title || 'Template'}" saved as default on local disk!`, {
        icon: '⭐',
      });
    } catch {
      toast.error('Failed to save default preference to disk');
    }
  };

  const fetchVault = useCallback(async (customDays) => {
    setIsLoading(true);
    const activeDays = customDays !== undefined ? customDays : triggerDays;
    try {
      const data = await getVaultRecords(userEmail, activeDays);
      if (data && Array.isArray(data.records)) {
        setRecords(data.records);
        if (data.stats) setStats(data.stats);
      }
    } catch (err) {
      console.warn('[FollowUpDrawer] Fetch notice:', err.message);
    } finally {
      setIsLoading(false);
    }
  }, [userEmail, triggerDays]);

  const handleTriggerDaysChange = (newVal) => {
    const days = Math.max(1, Math.min(30, parseInt(newVal, 10) || 5));
    setTriggerDays(days);
    try {
      localStorage.setItem('bulkmail_followup_trigger_days', String(days));
    } catch {}
    saveSettings({ followUpTriggerDays: days }).catch(() => {});
    fetchVault(days);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vault-updated'));
    }
    toast.success(`Follow-up window set to ${days} days (saved to SSD)!`, { icon: '⏰' });
  };

  const handleMinDelayChange = (val) => {
    const num = Math.max(0, parseInt(val, 10) || 0);
    setMinDelaySec(num);
    if (jitterSaveTimerRef.current) clearTimeout(jitterSaveTimerRef.current);
    jitterSaveTimerRef.current = setTimeout(() => {
      saveSettings({ followUpMinDelaySec: num, followUpMaxDelaySec: maxDelaySec }).catch(() => {});
    }, 800);
  };

  const handleMaxDelayChange = (val) => {
    const num = Math.max(minDelaySec, parseInt(val, 10) || 10);
    setMaxDelaySec(num);
    if (jitterSaveTimerRef.current) clearTimeout(jitterSaveTimerRef.current);
    jitterSaveTimerRef.current = setTimeout(() => {
      saveSettings({ followUpMinDelaySec: minDelaySec, followUpMaxDelaySec: num }).catch(() => {});
    }, 800);
  };

  useEffect(() => {
    if (isOpen) {
      setActiveTab('due');
      fetchVault();
    }
  }, [isOpen, fetchVault]);

  useEffect(() => {
    const handleVaultUpdate = () => {
      fetchVault();
    };
    window.addEventListener('vault-updated', handleVaultUpdate);
    return () => window.removeEventListener('vault-updated', handleVaultUpdate);
  }, [fetchVault]);

  const triggerMs = useMemo(() => triggerDays * 24 * 60 * 60 * 1000, [triggerDays]);

  const dueRecords = useMemo(() => {
    const now = Date.now();
    return records.filter(item => {
      const deliveryTime = item.scheduledDeliveryTime
        ? new Date(item.scheduledDeliveryTime).getTime()
        : new Date(item.sentAt || 0).getTime();
      const ageMs = now - deliveryTime;
      const isDispatched = now >= deliveryTime;
      const isActive =
        item.status !== 'completed' &&
        item.status !== 'replied' &&
        item.status !== 'dismissed';

      return (
        isActive &&
        isDispatched &&
        ageMs >= triggerMs &&
        (item.followUpCount || 0) < 1
      );
    });
  }, [records, triggerMs]);

  const waitingRecords = useMemo(() => {
    const now = Date.now();
    return records.filter(item => {
      const deliveryTime = item.scheduledDeliveryTime
        ? new Date(item.scheduledDeliveryTime).getTime()
        : new Date(item.sentAt || 0).getTime();
      const ageMs = now - deliveryTime;
      const isDispatched = now >= deliveryTime;
      const isActive =
        item.status !== 'completed' &&
        item.status !== 'replied' &&
        item.status !== 'dismissed';

      return (
        isActive &&
        (item.followUpCount || 0) < 1 &&
        (!isDispatched || ageMs < triggerMs)
      );
    });
  }, [records, triggerMs]);

  const filteredRecords = useMemo(() => {
    const now = Date.now();
    return records.filter(item => {
      const deliveryTime = item.scheduledDeliveryTime
        ? new Date(item.scheduledDeliveryTime).getTime()
        : new Date(item.sentAt || 0).getTime();
      const ageMs = now - deliveryTime;
      const isDispatched = now >= deliveryTime;
      const isActive =
        item.status !== 'completed' &&
        item.status !== 'replied' &&
        item.status !== 'dismissed';

      const isDue =
        isActive &&
        isDispatched &&
        ageMs >= triggerMs &&
        (item.followUpCount || 0) < 1;

      const isWaiting =
        isActive &&
        (item.followUpCount || 0) < 1 &&
        (!isDispatched || ageMs < triggerMs);

      if (activeTab === 'waiting' && !isWaiting) return false;

      if (activeTab === 'due' && !isDue) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = (item.recipientName || '').toLowerCase().includes(q);
        const matchesCompany = (item.company || '').toLowerCase().includes(q);
        const matchesEmail = (item.recipientEmail || '').toLowerCase().includes(q);
        const matchesSubject = (item.subject || '').toLowerCase().includes(q);
        if (!matchesName && !matchesCompany && !matchesEmail && !matchesSubject) return false;
      }

      return true;
    });
  }, [records, activeTab, searchQuery, triggerMs]);

  const displayStats = useMemo(() => {
    const now = Date.now();
    let dueCount = 0;
    let waitingCount = 0;
    let completedCount = 0;

    records.forEach(item => {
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
      total: records.length,
      dueCount,
      waitingCount,
      completedCount,
    };
  }, [records, triggerMs]);

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    filteredRecords.length > 0 &&
    filteredRecords.every(r => selectedIds.has(r.id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        filteredRecords.forEach(r => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        filteredRecords.forEach(r => next.add(r.id));
        return next;
      });
    }
  };

  const selectedDueRecipients = useMemo(() => {
    return records
      .filter(r => selectedIds.has(r.id))
      .map(r => ({
        ...r,
        email: r.recipientEmail,
        FirstName: r.recipientName?.split(' ')[0] || r.recipientName || 'there',
        HRName: r.recipientName || 'there',
        Company: r.company || '',
        RoleName: r.jobTitle || '',
      }));
  }, [records, selectedIds]);

  const handleScheduleFollowUpConfirm = async ({ scheduledItems, stagingJitter, batchInfo, onProgress }) => {
    const problem = findSendProblem(scheduledItems.map(item => ({
      body: customComment.trim() || activeFollowUpTemplate?.body,
      recipient: item,
    })));
    if (problem) throw new Error(problem);

    let token = await getToken();
    if (!token && isDemoMode()) {
      token = 'mock-demo-token';
    }
    if (!token) {
      throw new Error('Please sign in with your Microsoft account to schedule follow-ups.');
    }

    const minStagingMs = stagingJitter?.minMs || 1000;
    const maxStagingMs = stagingJitter?.maxMs || 2500;

    for (let i = 0; i < scheduledItems.length; i++) {
      const item = scheduledItems[i];
      const toEmail = (item.recipientEmail || item.email || '').trim();

      if (typeof onProgress === 'function') {
        onProgress(i, scheduledItems.length, null, toEmail);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
          detail: {
            active: true,
            type: 'schedule',
            isFollowUp: true,
            mode: 'followup_scheduled',
            templateTitle: activeFollowUpTemplate?.title || 'Threaded Follow-Up',
            current: i + 1,
            total: scheduledItems.length,
            currentEmail: toEmail,
            recipientName: item.FirstName || item.recipientName || '',
            company: item.company || '',
            status: 'scheduling',
          }
        }));
      }

      const cleanSubject = (item.subject || 'Application').replace(/^(Re:\s*)+/i, '');
      const followUpSubject = `Re: ${cleanSubject}`;

      const rawComment = customComment.trim() || activeFollowUpTemplate?.body || "Hi {FirstName}, just wanted to follow up on my previous note regarding {Company}. Looking forward to hearing from you!";
      const commentWithPlaceholders = interpolateTemplate(rawComment, item, { isHtml: true });

      const originalSentDate = formatDate(item.scheduledDeliveryTime || item.sentAt);
      const originalBodySnippet = item.body
        ? item.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) + '...'
        : 'Earlier application message';

      const fullFollowUpHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; color: #1a1a1a; line-height: 1.5;">
          ${commentWithPlaceholders}
          <br /><br />
          <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0 16px 0;" />
          <div style="font-size: 12px; color: #666; margin-bottom: 12px; line-height: 1.4;">
            <b>From:</b> ${senderName}<br />
            <b>Sent:</b> ${originalSentDate}<br />
            <b>To:</b> ${toEmail}<br />
            <b>Subject:</b> ${item.subject || cleanSubject}
          </div>
          <div style="padding-left: 12px; border-left: 2px solid #ddd; color: #555; font-size: 13px;">
            ${originalBodySnippet}
          </div>
        </div>
      `;

      if (token !== 'mock-demo-token') {
        const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              subject: followUpSubject,
              body: {
                contentType: 'HTML',
                content: fullFollowUpHtml,
              },
              toRecipients: [{ emailAddress: { address: toEmail } }],
              singleValueExtendedProperties: [
                {
                  id: 'SystemTime 0x3FEF',
                  value: item.scheduledIso,
                },
              ],
            },
            saveToSentItems: true,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || 'Failed to schedule follow-up via Microsoft Graph');
        }
      }

      await markFollowUpSent(item.id);
      incrementRollingSentCount(item.scheduledIso).catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('email-scheduled-success', {
          detail: { deliveryIso: item.scheduledIso }
        }));
      }
      if (item.scheduledIso) {
        await updateVaultStatus(item.id, { followUpScheduledTime: item.scheduledIso }).catch(() => {});
      }

      if (i < scheduledItems.length - 1) {
        const randomStagingDelay = Math.floor(minStagingMs + Math.random() * (maxStagingMs - minStagingMs + 1));
        const delaySecDisplay = Math.round(randomStagingDelay / 1000);
        if (typeof onProgress === 'function') {
          onProgress(i + 1, scheduledItems.length, delaySecDisplay, toEmail);
        }
        await new Promise(r => setTimeout(r, randomStagingDelay));
      } else {
        if (typeof onProgress === 'function') {
          onProgress(i + 1, scheduledItems.length, null, toEmail);
        }
      }
    }

    setSelectedIds(new Set());
    await fetchVault();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('vault-updated'));
      window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
        detail: {
          active: false,
          type: 'schedule',
          current: scheduledItems.length,
          total: scheduledItems.length,
          status: 'completed',
        }
      }));
    }
  };

  const handleQueueSelectedWithJitter = () => {
    const selectedList = records.filter(r => selectedIds.has(r.id));
    if (selectedList.length === 0) {
      return toast.error('No recruiters selected');
    }
    if (!activeFollowUpTemplate) {
      return toast.error('Please select a template');
    }

    const tasks = selectedList.map(item => ({
      rowId: `vault-${item.id}`,
      vaultId: item.id,
      isFollowUp: true,
      originalSubject: item.subject,
      originalBody: item.body,
      originalSentDate: formatDate(item.scheduledDeliveryTime || item.sentAt),
      recipient: {
        email: item.recipientEmail,
        FirstName: item.recipientName || '',
        HRName: item.recipientName || '',
        Company: item.company || '',
        Role: item.jobTitle || '',
        RoleName: item.jobTitle || '',
      },
      templateSubject: activeFollowUpTemplate.subject || 'Following up on our conversation',
      templateBody: activeFollowUpTemplate.body || '<p>Hi {FirstName}, just wanted to follow up...</p>',
      templateTitle: activeFollowUpTemplate.title || 'Follow Up',
    }));

    const problem = findSendProblem(tasks.map(t => ({ body: t.templateBody, recipient: t.recipient })));
    if (problem) return toast.error(problem, { duration: 8000 });

    window.dispatchEvent(
      new CustomEvent('enqueue-external-batch', {
        detail: {
          tasks,
          minDelaySec,
          maxDelaySec,
        },
      })
    );

    setSelectedIds(new Set());
    onClose();
    toast.success(
      `Dispatched ${tasks.length} follow-up(s) to Queue with ${minDelaySec}s–${maxDelaySec}s jitter!`,
      { icon: '🚀' }
    );
  };

  const openComposer = (item) => {
    setComposingItem(item);
    const greeting = item.recipientName ? `Hi ${item.recipientName},` : 'Hi there,';
    const roleRef = item.jobTitle
      ? `${item.jobTitle} opportunity${item.company ? ` at ${item.company}` : ''}`
      : item.company ? `opportunities at ${item.company}` : 'my previous note below';

    setCustomComment(
      `${greeting}\n\nJust wanted to quickly follow up on my note below regarding the ${roleRef}. I'd love to connect if you're looking for someone with strong software engineering experience!\n\nLooking forward to hearing from you,\n${senderName}`
    );
  };

  const handleSendSingleFollowUp = async () => {
    if (!composingItem) return;
    const problem = findSendProblem([{
      body: customComment,
      recipient: { ...composingItem, email: composingItem.recipientEmail },
    }]);
    if (problem) return toast.error(problem, { duration: 8000 });
    setIsSending(true);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
        detail: {
          active: true,
          type: 'send',
          isFollowUp: true,
          mode: 'followup_direct',
          templateTitle: activeFollowUpTemplate?.title || 'Threaded Follow-Up',
          current: 1,
          total: 1,
          currentEmail: composingItem.recipientEmail,
          recipientName: composingItem.recipientName || '',
          company: composingItem.company || '',
          status: 'sending',
        }
      }));
    }

    try {
      const token = await getToken();
      const toEmail = composingItem.recipientEmail;
      const cleanSubject = (composingItem.subject || 'Application')
        .replace(/^(re:\s*)+/i, '')
        .trim();
      const followUpSubject = `Re: ${cleanSubject}`;

      const commentHtml = interpolateTemplate(customComment, composingItem, { isHtml: true }).replace(/\n/g, '<br />');
      const originalSentDate = formatDate(composingItem.scheduledDeliveryTime || composingItem.sentAt) || 'earlier';
      const originalBodySnippet = composingItem.body || '';

      const fullFollowUpHtml = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; color: #1a1a1a; line-height: 1.5;">
          ${commentHtml}
          <br /><br />
          <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0 16px 0;" />
          <div style="font-size: 12px; color: #666; margin-bottom: 12px; line-height: 1.4;">
            <b>From:</b> ${senderName}<br />
            <b>Sent:</b> ${originalSentDate}<br />
            <b>To:</b> ${toEmail}<br />
            <b>Subject:</b> ${composingItem.subject || cleanSubject}
          </div>
          <div style="padding-left: 12px; border-left: 2px solid #ddd; color: #555; font-size: 13px;">
            ${originalBodySnippet}
          </div>
        </div>
      `;

      if (token !== 'mock-demo-token') {
        const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              subject: followUpSubject,
              body: {
                contentType: 'HTML',
                content: fullFollowUpHtml,
              },
              toRecipients: [{ emailAddress: { address: toEmail } }],
            },
            saveToSentItems: true,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || 'Failed to send follow-up email via Microsoft Graph');
        }
      } else {
        await new Promise(r => setTimeout(r, 600));
      }

      await markFollowUpSent(composingItem.id);
      incrementRollingSentCount().catch(() => {});
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('email-sent-success'));
        window.dispatchEvent(new CustomEvent('vault-updated'));
        window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
          detail: {
            active: false,
            type: 'send',
            current: 1,
            total: 1,
            currentEmail: toEmail,
            status: 'completed',
          }
        }));
      }

      toast.success(`Follow-up sent to ${toEmail}!`, { icon: '🚀' });
      setComposingItem(null);
      await fetchVault();
    } catch (err) {
      console.error('[FollowUpDrawer] Send error:', err);
      toast.error(`Error sending follow-up: ${err.message}`);
    } finally {
      setIsSending(false);
    }
  };

  const buildSheetContactPayload = (item) => {
    const dispName = getDisplayRecipientName(item);
    const dispComp = getDisplayCompany(item);
    return {
      email: item.recipientEmail,
      FirstName: dispName !== 'Recruiter' ? dispName : '',
      HRName: dispName !== 'Recruiter' ? dispName : '',
      Company: dispComp,
      Role: item.jobTitle || '',
      placeholders: item.placeholders || {},
      isFromVault: true,
      isFollowUp: true,
      threadMode: 'same_thread',
      vaultId: item.id,
      originalSubject: item.subject,
      originalBody: item.body,
      originalSentDate: item.scheduledDeliveryTime || item.sentAt,
      _dispName: dispName,
      _dispComp: dispComp,
    };
  };

  const handlePushToSheet = (item) => {
    if (typeof onPushToSheet !== 'function' || !item) return;
    const { _dispName, _dispComp, ...payload } = buildSheetContactPayload(item);
    onPushToSheet(payload);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('select-template-tab', { detail: { titleOrId: activeFollowUpTemplate?.title || 'Follow Up' } })
      );
    }
    toast.success(
      `Loaded ${_dispName} (${_dispComp || item.recipientEmail}) into sheet in "Same Thread" mode!`,
      { icon: '🔄', duration: 3500 }
    );
  };

  const handlePushSelectedToSheet = () => {
    if (typeof onPushToSheet !== 'function') return;
    const selectedItems = records.filter(r => selectedIds.has(r.id));
    if (selectedItems.length === 0) return toast.error('Select at least one recruiter first.');

    const payloads = selectedItems.map(item => {
      const { _dispName, _dispComp, ...payload } = buildSheetContactPayload(item);
      return payload;
    });

    onPushToSheet(payloads);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('select-template-tab', { detail: { titleOrId: activeFollowUpTemplate?.title || 'Follow Up' } })
      );
    }
    toast.success(
      `Loaded ${payloads.length} recruiter${payloads.length === 1 ? '' : 's'} into sheet in "Same Thread" mode!`,
      { icon: '🔄', duration: 3500 }
    );
    setSelectedIds(new Set());
    if (typeof onClose === 'function') onClose();
  };

  const handleRestoreAsTemplate = (item) => {
    if (!item) return;
    const comp = getDisplayCompany(item);
    const baseTitle = item.templateTitle && item.templateTitle !== 'Direct Outreach' && item.templateTitle !== 'Default'
      ? item.templateTitle
      : comp ? `${comp} Outreach` : 'Outreach Template';

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('create-template-from-vault', {
          detail: {
            title: `${baseTitle} (Copy)`,
            subject: item.subject || '',
            body: item.body || '',
          },
        })
      );
    }
  };

  const handleUpdateStatus = async (id, status) => {
    try {
      await updateVaultStatus(id, { status });
      await fetchVault();
      if (status === 'replied') {
        toast.success('Marked as replied! Great job! 🎉');
      } else if (status === 'dismissed') {
        toast('Dismissed from follow-up queue', { icon: '✕' });
      }
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteVaultRecord(id);
      await fetchVault();
      toast.success('Removed from outreach vault');
    } catch {
      toast.error('Failed to delete record');
    }
  };

  const handleBulkUpdateStatus = async (status) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    try {
      await Promise.all(ids.map(id => updateVaultStatus(id, { status })));
      setSelectedIds(new Set());
      await fetchVault();
      if (status === 'replied') {
        toast.success(`Marked ${ids.length} recruiter${ids.length === 1 ? '' : 's'} as replied! 🎉`);
      } else if (status === 'dismissed') {
        toast(`Dismissed ${ids.length} recruiter${ids.length === 1 ? '' : 's'} from follow-up queue`, { icon: '✕' });
      }
    } catch {
      toast.error('Failed to update selected records');
    }
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!confirm(`Delete ${ids.length} selected outreach record${ids.length === 1 ? '' : 's'} from your vault?`)) {
      return;
    }
    try {
      await Promise.all(ids.map(id => deleteVaultRecord(id)));
      setSelectedIds(new Set());
      await fetchVault();
      toast.success(`Deleted ${ids.length} record${ids.length === 1 ? '' : 's'} from vault`);
    } catch {
      toast.error('Failed to delete selected records');
    }
  };

  const handleBulkCloneTemplates = () => {
    const selectedItems = records.filter(r => selectedIds.has(r.id));
    if (selectedItems.length === 0) return;

    const seen = new Set();
    const uniqueItems = [];
    for (const item of selectedItems) {
      const sig = `${(item.subject || '').trim()}::${(item.body || '').trim()}`;
      if (!seen.has(sig)) {
        seen.add(sig);
        uniqueItems.push(item);
      }
    }

    uniqueItems.forEach(item => handleRestoreAsTemplate(item));
    if (uniqueItems.length > 1) {
      toast.success(`Cloned ${uniqueItems.length} unique templates into Studio!`, { icon: '📋' });
    }
  };

  const handleCleanCompleted = async () => {
    try {
      const res = await cleanCompletedVault(userEmail);
      await fetchVault();
      toast.success(`Cleaned ${res?.count || 0} completed/dismissed records!`, { icon: '🧹' });
    } catch {
      toast.error('Failed to clean records');
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (viewingEmailItem) setViewingEmailItem(null);
        else if (composingItem && !isSending) setComposingItem(null);
        else if (!isScheduleModalOpen && typeof onClose === 'function') onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, viewingEmailItem, composingItem, isSending, isScheduleModalOpen, onClose]);

  if (!isOpen) return null;

  const modalContent = (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/45 backdrop-blur-xs animate-fade-in">
      <div
        className="fixed inset-0"
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Follow-Up Manager"
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-[1220px] h-[90vh] max-h-[860px] bg-[#FFFDFB] rounded-3xl shadow-2xl border border-[#EBDCD0] overflow-hidden grid grid-cols-1 lg:grid-cols-[430px_1fr] animate-in zoom-in-95 duration-200"
      >
        <aside className="flex flex-col bg-[#FFF9F6] border-b lg:border-b-0 lg:border-r border-[#EFE2D8] h-full overflow-hidden">
          <div className="px-5 py-4 border-b border-[#F0E5DC] bg-white/90 flex items-center justify-between gap-3 flex-shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center shadow-xs flex-shrink-0"
                style={{ background: 'linear-gradient(135deg, #BE5103 0%, #B7410E 60%, #FFCE1B 100%)' }}
              >
                <Bell className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-extrabold text-base sm:text-lg text-[#2D1E16] tracking-tight truncate">
                    Follow-Up Manager
                  </h2>
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FDE68A] flex-shrink-0">
                    {triggerDays}-Day Trigger
                  </span>
                </div>
                <p className="text-[11.5px] text-[#7A6355] mt-0.5 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                  <span className="truncate">Zero-clutter vault • Auto-purged after 60d</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              <button
                type="button"
                onClick={() => fetchVault()}
                disabled={isLoading}
                title="Refresh vault"
                className="p-2 rounded-xl text-[#8C7769] hover:text-[#352115] hover:bg-[#F3E7DF] transition-all cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                title="Close (Esc)"
                className="lg:hidden p-2 rounded-xl text-[#8C7769] hover:text-[#352115] hover:bg-[#F3E7DF] transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3.5">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('waiting')}
                className={`rounded-xl p-2.5 border shadow-xs flex flex-col text-left transition-all cursor-pointer ${
                  activeTab === 'waiting'
                    ? 'bg-amber-50/90 border-[#BE5103] ring-1 ring-[#BE5103]'
                    : 'bg-white border-[#EBDCD0] hover:border-[#BE5103]/50'
                }`}
                title="View outreach currently in the waiting window"
              >
                <span className="text-[10.5px] font-bold text-[#553C2E] uppercase tracking-wider flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[#553C2E]" />
                  In Window
                </span>
                <span className="text-xl font-black text-[#2D1E16] mt-0.5 leading-tight">{displayStats.waitingCount}</span>
                <span className="text-[10px] text-[#8C7769]">Day &lt; {triggerDays}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`rounded-xl p-2.5 border shadow-xs flex flex-col text-left transition-all cursor-pointer ${
                  activeTab === 'due'
                    ? 'bg-[#FFF8F3] border-[#BE5103] ring-1 ring-[#BE5103]'
                    : 'bg-white border-[#F3D7C8] hover:border-[#BE5103]/50'
                }`}
                title="View recruiters ready for follow-up"
              >
                <span className="text-[10.5px] font-bold text-[#BE5103] uppercase tracking-wider flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#BE5103] animate-pulse" />
                  Ready Now
                </span>
                <span className="text-xl font-black text-[#2D1E16] mt-0.5 leading-tight">{displayStats.dueCount}</span>
                <span className="text-[10px] text-[#8C7769]">{triggerDays}+ days</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`rounded-xl p-2.5 border shadow-xs flex flex-col text-left transition-all cursor-pointer ${
                  activeTab === 'all'
                    ? 'bg-emerald-50/70 border-emerald-600 ring-1 ring-emerald-600'
                    : 'bg-white border-[#EBDCD0] hover:border-emerald-500'
                }`}
                title="View all outreach history"
              >
                <span className="text-[10.5px] font-bold text-emerald-700 uppercase tracking-wider flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  Completed
                </span>
                <span className="text-xl font-black text-[#2D1E16] mt-0.5 leading-tight">{displayStats.completedCount}</span>
                <span className="text-[10px] text-[#8C7769]">Followed up</span>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-[#EFE2D8] p-3.5 shadow-2xs flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#7A6355]">
                  Follow-Up Template
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedTemplateId}
                    onChange={e => setSelectedTemplateId(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#EBDCD0] bg-[#FFFDFB] text-xs font-bold text-[#BE5103] focus:outline-none focus:border-[#BE5103] shadow-2xs cursor-pointer"
                  >
                    {templates.map(t => {
                      const isDef = t._id === defaultTemplateId;
                      return (
                        <option key={t._id} value={t._id}>
                          📄 {t.title} {isDef ? '★' : ''}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="button"
                    onClick={handleSetAsDefault}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-all cursor-pointer flex-shrink-0 ${
                      selectedTemplateId === defaultTemplateId
                        ? 'bg-[#FEF3C7] border border-[#FCD34D] shadow-xs hover:bg-[#FDE68A]'
                        : 'bg-[#FFFDFB] border border-[#EBDCD0] hover:border-[#BE5103] shadow-2xs'
                    }`}
                    title={
                      selectedTemplateId === defaultTemplateId
                        ? '★ Permanent default template for follow-ups'
                        : 'Set as permanent default follow-up template'
                    }
                  >
                    <Star
                      className={`w-4 h-4 transition-transform active:scale-125 ${
                        selectedTemplateId === defaultTemplateId
                          ? 'fill-[#F59E0B] text-[#F59E0B]'
                          : 'text-[#8C7769] hover:text-[#BE5103]'
                      }`}
                    />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#F5EBE1] text-xs">
                <span className="font-bold text-[#5C4537] flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#BE5103]" />
                  <span>Random Jitter</span>
                </span>
                <div className="flex items-center gap-1.5 font-mono">
                  <input
                    type="number"
                    min="0"
                    max="300"
                    value={minDelaySec}
                    onChange={e => handleMinDelayChange(e.target.value)}
                    className="w-14 px-2 py-1 text-center font-bold text-xs rounded-lg border border-[#EBDCD0] bg-[#FFFDFB] text-[#2D1E16] focus:border-[#BE5103] focus:outline-none"
                  />
                  <span className="text-[#8C7769] font-sans">s to</span>
                  <input
                    type="number"
                    min="1"
                    max="600"
                    value={maxDelaySec}
                    onChange={e => handleMaxDelayChange(e.target.value)}
                    className="w-14 px-2 py-1 text-center font-bold text-xs rounded-lg border border-[#EBDCD0] bg-[#FFFDFB] text-[#2D1E16] focus:border-[#BE5103] focus:outline-none"
                  />
                  <span className="text-[#8C7769] font-sans">s</span>
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2.5 border-t border-[#F5EBE1] text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#5C4537] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#BE5103]" />
                    <span>Follow-Up Window</span>
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-xs">
                    <span className="text-[#8C7769] font-sans text-[11px]">Custom:</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={triggerDays}
                      onChange={e => handleTriggerDaysChange(e.target.value)}
                      className="w-12 px-1.5 py-0.5 text-center font-bold text-xs rounded-lg border border-[#EBDCD0] bg-[#FFFDFB] text-[#2D1E16] focus:border-[#BE5103] focus:outline-none"
                    />
                    <span className="text-[#8C7769] font-sans text-[11px]">d</span>
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[3, 4, 5, 6, 7].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => handleTriggerDaysChange(d)}
                      className={`py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
                        triggerDays === d
                          ? 'bg-[#BE5103] text-white shadow-xs'
                          : 'bg-[#FFFDFB] border border-[#EBDCD0] text-[#7A6355] hover:border-[#BE5103] hover:text-[#BE5103]'
                      }`}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {selectedIds.size > 0 ? (
              <div className="mt-auto rounded-2xl border-2 border-[#F7C4B2] bg-gradient-to-br from-[#FFF5ED] to-white p-3.5 shadow-sm flex flex-col gap-2.5 animate-fade-in">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-xs text-[#2D1E16]">
                      {selectedIds.size} Recruiter{selectedIds.size === 1 ? '' : 's'} Selected
                    </div>
                    <div className="text-[11px] text-[#7A6355]">
                      "{activeFollowUpTemplate?.title || 'Follow Up'}" • {minDelaySec}s–{maxDelaySec}s jitter
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-[11px] font-bold text-[#8C7769] hover:text-[#BE5103] underline cursor-pointer"
                  >
                    Clear
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={handleQueueSelectedWithJitter}
                    className="btn-send-green justify-center py-2 px-2 rounded-xl text-[11.5px] font-black active:scale-95 transition-all shadow-sm cursor-pointer flex items-center gap-1"
                    title="Send immediately in background with jitter"
                  >
                    <Zap className="w-3.5 h-3.5 text-emerald-100 flex-shrink-0" />
                    <span className="truncate">Send ({selectedIds.size})</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsScheduleModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11.5px] font-bold text-[#BE5103] bg-white border border-[#BE5103]/45 hover:bg-[#FDF2EA] active:scale-95 transition-all shadow-2xs cursor-pointer"
                    title="Schedule follow-up batch for morning window"
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#BE5103] flex-shrink-0" />
                    <span className="truncate">Schedule</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePushSelectedToSheet}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11.5px] font-bold text-[#057A7A] bg-[#EBF8F8] border border-[#ACE3E3] hover:bg-[#D5F1F1] hover:border-[#069494] active:scale-95 transition-all shadow-2xs cursor-pointer"
                    title="Push all selected recruiters to spreadsheet in Same Thread mode"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#069494] flex-shrink-0" />
                    <span className="truncate">To Sheet</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-[#F5E0D0]">
                  <button
                    type="button"
                    onClick={handleBulkCloneTemplates}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[11px] font-semibold text-[#8C4A2F] bg-[#FFF5EE] hover:bg-[#FFE8D6] border border-[#FCDCC9] transition-all cursor-pointer"
                    title="Clone unique templates from selected records into Studio"
                  >
                    <Copy className="w-3 h-3 text-[#BE5103] flex-shrink-0" />
                    <span className="truncate">Clone</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBulkUpdateStatus('replied')}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-all cursor-pointer"
                    title="Mark all selected recruiters as Replied"
                  >
                    <span className="truncate">✓ Replied</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleBulkUpdateStatus('dismissed')}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[11px] font-semibold text-[#6E594D] bg-white hover:bg-[#F3E7DF] border border-[#E8DDD5] transition-all cursor-pointer"
                    title="Dismiss selected recruiters from follow-up queue"
                  >
                    <span className="truncate">Dismiss</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBulkDelete}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-1.5 rounded-lg text-[11px] font-semibold text-red-700 bg-red-50/80 hover:bg-red-100 border border-red-200 transition-all cursor-pointer"
                    title="Delete selected recruiters from vault"
                  >
                    <Trash2 className="w-3 h-3 flex-shrink-0" />
                    <span className="truncate">Delete</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-auto rounded-2xl border border-dashed border-[#E5D3C5] bg-white/60 p-3.5 text-center flex flex-col items-center gap-1">
                <span className="text-xs font-bold text-[#5C4537]">Batch Command Center</span>
                <span className="text-[11px] text-[#8C7769] leading-relaxed">
                  Check recruiters on the right or click <strong>Select All</strong> below to Send Now, Schedule, Push to Sheet, Mark Replied, or Clean up in bulk.
                </span>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-[#F0E5DC] bg-white/80 flex items-center justify-between text-[11px] text-[#8C7769] flex-shrink-0">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>60-day auto-purge</span>
            </span>

            {(displayStats.completedCount > 0 || displayStats.total > 0) && (
              <button
                type="button"
                onClick={handleCleanCompleted}
                className="text-[11.5px] font-bold text-[#8C7769] hover:text-red-600 hover:underline cursor-pointer flex items-center gap-1"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clean Finished</span>
              </button>
            )}
          </div>
        </aside>

        <section className="flex flex-col bg-[#FFFDFB] h-full overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#F0E5DC] bg-white flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
            <div className="flex items-center gap-1 bg-[#F5EBE1] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('waiting')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'waiting'
                    ? 'bg-white text-[#553C2E] shadow-xs'
                    : 'text-[#7D5B49] hover:text-[#352115]'
                }`}
              >
                <Clock className="w-3.5 h-3.5 text-[#8C7769]" />
                <span>In Window ({waitingRecords.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('due')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'due'
                    ? 'bg-white text-[#BE5103] shadow-xs'
                    : 'text-[#7D5B49] hover:text-[#352115]'
                }`}
              >
                <span>🔔 Ready for Follow Up ({dueRecords.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'all'
                    ? 'bg-white text-[#352115] shadow-xs'
                    : 'text-[#7D5B49] hover:text-[#352115]'
                }`}
              >
                <span>📁 All Outreach ({records.length})</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-1 justify-end min-w-[200px]">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-[#9E877A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Search recruiter, company..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-[#EBDCD0] text-xs bg-[#FFFDFB] text-[#352115] focus:outline-none focus:border-[#BE5103] placeholder-[#A8968B]"
                />
              </div>

              <button
                type="button"
                onClick={onClose}
                title="Close Follow-Up Manager (Esc)"
                className="hidden lg:flex p-2 rounded-xl text-[#8C7769] hover:text-[#352115] hover:bg-[#F3E7DF] transition-all cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-4 flex flex-col gap-3">
          {filteredRecords.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border-2 border-dashed border-[#F0E5DC] rounded-2xl bg-[#FFFDFB]">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF0E6] flex items-center justify-center text-[#BE5103] mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="font-bold text-sm text-[#352115]">
                {activeTab === 'due'
                  ? 'No follow-ups due right now!'
                  : activeTab === 'waiting'
                  ? 'No outreach currently awaiting Day 5!'
                  : 'No outreach records found'}
              </h3>
              <p className="text-xs text-[#8C7769] max-w-sm mt-1 leading-relaxed">
                {activeTab === 'due'
                  ? `Recipients will appear here once ${triggerDays} days have elapsed since initial outreach.`
                  : activeTab === 'waiting'
                  ? `Emails you dispatch land here during the ${triggerDays}-day waiting window before becoming ready for follow-up.`
                  : 'Emails you send through BulkMail are automatically saved to your private local disk vault.'}
              </p>
            </div>
          ) : (
            filteredRecords.map(item => {
              const now = Date.now();
              const deliveryTime = item.scheduledDeliveryTime
                ? new Date(item.scheduledDeliveryTime).getTime()
                : new Date(item.sentAt || 0).getTime();
              const ageMs = now - deliveryTime;
              const isDispatched = now >= deliveryTime;
              const isActive =
                item.status !== 'completed' &&
                item.status !== 'replied' &&
                item.status !== 'dismissed';
              const isDue =
                isActive &&
                isDispatched &&
                ageMs >= triggerMs &&
                (item.followUpCount || 0) < 1;
              const isSelected = selectedIds.has(item.id);

              return (
                <div
                  key={item.id}
                  className={`p-4 rounded-2xl border transition-all duration-200 bg-white ${
                    isSelected
                      ? 'border-[#BE5103] ring-1 ring-[#BE5103] bg-[#FFFBF8]'
                      : isDue
                      ? 'border-[#F7C4B2] shadow-sm hover:border-[#BE5103]'
                      : 'border-[#F0E5DC] hover:border-[#D5C0B0]'
                  }`}
                >

                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">

                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        className="mt-1 w-4 h-4 rounded text-[#BE5103] focus:ring-[#BE5103] border-[#D5C0B0] cursor-pointer"
                      />

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-[#2D1E16]">
                            {getDisplayRecipientName(item)}
                          </span>

                          {getDisplayCompany(item) && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#FAF0E6] text-[#9A3412] border border-[#FED7AA]">
                              <Building2 className="w-3 h-3" />
                              {getDisplayCompany(item)}
                            </span>
                          )}

                          {item.templateTitle && item.templateTitle !== 'Direct Outreach' && item.templateTitle !== 'Default' && item.templateTitle !== getDisplayCompany(item) && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-[#FAF4EE] text-[#7A6355] border border-[#E8DDD5]">
                              {item.templateTitle}
                            </span>
                          )}

                          {item.jobTitle && (
                            <span className="text-[11px] font-medium text-[#7A6355]">
                              • {item.jobTitle}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 mt-1 text-xs text-[#8C7769]">
                          <span className="font-mono text-[#553C2E] font-medium flex items-center gap-1">
                            <Mail className="w-3 h-3 text-[#9E877A]" />
                            {item.recipientEmail}
                          </span>
                          <span>•</span>
                          <span className="flex items-center gap-1 text-[11px]">
                            <Clock className="w-3 h-3 text-[#9E877A]" />
                            {isDispatched ? (
                              <>
                                {item.scheduledDeliveryTime ? 'Delivered' : 'Sent'} {formatDaysAgo(deliveryTime)} ({formatDate(deliveryTime)})
                              </>
                            ) : (
                              <>
                                Scheduled for {formatDate(deliveryTime)} ({new Date(deliveryTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})
                              </>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      {item.status === 'completed' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Check className="w-3 h-3" />
                          {item.followUpScheduledTime && new Date(item.followUpScheduledTime).getTime() > Date.now()
                            ? `Follow-Up Scheduled (${formatDate(item.followUpScheduledTime)})`
                            : 'Followed up'}
                        </span>
                      ) : item.status === 'replied' ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          🎉 Replied
                        </span>
                      ) : item.status === 'dismissed' ? (
                        <span className="text-[11px] font-medium text-[#9E877A] px-2 py-0.5 rounded-md bg-[#F5EBE1]">
                          Dismissed
                        </span>
                      ) : isDue ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] animate-pulse">
                          🔔 Due Now ({triggerDays}d+)
                        </span>
                      ) : !isDispatched ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200">
                          🕒 Queued in Cloud
                        </span>
                      ) : (
                        <span className="text-[11px] font-medium text-[#7D5B49] px-2 py-0.5 rounded-md bg-[#FAF0E6]">
                          ⏳ In {triggerDays}-Day Window
                        </span>
                      )}
                    </div>
                  </div>

                  {item.subject && (
                    <div className="mt-2.5 ml-6 px-3 py-1.5 rounded-xl bg-[#FAF6F0] border border-[#F0E5DC] text-xs text-[#5C4537] flex items-center justify-between gap-2 font-medium">
                      <div className="truncate flex-1">
                        <span className="font-bold text-[#8C7769] mr-1">Subject:</span>
                        {item.subject}
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewingEmailItem(item)}
                        className="text-[11px] font-bold text-[#BE5103] hover:underline flex items-center gap-1 flex-shrink-0 cursor-pointer ml-2"
                        title="Preview the exact email body and context that was sent"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View Sent Email</span>
                      </button>
                    </div>
                  )}

                  <div className="mt-3.5 ml-6 pt-3 border-t border-[#F5EBE1] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">

                      {item.status !== 'completed' && item.status !== 'replied' && (
                        <button
                          onClick={() => openComposer(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-[#BE5103] hover:bg-[#A34300] active:scale-95 transition-all shadow-xs cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>1-Click Send</span>
                        </button>
                      )}

                      <button
                        onClick={() => handlePushToSheet(item)}
                        title="Load contact into active spreadsheet with Follow Up template"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#553C2E] bg-[#F5EBE1] hover:bg-[#EBDCD0] transition-all cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-[#BE5103]" />
                        <span>To Sheet</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRestoreAsTemplate(item)}
                        title="Restore a copy of this email as a new template tab in Studio"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-[#8C4A2F] bg-[#FFF5EE] hover:bg-[#FFE8D6] border border-[#FCDCC9] transition-all cursor-pointer shadow-2xs"
                      >
                        <Copy className="w-3.5 h-3.5 text-[#BE5103]" />
                        <span>Clone Template</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {item.status !== 'replied' && (
                        <button
                          onClick={() => handleUpdateStatus(item.id, 'replied')}
                          title="Mark as Replied"
                          className="text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 px-2 py-1 rounded-lg transition-all cursor-pointer"
                        >
                          ✓ Replied
                        </button>
                      )}

                      {item.status !== 'dismissed' && item.status !== 'completed' && (
                        <button
                          onClick={() => handleUpdateStatus(item.id, 'dismissed')}
                          title="Dismiss from follow-up reminder"
                          className="text-[11px] font-medium text-[#8C7769] hover:bg-[#F3E7DF] px-2 py-1 rounded-lg transition-all cursor-pointer"
                        >
                          Dismiss
                        </button>
                      )}

                      <button
                        onClick={() => handleDelete(item.id)}
                        title="Delete from vault"
                        className="p-1.5 text-[#A8968B] hover:text-red-600 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          </div>

          <div className="px-5 py-3 bg-[#FAF6F0] border-t border-[#F0E5DC] flex items-center justify-between text-xs flex-shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={filteredRecords.length === 0}
                onClick={toggleSelectAllVisible}
                className="font-bold text-[#BE5103] hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                {allVisibleSelected ? (
                  <>
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Deselect All ({filteredRecords.length})</span>
                  </>
                ) : (
                  <>
                    <Square className="w-3.5 h-3.5" />
                    <span>Select All ({filteredRecords.length})</span>
                  </>
                )}
              </button>
              {selectedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-[11px] font-semibold text-[#8C7769] hover:text-[#2D1E16] hover:underline cursor-pointer"
                >
                  Clear selection
                </button>
              )}
            </div>

            <span className="text-[11.5px] font-semibold text-[#6E594D] bg-white px-2.5 py-1 rounded-lg border border-[#E8DDD5]">
              {selectedIds.size} recruiter{selectedIds.size === 1 ? '' : 's'} checked
            </span>
          </div>
        </section>
      </div>

      {viewingEmailItem && (
        <div className="fixed inset-0 z-[70] overflow-hidden flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setViewingEmailItem(null)}
          />

          <div className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-[#F0E5DC] overflow-hidden z-10 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200">

            <div className="px-6 py-4 bg-[#FFF9F6] border-b border-[#F0E5DC] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#FAF0E6] flex items-center justify-center text-[#BE5103] flex-shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-extrabold text-sm text-[#2D1E16] flex items-center gap-2">
                    <span>Sent Email Context</span>
                    {viewingEmailItem.templateTitle && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAF0E6] text-[#9A3412] border border-[#FED7AA]">
                        Template: {viewingEmailItem.templateTitle}
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-[#7A6355] mt-0.5">
                    To: <span className="font-semibold text-[#2D1E16]">{viewingEmailItem.recipientEmail}</span>
                    {getDisplayCompany(viewingEmailItem) ? ` • ${getDisplayCompany(viewingEmailItem)}` : ''}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setViewingEmailItem(null)}
                className="p-1.5 rounded-lg text-[#8C7769] hover:text-[#2D1E16] hover:bg-[#F3E7DF] transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-2.5 bg-[#FAF6F0] border-b border-[#F0E5DC] text-xs flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#8C7769]">Subject:</span>
                <span className="font-medium text-[#2D1E16]">{viewingEmailItem.subject}</span>
              </div>
              <div className="text-[11px] text-[#8C7769] flex items-center gap-1 font-mono">
                <Clock className="w-3 h-3 text-[#9E877A]" />
                <span>
                  {viewingEmailItem.scheduledDeliveryTime
                    ? `Delivered ${formatDate(viewingEmailItem.scheduledDeliveryTime)}`
                    : `Sent ${formatDate(viewingEmailItem.sentAt)}`}
                </span>
              </div>
            </div>

            <div className="p-6 overflow-y-auto flex-1 bg-white text-xs leading-relaxed text-[#2D1E16] select-text">
              <div
                className="prose prose-sm max-w-none [&_a]:text-[#BE5103] [&_a]:underline"
                dangerouslySetInnerHTML={{
                  __html: viewingEmailItem.body || '<p class="text-gray-400 italic">No body content saved.</p>',
                }}
              />
            </div>

            <div className="px-6 py-3.5 bg-[#FAF5F0] border-t border-[#F0E5DC] flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  handleRestoreAsTemplate(viewingEmailItem);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-[#8C4A2F] bg-[#FFF5EE] hover:bg-[#FFE8D6] border border-[#FCDCC9] transition-all cursor-pointer shadow-xs active:scale-95"
              >
                <Copy className="w-3.5 h-3.5 text-[#BE5103]" />
                <span>Clone as New Template in Studio</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const item = viewingEmailItem;
                    setViewingEmailItem(null);
                    openComposer(item);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[#BE5103] hover:bg-[#A34300] transition-all cursor-pointer shadow-xs active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Follow Up to This</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingEmailItem(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-[#7A6355] hover:bg-[#EBDCD0] transition-all cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {composingItem && (
        <div className="fixed inset-0 z-60 overflow-hidden flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => !isSending && setComposingItem(null)}
          />

          <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-[#F0E5DC] overflow-hidden z-10 flex flex-col animate-in zoom-in-95 duration-200">

            <div className="px-6 py-4 bg-[#FFF9F6] border-b border-[#F0E5DC] flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-base text-[#2D1E16] flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#BE5103]" />
                  <span>Send Follow-Up (Same Conversation)</span>
                </h3>
                <p className="text-xs text-[#7A6355] mt-0.5">
                  To: <span className="font-semibold text-[#2D1E16]">{composingItem.recipientEmail}</span>
                  {composingItem.company ? ` • ${composingItem.company}` : ''}
                </p>
              </div>
              <button
                disabled={isSending}
                onClick={() => setComposingItem(null)}
                className="p-1.5 rounded-lg text-[#8C7769] hover:text-[#2D1E16] hover:bg-[#F3E7DF] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 flex flex-col gap-4">

              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-[#7A6355]">Subject:</span>
                <span className="font-mono bg-[#FAF6F0] px-2.5 py-1 rounded-lg border border-[#F0E5DC] text-[#2D1E16] font-semibold">
                  Re: {(composingItem.subject || 'Application').replace(/^(re:\s*)+/i, '')}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-[#352115] flex items-center justify-between">
                  <span>Follow-Up Note:</span>
                  <span className="text-[11px] font-normal text-[#8C7769]">Recommended: 2–3 sentences</span>
                </label>
                <textarea
                  rows={6}
                  value={customComment}
                  onChange={e => setCustomComment(e.target.value)}
                  className="w-full p-3 text-xs leading-relaxed rounded-2xl border border-[#EBDCD0] bg-[#FFFDFB] text-[#2D1E16] focus:outline-none focus:border-[#BE5103] focus:ring-1 focus:ring-[#BE5103]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-bold text-[#8C7769] uppercase tracking-wider">
                  Original Email Context Quoted Below:
                </span>
                <div className="max-h-24 overflow-y-auto p-2.5 rounded-xl bg-[#FAF6F0] border border-[#F0E5DC] text-[11px] text-[#6E594D] italic">
                  Sent {formatDaysAgo(composingItem.scheduledDeliveryTime || composingItem.sentAt)}: "{composingItem.subject}"
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-[#FAF5F0] border-t border-[#F0E5DC] flex items-center justify-between">
              <button
                type="button"
                disabled={isSending}
                onClick={() => setComposingItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-[#7A6355] hover:bg-[#EBDCD0] transition-all cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isSending || !customComment.trim()}
                onClick={handleSendSingleFollowUp}
                className="btn-send-green inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-xs font-black active:scale-95 transition-all shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending Follow-up...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 text-emerald-100" />
                    <span>Send Follow-Up Now</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <ScheduleModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        recipients={selectedDueRecipients}
        templateTitle={activeFollowUpTemplate?.title || 'Follow Up'}
        templateSubject={activeFollowUpTemplate?.subject || 'Following up on our conversation'}
        templateBody={activeFollowUpTemplate?.body || ''}
        isFollowUp={true}
        settings={persistedSettings}
        onScheduleConfirm={handleScheduleFollowUpConfirm}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
