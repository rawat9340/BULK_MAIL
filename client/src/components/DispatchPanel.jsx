import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useMsal } from '@azure/msal-react';
import { loginRequest, getValidGraphToken, isDemoMode } from '../authConfig';
import { incrementRollingSentCount, recordSentToVault, markFollowUpSent, updateVaultStatus, getSettings, saveSettings } from '../api';
import { Send, RefreshCw, Clock, Zap, XCircle, ListPlus, Calendar } from 'lucide-react';
import ScheduleModal from './ScheduleModal';
import toast from 'react-hot-toast';
import { interpolateTemplate, validateTemplateLogic } from '../utils/templateEngine';
import { findSendProblem, findSheetProblem } from '../utils/sendCheck';

const DEFAULT_MIN_SEC  = 0;
const DEFAULT_MAX_SEC  = 180;
const ABS_MAX_SEC      = 600;

function interpolate(template = '', data = {}, isHtml = true) {
  return interpolateTemplate(template, data, { isHtml });
}

/**
 * Rock-solid countdown timer using an inline Web Worker and wall-clock Date.now() delta.
 * Web Workers are exempt from Chrome's background tab timer clamping (which normally clamps setTimeout to 1 minute).
 * Date.now() ensures that even if any browser pausing happens, the timer resolves on exact real-world time.
 */
function waitWithWorkerTimer(delayMs, onTick, isCancelledFn) {
  return new Promise((resolve) => {
    if (delayMs <= 0 || (isCancelledFn && isCancelledFn())) {
      return resolve();
    }

    const targetTime = Date.now() + delayMs;
    let worker = null;
    let fallbackInterval = null;

    const cleanup = () => {
      if (worker) {
        try {
          worker.postMessage('stop');
          worker.terminate();
        } catch {}
        worker = null;
      }
      if (fallbackInterval) {
        clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };

    const checkAndTick = () => {
      if (isCancelledFn && isCancelledFn()) {
        cleanup();
        return resolve();
      }
      const now = Date.now();
      const remainingMs = targetTime - now;
      if (remainingMs <= 0) {
        cleanup();
        return resolve();
      }
      const remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
      if (typeof onTick === 'function') {
        onTick(remainingSec);
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkAndTick();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    try {
      const workerBlob = new Blob([
        `let timer = null;
         self.onmessage = function(e) {
           if (e.data === 'start') {
             if (timer) clearInterval(timer);
             timer = setInterval(function() {
               self.postMessage('tick');
             }, 1000);
           } else if (e.data === 'stop') {
             if (timer) clearInterval(timer);
             timer = null;
           }
         };`
      ], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(workerBlob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => {
        checkAndTick();
      };
      URL.revokeObjectURL(workerUrl);
      worker.postMessage('start');
    } catch (e) {
      console.warn('Web Worker timer not available, using interval fallback:', e);
      fallbackInterval = setInterval(checkAndTick, 1000);
    }

    checkAndTick();
  });
}

/**
 * Sends a single email directly to Microsoft Graph API with retry & dynamic token refresh.
 * Optionally accepts scheduledTimeUtc to stage with MAPI deferred send (PidTagDeferredSendTime: 0x3FEF).
 */
async function sendDirectViaGraph(getTokenFn, fallbackToken, toEmail, subject, bodyText, maxRetries = 2, scheduledTimeUtc = null, fontFamily = null) {
  if (fallbackToken === 'mock-demo-token') {

    await new Promise(r => setTimeout(r, 400));
    return;
  }

  let formattedHtml = (bodyText || '')
    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
    .replace(/\*(.*?)\*/g, '<i>$1</i>');

  if (!formattedHtml.includes('<br') && !formattedHtml.includes('<p>') && !formattedHtml.includes('<div>')) {
    formattedHtml = formattedHtml.replace(/\n/g, '<br />');
  }

  let targetFont = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  if (fontFamily && fontFamily !== 'Default') {
    targetFont = fontFamily;
  } else {
    const fontMatch = (bodyText || '').match(/font-family\s*:\s*([^;"]+)/i);
    if (fontMatch) {
      targetFont = fontMatch[1].trim();
    }
  }

  const emailContentHtml = `<div style="font-family: ${targetFont}; font-size: 15px; line-height: 1.65; color: #1a1a1a;">${formattedHtml}</div>`;

  let attempt = 0;
  let activeToken = fallbackToken;

  while (attempt <= maxRetries) {
    attempt++;

    if (!activeToken && typeof getTokenFn === 'function') {
      try {
        const fresh = await getTokenFn(false);
        if (fresh) activeToken = fresh;
      } catch (tokenErr) {
        console.warn('[Dispatch] Token check notice:', tokenErr.message);
      }
    }

    try {
      const messagePayload = {
        subject,
        body: {
          contentType: 'HTML',
          content: emailContentHtml,
        },
        toRecipients: [
          {
            emailAddress: { address: toEmail },
          },
        ],
        ...(scheduledTimeUtc ? {
          singleValueExtendedProperties: [
            {
              id: 'SystemTime 0x3FEF',
              value: scheduledTimeUtc,
            },
          ],
        } : {}),
      };

      const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${activeToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: messagePayload,
          saveToSentItems: true,
        }),
      });

      if (res.ok) {
        return;
      }

      if (res.status === 401 && attempt <= maxRetries) {
        console.warn(`[Dispatch] 401 Unauthorized sending to ${toEmail}. Refreshing token and retrying...`);
        if (typeof getTokenFn === 'function') {
          try {
            activeToken = await getTokenFn(true);
          } catch {}
        }
        await new Promise(r => setTimeout(r, 1500));
        continue;
      }

      if (res.status === 429 && attempt <= maxRetries) {
        const retryAfterSec = parseInt(res.headers.get('Retry-After') || '5', 10);
        console.warn(`[Dispatch] Rate-limited (429) for ${toEmail}. Waiting ${retryAfterSec}s before retry...`);
        await new Promise(r => setTimeout(r, Math.max(3, retryAfterSec) * 1000));
        continue;
      }

      if (res.status >= 500 && attempt <= maxRetries) {
        console.warn(`[Dispatch] Microsoft Graph server issue (${res.status}) for ${toEmail}. Retrying in 3s...`);
        await new Promise(r => setTimeout(r, 3000));
        continue;
      }

      const errorText = await res.text();
      let message = errorText;
      try {
        const parsed = JSON.parse(errorText);
        message = parsed?.error?.message || errorText;
      } catch {}
      throw new Error(message);

    } catch (err) {
      if (attempt <= maxRetries && (err.name === 'TypeError' || err.message?.toLowerCase().includes('fetch'))) {
        console.warn(`[Dispatch] Network glitch sending to ${toEmail}. Retrying in 3s... (Attempt ${attempt}/${maxRetries})`);
        await new Promise(r => setTimeout(r, 3000));
        continue;
      }
      throw err;
    }
  }
}

export default function DispatchPanel({
  rows = [],
  selectedRowIds = [],
  setSelectedRowIds,
  templateSubject,
  templateBody,
  templateTitle = 'Template',
  templateFont = 'Default',
  setJobStatuses,
}) {
  const { instance, accounts } = useMsal();
  const senderName = accounts[0]?.name || accounts[0]?.username || 'Me';

  const queueRef = useRef([]);
  const [queueCount, setQueueCount] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const isProcessingRef = useRef(false);
  const isCancelledRef = useRef(false);
  const currentSendingRowIdRef = useRef(null);

  const audioCtxRef = useRef(null);
  const wakeLockRef = useRef(null);
  const originalTitleRef = useRef(typeof document !== 'undefined' ? document.title : 'BulkMail Studio');

  const [summary, setSummary] = useState(null);
  const sentCountRef = useRef(0);
  const failedCountRef = useRef(0);
  const totalQueuedRef = useRef(0);

  const selectedValidRows = useMemo(() => {
    const selectedSet = new Set(selectedRowIds);
    return rows.filter(r => selectedSet.has(r.rowId) && r.email?.includes('@'));
  }, [rows, selectedRowIds]);

  const validCount = selectedValidRows.length;
  const totalRowsWithEmail = useMemo(() => rows.filter(r => r.email?.includes('@')).length, [rows]);

  const [minDelaySec, setMinDelaySec] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_dispatch_min_delay');
      if (cached !== null) {
        const val = Number(cached);
        if (!isNaN(val)) return val;
      }
    } catch {}
    return DEFAULT_MIN_SEC;
  });
  const [maxDelaySec, setMaxDelaySec] = useState(() => {
    try {
      const cached = localStorage.getItem('bulkmail_dispatch_max_delay');
      if (cached !== null) {
        const val = Number(cached);
        if (!isNaN(val)) return val;
      }
    } catch {}
    return DEFAULT_MAX_SEC;
  });
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [persistedSettings, setPersistedSettings] = useState({});
  const saveTimerRef = useRef(null);

  useEffect(() => {
    let active = true;
    getSettings()
      .then(s => {
        if (!active || !s) return;
        setPersistedSettings(s);
        const savedMin = s.dispatchMinDelaySec !== undefined ? Number(s.dispatchMinDelaySec) : (s.minDelaySec !== undefined ? Number(s.minDelaySec) : undefined);
        const savedMax = s.dispatchMaxDelaySec !== undefined ? Number(s.dispatchMaxDelaySec) : (s.maxDelaySec !== undefined ? Number(s.maxDelaySec) : undefined);
        if (typeof savedMin === 'number' && !isNaN(savedMin)) {
          setMinDelaySec(savedMin);
          try { localStorage.setItem('bulkmail_dispatch_min_delay', String(savedMin)); } catch {}
        }
        if (typeof savedMax === 'number' && !isNaN(savedMax)) {
          setMaxDelaySec(savedMax);
          try { localStorage.setItem('bulkmail_dispatch_max_delay', String(savedMax)); } catch {}
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const pollRef = useRef(null);

  const debouncedSaveDelay = useCallback((newMin, newMax) => {
    try {
      localStorage.setItem('bulkmail_dispatch_min_delay', String(newMin));
      localStorage.setItem('bulkmail_dispatch_max_delay', String(newMax));
    } catch {}
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveSettings({
        dispatchMinDelaySec: newMin,
        dispatchMaxDelaySec: newMax,
        minDelaySec: newMin,
        maxDelaySec: newMax,
      }).catch(err => console.warn('[DispatchPanel] Failed to save delay settings to disk:', err));
    }, 350);
  }, []);

  const handleMinChange = (v) => {
    const val = Math.min(Number(v), maxDelaySec);
    setMinDelaySec(val);
    debouncedSaveDelay(val, maxDelaySec);
  };

  const handleMaxChange = (v) => {
    const val = Math.max(Number(v), minDelaySec);
    setMaxDelaySec(val);
    debouncedSaveDelay(minDelaySec, val);
  };

  const handlePresetSelect = (p) => {
    setMinDelaySec(p.min);
    setMaxDelaySec(p.max);
    try {
      localStorage.setItem('bulkmail_dispatch_min_delay', String(p.min));
      localStorage.setItem('bulkmail_dispatch_max_delay', String(p.max));
    } catch {}
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveSettings({
      dispatchMinDelaySec: p.min,
      dispatchMaxDelaySec: p.max,
      minDelaySec: p.min,
      maxDelaySec: p.max,
    }).catch(err => console.warn('[DispatchPanel] Failed to save delay preset to disk:', err));
  };

  const getToken = useCallback(async (forceRefresh = false) => {
    return await getValidGraphToken(instance, accounts, forceRefresh);
  }, [instance, accounts]);

  const startKeepAlive = useCallback(async () => {
    // 1. Silent Web Audio (Chrome policy exempts active audio tabs from background throttling)
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          gain.gain.value = 0.00001;
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          audioCtxRef.current = ctx;
        }
      }
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
    } catch (e) {
      console.debug('Keep-alive audio notice:', e);
    }

    try {
      if ('wakeLock' in navigator && !wakeLockRef.current) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => {
          wakeLockRef.current = null;
        });
      }
    } catch (e) {
      console.debug('WakeLock notice:', e);
    }
  }, []);

  const stopKeepAlive = useCallback(() => {

    try {
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    } catch {}

    try {
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    } catch {}

    try {
      if (typeof document !== 'undefined') {
        document.title = originalTitleRef.current || 'BulkMail Studio';
      }
    } catch {}
  }, []);

  useEffect(() => {
    return () => {
      clearInterval(pollRef.current);
      stopKeepAlive();
    };
  }, [stopKeepAlive]);

  useEffect(() => {
    const handleStopFromHeader = () => {
      handleCancel();
    };
    window.addEventListener('bulkmail-stop-dispatch', handleStopFromHeader);
    return () => window.removeEventListener('bulkmail-stop-dispatch', handleStopFromHeader);
  }, []);

  const handleCancel = () => {
    isCancelledRef.current = true;
    const remainingTasks = [...queueRef.current];
    queueRef.current = [];
    setQueueCount(0);
    setIsProcessing(false);
    isProcessingRef.current = false;
    stopKeepAlive();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
        detail: {
          active: false,
          type: 'send',
          current: sentCountRef.current,
          total: totalQueuedRef.current,
          status: 'stopped',
        }
      }));
    }

    setJobStatuses(prev => {
      const next = { ...prev };
      remainingTasks.forEach(t => {
        if (next[t.rowId]?.state === 'delayed') {
          next[t.rowId] = 'pending';
        }
      });
      if (currentSendingRowIdRef.current && next[currentSendingRowIdRef.current]?.state === 'delayed') {
        next[currentSendingRowIdRef.current] = 'pending';
      }
      return next;
    });

    toast('Stopped queue. Remaining emails returned to Pending.', { icon: '🛑' });
  };

  const processQueue = async () => {
    if (isProcessingRef.current) return;
    isProcessingRef.current = true;
    setIsProcessing(true);
    isCancelledRef.current = false;

    await startKeepAlive();

    let isFirstInSession = (sentCountRef.current === 0 && failedCountRef.current === 0);

    while (queueRef.current.length > 0) {
      if (isCancelledRef.current) break;

      const task = queueRef.current[0];
      currentSendingRowIdRef.current = task.rowId;
      setQueueCount(queueRef.current.length);

      let delayMs = 0;
      if (!isFirstInSession || task.minDelaySec > 0) {
        const minMs = task.minDelaySec * 1000;
        const maxMs = task.maxDelaySec * 1000;
        delayMs = Math.floor(Math.random() * (maxMs - minMs + 1)) + minMs;
      }
      isFirstInSession = false;
      const delaySec = Math.round(delayMs / 1000);

      if (delaySec > 0) {
        await waitWithWorkerTimer(
          delayMs,
          (remaining) => {
            if (isCancelledRef.current) return;
            try {
              document.title = `⏳ (${remaining}s) • ${task.recipient.email}`;
            } catch {}
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
                detail: {
                  active: true,
                  type: 'send',
                  isFollowUp: Boolean(task.isFollowUp),
                  mode: task.isFollowUp ? 'followup_direct' : 'main_direct',
                  templateTitle: task.templateTitle || (task.isFollowUp ? 'Threaded Follow-Up' : 'Direct Outreach'),
                  current: sentCountRef.current,
                  total: totalQueuedRef.current,
                  currentEmail: task.recipient.email,
                  recipientName: task.recipient.FirstName || task.recipient.HRName || task.recipient.Name || '',
                  company: task.recipient.Company || '',
                  countdownSec: remaining,
                  lastDelaySec: delaySec,
                  status: 'countdown',
                }
              }));
            }
            setJobStatuses(prev => ({
              ...prev,
              [task.rowId]: {
                state: 'delayed',
                delaySec,
                countdownSec: remaining,
                templateTitle: task.templateTitle,
              },
            }));
          },
          () => isCancelledRef.current
        );
        if (isCancelledRef.current) break;
      }

      try {
        document.title = `🚀 Sending • ${task.recipient.email}`;
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
          detail: {
            active: true,
            type: 'send',
            isFollowUp: Boolean(task.isFollowUp),
            mode: task.isFollowUp ? 'followup_direct' : 'main_direct',
            templateTitle: task.templateTitle || (task.isFollowUp ? 'Threaded Follow-Up' : 'Direct Outreach'),
            current: sentCountRef.current + 1,
            total: totalQueuedRef.current,
            currentEmail: task.recipient.email,
            recipientName: task.recipient.FirstName || task.recipient.HRName || task.recipient.Name || '',
            company: task.recipient.Company || '',
            status: 'sending',
          }
        }));
      }
      setJobStatuses(prev => ({
        ...prev,
        [task.rowId]: {
          state: 'active',
          delaySec,
          templateTitle: task.templateTitle,
        },
      }));

      try {
        let finalSubject = interpolate(task.templateSubject || 'No Subject', task.recipient, false);
        let finalBody = interpolate(task.templateBody, task.recipient, true);

        if (task.isFollowUp) {
          const cleanSubject = (task.originalSubject || task.templateSubject || 'Application')
            .replace(/^(re:\s*)+/i, '')
            .trim();
          finalSubject = `Re: ${cleanSubject}`;

          const commentHtml = finalBody;
          const originalDate = task.originalSentDate || 'earlier';
          const originalBodySnippet = task.originalBody || '';

          finalBody = `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; color: #1a1a1a; line-height: 1.5;">
              ${commentHtml}
              <br /><br />
              <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0 16px 0;" />
              <div style="font-size: 12px; color: #666; margin-bottom: 12px; line-height: 1.4;">
                <b>From:</b> ${senderName}<br />
                <b>Sent:</b> ${originalDate}<br />
                <b>To:</b> ${task.recipient.email}<br />
                <b>Subject:</b> ${task.originalSubject || cleanSubject}
              </div>
              <div style="padding-left: 12px; border-left: 2px solid #ddd; color: #555; font-size: 13px;">
                ${originalBodySnippet}
              </div>
            </div>
          `;
        }

        await sendDirectViaGraph(getToken, task.accessToken, task.recipient.email.trim(), finalSubject, finalBody, 2, null, templateFont);

        if (task.vaultId) {
          await markFollowUpSent(task.vaultId).catch(err => console.warn('[Vault] Follow-up status update notice:', err.message));
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('vault-updated'));
          }
        } else {
          try {
            const rec = task.recipient || {};
            const recipientName =
              rec.FirstName ||
              rec.HRName ||
              rec.Name ||
              rec['HR Name'] ||
              rec['First Name'] ||
              '';
            const company = rec.Company || rec['Company Name'] || '';
            const jobTitle = rec.RoleName || rec.JobTitle || rec.Role || rec['Job Title'] || '';
            const isFollowUpTemplate = Boolean(
              task.isFollowUp ||
              task.isFromVault ||
              (finalSubject && /^re:/i.test(finalSubject.trim())) ||
              (task.templateTitle && /follow[\s-]*up/i.test(task.templateTitle))
            );

            await recordSentToVault([{
              recipientEmail: task.recipient.email.trim(),
              recipientName,
              company,
              jobTitle,
              templateTitle: task.templateTitle || 'Direct Outreach',
              subject: finalSubject,
              body: finalBody,
              placeholders: { ...rec },
              isFollowUp: isFollowUpTemplate,
              status: isFollowUpTemplate ? 'completed' : 'awaiting',
            }]);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('vault-updated'));
            }
          } catch (vErr) {
            console.warn('[Vault] Extraction notice:', vErr);
          }
        }

        incrementRollingSentCount().catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('email-sent-success'));
        }

        sentCountRef.current++;
        const sentTimeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setJobStatuses(prev => ({
          ...prev,
          [task.rowId]: {
            state: 'completed',
            delaySec,
            sentAt: sentTimeStr,
            templateTitle: task.templateTitle,
          },
        }));
        setSummary(prev => ({
          total: totalQueuedRef.current,
          sent: sentCountRef.current,
          failed: failedCountRef.current,
        }));
        try {
          document.title = `✅ Sent (${sentCountRef.current}/${totalQueuedRef.current}) • BulkMail`;
        } catch {}
      } catch (sendErr) {
        console.error(`Failed to send to ${task.recipient.email}:`, sendErr);
        failedCountRef.current++;
        setJobStatuses(prev => ({
          ...prev,
          [task.rowId]: {
            state: 'failed',
            delaySec,
            error: sendErr.message,
            templateTitle: task.templateTitle,
          },
        }));
        setSummary(prev => ({
          total: totalQueuedRef.current,
          sent: sentCountRef.current,
          failed: failedCountRef.current,
        }));
        toast.error(`Error sending to ${task.recipient.email}: ${sendErr.message}`);
      }

      queueRef.current.shift();
      currentSendingRowIdRef.current = null;
      setQueueCount(queueRef.current.length);
    }

    currentSendingRowIdRef.current = null;
    isProcessingRef.current = false;
    setIsProcessing(false);
    stopKeepAlive();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
        detail: {
          active: false,
          type: 'send',
          current: sentCountRef.current,
          total: totalQueuedRef.current,
          status: isCancelledRef.current ? 'stopped' : 'completed',
        }
      }));
    }

    if (isCancelledRef.current) {
      toast('Queue stopped by user', { icon: '🛑' });
    } else if (sentCountRef.current > 0 || failedCountRef.current > 0) {
      toast.success(`All queued emails sent! (${sentCountRef.current} sent)`, { icon: '🎉' });
      try {
        document.title = `🎉 All ${sentCountRef.current} Sent! • BulkMail`;
        setTimeout(() => {
          if (!isProcessingRef.current) {
            document.title = originalTitleRef.current || 'BulkMail Studio';
          }
        }, 8000);
      } catch {}
    }
  };

  useEffect(() => {
    const handleEnqueueExternal = async (e) => {
      const { tasks, minDelaySec: extMin, maxDelaySec: extMax } = e.detail || {};
      if (!Array.isArray(tasks) || tasks.length === 0) return;

      const problem = findSendProblem(tasks.map(t => ({ body: t.templateBody, recipient: t.recipient })));
      if (problem) { toast.error(problem, { duration: 8000 }); return; }

      let token = null;
      try {
        token = await getToken();
      } catch {
        if (isDemoMode()) token = 'mock-demo-token';
        else { toast.error('Could not get a Microsoft sign-in token. Please sign in again.'); return; }
      }

      const assignedMin = extMin !== undefined ? extMin : minDelaySec;
      const assignedMax = extMax !== undefined ? extMax : maxDelaySec;

      const preparedTasks = tasks.map((t, idx) => ({
        ...t,
        id: t.id || `followup-${Date.now()}-${idx}`,
        rowId: t.rowId || `vault-${t.vaultId || idx}`,
        accessToken: token,
        minDelaySec: assignedMin,
        maxDelaySec: assignedMax,
      }));

      totalQueuedRef.current += preparedTasks.length;
      queueRef.current.push(...preparedTasks);
      setQueueCount(queueRef.current.length);
      setSummary(prev => ({
        total: totalQueuedRef.current,
        sent: prev?.sent ?? 0,
        failed: prev?.failed ?? 0,
      }));

      toast.success(`Queued ${preparedTasks.length} follow-up(s) with random jitter!`, { icon: '🚀' });
      processQueue();
    };

    window.addEventListener('enqueue-external-batch', handleEnqueueExternal);
    return () => window.removeEventListener('enqueue-external-batch', handleEnqueueExternal);
  }, [getToken, minDelaySec, maxDelaySec]);

  const handleDispatch = async () => {
    const validRows = selectedValidRows;
    if (validRows.length === 0) {
      if (totalRowsWithEmail > 0) {
        return toast.error('No rows selected! Check the boxes next to the recipients you want to send to.');
      }
      return toast.error('No recipient emails found in the sheet');
    }
    if (!templateBody?.trim()) return toast.error('Template body is empty');

    const logicCheck = validateTemplateLogic(templateSubject, templateBody);
    if (!logicCheck.valid) {
      return toast.error(`Fix C-Logic syntax before sending: ${logicCheck.errors[0].message}`, { duration: 4500 });
    }

    const problem = findSheetProblem(templateSubject, templateBody, validRows);
    if (problem) return toast.error(problem, { duration: 8000 });

    let accessToken = null;
    const searchParams = new URLSearchParams(window.location.search);
    const isDemo = searchParams.get('demo') === 'true' || searchParams.get('preview') === 'true';

    try {
      if (accounts && accounts.length > 0) {
        accessToken = await getToken();
      } else if (isDemo) {
        accessToken = 'mock-demo-token';
      } else {
        accessToken = await getToken();
      }
    } catch (authErr) {
      if (isDemo) {
        accessToken = 'mock-demo-token';
      } else {
        toast.error('Failed to acquire Microsoft access token. Please re-login.');
        return;
      }
    }

    const alreadyQueuedIds = new Set(queueRef.current.map(q => q.rowId));
    if (currentSendingRowIdRef.current) {
      alreadyQueuedIds.add(currentSendingRowIdRef.current);
    }

    const rowsToQueue = validRows.filter(r => !alreadyQueuedIds.has(r.rowId));
    if (rowsToQueue.length === 0) {
      return toast('Selected recipient(s) are already in the queue!', { icon: 'ℹ️' });
    }

    const currentTitle = templateTitle || 'Template';
    const currentSubject = templateSubject || 'No Subject';
    const currentBody = templateBody;
    const currentMin = minDelaySec;
    const currentMax = maxDelaySec;

    const newTasks = rowsToQueue.map((r, idx) => {
      const isThreaded = Boolean(r.isFollowUp && r.threadMode !== 'new_email');
      return {
        id: `${r.rowId}-${Date.now()}-${idx}`,
        rowId: r.rowId,
        recipient: { ...r },
        templateSubject: currentSubject,
        templateBody: currentBody,
        templateTitle: currentTitle,
        isFollowUp: isThreaded,
        threadMode: r.threadMode || (r.isFromVault ? 'same_thread' : 'new_email'),
        vaultId: r.vaultId,
        originalSubject: r.originalSubject,
        originalBody: r.originalBody,
        originalSentDate: r.originalSentDate,
        minDelaySec: currentMin,
        maxDelaySec: currentMax,
        accessToken,
      };
    });

    const queuedStatusMap = {};
    rowsToQueue.forEach(r => {
      queuedStatusMap[r.rowId] = {
        state: 'delayed',
        delaySec: null,
        countdownSec: null,
        templateTitle: currentTitle,
      };
    });
    setJobStatuses(prev => ({ ...prev, ...queuedStatusMap }));

    if (setSelectedRowIds) {
      const queuedSet = new Set(rowsToQueue.map(r => r.rowId));
      setSelectedRowIds(prev => prev.filter(id => !queuedSet.has(id)));
    }

    queueRef.current.push(...newTasks);
    setQueueCount(queueRef.current.length);
    totalQueuedRef.current += newTasks.length;
    setSummary(prev => ({
      total: totalQueuedRef.current,
      sent: sentCountRef.current,
      failed: failedCountRef.current,
    }));

    toast.success(`Added ${newTasks.length} email(s) to queue with "${currentTitle}"!`, {
      icon: '📥',
      duration: 3500,
    });

    if (!isProcessingRef.current) {
      processQueue();
    }
  };

  // ── Handle Scheduling to Microsoft Exchange Cloud (PidTagDeferredSendTime) ──
  const handleScheduleConfirm = async ({ scheduledItems, stagingJitter, batchInfo, onProgress }) => {
    let token = await getToken();
    if (!token && isDemoMode()) {
      token = 'mock-demo-token';
    }
    if (!token) {
      throw new Error('Please sign in with your Microsoft account to schedule emails.');
    }

    const minStagingMs = stagingJitter?.minMs || 1000;
    const maxStagingMs = stagingJitter?.maxMs || 2500;

    let successCount = 0;
    let failCount = 0;
    let lastError = null;
    isCancelledRef.current = false;

    const batchRowIds = scheduledItems
      .map(item => item.rowId)
      .filter(id => id !== undefined && id !== null);

    if (batchRowIds.length > 0) {
      setJobStatuses(prev => {
        const next = { ...prev };
        scheduledItems.forEach(item => {
          if (item.rowId !== undefined && item.rowId !== null) {
            next[item.rowId] = {
              state: 'scheduling',
              scheduledFull: item.formattedDate && item.formattedTime
                ? `${item.formattedDate} at ${item.formattedTime}`
                : null,
              templateTitle: templateTitle || 'Direct Outreach',
            };
          }
        });
        return next;
      });
    }

    const revertRemainingSchedulingToPending = () => {
      if (batchRowIds.length === 0) return;
      setJobStatuses(prev => {
        let changed = false;
        const next = { ...prev };
        batchRowIds.forEach(rowId => {
          if (next[rowId]?.state === 'scheduling') {
            next[rowId] = 'pending';
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    };

    try {
      for (let i = 0; i < scheduledItems.length; i++) {
      if (isCancelledRef.current) {
        console.log('[Dispatch] Staging abandoned by user');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
            detail: {
              active: false,
              type: 'schedule',
              status: 'stopped',
              current: i,
              total: scheduledItems.length,
            }
          }));
        }
        toast('Scheduled staging abandoned by user.', { icon: '🛑' });
        return;
      }

      const item = scheduledItems[i];
      const toEmail = item.email.trim();

      const isThreaded = Boolean(item.isFollowUp && item.threadMode !== 'new_email');
      let interpolatedSubject = interpolate(templateSubject, item, false);
      let interpolatedBody = interpolate(templateBody, item, true);

      if (isThreaded) {
        const cleanSubj = (item.originalSubject || item.subject || templateSubject || 'Application')
          .replace(/^(re:\s*)+/i, '')
          .trim();
        interpolatedSubject = `Re: ${cleanSubj}`;

        const rawBody = interpolatedBody;
        const origDate = item.originalSentDate
          ? new Date(item.originalSentDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'earlier note';
        const origSnippet = item.originalBody || '';

        interpolatedBody = `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; color: #1a1a1a; line-height: 1.5;">
            ${rawBody}
            <br /><br />
            <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 20px 0 16px 0;" />
            <div style="font-size: 12px; color: #666; margin-bottom: 12px; line-height: 1.4;">
              <b>From:</b> ${senderName}<br />
              <b>Sent:</b> ${origDate}<br />
              <b>To:</b> ${toEmail}<br />
              <b>Subject:</b> ${item.originalSubject || cleanSubj}
            </div>
            <div style="padding-left: 12px; border-left: 2px solid #ddd; color: #555; font-size: 13px;">
              ${origSnippet}
            </div>
          </div>
        `;
      }

      if (typeof onProgress === 'function') {
        onProgress(i, scheduledItems.length, null, toEmail);
      }
      if (item.rowId !== undefined && item.rowId !== null) {
        setJobStatuses(prev => ({
          ...prev,
          [item.rowId]: {
            state: 'scheduling',
            isActiveStaging: true,
            countdownSec: null,
            scheduledFull: item.formattedDate && item.formattedTime ? `${item.formattedDate} at ${item.formattedTime}` : null,
            templateTitle: templateTitle || 'Direct Outreach',
          }
        }));
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
          detail: {
            active: true,
            type: 'schedule',
            isFollowUp: isThreaded,
            mode: isThreaded ? 'followup_scheduled' : 'main_scheduled',
            templateTitle: templateTitle || (isThreaded ? 'Threaded Follow-Up' : 'Direct Outreach'),
            current: i + 1,
            total: scheduledItems.length,
            currentEmail: toEmail,
            recipientName: item.FirstName || item.HRName || '',
            company: item.Company || '',
            scheduledDateFormatted: item.formattedDate,
            scheduledTimeFormatted: item.formattedTime,
            scheduledTargetFull: item.formattedDate && item.formattedTime ? `${item.formattedDate} at ${item.formattedTime}` : null,
            status: 'scheduling',
          }
        }));
      }

      try {
        // Submit to Microsoft Graph with MAPI deferred send time (PidTagDeferredSendTime: 0x3FEF)
        await sendDirectViaGraph(
          getToken,
          token,
          toEmail,
          interpolatedSubject,
          interpolatedBody,
          2,
          item.scheduledIso,
          templateFont
        );

        successCount++;

        const isFollowUpEmail = Boolean(
          isThreaded ||
          item.isFollowUp ||
          item.vaultId ||
          item.isFromVault ||
          (interpolatedSubject && /^re:/i.test(interpolatedSubject.trim())) ||
          (templateTitle && /follow[\s-]*up/i.test(templateTitle))
        );

        if (item.vaultId) {
          await markFollowUpSent(item.vaultId).catch(err => console.warn('[Vault] FollowUp update notice:', err));
          if (item.scheduledIso) {
            await updateVaultStatus(item.vaultId, {
              followUpScheduledTime: item.scheduledIso,
              followUpSubject: interpolatedSubject,
            }).catch(() => {});
          }
        } else {
          const recipientName =
            item.FirstName ||
            item.HRName ||
            item.Name ||
            item.name ||
            item['HR Name'] ||
            item['First Name'] ||
            '';
          const companyName = item.Company || item.company || item['Company Name'] || templateTitle || '';
          const jobTitleName = item.RoleName || item.JobTitle || item.Role || item.role || item['Job Title'] || item.JobID || '';

          const vaultEntry = {
            recipientEmail: toEmail,
            recipientName,
            company: companyName,
            jobTitle: jobTitleName,
            templateTitle: templateTitle || (isFollowUpEmail ? 'Threaded Follow-Up' : 'Direct Outreach'),
            subject: interpolatedSubject,
            body: interpolatedBody,
            placeholders: { ...item },
            scheduledDeliveryTime: item.scheduledIso,
            isFollowUp: isFollowUpEmail,
            vaultId: null,
            status: isFollowUpEmail ? 'completed' : 'scheduled',
            followUpCount: isFollowUpEmail ? 1 : 0,
          };

          await recordSentToVault([vaultEntry]).catch(err => console.warn('[Vault] Incremental save warning:', err));
        }

        incrementRollingSentCount(item.scheduledIso).catch(() => {});
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('vault-updated'));
          window.dispatchEvent(new CustomEvent('email-scheduled-success', {
            detail: { deliveryIso: item.scheduledIso }
          }));
        }

        setJobStatuses(prev => ({
          ...prev,
          [item.rowId]: {
            state: 'scheduled',
            scheduledFormatted: item.formattedTime,
            scheduledFull: `${item.formattedDate} at ${item.formattedTime}`,
            templateTitle: templateTitle || 'Direct Outreach',
          }
        }));

        if (setSelectedRowIds) {
          setSelectedRowIds(prev => prev.filter(id => id !== item.rowId));
        }
      } catch (itemErr) {
        failCount++;
        lastError = itemErr;
        console.error(`[Dispatch] Staging failed for ${toEmail}:`, itemErr);

        setJobStatuses(prev => ({
          ...prev,
          [item.rowId]: {
            state: 'failed',
            error: itemErr.message || 'Failed to schedule',
            templateTitle: templateTitle || 'Direct Outreach',
          }
        }));
      }

      if (i < scheduledItems.length - 1) {
        const randomStagingDelay = Math.floor(minStagingMs + Math.random() * (maxStagingMs - minStagingMs + 1));
        const delaySecDisplay = Math.round(randomStagingDelay / 1000);
        if (typeof onProgress === 'function') {
          onProgress(i + 1, scheduledItems.length, delaySecDisplay, toEmail);
        }

        const nextItem = scheduledItems[i + 1];
        const nextRowHasId = nextItem && nextItem.rowId !== undefined && nextItem.rowId !== null;
        const initialSec = Math.max(1, Math.ceil(randomStagingDelay / 1000));

        if (nextRowHasId) {
          setJobStatuses(prev => ({
            ...prev,
            [nextItem.rowId]: {
              state: 'scheduling',
              countdownSec: initialSec,
              delaySec: delaySecDisplay,
              scheduledFull: nextItem.formattedDate && nextItem.formattedTime
                ? `${nextItem.formattedDate} at ${nextItem.formattedTime}`
                : null,
              templateTitle: templateTitle || 'Direct Outreach',
            }
          }));
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
            detail: {
              active: true,
              type: 'schedule',
              isFollowUp: isThreaded,
              mode: isThreaded ? 'followup_scheduled' : 'main_scheduled',
              templateTitle: templateTitle || (isThreaded ? 'Threaded Follow-Up' : 'Direct Outreach'),
              current: i + 1,
              total: scheduledItems.length,
              currentEmail: toEmail,
              recipientName: item.FirstName || item.HRName || '',
              company: item.Company || '',
              countdownSec: initialSec,
              lastDelaySec: delaySecDisplay,
              status: 'countdown',
            }
          }));
        }

        await waitWithWorkerTimer(
          randomStagingDelay,
          (remaining) => {
            if (isCancelledRef.current) return;
            if (nextRowHasId) {
              setJobStatuses(prev => ({
                ...prev,
                [nextItem.rowId]: {
                  state: 'scheduling',
                  countdownSec: remaining,
                  delaySec: delaySecDisplay,
                  scheduledFull: nextItem.formattedDate && nextItem.formattedTime
                    ? `${nextItem.formattedDate} at ${nextItem.formattedTime}`
                    : null,
                  templateTitle: templateTitle || 'Direct Outreach',
                }
              }));
            }
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
                detail: {
                  active: true,
                  type: 'schedule',
                  isFollowUp: isThreaded,
                  mode: isThreaded ? 'followup_scheduled' : 'main_scheduled',
                  templateTitle: templateTitle || (isThreaded ? 'Threaded Follow-Up' : 'Direct Outreach'),
                  current: i + 1,
                  total: scheduledItems.length,
                  currentEmail: toEmail,
                  recipientName: item.FirstName || item.HRName || '',
                  company: item.Company || '',
                  countdownSec: remaining,
                  lastDelaySec: delaySecDisplay,
                  status: 'countdown',
                }
              }));
            }
          },
          () => isCancelledRef.current
        );

        if (isCancelledRef.current) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('bulkmail-dispatch-progress', {
              detail: {
                active: false,
                type: 'schedule',
                status: 'stopped',
                current: i + 1,
                total: scheduledItems.length,
              }
            }));
          }
          toast('Scheduled staging abandoned by user.', { icon: '🛑' });
          return;
        }
      } else {
        if (typeof onProgress === 'function') {
          onProgress(i + 1, scheduledItems.length, null, toEmail);
        }
      }
    }
    } finally {
      revertRemainingSchedulingToPending();
    }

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

    if (failCount > 0 && successCount === 0) {
      throw (lastError || new Error(`Failed to schedule all ${failCount} recipient(s).`));
    }
  };

  const delayLabel = minDelaySec === maxDelaySec
    ? `${minDelaySec}s`
    : `${minDelaySec}s – ${maxDelaySec}s`;

  return (
    <div className="glass-card p-4 shadow-sm border border-[#F0E5DC] flex flex-col justify-between h-full gap-4">
      <div className="flex flex-col gap-4">

        <div className="flex items-center justify-between pb-3 border-b border-[#F0E5DC]">
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-sm"
              style={{ background: 'linear-gradient(135deg, #BE5103 0%, #B7410E 50%, #FFCE1B 100%)' }}
            >
              <Zap className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#2D1E16]">Dispatch Engine</h2>
              <p className="text-[11px] text-[#8C7769]">
                Active Template: <span className="font-semibold text-[#BE5103]">{templateTitle || 'Template'}</span>
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FDF6F0] text-[#BE5103] border border-[#F7D0BA]">
            {delayLabel}
          </span>
        </div>

        <div className="flex flex-col gap-3">

          <div>
            <span className="text-[11px] font-bold text-[#8C7769] uppercase tracking-wider block mb-1.5">
              Delay Presets
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { label: 'Instant',    min: 0,   max: 0   },
                { label: '1–60s',      min: 1,   max: 60  },
                { label: '0–3m (std)', min: 0,   max: 180 },
                { label: '30s–5m',     min: 30,  max: 300 },
                { label: '1–10m',      min: 60,  max: 600 },
                { label: 'Fixed 30s',  min: 30,  max: 30 },
              ].map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => handlePresetSelect(p)}
                  className={`text-[11px] py-1.5 px-1.5 rounded-lg border font-semibold transition-all text-center ${
                    minDelaySec === p.min && maxDelaySec === p.max
                      ? 'bg-gradient-to-r from-[#BE5103] to-[#B7410E] text-white border-[#BE5103] shadow-sm'
                      : 'bg-[#FFFDFB] hover:bg-[#FDF6F0] text-[#4D3A2F] border-[#EAD9CF] hover:border-[#F7D0BA]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#6E594D] font-medium">Min delay</span>
              <span className="font-mono text-[#BE5103] font-bold">{minDelaySec}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={ABS_MAX_SEC}
              step={5}
              value={minDelaySec}
              onChange={e => handleMinChange(e.target.value)}
              className="range-slider w-full"
              style={{ accentColor: '#BE5103' }}
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#6E594D] font-medium">Max delay</span>
              <span className="font-mono text-[#069494] font-bold">{maxDelaySec}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={ABS_MAX_SEC}
              step={5}
              value={maxDelaySec}
              onChange={e => handleMaxChange(e.target.value)}
              className="range-slider w-full"
              style={{ accentColor: '#069494' }}
            />
          </div>

          <div className="relative h-2 rounded-full bg-[#F5EFEB] overflow-hidden mt-0.5">
            <div
              className="absolute h-full rounded-full transition-all duration-200"
              style={{
                left:  `${(minDelaySec / ABS_MAX_SEC) * 100}%`,
                right: `${100 - (maxDelaySec / ABS_MAX_SEC) * 100}%`,
                background: 'linear-gradient(90deg, #BE5103 0%, #FFCE1B 50%, #069494 100%)',
              }}
            />
          </div>

          <p className="text-[11px] text-[#8C7769] flex items-start gap-1">
            <Clock className="w-3 h-3 text-[#BE5103] mt-0.5 flex-shrink-0" />
            Random delay between emails prevents Microsoft 365 rate-limiting.
          </p>
        </div>

        {summary && (
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F0E5DC] animate-fade-in">
            <div className="p-2 rounded-xl bg-[#FDF6F0] border border-[#F7D0BA] text-center">
              <div className="text-[10px] text-[#BE5103] font-bold uppercase">Total</div>
              <div className="text-base font-extrabold text-[#8A3602]">{summary.total}</div>
            </div>
            <div className="p-2 rounded-xl bg-[#EBF8F8] border border-[#ACE3E3] text-center">
              <div className="text-[10px] text-[#069494] font-bold uppercase">Sent</div>
              <div className="text-base font-extrabold text-[#046060]">{summary.sent}</div>
            </div>
            <div className="p-2 rounded-xl bg-[#FDF4F0] border border-[#F7C4B2] text-center">
              <div className="text-[10px] text-[#B7410E] font-bold uppercase">Failed</div>
              <div className="text-base font-extrabold text-[#7F2705]">{summary.failed}</div>
            </div>
          </div>
        )}
      </div>

      <div className="pt-3 border-t border-[#F0E5DC] flex flex-col gap-2.5">

        {queueCount > 0 && (
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#EBF8F8] border border-[#ACE3E3] text-xs animate-fade-in">
            <div className="flex items-center gap-2 text-[#057A7A] font-semibold">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Queue: {queueCount} email{queueCount === 1 ? '' : 's'} waiting</span>
            </div>
            <button
              type="button"
              onClick={handleCancel}
              className="px-2.5 py-0.5 rounded-lg text-[11px] font-bold text-[#B7410E] bg-[#FDF4F0] border border-[#F7C4B2] hover:bg-[#FCE8DF] transition-all cursor-pointer"
              title="Stop and cancel remaining queued emails"
            >
              Stop Queue
            </button>
          </div>
        )}

        <div className="flex justify-between items-center text-xs text-[#6E594D]">
          <span>Ready to send:</span>
          <span className="font-bold text-[#2D1E16]">
            {validCount} selected {validCount === 1 ? 'recipient' : 'recipients'}
            {totalRowsWithEmail > validCount && (
              <span className="text-[11px] text-[#8C7769] font-normal ml-1">
                ({totalRowsWithEmail - validCount} unchecked)
              </span>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            id="dispatch-btn"
            type="button"
            onClick={handleDispatch}
            disabled={validCount === 0}
            className="btn-send-green justify-center py-3 text-xs sm:text-sm font-extrabold shadow-md hover:shadow-lg disabled:opacity-40 cursor-pointer transition-all active:scale-[0.98] rounded-xl"
            title={validCount > 0 ? 'Send batch immediately with live jitter countdown' : 'Select recipients first'}
          >
            <span className="flex items-center gap-1.5 truncate">
              {isProcessing ? <ListPlus className="w-4 h-4 flex-shrink-0" /> : <Zap className="w-4 h-4 flex-shrink-0 text-emerald-100" />}
              <span>{isProcessing ? `Add ${validCount} to Queue` : `Send Now (${validCount})`}</span>
            </span>
          </button>

          <button
            id="schedule-dispatch-btn"
            type="button"
            onClick={() => {
              const logicCheck = validateTemplateLogic(templateSubject, templateBody);
              if (!logicCheck.valid) {
                toast.error(`Fix C-Logic syntax before scheduling: ${logicCheck.errors[0].message}`, { duration: 4500 });
                return;
              }
              const problem = findSheetProblem(templateSubject, templateBody, selectedValidRows);
              if (problem) {
                toast.error(problem, { duration: 8000 });
                return;
              }
              setIsScheduleModalOpen(true);
            }}
            disabled={validCount === 0}
            className="btn-secondary justify-center py-3 text-xs sm:text-sm font-bold border border-[#BE5103]/40 bg-[#FFF9F5] text-[#BE5103] hover:bg-[#FDF2EA] shadow-xs hover:shadow-md disabled:opacity-40 cursor-pointer transition-all active:scale-[0.99]"
            title={validCount > 0 ? 'Schedule for morning golden window (8:30 AM) with anti-spam jitter' : 'Select recipients first'}
          >
            <span className="flex items-center gap-1.5 truncate">
              <Calendar className="w-4 h-4 text-[#BE5103] flex-shrink-0" />
              <span>Schedule ({validCount})</span>
            </span>
          </button>
        </div>

      </div>

      <ScheduleModal
        isOpen={isScheduleModalOpen}
        onClose={() => setIsScheduleModalOpen(false)}
        recipients={selectedValidRows}
        templateTitle={templateTitle}
        templateSubject={templateSubject}
        templateBody={templateBody}
        settings={persistedSettings}
        onScheduleConfirm={handleScheduleConfirm}
      />
    </div>
  );
}
