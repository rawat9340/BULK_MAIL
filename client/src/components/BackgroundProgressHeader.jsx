import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Send,
  CloudUpload,
  Clock,
  CheckCircle2,
  AlertTriangle,
  StopCircle,
  X,
  Repeat,
  Calendar,
} from 'lucide-react';
import { playSavedCompletionChime } from '../utils/soundEngine';

function JapaneseKoiFish({ active = true, isCompleted = false }) {
  return (
    <svg
      viewBox="0 0 74 34"
      width="74"
      height="34"
      shapeRendering="geometricPrecision"
      className="overflow-visible select-none pointer-events-none drop-shadow-sm"
    >

      <circle cx="68" cy="17" r="4.5" fill="#E11D48" stroke="#FFFFFF" strokeWidth="0.8" />
      <circle cx="68" cy="17" r="2.2" fill="#FF4D4D" />
      {active && !isCompleted && (
        <>
          <circle
            cx="68"
            cy="17"
            r="6"
            fill="none"
            stroke="#E11D48"
            strokeWidth="0.85"
            opacity="0.8"
            className="animate-koi-ripple"
          />
        </>
      )}

      <path
        d="M 45 9 C 43 2 34 1 36 8 C 37 11 41 11 45 9 Z"
        fill="#FFFFFF"
        stroke="#F87171"
        strokeWidth="0.8"
        className={active && !isCompleted ? 'animate-koi-pectoral' : ''}
      />
      <path
        d="M 45 25 C 43 32 34 33 36 26 C 37 23 41 23 45 25 Z"
        fill="#FFFFFF"
        stroke="#F87171"
        strokeWidth="0.8"
        className={active && !isCompleted ? 'animate-koi-pectoral' : ''}
      />

      <path
        d="M 28 11 C 26 6 20 6 22 11 Z"
        fill="#FFFFFF"
        stroke="#F87171"
        strokeWidth="0.65"
      />
      <path
        d="M 28 23 C 26 28 20 28 22 23 Z"
        fill="#FFFFFF"
        stroke="#F87171"
        strokeWidth="0.65"
      />

      <g className={active && !isCompleted ? 'animate-koi-tail' : ''}>
        <path
          d="M 19 17 C 14 13 4 8 2 11 C 0 13 6 16 10 17 C 6 18 0 21 2 23 C 4 26 14 21 19 17 Z"
          fill="#FFFFFF"
          stroke="#FDA4AF"
          strokeWidth="0.85"
        />
        <path
          d="M 14 17 C 10 14 5 12 4 14 C 6 16 8 17 8 17 C 8 17 6 18 4 20 C 5 22 10 20 14 17 Z"
          fill="#E11D48"
        />
      </g>

      <path
        d="M 60 17 C 56 11 46 8 36 9 C 26 10 21 14 18 17 C 21 20 26 24 36 25 C 46 26 56 23 60 17 Z"
        fill="#FFFFFF"
        stroke="#94A3B8"
        strokeWidth="0.85"
      />

      <path d="M 50 14 C 47 11 42 11 43 16 C 44 20 49 19 50 14 Z" fill="#E11D48" />
      <circle cx="35" cy="15" r="4.2" fill="#E11D48" />
      <path d="M 26 15 C 24 13 21 14 22 17 C 23 19 26 18 26 15 Z" fill="#E11D48" />

      <circle cx="54" cy="12.5" r="1.3" fill="#0F172A" />
      <circle cx="54.4" cy="12.1" r="0.45" fill="#FFFFFF" />
      <circle cx="54" cy="21.5" r="1.3" fill="#0F172A" />
      <circle cx="54.4" cy="21.1" r="0.45" fill="#FFFFFF" />
    </svg>
  );
}

function KoiFishLoadingBar({ smoothPct, total = 0, current = 0, active, isCompleted, isStopped, isSchedule, mode, nextPipeStatus }) {

  const swimGlide = (active && !isCompleted && !isStopped)
    ? Math.sin(Date.now() / 220) * 0.32
    : 0;
  const clampedPct = Math.max(3, Math.min(97, smoothPct + swimGlide));

  const milestonePipes = useMemo(() => {
    if (!total || total <= 0) return [];
    const count = Math.min(total, 50);
    return Array.from({ length: count }, (_, idx) => {
      const step = idx + 1;
      const pct = (step / count) * 100;
      const isReached = smoothPct >= (pct - 0.5);
      return {
        step,
        pct,
        isReached,
        isLast: step === count,
      };
    });
  }, [total, smoothPct]);

  return (
    <div className="relative w-full pt-1 pb-1 select-none">

      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <span className="absolute text-[11px] text-pink-300 top-0 left-[18%] animate-petal-1">🌸</span>
        <span className="absolute text-[9px] text-pink-400 top-1 left-[52%] animate-petal-2">🌸</span>
        <span className="absolute text-[12px] text-pink-300 bottom-0 left-[82%] animate-petal-3">🌸</span>
      </div>

      <div className="relative w-full h-5 sm:h-6 rounded-full bg-[#E5F3F3] border-2 border-[#76A6A5]/60 shadow-inner overflow-hidden">

        <div
          className={`h-full rounded-full relative overflow-hidden transition-all duration-75 ${
            isCompleted
              ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-400'
              : mode === 'followup_direct'
              ? 'bg-gradient-to-r from-amber-600 via-orange-400 to-[#069494]'
              : mode === 'followup_scheduled'
              ? 'bg-gradient-to-r from-teal-700 via-emerald-500 to-teal-400'
              : mode === 'main_scheduled'
              ? 'bg-gradient-to-r from-[#057A7A] via-[#069494] to-[#7CD1D1]'
              : 'bg-gradient-to-r from-[#BE5103] via-[#FFCE1B] to-[#069494]'
          }`}
          style={{ width: `${clampedPct}%` }}
        >
          {active && !isCompleted && !isStopped && (
            <div className="absolute inset-0 bg-white/20 animate-pulse" />
          )}
        </div>

        {milestonePipes.map((pipe) => (
          <div
            key={pipe.step}
            className="absolute top-0 bottom-0 pointer-events-none flex items-center justify-center -translate-x-1/2 z-10"
            style={{ left: `${pipe.pct}%` }}
          >

            <div
              className={`h-full transition-colors duration-300 ${
                pipe.isReached
                  ? 'w-[2px] bg-white shadow-[0_0_6px_rgba(255,255,255,0.95)]'
                  : 'w-[1.5px] bg-[#3E6565]/30'
              }`}
            />
          </div>
        ))}

        <div
          className="absolute top-1/2 -translate-y-1/2 pointer-events-none z-20 animate-koi-bob"
          style={{
            left: `${clampedPct}%`,
            transform: 'translate(-55%, -50%)',
          }}
        >
          <JapaneseKoiFish active={active && !isStopped} isCompleted={isCompleted} />
        </div>
      </div>

      <div className="flex items-center justify-between pt-2 px-1 font-mono text-[10.5px] font-bold text-[#456A6A] tracking-widest uppercase flex-wrap gap-2">

        <div className="flex items-center gap-2">
          <span>
            {isCompleted
              ? '✓ ALL DISPATCHED'
              : isStopped
              ? '✕ PROCESS ABANDONED'
              : isSchedule
              ? '• S C H E D U L I N G •'
              : '• D I S P A T C H I N G •'}
          </span>
        </div>

        {active && !isCompleted && !isStopped && nextPipeStatus && (
          <div className="flex items-center gap-1 text-[10.5px] font-bold text-[#047A7A] tracking-normal normal-case">
            {nextPipeStatus.isDispatching ? (
              <span className="animate-pulse text-[#BE5103]">⚡ Sending email {current} of {total}...</span>
            ) : (
              <span>Next email in <strong className="text-[#047A7A]">{Math.max(1, nextPipeStatus.sec)}s</strong></span>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 font-mono">
          {total > 1 && (
            <span className="text-[10px] text-[#5A7E7E] font-medium tracking-normal">
              Pipe {Math.min(total, Math.max(1, current))} / {total} |
            </span>
          )}
          <span className="font-extrabold text-[#244242]">{Math.round(smoothPct)}% COMPLETED</span>
        </div>
      </div>
    </div>
  );
}

function getDispatchMeta(progress) {
  const isFollowUp = Boolean(progress.isFollowUp || progress.mode?.startsWith('followup'));
  const isSchedule = progress.type === 'schedule' || progress.mode?.includes('scheduled');

  if (isFollowUp && isSchedule) {
    return {
      category: 'followup_scheduled',
      badgeLabel: '⏰ Scheduled Follow-Up (Exchange Queue)',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      headline: 'Staging Scheduled Follow-Up to Microsoft Exchange...',
      iconBg: 'bg-emerald-600',
      themeBorder: 'border-emerald-600/70',
      themeBg: 'bg-gradient-to-r from-[#F0FDF4] via-[#FFFDFB] to-[#ECFDF5]',
      subtitlePrefix: 'Threaded Reply • Quoting previous outreach sent 5+ days ago',
      icon: <Clock className="w-5 h-5 text-white" />,
    };
  }

  if (isFollowUp && !isSchedule) {
    return {
      category: 'followup_direct',
      badgeLabel: '🔄 Direct Follow-Up (Threaded Reply)',
      badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
      headline: 'Sending Threaded Follow-Up Reply in Background...',
      iconBg: 'bg-amber-600',
      themeBorder: 'border-amber-600/70',
      themeBg: 'bg-gradient-to-r from-[#FFFBEB] via-[#FFFDFB] to-[#FEF3C7]/40',
      subtitlePrefix: 'Threaded Reply • Direct inbox delivery',
      icon: <Repeat className="w-5 h-5 text-white" />,
    };
  }

  if (!isFollowUp && isSchedule) {
    return {
      category: 'main_scheduled',
      badgeLabel: '📅 Scheduled Outreach (Main Message)',
      badgeClass: 'bg-teal-50 text-[#057A7A] border-[#ACE3E3]',
      headline: 'Staging Scheduled Outreach to Microsoft Exchange Cloud...',
      iconBg: 'bg-[#069494]',
      themeBorder: 'border-[#069494]/70',
      themeBg: 'bg-gradient-to-r from-[#E6F7F7] via-[#F0FAFA] to-[#E6F7F7]',
      subtitlePrefix: 'Initial Outreach • Morning dispatch queue (PidTagDeferredSendTime)',
      icon: <CloudUpload className="w-5 h-5 text-white" />,
    };
  }

  return {
    category: 'main_direct',
    badgeLabel: '📤 Direct Outreach (Main Message)',
    badgeClass: 'bg-orange-50 text-[#BE5103] border-[#F7D0BA]',
    headline: 'Dispatched Live Email in Background...',
    iconBg: 'bg-[#BE5103]',
    themeBorder: 'border-[#BE5103]/70',
    themeBg: 'bg-gradient-to-r from-[#FFF8F3] via-[#FFFDFB] to-[#F5FCFC]',
    subtitlePrefix: 'Initial Outreach • Direct inbox delivery',
    icon: <Send className="w-5 h-5 text-white" />,
  };
}

export default function BackgroundProgressHeader() {
  const [progress, setProgress] = useState({
    active: false,
    type: 'send',
    isFollowUp: false,
    mode: 'main_direct',
    templateTitle: '',
    current: 0,
    total: 0,
    currentEmail: '',
    recipientName: '',
    company: '',
    status: 'idle',
    countdownSec: 0,
    lastDelaySec: 0,
  });

  const [isDismissed, setIsDismissed] = useState(false);
  const dismissTimerRef = useRef(null);
  const activeBatchSoundArmedRef = useRef(false);

  useEffect(() => {
    const handleProgress = (e) => {
      const detail = e.detail || {};

      if (detail.active) {
        activeBatchSoundArmedRef.current = true;
        setIsDismissed(false);
        if (dismissTimerRef.current) {
          clearTimeout(dismissTimerRef.current);
          dismissTimerRef.current = null;
        }
      }

      setProgress((prev) => ({
        ...prev,
        ...detail,
      }));

      if (!detail.active && detail.status === 'completed' && activeBatchSoundArmedRef.current) {
        activeBatchSoundArmedRef.current = false;
        playSavedCompletionChime();
      } else if (!detail.active && detail.status === 'stopped') {
        activeBatchSoundArmedRef.current = false;
      }

      if (!detail.active && (detail.status === 'completed' || detail.status === 'stopped')) {
        if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = setTimeout(() => {
          setIsDismissed(true);
        }, 5500);
      }
    };

    window.addEventListener('bulkmail-dispatch-progress', handleProgress);
    return () => {
      window.removeEventListener('bulkmail-dispatch-progress', handleProgress);
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, []);

  const isCompleted = progress.status === 'completed';
  const isStopped = progress.status === 'stopped';
  const isCountdown = progress.status === 'countdown';

  const [clockNow, setClockNow] = useState(Date.now());
  useEffect(() => {
    if (!progress.active || isCompleted || isStopped) return;
    const timer = setInterval(() => setClockNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [progress.active, isCompleted, isStopped]);

  const cycleFinishMilestone = useMemo(() => {
    if (!progress.active || !progress.total) return null;

    const remaining = Math.max(0, progress.total - (progress.current || 0));

    let secRemaining = 0;
    if (progress.type === 'schedule') {

      const perItemSec = Math.max(2, progress.lastDelaySec || 2.5);

      secRemaining = (remaining + 1) * perItemSec;
    } else {

      const avgPacingSec = Math.max(15, progress.lastDelaySec || 25);
      secRemaining = (progress.countdownSec || 0) + (remaining + 1) * avgPacingSec;
    }

    const secCeil = Math.ceil(secRemaining);
    const compDate = new Date(clockNow + secCeil * 1000);
    const isToday = compDate.toDateString() === new Date(clockNow).toDateString();
    const dayLabel = isToday ? '' : compDate.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ';

    const timeStr = compDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true });

    const mins = Math.floor(secCeil / 60);
    const secs = secCeil % 60;
    const countdownLabel = mins > 0 ? `~${mins}m ${secs}s` : `~${secs}s`;

    return {
      timeStr: `${dayLabel}${timeStr}`,
      secRemaining: secCeil,
      countdownLabel,
    };
  }, [clockNow, progress.active, progress.total, progress.current, progress.type, progress.lastDelaySec, progress.countdownSec]);

  const [nextPipeStatus, setNextPipeStatus] = useState({ sec: 0, isDispatching: false });

  const [smoothPct, setSmoothPct] = useState(0);
  const stepStartTimeRef = useRef(Date.now());
  const prevCurrentRef = useRef(null);
  const prevTotalRef = useRef(null);

  const measuredStepMsRef = useRef(null);

  useEffect(() => {
    const newBatch =
      progress.total !== prevTotalRef.current ||
      (progress.current === 1 && prevCurrentRef.current > 1);

    if (newBatch) {

      setSmoothPct(0);
      measuredStepMsRef.current = null;
      stepStartTimeRef.current = Date.now();
      prevTotalRef.current = progress.total;
    } else if (progress.current !== prevCurrentRef.current && prevCurrentRef.current !== null) {

      const actualMs = Date.now() - stepStartTimeRef.current;
      if (actualMs > 400 && actualMs < 600000) {

        const prev = measuredStepMsRef.current;
        measuredStepMsRef.current = prev ? (prev * 0.4 + actualMs * 0.6) : actualMs;
      }
      stepStartTimeRef.current = Date.now();
    }
    prevCurrentRef.current = progress.current;
  }, [progress.current, progress.total]);

  const getStepDurationMs = () => {

    if (measuredStepMsRef.current) return measuredStepMsRef.current;
    if (progress.type === 'schedule') {
      return Math.max(2000, (progress.lastDelaySec || 3) * 1000);
    }
    return Math.max(10000, (progress.lastDelaySec || 20) * 1000);
  };

  useEffect(() => {
    if (!progress.active || isCompleted || isStopped) {
      setNextPipeStatus({ sec: 0, isDispatching: false });
      return;
    }

    const updateCountdown = () => {

      if (progress.status === 'countdown' && progress.countdownSec > 0) {
        setNextPipeStatus({ sec: progress.countdownSec, isDispatching: false });
        return;
      }

      const elapsedMs = Date.now() - stepStartTimeRef.current;
      const stepMs = getStepDurationMs();
      const remainMs = stepMs - elapsedMs;

      if (remainMs > 500) {
        setNextPipeStatus({ sec: Math.ceil(remainMs / 1000), isDispatching: false });
      } else {

        setNextPipeStatus({ sec: 0, isDispatching: true });
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 200);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [progress.active, progress.status, progress.countdownSec, progress.type, progress.lastDelaySec, progress.current, isCompleted, isStopped]);

  useEffect(() => {
    let animId;

    const tick = () => {
      setSmoothPct((prev) => {
        if (!progress.total || progress.total === 0) return 0;

        if (isCompleted) {
          if (Math.abs(100 - prev) < 0.05) return 100;
          return prev + (100 - prev) * 0.1;
        }

        if (isStopped) return prev;

        const total = Math.max(1, progress.total || 1);
        const current = Math.max(1, progress.current || 1);
        const stepSpan = 100 / total;
        const startPipePct = ((current - 1) / total) * 100;
        const targetPipePct = (current / total) * 100;

        const stepMs = measuredStepMsRef.current || (
          progress.type === 'schedule'
            ? Math.max(2000, (progress.lastDelaySec || 3) * 1000)
            : Math.max(10000, (progress.lastDelaySec || 20) * 1000)
        );

        const elapsed = Date.now() - stepStartTimeRef.current;

        const frac = elapsed / stepMs;
        const rawTarget = startPipePct + Math.min(frac, 0.998) * stepSpan;
        const target = Math.min(rawTarget, targetPipePct - 0.15);

        const diff = target - prev;
        if (diff > 0.005) {

          return prev + Math.max(0.008, diff * 0.12);
        } else if (prev < target) {

          return prev + 0.004;
        }

        return prev;
      });

      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [progress.total, progress.current, progress.type, progress.lastDelaySec, isCompleted, isStopped]);

  const isVisible =
    progress.active ||
    (progress.status === 'completed' && !isDismissed) ||
    (progress.status === 'stopped' && !isDismissed);

  if (!isVisible) return null;

  const handleStop = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bulkmail-stop-dispatch'));
    }
  };

  const meta = getDispatchMeta(progress);

  return (
    <div
      className={`w-full rounded-2xl border-2 transition-all duration-300 shadow-md overflow-hidden animate-slide-up select-none mb-2 ${
        isCompleted
          ? 'bg-gradient-to-r from-[#ECFDF5] via-[#F0FDF4] to-[#ECFDF5] border-[#10B981]/60 text-[#065F46]'
          : isStopped
          ? 'bg-gradient-to-r from-[#FEF2F2] via-[#FFFDFB] to-[#FEF2F2] border-[#FCA5A5] text-[#991B1B]'
          : `${meta.themeBg} ${meta.themeBorder}`
      }`}
      style={{
        boxShadow: isCompleted
          ? '0 4px 20px -2px rgba(16, 185, 129, 0.18)'
          : '0 4px 22px -2px rgba(45, 30, 22, 0.14)',
      }}
    >
      <div className="p-4 sm:p-5 flex flex-col gap-3.5">

        <div className="flex items-center justify-between gap-4 flex-wrap">

          <div className="flex items-center gap-3.5 min-w-[280px]">

            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-xs ${
                isCompleted
                  ? 'bg-emerald-600 text-white'
                  : isStopped
                  ? 'bg-red-600 text-white'
                  : meta.iconBg
              }`}
            >
              {isCompleted ? (
                <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
              ) : isStopped ? (
                <AlertTriangle className="w-5 h-5" />
              ) : isCountdown ? (
                <Clock className="w-5 h-5 animate-spin-slow text-white" />
              ) : (
                meta.icon
              )}
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2 flex-wrap">

                <span className={`text-[11px] font-black px-2.5 py-0.5 rounded-full border shadow-2xs ${meta.badgeClass}`}>
                  {meta.badgeLabel}
                </span>

                <span className="font-extrabold text-sm sm:text-[15px] tracking-tight text-[#2D1E16]">
                  {isCompleted
                    ? (progress.type === 'schedule'
                        ? 'All Emails Staged in Microsoft Cloud Successfully!'
                        : 'All Outreach Dispatched Successfully!')
                    : isStopped
                    ? 'Dispatch Stopped by User'
                    : isCountdown
                    ? `Pacing Delay Active (${progress.countdownSec}s pause)...`
                    : meta.headline}
                </span>

                {progress.templateTitle && (
                  <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#352115] bg-[#FFFDFB] px-2.5 py-0.5 rounded-md border border-[#E8DDD5] shadow-2xs">
                    <span className="text-[#8C7769] font-semibold">Template:</span>
                    <span>"{progress.templateTitle}"</span>
                  </span>
                )}
              </div>

              <div className="text-xs flex items-center gap-2 flex-wrap font-medium">
                {progress.currentEmail ? (
                  <>
                    <span className="text-[#8C7769]">Active target:</span>
                    <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-white border border-[#E8DDD5] text-[#BE5103] text-[11.5px] max-w-[260px] truncate shadow-2xs">
                      {progress.currentEmail}
                    </span>
                    {progress.recipientName && (
                      <span className="text-[11px] font-semibold text-[#2D1E16] bg-white/80 px-2 py-0.5 rounded-md border border-[#F0E5DC]">
                        {progress.recipientName}
                      </span>
                    )}
                    {progress.company && (
                      <span className="text-[11px] font-semibold text-[#069494] bg-[#EBF8F8] px-2 py-0.5 rounded-md border border-[#ACE3E3]">
                        {progress.company}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-[#8C7769]">
                    {isCompleted
                      ? 'All target inboxes contacted with customized sender headers.'
                      : meta.subtitlePrefix}
                  </span>
                )}

                {isCountdown && progress.countdownSec > 0 && (
                  <span className="text-[11.5px] font-bold text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200 flex items-center gap-1.5 animate-pulse">
                    <Clock className="w-3 h-3 text-amber-600" />
                    <span>Next email in {progress.countdownSec}s (preventing Microsoft rate-limiting)</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 ml-auto flex-shrink-0 flex-wrap">

            {progress.type === 'schedule' && progress.scheduledTargetFull && progress.active && !isCompleted && !isStopped && (
              <div
                className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#069494] bg-[#EBF8F8] px-3 py-1.5 rounded-xl border border-[#ACE3E3] shadow-xs"
                title="Scheduled delivery time for current email"
              >
                <Calendar className="w-3.5 h-3.5 text-[#069494]" />
                <span>Scheduled: <strong className="text-[#047A7A]">{progress.scheduledTargetFull}</strong></span>
              </div>
            )}

            {cycleFinishMilestone && !isCompleted && !isStopped && (
              <div
                className="flex items-center gap-1.5 font-mono text-xs font-bold text-[#BE5103] bg-white px-3 py-1.5 rounded-xl border border-[#E8DDD5] shadow-xs"
                title={`All ${progress.total} emails will finish at ${cycleFinishMilestone.timeStr}`}
              >
                <Clock className="w-3.5 h-3.5 text-[#BE5103]" />
                <span>
                  All {progress.total} emails in{' '}
                  <strong className="text-[#8C3602] font-extrabold">{cycleFinishMilestone.countdownLabel}</strong>
                  <span className="text-[#9A7A6A] font-normal ml-1">(by {cycleFinishMilestone.timeStr})</span>
                </span>
              </div>
            )}

            <div className="flex items-center gap-2 font-mono text-xs font-black bg-white px-3.5 py-1.5 rounded-xl border border-[#E8DDD5] shadow-xs">
              <span className="text-[#BE5103]">{progress.current}</span>
              <span className="text-[#8C7769]">/</span>
              <span className="text-[#2D1E16]">{progress.total} Emails</span>
            </div>

            {progress.active && (
              <button
                type="button"
                onClick={handleStop}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-red-50 text-red-700 border border-red-200 hover:border-red-400 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-xs active:scale-95"
                title="Abandon current process and stop remaining emails"
              >
                <StopCircle className="w-3.5 h-3.5 text-red-600" />
                <span>Abandon</span>
              </button>
            )}

            {(isCompleted || isStopped) && (
              <button
                type="button"
                onClick={() => setIsDismissed(true)}
                className="w-8 h-8 rounded-xl bg-white hover:bg-[#FAF4EE] text-[#8C7769] hover:text-[#2D1E16] border border-[#E8DDD5] flex items-center justify-center cursor-pointer transition-all shadow-xs"
                title="Dismiss progress header"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <KoiFishLoadingBar
          smoothPct={smoothPct}
          total={progress.total}
          current={progress.current}
          active={progress.active}
          isCompleted={isCompleted}
          isStopped={isStopped}
          isSchedule={progress.type === 'schedule'}
          mode={progress.mode}
          nextPipeStatus={nextPipeStatus}
        />
      </div>
    </div>
  );
}
