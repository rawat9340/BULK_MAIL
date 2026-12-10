import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Clock,
  Zap,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ShieldCheck,
  Building2,
  Mail,
  User,
  Sparkles,
  Loader2,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Repeat,
} from 'lucide-react';
import { getLatestScheduledTime, getRollingSentCount, saveSettings } from '../api';
import toast from 'react-hot-toast';

const SETTINGS_CACHE_KEY = 'bulkmail_schedule_settings';

function getStoredSetting(key, fallback, settingsObj) {
  try {
    const raw = localStorage.getItem(SETTINGS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed[key] !== undefined && parsed[key] !== null) return parsed[key];
    }
  } catch {}
  if (settingsObj && settingsObj[key] !== undefined && settingsObj[key] !== null) {
    return settingsObj[key];
  }
  return fallback;
}

function ScrollNumberInput({
  label,
  value,
  onChange,
  unit = '',
  step = 1,
  min = 0,
  max = 999,
}) {
  const containerRef = useRef(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const direction = e.deltaY < 0 ? 1 : -1;
      let next = Math.round(Number(value) + direction * step);
      if (next < min) next = min;
      if (next > max) next = max;
      onChange(next);
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [value, step, min, max, onChange]);

  const handleInputChange = (e) => {
    const raw = e.target.value;
    if (raw === '') {
      onChange(min);
      return;
    }
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed)) {
      let clamped = parsed;
      if (clamped < min) clamped = min;
      if (clamped > max) clamped = max;
      onChange(clamped);
    }
  };

  const increment = () => {
    let next = Math.round(Number(value) + step);
    if (next <= max) onChange(next);
  };

  const decrement = () => {
    let next = Math.round(Number(value) - step);
    if (next >= min) onChange(next);
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between items-center text-[11px] text-[#5C4537]">
        <span className="font-medium">{label}</span>
        <span className="font-bold text-[#BE5103] font-mono">
          {value}
          {unit}
        </span>
      </div>
      <div
        ref={containerRef}
        className="flex items-center rounded-xl bg-white border border-[#E8DDD5] hover:border-[#BE5103] focus-within:border-[#BE5103] focus-within:ring-2 focus-within:ring-[#BE5103]/15 transition-all shadow-2xs overflow-hidden"
      >
        <button
          type="button"
          onClick={decrement}
          tabIndex={-1}
          className="w-8 h-8 flex items-center justify-center text-[#8C7769] hover:text-[#BE5103] hover:bg-[#FAF4EE] transition-all cursor-pointer font-bold text-sm select-none flex-shrink-0"
          title="Decrease (or scroll down)"
        >
          –
        </button>
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={handleInputChange}
          className="w-full text-center py-1 px-1 text-xs font-bold font-mono text-[#2D1E16] bg-transparent outline-none cursor-ns-resize"
          title="Click to type, or scroll mouse wheel over this box to change"
        />
        {unit && (
          <span className="text-[10px] font-bold text-[#8C7769] pr-1 select-none flex-shrink-0">
            {unit}
          </span>
        )}
        <button
          type="button"
          onClick={increment}
          tabIndex={-1}
          className="w-8 h-8 flex items-center justify-center text-[#8C7769] hover:text-[#BE5103] hover:bg-[#FAF4EE] transition-all cursor-pointer font-bold text-sm select-none flex-shrink-0"
          title="Increase (or scroll up)"
        >
          +
        </button>
      </div>
    </div>
  );
}

function formatLocalDateToYMD(dateObj = new Date()) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '';
  try {
    if (dateStr instanceof Date) {
      return dateStr.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    }
    const parts = String(dateStr).split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
      return d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
    }
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

function formatDisplayTime(dateObj) {
  if (!dateObj) return '';
  try {
    return dateObj.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

function getNextWorkingDay(fromDate = new Date(), targetDayOfWeek = 2) {

  const d = new Date(fromDate);
  d.setDate(d.getDate() + 1);
  while (d.getDay() !== targetDayOfWeek) {
    d.setDate(d.getDate() + 1);
  }
  return formatLocalDateToYMD(d);
}

function getTomorrowDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatLocalDateToYMD(d);
}

export default function ScheduleModal({
  isOpen,
  onClose,
  recipients = [],
  templateTitle = 'Email Template',
  templateSubject = '',
  templateBody = '',
  isFollowUp = false,
  settings = {},
  onScheduleConfirm,
}) {
  const [targetDate, setTargetDate] = useState(() => {
    const now = new Date();
    const day = now.getDay();
    if (day === 5 || day === 6 || day === 0) {
      return getNextWorkingDay(now, 2);
    }
    return getTomorrowDate();
  });

  const [startTime, setStartTime] = useState(() => {
    return getStoredSetting('scheduleStartTime', '08:30', settings);
  });

  const [batchGapMinMin, setBatchGapMinMin] = useState(() => {
    return Number(getStoredSetting('scheduleBatchGapMinMin', 5, settings));
  });
  const [batchGapMaxMin, setBatchGapMaxMin] = useState(() => {
    return Number(getStoredSetting('scheduleBatchGapMaxMin', 10, settings));
  });

  const [emailDelayMinSec, setEmailDelayMinSec] = useState(() => {
    return Number(getStoredSetting('scheduleEmailDelayMinSec', 30, settings));
  });
  const [emailDelayMaxSec, setEmailDelayMaxSec] = useState(() => {
    return Number(getStoredSetting('scheduleEmailDelayMaxSec', 90, settings));
  });

  const [stagingDelayMinSec, setStagingDelayMinSec] = useState(() => {
    return Math.min(600, Math.max(1, Math.round(Number(getStoredSetting('scheduleStagingDelayMinSec', 1, settings)))));
  });
  const [stagingDelayMaxSec, setStagingDelayMaxSec] = useState(() => {
    return Math.min(600, Math.max(1, Math.round(Number(getStoredSetting('scheduleStagingDelayMaxSec', 3, settings)))));
  });

  const [appendAfterExisting, setAppendAfterExisting] = useState(true);
  const [latestExistingQueueTime, setLatestExistingQueueTime] = useState(null);
  const [existingTimestamps, setExistingTimestamps] = useState([]);
  const [isLoadingQueueInfo, setIsLoadingQueueInfo] = useState(false);
  const [isStaging, setIsStaging] = useState(false);
  const [stagingProgress, setStagingProgress] = useState({ current: 0, total: 0, lastDelaySec: null, currentEmail: '' });
  const [showRecipientList, setShowRecipientList] = useState(false);

  const stagingPct = useMemo(() => {
    if (!stagingProgress.total) return 0;
    return Math.min(100, Math.round((stagingProgress.current / stagingProgress.total) * 100));
  }, [stagingProgress]);

  const [smoothStagingPct, setSmoothStagingPct] = useState(0);

  useEffect(() => {
    let animId;
    const target = stagingPct;

    const tick = () => {
      setSmoothStagingPct((prev) => {
        const diff = target - prev;
        if (Math.abs(diff) < 0.05) return target;
        return prev + diff * 0.08;
      });
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [stagingPct]);

  useEffect(() => {
    if (settings) {
      if (settings.scheduleStartTime) setStartTime(settings.scheduleStartTime);
      if (settings.scheduleBatchGapMinMin !== undefined) setBatchGapMinMin(Number(settings.scheduleBatchGapMinMin));
      if (settings.scheduleBatchGapMaxMin !== undefined) setBatchGapMaxMin(Number(settings.scheduleBatchGapMaxMin));
      if (settings.scheduleEmailDelayMinSec !== undefined) setEmailDelayMinSec(Number(settings.scheduleEmailDelayMinSec));
      if (settings.scheduleEmailDelayMaxSec !== undefined) setEmailDelayMaxSec(Number(settings.scheduleEmailDelayMaxSec));
      if (settings.scheduleStagingDelayMinSec !== undefined) setStagingDelayMinSec(Math.min(600, Math.max(1, Math.round(Number(settings.scheduleStagingDelayMinSec)))));
      if (settings.scheduleStagingDelayMaxSec !== undefined) setStagingDelayMaxSec(Math.min(600, Math.max(1, Math.round(Number(settings.scheduleStagingDelayMaxSec)))));
    }
  }, [settings]);

  useEffect(() => {
    const payload = {
      scheduleStartTime: startTime,
      scheduleBatchGapMinMin: batchGapMinMin,
      scheduleBatchGapMaxMin: batchGapMaxMin,
      scheduleEmailDelayMinSec: emailDelayMinSec,
      scheduleEmailDelayMaxSec: emailDelayMaxSec,
      scheduleStagingDelayMinSec: stagingDelayMinSec,
      scheduleStagingDelayMaxSec: stagingDelayMaxSec,
    };

    try {
      localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(payload));
    } catch {}

    const timer = setTimeout(() => {
      saveSettings(payload).catch(() => {});
    }, 400);

    return () => clearTimeout(timer);
  }, [
    startTime,
    batchGapMinMin,
    batchGapMaxMin,
    emailDelayMinSec,
    emailDelayMaxSec,
    stagingDelayMinSec,
    stagingDelayMaxSec,
  ]);

  useEffect(() => {
    if (isOpen) {
      setIsLoadingQueueInfo(true);
      Promise.all([getLatestScheduledTime(), getRollingSentCount()])
        .then(([latest, stats]) => {
          setLatestExistingQueueTime(latest);
          setExistingTimestamps(Array.isArray(stats?.timestamps) ? stats.timestamps : []);
        })
        .finally(() => {
          setIsLoadingQueueInfo(false);
        });
    }
  }, [isOpen]);

  const isWeekend = useMemo(() => {
    if (!targetDate) return false;
    const parts = targetDate.split('-');
    if (parts.length !== 3) return false;
    const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const day = d.getDay();
    return day === 0 || day === 6;
  }, [targetDate]);

  const simulatedSchedule = useMemo(() => {
    if (!targetDate || !startTime || !Array.isArray(recipients) || recipients.length === 0) {
      return { items: [], windowStart: null, windowEnd: null, totalMinutes: 0, calculatedStart: null };
    }

    const [hh, mm] = startTime.split(':').map(n => parseInt(n, 10));
    const [y, m, d] = targetDate.split('-').map(n => parseInt(n, 10));

    let baseStartDate = new Date(y, m - 1, d, hh || 8, mm || 30, 0, 0);

    let calculatedStartDate = new Date(baseStartDate.getTime());
    let appliedBatchGapSec = 0;

    if (appendAfterExisting && latestExistingQueueTime) {
      const existingDate = new Date(latestExistingQueueTime);
      if (existingDate.getTime() > baseStartDate.getTime()) {
        const minGapSec = Math.max(0, batchGapMinMin * 60);
        const maxGapSec = Math.max(minGapSec, batchGapMaxMin * 60);
        appliedBatchGapSec = Math.floor(minGapSec + Math.random() * (maxGapSec - minGapSec + 1));
        calculatedStartDate = new Date(existingDate.getTime() + appliedBatchGapSec * 1000);
      }
    }

    const minDelay = Math.max(5, emailDelayMinSec);
    const maxDelay = Math.max(minDelay, emailDelayMaxSec);

    let cumulativeMs = calculatedStartDate.getTime();
    const items = [];

    recipients.forEach((rec, idx) => {
      const delaySec = idx === 0
        ? Math.floor(10 + Math.random() * 15)
        : Math.floor(minDelay + Math.random() * (maxDelay - minDelay + 1));

      cumulativeMs += delaySec * 1000;
      const scheduledDate = new Date(cumulativeMs);

      items.push({
        ...rec,
        index: idx + 1,
        delaySec,
        scheduledDate,
        scheduledIso: scheduledDate.toISOString(),
        formattedTime: formatDisplayTime(scheduledDate),
        formattedDate: formatDisplayDate(scheduledDate),
      });
    });

    const windowStart = items.length > 0 ? items[0].scheduledDate : null;
    const windowEnd = items.length > 0 ? items[items.length - 1].scheduledDate : null;
    const totalMinutes = windowStart && windowEnd
      ? Math.ceil((windowEnd.getTime() - windowStart.getTime()) / 60000)
      : 0;

    return {
      items,
      windowStart,
      windowEnd,
      totalMinutes,
      calculatedStart: calculatedStartDate,
      appliedBatchGapMin: Math.round(appliedBatchGapSec / 60),
    };
  }, [
    targetDate,
    startTime,
    recipients,
    appendAfterExisting,
    latestExistingQueueTime,
    batchGapMinMin,
    batchGapMaxMin,
    emailDelayMinSec,
    emailDelayMaxSec,
  ]);

  const targetWindowLoad = useMemo(() => {
    const SAFE_LIMIT = 300;
    const WINDOW_MS = 24 * 60 * 60 * 1000;
    const batchTimes = simulatedSchedule.items.map(i => i.scheduledDate.getTime());
    const batchCount = batchTimes.length;
    if (batchCount === 0 || !simulatedSchedule.windowStart || !simulatedSchedule.windowEnd) {
      return { existingInWindow: 0, batchCount: 0, projectedTotal: 0, safeLimit: SAFE_LIMIT, pct: 0 };
    }

    const winStartMs = simulatedSchedule.windowStart.getTime();
    const winEndMs = simulatedSchedule.windowEnd.getTime();
    const anchors = [winEndMs];
    existingTimestamps.forEach(ts => {
      if (ts > winEndMs && ts < winStartMs + WINDOW_MS) {
        anchors.push(ts);
      }
    });

    let bestExisting = 0;
    let bestBatch = batchCount;
    let bestTotal = 0;

    anchors.forEach(endMs => {
      const startMs = endMs - WINDOW_MS;
      const ex = existingTimestamps.filter(ts => ts > startMs && ts <= endMs).length;
      const ba = batchTimes.filter(ts => ts > startMs && ts <= endMs).length;
      if (ex + ba > bestTotal || (ex + ba === bestTotal && ex > bestExisting)) {
        bestExisting = ex;
        bestBatch = ba;
        bestTotal = ex + ba;
      }
    });

    return {
      existingInWindow: bestExisting,
      batchCount: bestBatch,
      projectedTotal: bestTotal,
      safeLimit: SAFE_LIMIT,
      pct: Math.min(100, Math.round((bestTotal / SAFE_LIMIT) * 100)),
    };
  }, [existingTimestamps, simulatedSchedule]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (simulatedSchedule.items.length === 0) {
      toast.error('No valid recipients selected to schedule.');
      return;
    }

    saveSettings({
      scheduleStartTime: startTime,
      scheduleBatchGapMinMin: batchGapMinMin,
      scheduleBatchGapMaxMin: batchGapMaxMin,
      scheduleEmailDelayMinSec: emailDelayMinSec,
      scheduleEmailDelayMaxSec: emailDelayMaxSec,
      scheduleStagingDelayMinSec: stagingDelayMinSec,
      scheduleStagingDelayMaxSec: stagingDelayMaxSec,
    }).catch(() => {});

    setIsStaging(true);
    setStagingProgress({
      current: 0,
      total: simulatedSchedule.items.length,
      lastDelaySec: null,
      currentEmail: simulatedSchedule.items[0]?.email || '',
    });

    try {
      await onScheduleConfirm({
        scheduledItems: simulatedSchedule.items,
        stagingJitter: {
          minMs: Math.max(300, Math.round(stagingDelayMinSec * 1000)),
          maxMs: Math.max(Math.round(stagingDelayMinSec * 1000), Math.round(stagingDelayMaxSec * 1000)),
        },
        batchInfo: {
          targetDate,
          startTime,
          windowStart: simulatedSchedule.windowStart,
          windowEnd: simulatedSchedule.windowEnd,
          totalMinutes: simulatedSchedule.totalMinutes,
        },
        onProgress: (current, total, lastDelaySec, currentEmail) => {
          setStagingProgress({
            current,
            total,
            lastDelaySec,
            currentEmail: currentEmail || simulatedSchedule.items[Math.min(current, simulatedSchedule.items.length - 1)]?.email || '',
          });
        },
      });

      toast.success(
        `Scheduled ${simulatedSchedule.items.length} email(s) for ${formatDisplayDate(targetDate)} ${formatDisplayTime(simulatedSchedule.windowStart)}!`,
        { icon: '📅', duration: 4000 }
      );
      onClose();
    } catch (err) {
      console.error('[ScheduleModal] Staging error:', err);
      toast.error(`Error scheduling batch: ${err.message}`);
    } finally {
      setIsStaging(false);
    }
  };

  const modalNode = (
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6 md:p-8 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto"
      style={{ margin: 0, top: 0, left: 0, width: '100vw', height: '100vh' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[#FFFDFB] border border-[#E8DDD5] rounded-3xl shadow-2xl flex flex-col my-auto max-h-[92vh] overflow-hidden animate-scale-in"
        style={{ boxShadow: '0 25px 75px -10px rgba(45, 30, 22, 0.4)' }}
        onClick={(e) => e.stopPropagation()}
      >

        <div className="flex items-center justify-between px-7 py-5 border-b border-[#F0E5DC] bg-[#FAF4EE]/75">
          <div className="flex items-center gap-4">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shadow-sm flex-shrink-0"
              style={{ background: 'linear-gradient(135deg, #BE5103 0%, #B7410E 60%, #FFCE1B 100%)' }}
            >
              <Calendar className="w-6 h-6 text-white" />
            </div>
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-xl sm:text-2xl font-black text-[#2D1E16] tracking-tight">
                  Schedule Morning Dispatch
                </h2>
                <span className="text-xs font-black px-3 py-1 rounded-full bg-[#FDF6F0] text-[#BE5103] border border-[#F7D0BA] shadow-2xs">
                  {recipients.length} Recipient{recipients.length === 1 ? '' : 's'}
                </span>
                <div className="flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 text-amber-900 shadow-2xs">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700">Active Template:</span>
                  <span className="text-xs font-black text-amber-950 truncate max-w-[220px]">
                    "{templateTitle || (isFollowUp ? 'Threaded Follow-Ups' : 'Email Template')}"
                  </span>
                </div>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isStaging}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#8C7769] hover:text-[#2D1E16] hover:bg-white border border-transparent hover:border-[#E8DDD5] transition-all cursor-pointer disabled:opacity-30 flex-shrink-0 ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 overflow-y-auto max-h-[72vh] flex flex-col gap-6">

          {isStaging && (
            <div className="p-5 rounded-2xl bg-gradient-to-r from-[#E6F7F7] via-[#F0FAFA] to-[#E6F7F7] border-2 border-[#069494] shadow-md flex flex-col gap-3 animate-fade-in">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#069494] text-white flex items-center justify-center shadow-xs flex-shrink-0 animate-pulse">
                    <CloudUpload className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-sm text-[#057A7A] flex items-center gap-2">
                      <span>Uploading to Microsoft Exchange Cloud</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white text-[#069494] border border-[#069494]/30">
                        {stagingPct}% Complete
                      </span>
                    </h4>
                    <p className="text-xs text-[#2D1E16] mt-0.5 flex items-center gap-1.5 font-medium flex-wrap">
                      <span>Staging recipient:</span>
                      <span className="font-mono font-bold text-[#BE5103] bg-white px-2 py-0.5 rounded-md border border-[#F0E5DC]">
                        {stagingProgress.currentEmail || (simulatedSchedule.items[stagingProgress.current]?.email || 'Next recipient...')}
                      </span>
                      {stagingProgress.lastDelaySec ? (
                        <span className="text-[11px] text-[#8C7769] font-normal">
                          (cooldown pause: {stagingProgress.lastDelaySec}s)
                        </span>
                      ) : null}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs font-black text-[#057A7A] bg-white px-3 py-1.5 rounded-xl border border-[#ACE3E3] shadow-2xs">
                  <span>{stagingProgress.current}</span>
                  <span className="text-[#8C7769]">/</span>
                  <span>{stagingProgress.total} Staged</span>
                </div>
              </div>
              <div className="relative w-full py-1">
                <div className="relative w-full h-5 rounded-full bg-[#D1F2F2] border border-[#76A6A5]/50 shadow-inner overflow-visible">
                  <div
                    className="bg-gradient-to-r from-[#069494] via-[#04D4D4] to-[#7CD1D1] h-full rounded-full shadow-sm relative overflow-hidden"
                    style={{ width: `${Math.max(4, Math.min(96, smoothStagingPct))}%` }}
                  >
                    <div className="absolute inset-0 bg-white/20 animate-pulse" />
                  </div>

                  <div
                    className="absolute top-1/2 -translate-y-1/2 pointer-events-none z-20 animate-koi-bob"
                    style={{
                      left: `${Math.max(4, Math.min(96, smoothStagingPct))}%`,
                      transform: 'translate(-55%, -50%)',
                    }}
                  >
                    <svg viewBox="0 0 74 34" width="66" height="30" className="filter drop-shadow-md overflow-visible">
                      <circle cx="68" cy="17" r="4.5" fill="#E11D48" />
                      <circle cx="68" cy="17" r="2.5" fill="#FF4D4D" />
                      <circle cx="68" cy="17" r="6" fill="none" stroke="#E11D48" strokeWidth="0.9" className="animate-koi-ripple" />
                      <path d="M 45 9 C 43 2 34 1 36 8 C 37 11 41 11 45 9 Z" fill="#FFFDF9" stroke="#FCA5A5" strokeWidth="0.8" opacity="0.95" className="animate-koi-pectoral" />
                      <path d="M 45 25 C 43 32 34 33 36 26 C 37 23 41 23 45 25 Z" fill="#FFFDF9" stroke="#FCA5A5" strokeWidth="0.8" opacity="0.95" className="animate-koi-pectoral" />
                      <g className="animate-koi-tail">
                        <path d="M 19 17 C 14 13 4 8 2 11 C 0 13 6 16 10 17 C 6 18 0 21 2 23 C 4 26 14 21 19 17 Z" fill="#FFFDF9" stroke="#FDA4AF" strokeWidth="0.8" />
                        <path d="M 14 17 C 10 14 5 12 4 14 C 6 16 8 17 8 17 C 8 17 6 18 4 20 C 5 22 10 20 14 17 Z" fill="#E11D48" opacity="0.9" />
                      </g>
                      <path d="M 60 17 C 56 11 46 8 36 9 C 26 10 21 14 18 17 C 21 20 26 24 36 25 C 46 26 56 23 60 17 Z" fill="#FFFDF9" stroke="#CBD5E1" strokeWidth="0.8" />
                      <path d="M 50 14 C 47 11 42 11 43 16 C 44 20 49 19 50 14 Z" fill="#E11D48" />
                      <circle cx="35" cy="15" r="4.2" fill="#E11D48" />
                      <path d="M 26 15 C 24 13 21 14 22 17 C 23 19 26 18 26 15 Z" fill="#E11D48" />
                      <circle cx="54" cy="12.5" r="1.3" fill="#0F172A" />
                      <circle cx="54.4" cy="12.1" r="0.45" fill="#FFFFFF" />
                      <circle cx="54" cy="21.5" r="1.3" fill="#0F172A" />
                      <circle cx="54.4" cy="21.1" r="0.45" fill="#FFFFFF" />
                    </svg>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[#057A7A] font-medium pt-0.5">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#069494]" />
                  <span>Configuring Microsoft PidTagDeferredSendTime header for auto-delivery</span>
                </span>
                <span className="text-[#8C7769]">
                  {Math.max(0, stagingProgress.total - stagingProgress.current)} remaining
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">

            <div className="flex flex-col gap-5 bg-white p-6 rounded-2xl border border-[#F0E5DC] shadow-xs">
              <div className="flex items-center justify-between pb-1 border-b border-[#FAF4EE]">
                <label className="text-xs font-bold uppercase tracking-wider text-[#5C4537] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#BE5103]" />
                  <span>1. When to Send</span>
                </label>
                <span className="text-[11px] font-semibold text-[#069494] bg-[#EBF8F8] px-2.5 py-0.5 rounded-full border border-[#ACE3E3]">
                  Best Time: 8:30–9:30 AM
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-[#8C7769]">Quick Day Presets:</span>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetDate(getTomorrowDate())}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      targetDate === getTomorrowDate()
                        ? 'bg-[#BE5103] text-white border-[#BE5103] shadow-xs'
                        : 'bg-[#FAF4EE]/70 text-[#6E594D] border-[#E8DDD5] hover:border-[#BE5103] hover:bg-white'
                    }`}
                  >
                    Tomorrow
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(getNextWorkingDay(new Date(), 2))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      targetDate === getNextWorkingDay(new Date(), 2)
                        ? 'bg-[#BE5103] text-white border-[#BE5103] shadow-xs'
                        : 'bg-[#FAF4EE]/70 text-[#6E594D] border-[#E8DDD5] hover:border-[#BE5103] hover:bg-white'
                    }`}
                  >
                    Next Tuesday
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(getNextWorkingDay(new Date(), 3))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      targetDate === getNextWorkingDay(new Date(), 3)
                        ? 'bg-[#BE5103] text-white border-[#BE5103] shadow-xs'
                        : 'bg-[#FAF4EE]/70 text-[#6E594D] border-[#E8DDD5] hover:border-[#BE5103] hover:bg-white'
                    }`}
                  >
                    Next Wednesday
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(getNextWorkingDay(new Date(), 1))}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      targetDate === getNextWorkingDay(new Date(), 1)
                        ? 'bg-[#BE5103] text-white border-[#BE5103] shadow-xs'
                        : 'bg-[#FAF4EE]/70 text-[#6E594D] border-[#E8DDD5] hover:border-[#BE5103] hover:bg-white'
                    }`}
                  >
                    Next Monday
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-[#8C7769] block mb-1.5">Send Date</label>
                  <input
                    type="date"
                    min={formatLocalDateToYMD(new Date())}
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="input py-2.5 px-3.5 text-xs font-semibold w-full bg-[#FAF4EE]/40 cursor-pointer border-[#E8DDD5]"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-[#8C7769] block mb-1.5">Start Time (Morning)</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="input py-2.5 px-3.5 text-xs font-semibold w-full bg-[#FAF4EE]/40 cursor-pointer border-[#E8DDD5]"
                  />
                </div>
              </div>

              {isWeekend && (
                <div className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF9E6] border border-[#FDEEAA] text-xs text-[#9E6700] animate-fade-in">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 text-[#D97706]" />
                  <span>
                    <strong>Weekend Warning:</strong> Recruiters rarely check work email on weekends. Tuesday or Wednesday morning gets up to 3× higher responses.
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-[#F0E5DC] flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#5C4537]">Sending Order:</span>
                  {latestExistingQueueTime && (
                    <span className="text-[11px] font-bold text-[#BE5103]">
                      Earlier emails end at {formatDisplayTime(new Date(latestExistingQueueTime))}
                    </span>
                  )}
                </div>

                {latestExistingQueueTime ? (
                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FDF6F0] border border-[#F7D0BA] text-xs text-[#5C4537] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={appendAfterExisting}
                      onChange={(e) => setAppendAfterExisting(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#BE5103] cursor-pointer flex-shrink-0"
                    />
                    <span>
                      <strong>Send after earlier company:</strong> Automatically waits for your previous batch to finish and adds a short break before starting this one.
                    </span>
                  </label>
                ) : (
                  <p className="text-xs text-[#8C7769] italic">
                    First batch of the morning! Starts directly at your selected start time.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4 bg-white p-6 rounded-2xl border border-[#F0E5DC] shadow-xs">
              <div className="flex items-center justify-between pb-1 border-b border-[#FAF4EE]">
                <label className="text-xs font-bold uppercase tracking-wider text-[#5C4537] flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#BE5103]" />
                  <span>2. Natural Sending Delays</span>
                </label>
                <span className="text-[11px] font-semibold text-[#057A7A] bg-[#EBF8F8] px-2.5 py-0.5 rounded-full border border-[#ACE3E3]">
                  100% Safe & Organic
                </span>
              </div>

              <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-[#FAF4EE]/50 border border-[#F0E5DC]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#2D1E16] flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-[#BE5103]" />
                    <span>Email to Email</span>
                  </span>
                  <span className="font-extrabold text-[#BE5103]">
                    {emailDelayMinSec}s – {emailDelayMaxSec}s
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-1">
                  <ScrollNumberInput
                    label="Min wait:"
                    value={emailDelayMinSec}
                    onChange={(val) => setEmailDelayMinSec(val)}
                    unit="s"
                    step={5}
                    min={5}
                    max={600}
                  />
                  <ScrollNumberInput
                    label="Max wait:"
                    value={emailDelayMaxSec}
                    onChange={(val) => setEmailDelayMaxSec(val)}
                    unit="s"
                    step={5}
                    min={5}
                    max={600}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-[#FAF4EE]/50 border border-[#F0E5DC]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#2D1E16] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#069494]" />
                    <span>Cooldown Between Batches</span>
                  </span>
                  <span className="font-extrabold text-[#069494]">
                    {batchGapMinMin}m – {batchGapMaxMin}m
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 mt-1">
                  <ScrollNumberInput
                    label="Min break:"
                    value={batchGapMinMin}
                    onChange={(val) => setBatchGapMinMin(val)}
                    unit="mins"
                    step={1}
                    min={0}
                    max={180}
                  />
                  <ScrollNumberInput
                    label="Max break:"
                    value={batchGapMaxMin}
                    onChange={(val) => setBatchGapMaxMin(val)}
                    unit="mins"
                    step={1}
                    min={1}
                    max={180}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-[#FAF4EE]/50 border border-[#F0E5DC]">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#2D1E16] flex items-center gap-1.5">
                    <CloudUpload className="w-3.5 h-3.5 text-[#B7410E]" />
                    <span>Laptop to Microsoft Graph</span>
                  </span>
                  <span className="font-extrabold text-[#B7410E]">
                    {stagingDelayMinSec}s – {stagingDelayMaxSec}s
                  </span>
                </div>
                <p className="text-[10.5px] text-[#8C7769] leading-tight">
                  Upload pacing to Microsoft Cloud right now (1s–3s recommended). Morning delivery to recruiters is controlled by <strong>Email to Email</strong> above.
                </p>

                <div className="grid grid-cols-2 gap-3 mt-1">
                  <ScrollNumberInput
                    label="Min delay:"
                    value={stagingDelayMinSec}
                    onChange={(val) => setStagingDelayMinSec(Math.round(val))}
                    unit="s"
                    step={1}
                    min={1}
                    max={600}
                  />
                  <ScrollNumberInput
                    label="Max delay:"
                    value={stagingDelayMaxSec}
                    onChange={(val) => setStagingDelayMaxSec(Math.round(val))}
                    unit="s"
                    step={1}
                    min={1}
                    max={600}
                  />
                </div>
              </div>

            </div>

          </div>

          <div className="bg-white p-6 rounded-2xl border border-[#F0E5DC] shadow-xs flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C4537]">
                  3. Delivery Timeline Preview
                </h3>
                <p className="text-[11px] text-[#8C7769]">
                  {formatDisplayDate(targetDate)} • Real-time schedule preview
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowRecipientList(!showRecipientList)}
                className="text-xs font-bold text-[#BE5103] hover:underline flex items-center gap-1.5 cursor-pointer bg-[#FAF4EE] px-3.5 py-2 rounded-xl border border-[#F0E5DC]"
              >
                <span>{showRecipientList ? 'Hide Person-by-Person Times' : 'See Person-by-Person Arrival Times'}</span>
                {showRecipientList ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-xl bg-[#FAF4EE]/70 border border-[#E8DDD5] flex flex-col justify-between">
                <span className="text-[10px] font-bold text-[#8C7769] uppercase tracking-wider">First Email Arrives</span>
                <span className="text-base font-extrabold text-[#BE5103] mt-1">
                  {simulatedSchedule.windowStart ? formatDisplayTime(simulatedSchedule.windowStart) : '--:--'}
                </span>
                <span className="text-[10px] text-[#8C7769] mt-0.5">
                  {formatDisplayDate(targetDate)}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF4EE]/70 border border-[#E8DDD5] flex flex-col justify-between">
                <span className="text-[10px] font-bold text-[#8C7769] uppercase tracking-wider">Last Email Arrives</span>
                <span className="text-base font-extrabold text-[#8A3602] mt-1">
                  {simulatedSchedule.windowEnd ? formatDisplayTime(simulatedSchedule.windowEnd) : '--:--'}
                </span>
                <span className="text-[10px] text-[#8C7769] mt-0.5">
                  {formatDisplayDate(targetDate)}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-[#EBF8F8]/60 border border-[#ACE3E3] flex flex-col justify-between">
                <span className="text-[10px] font-bold text-[#069494] uppercase tracking-wider">Total Delivery Time</span>
                <span className="text-base font-extrabold text-[#057A7A] mt-1">
                  ~{simulatedSchedule.totalMinutes} minutes
                </span>
                <span className="text-[10px] text-[#057A7A] mt-0.5">
                  Across {recipients.length} recruiter{recipients.length === 1 ? '' : 's'}
                </span>
              </div>
            </div>

            <div
              className={`p-4 rounded-xl border flex flex-col gap-2.5 transition-all ${
                targetWindowLoad.projectedTotal > 300
                  ? 'bg-[#FEF2F2] border-[#FECACA]'
                  : targetWindowLoad.projectedTotal > 250
                  ? 'bg-[#FFFDF5] border-[#FDE68A]'
                  : 'bg-[#FAF7F4] border-[#E8DDD5]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {targetWindowLoad.projectedTotal > 250 ? (
                    <AlertTriangle
                      className={`w-4 h-4 flex-shrink-0 ${
                        targetWindowLoad.projectedTotal > 300 ? 'text-[#DC2626]' : 'text-[#D97706]'
                      }`}
                    />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-[#069494] flex-shrink-0" />
                  )}
                  <span className="text-xs font-bold text-[#2D1E16]">
                    Target 24h Window Load
                  </span>
                  <span
                    className="text-[11px] font-mono text-[#6E594D]"
                    style={{ fontFeatureSettings: '"tnum"' }}
                  >
                    {targetWindowLoad.existingInWindow} active + {targetWindowLoad.batchCount} this batch ={' '}
                    <strong className="text-[#2D1E16]">{targetWindowLoad.projectedTotal}</strong>
                  </span>
                </div>

                <span
                  className={`font-mono font-black text-xs px-2.5 py-0.5 rounded-full border ${
                    targetWindowLoad.projectedTotal > 300
                      ? 'bg-white text-[#B91C1C] border-[#FCA5A5]'
                      : targetWindowLoad.projectedTotal > 250
                      ? 'bg-white text-[#B45309] border-[#FCD34D]'
                      : 'bg-white text-[#057A7A] border-[#ACE3E3]'
                  }`}
                  style={{ fontFeatureSettings: '"tnum"' }}
                >
                  {targetWindowLoad.projectedTotal} / {targetWindowLoad.safeLimit}
                </span>
              </div>

              <div className="w-full h-2 rounded-full bg-[#EADFD7] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    targetWindowLoad.projectedTotal > 300
                      ? 'bg-[#DC2626]'
                      : targetWindowLoad.projectedTotal > 250
                      ? 'bg-[#D97706]'
                      : 'bg-[#069494]'
                  }`}
                  style={{ width: `${targetWindowLoad.pct}%` }}
                />
              </div>

              {targetWindowLoad.projectedTotal > 300 ? (
                <p className="text-[11px] font-medium text-[#B91C1C]">
                  Exceeds the 300/24h safe sender reputation guardrail — consider moving this batch to the next day.
                </p>
              ) : targetWindowLoad.projectedTotal > 250 ? (
                <p className="text-[11px] font-medium text-[#A16207]">
                  Approaching the 300/24h safe limit ({300 - targetWindowLoad.projectedTotal} slots remaining in this 24h window).
                </p>
              ) : null}
            </div>

            {showRecipientList && (
              <div className="max-h-60 overflow-y-auto bg-[#FAF4EE]/30 rounded-xl border border-[#E8DDD5] p-3 flex flex-col gap-2 animate-slide-up">
                {simulatedSchedule.items.map((item) => (
                  <div
                    key={item.index}
                    className="flex items-center justify-between text-xs px-3.5 py-2.5 rounded-xl bg-white border border-[#F0E5DC] hover:border-[#BE5103] transition-all"
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      <span className="w-5 h-5 rounded-full bg-[#FAF4EE] text-[#BE5103] font-bold text-[10px] flex items-center justify-center flex-shrink-0">
                        {item.index}
                      </span>
                      <span className="font-semibold text-[#2D1E16] truncate max-w-[150px]">
                        {item.FirstName || item.recipientName || 'Recruiter'}
                      </span>
                      {item.Company && (
                        <span className="text-[10px] font-medium text-[#8C7769] px-2 py-0.5 rounded-md bg-[#FAF4EE] truncate max-w-[120px]">
                          {item.Company}
                        </span>
                      )}
                      {item.isFollowUp && item.threadMode !== 'new_email' ? (
                        <span className="text-[10px] font-black text-amber-900 bg-amber-100/90 px-2 py-0.5 rounded-md border border-amber-300 flex items-center gap-1 flex-shrink-0">
                          <Repeat className="w-2.5 h-2.5 text-amber-700" />
                          <span>Same Thread (Re:)</span>
                        </span>
                      ) : item.isFromVault ? (
                        <span className="text-[10px] font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded-md border border-gray-300 flex items-center gap-1 flex-shrink-0">
                          <Mail className="w-2.5 h-2.5 text-gray-500" />
                          <span>New Email</span>
                        </span>
                      ) : null}
                      <span className="text-[11px] text-[#8C7769] truncate max-w-[220px] hidden sm:inline font-mono">
                        {item.email || item.recipientEmail}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 font-mono text-xs font-bold text-[#BE5103]">
                      <Clock className="w-3.5 h-3.5 text-[#BE5103]" />
                      <span>{item.formattedTime}</span>
                      <span className="text-[10px] text-[#8C7769] font-sans font-normal">
                        (+{item.delaySec}s)
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {isStaging && (
              <div className="flex flex-col gap-2.5 p-4 rounded-xl bg-[#EBF8F8] border border-[#ACE3E3] animate-fade-in mt-1">
                <div className="flex items-center justify-between text-xs font-bold text-[#057A7A]">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#069494]" />
                    <span>
                      Saving email {stagingProgress.current} of {stagingProgress.total} to Microsoft Cloud
                      {stagingProgress.lastDelaySec ? ` (+${stagingProgress.lastDelaySec}s pause)` : '...'}
                    </span>
                  </span>
                  <span className="font-mono">
                    {stagingProgress.current} / {stagingProgress.total}
                  </span>
                </div>
                <div className="w-full bg-[#D1F2F2] rounded-full h-2.5 overflow-hidden">
                  <div
                    className="bg-[#069494] h-2.5 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round((stagingProgress.current / Math.max(1, stagingProgress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-[#046060]">
                  Uploading gently with a small pause between emails to keep your Microsoft account completely safe.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="px-8 sm:px-10 py-5 border-t border-[#F0E5DC] bg-[#FAF4EE]/85 flex items-center justify-between gap-6">
          <div className="text-xs text-[#8C7769] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#069494] flex-shrink-0" />
            <span className="hidden sm:inline">Microsoft delivers automatically in the morning. You can turn off your laptop!</span>
            <span className="sm:hidden">Laptop can be turned off once scheduled.</span>
          </div>

          <div className="flex items-center gap-3.5 flex-shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isStaging}
              className="h-11 sm:h-12 px-6 text-xs sm:text-[13.5px] font-bold text-[#6E594D] hover:text-[#2D1E16] bg-white border border-[#E8DDD5] rounded-2xl hover:bg-[#FAF4EE] transition-all cursor-pointer disabled:opacity-40 shadow-xs flex items-center justify-center"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={isStaging || simulatedSchedule.items.length === 0}
              className="btn-send-green h-11 sm:h-12 px-7 text-xs sm:text-[13.5px] font-bold flex items-center justify-center gap-2.5 cursor-pointer shadow-md hover:shadow-lg disabled:opacity-40 active:scale-[0.98] transition-all rounded-2xl whitespace-nowrap"
            >
              {isStaging ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white flex-shrink-0" />
                  <span>
                    Saving {stagingProgress.current} of {stagingProgress.total} ({stagingPct}%)...
                  </span>
                </>
              ) : (
                <>
                  <Calendar className="w-4 h-4 text-emerald-100 flex-shrink-0" />
                  <span>Confirm & Schedule ({recipients.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
