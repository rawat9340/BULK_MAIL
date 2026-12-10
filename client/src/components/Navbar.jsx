import { useState, useEffect, useRef } from 'react';
import { useMsal } from '@azure/msal-react';
import { Mail, LogOut, User, Clock, AlertTriangle, Activity, Sparkles, Check, RefreshCw, Bell, Volume2, VolumeX, Play, Calendar } from 'lucide-react';
import { getRollingSentCount, getVaultRecords, getSettings, saveSettings } from '../api';
import {
  COMPLETION_SOUNDS,
  getSavedSoundPrefs,
  saveSoundPrefsLocally,
  playChimeById,
} from '../utils/soundEngine';

export default function Navbar({ activeTemplateTitle = 'Default', onOpenFollowUp }) {
  const { instance, accounts } = useMsal();
  const account = accounts[0];

  const [sentCount, setSentCount] = useState(0);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [nextDeliveryMs, setNextDeliveryMs] = useState(null);
  const [lastSentTime, setLastSentTime] = useState(null);
  const [secondsAgo, setSecondsAgo] = useState(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [dueFollowUps, setDueFollowUps] = useState(0);

  const initialSoundPrefs = getSavedSoundPrefs();
  const [soundId, setSoundId] = useState(initialSoundPrefs.id);
  const [soundVol, setSoundVol] = useState(initialSoundPrefs.volume);
  const [isSoundMenuOpen, setIsSoundMenuOpen] = useState(false);
  const [playingPreviewId, setPlayingPreviewId] = useState(null);
  const soundMenuRef = useRef(null);
  const saveVolTimerRef = useRef(null);
  const previewTimerRef = useRef(null);

  useEffect(() => {
    let active = true;
    getSettings().then((settings) => {
      if (!active || !settings) return;
      const nextId = settings.completionSound || initialSoundPrefs.id;
      const nextVol =
        typeof settings.completionSoundVolume === 'number'
          ? Math.max(0, Math.min(100, settings.completionSoundVolume))
          : initialSoundPrefs.volume;
      setSoundId(nextId);
      setSoundVol(nextVol);
      saveSoundPrefsLocally(nextId, nextVol);
    });
    return () => {
      active = false;
      if (saveVolTimerRef.current) clearTimeout(saveVolTimerRef.current);
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isSoundMenuOpen) return undefined;
    const handlePointerDown = (e) => {
      if (soundMenuRef.current && !soundMenuRef.current.contains(e.target)) {
        setIsSoundMenuOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsSoundMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSoundMenuOpen]);

  const triggerPreview = (id, vol = soundVol) => {
    if (!id || id === 'off') return;
    playChimeById(id, vol);
    setPlayingPreviewId(id);
    if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
    previewTimerRef.current = setTimeout(() => {
      setPlayingPreviewId((prev) => (prev === id ? null : prev));
    }, 750);
  };

  const handleSelectSound = (nextId) => {
    setSoundId(nextId);
    saveSoundPrefsLocally(nextId, soundVol);
    saveSettings({ completionSound: nextId });
    if (nextId !== 'off') {
      triggerPreview(nextId, soundVol);
    }
  };

  const handleVolumeChange = (e) => {
    const nextVol = Math.max(0, Math.min(100, Number(e.target.value)));
    setSoundVol(nextVol);
    saveSoundPrefsLocally(soundId, nextVol);
    if (saveVolTimerRef.current) clearTimeout(saveVolTimerRef.current);
    saveVolTimerRef.current = setTimeout(() => {
      saveSettings({ completionSoundVolume: nextVol });
    }, 300);
  };

  useEffect(() => {
    let active = true;
    const updateDue = () => {
      let savedDays = undefined;
      try {
        const stored = localStorage.getItem('bulkmail_followup_trigger_days');
        if (stored) savedDays = Math.max(1, parseInt(stored, 10)) || undefined;
      } catch {}

      getVaultRecords(account?.username, savedDays)
        .then(data => {
          if (active && data?.stats?.dueCount !== undefined) {
            setDueFollowUps(data.stats.dueCount);
            if (data.triggerDays) {
              try {
                localStorage.setItem('bulkmail_followup_trigger_days', String(data.triggerDays));
              } catch {}
            }
          }
        })
        .catch(() => {});
    };
    updateDue();
    window.addEventListener('vault-updated', updateDue);
    return () => {
      active = false;
      window.removeEventListener('vault-updated', updateDue);
    };
  }, [account?.username]);

  useEffect(() => {
    const handleSavingState = (e) => {
      if (typeof e.detail?.saving === 'boolean') {
        setIsSaving(e.detail.saving);
      }
    };
    window.addEventListener('local-saving-state', handleSavingState);
    return () => window.removeEventListener('local-saving-state', handleSavingState);
  }, []);

  const handleLogout = () => instance.logoutRedirect({ postLogoutRedirectUri: '/' });

  const searchParams = new URLSearchParams(window.location.search);
  const isDemo = searchParams.get('demo') === 'true' || searchParams.get('preview') === 'true';

  useEffect(() => {
    const handleScroll = () => {
      const scrolled = window.scrollY > 6;
      setIsScrolled(prev => (prev !== scrolled ? scrolled : prev));
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    let active = true;

    const fetchCount = () => {
      getRollingSentCount()
        .then((data) => {
          if (!active || !data) return;
          if (typeof data.count === 'number') {
            setSentCount(data.count);
          }
          if (typeof data.scheduledUpcoming === 'number') {
            setScheduledCount(data.scheduledUpcoming);
          }
          setNextDeliveryMs(typeof data.nextDeliveryMs === 'number' ? data.nextDeliveryMs : null);
        })
        .catch(() => {});
    };

    fetchCount();
    const refreshInterval = setInterval(fetchCount, 60 * 1000);

    const handleSentSuccess = () => {
      setSentCount((prev) => prev + 1);
      setLastSentTime(Date.now());
      setSecondsAgo(0);
    };

    const handleScheduledSuccess = (e) => {
      const rawIso = e?.detail?.deliveryIso;
      const deliveryTs = rawIso ? new Date(rawIso).getTime() : NaN;
      if (Number.isFinite(deliveryTs) && deliveryTs <= Date.now()) {
        setSentCount((prev) => prev + 1);
      } else {
        setScheduledCount((prev) => prev + 1);
        if (Number.isFinite(deliveryTs)) {
          setNextDeliveryMs((prev) => (prev === null || deliveryTs < prev ? deliveryTs : prev));
        }
      }
    };

    window.addEventListener('email-sent-success', handleSentSuccess);
    window.addEventListener('email-scheduled-success', handleScheduledSuccess);
    return () => {
      active = false;
      clearInterval(refreshInterval);
      window.removeEventListener('email-sent-success', handleSentSuccess);
      window.removeEventListener('email-scheduled-success', handleScheduledSuccess);
    };
  }, []);

  useEffect(() => {
    if (!nextDeliveryMs) return undefined;
    const msUntil = nextDeliveryMs - Date.now();
    if (msUntil <= 0 || msUntil > 24 * 60 * 60 * 1000) return undefined;
    const timer = setTimeout(() => {
      getRollingSentCount()
        .then((data) => {
          if (!data) return;
          if (typeof data.count === 'number') setSentCount(data.count);
          if (typeof data.scheduledUpcoming === 'number') setScheduledCount(data.scheduledUpcoming);
          setNextDeliveryMs(typeof data.nextDeliveryMs === 'number' ? data.nextDeliveryMs : null);
        })
        .catch(() => {});
    }, msUntil + 1500);
    return () => clearTimeout(timer);
  }, [nextDeliveryMs]);

  useEffect(() => {
    if (!lastSentTime) return;
    const interval = setInterval(() => {
      const diff = Math.floor((Date.now() - lastSentTime) / 1000);
      setSecondsAgo(diff);
    }, 1000);
    return () => clearInterval(interval);
  }, [lastSentTime]);

  const formatElapsed = (sec) => {
    if (sec === null || sec === undefined) return 'Ready';
    if (sec < 60) return `${sec}s ago`;
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    return `${mins}m ${remSec}s ago`;
  };

  const combinedTotal = sentCount + scheduledCount;
  const riskCount = Math.max(sentCount, combinedTotal);

  let badgeStyles = {
    container: 'bg-[#FFF9F6] border-[#F3D7C8] text-[#3D281C] hover:border-[#E8B69E] shadow-xs',
    pulse: 'bg-[#E11D48]',
    dot: 'bg-[#E11D48]',
    number: 'bg-white text-[#DC2626] border-[#FCA5A5] shadow-xs',
    timerText: 'text-[#7D5B49]',
    icon: <Activity className="w-3.5 h-3.5 text-[#E11D48]" />,
  };

  if (riskCount > 300 || sentCount > 400) {
    badgeStyles = {
      container: `bg-[#FEF2F2] border-[#FECACA] text-[#991B1B] hover:border-[#F87171] shadow-xs ${sentCount > 400 ? 'animate-pulse' : ''}`,
      pulse: 'bg-[#DC2626]',
      dot: 'bg-[#B91C1C]',
      number: 'bg-white text-[#B91C1C] border-[#F87171] shadow-xs',
      timerText: 'text-[#991B1B]',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />,
    };
  } else if (riskCount > 250) {
    badgeStyles = {
      container: 'bg-[#FFFDF5] border-[#FDE68A] text-[#92400E] hover:border-[#FCD34D] shadow-xs',
      pulse: 'bg-amber-500',
      dot: 'bg-amber-600',
      number: 'bg-white text-[#D97706] border-[#FCD34D] shadow-xs',
      timerText: 'text-[#A16207]',
      icon: <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />,
    };
  }

  return (
    <header
      className={`sticky top-0 z-20 transition-all duration-300 ease-in-out border-b ${
        isScrolled
          ? 'border-[#D5C0B0] shadow-[0_10px_28px_-4px_rgba(0,0,0,0.16),0_4px_8px_-2px_rgba(0,0,0,0.08)]'
          : 'border-[#F0E5DC] shadow-none'
      }`}
      style={{
        background: isScrolled ? 'rgba(255, 253, 249, 0.98)' : 'rgba(255, 253, 249, 0.92)',
        backdropFilter: 'blur(16px)',
      }}
    >
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">

        <div className="flex items-center gap-2.5 flex-shrink-0">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shadow-sm"
            style={{ background: 'linear-gradient(135deg, #BE5103 0%, #B7410E 60%, #FFCE1B 100%)' }}
          >
            <Mail className="w-4 h-4 text-white" />
          </div>
          <span className="font-extrabold tracking-tight text-xl text-[#2D1E16]">
            Bulk<span className="gradient-sunset">Mail</span>
          </span>
          <span className="hidden sm:inline-block text-[10px] uppercase font-bold tracking-widest px-2 py-0.5 rounded-full bg-[#FDF6F0] text-[#BE5103] border border-[#F7D0BA]">
            Studio
          </span>
        </div>

        <div
          className="hidden md:inline-flex items-center gap-3 pl-[10px] pr-[16px] py-[6px] rounded-full border border-[#523220] bg-[#2D1B10] shadow-md backdrop-blur-md select-none transition-all duration-300 hover:border-[#6B422B] cursor-default"
          title={`Active Template: "${activeTemplateTitle}". ${isSaving ? 'Writing changes to local disk...' : 'Saved to local disk.'}`}
        >

          <div className="w-7 h-7 rounded-full flex items-center justify-center bg-[#422617] border border-[#663A23] flex-shrink-0 shadow-xs">
            <Sparkles className="w-3.5 h-3.5 fill-[#FFCE1B] text-[#FFCE1B]" />
          </div>

          <span
            className="font-black text-[17.5px] tracking-tight max-w-[320px] truncate leading-normal text-[#FF4D4D]"
            style={{ color: '#FF4D4D' }}
          >
            {activeTemplateTitle || 'Default'}
          </span>

          <div className="flex items-center justify-center ml-0.5 flex-shrink-0">
            {isSaving ? (
              <div
                className="w-5 h-5 rounded-full bg-[#451A03] border border-[#78350F] flex items-center justify-center text-amber-300 shadow-xs"
                title="Auto-saving changes directly to local disk..."
              >
                <RefreshCw className="w-3 h-3 text-[#FFCE1B] animate-spin" />
              </div>
            ) : (
              <div
                className="w-5 h-5 rounded-full bg-[#065F46] border border-[#022C22] flex items-center justify-center text-emerald-200 shadow-xs"
                title="Saved to local disk"
              >
                <Check className="w-3 h-3 text-emerald-200 stroke-[3]" />
              </div>
            )}
          </div>
        </div>

        {(account || isDemo) && (
          <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0">

            <div ref={soundMenuRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setIsSoundMenuOpen((open) => !open)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all duration-200 select-none cursor-pointer backdrop-blur-md ${
                  isSoundMenuOpen
                    ? 'bg-[#FFF4ED] border-[#BE5103] text-[#9A3412] shadow-xs'
                    : soundId === 'off' || soundVol === 0
                    ? 'bg-[#FFFDFB] border-[#EBDCD0] text-[#8C7769] hover:border-[#BE5103] hover:text-[#352115]'
                    : 'bg-[#FFFDFB] border-[#EBDCD0] text-[#6E594D] hover:border-[#BE5103] hover:text-[#352115]'
                }`}
                title="Batch Completion Chime: Choose and preview the sound played when Send Now or Schedule completes."
              >
                {soundId === 'off' || soundVol === 0 ? (
                  <VolumeX className="w-3.5 h-3.5 text-[#A08A7C]" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-[#BE5103]" />
                )}
                <span className="font-bold text-[11.5px] text-[#352115]">
                  {soundId === 'off' || soundVol === 0 ? 'Muted' : 'Chime'}
                </span>
              </button>

              {isSoundMenuOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-[#FFFDFB] border border-[#EBDCD0] shadow-xl p-3.5 z-50 text-left">
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#F2E7DF]">
                    <div>
                      <p className="text-xs font-bold text-[#352115]">Completion Chime</p>
                      <p className="text-[11px] text-[#7A6355] mt-0.5">
                        Plays when Send Now or Schedule finishes
                      </p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF4ED] text-[#9A3412] border border-[#F7C4B2] shrink-0">
                      {COMPLETION_SOUNDS.find((s) => s.id === soundId)?.name.split(' ')[0] || 'Zen'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 py-2.5 border-b border-[#F2E7DF]">
                    {soundVol === 0 || soundId === 'off' ? (
                      <VolumeX className="w-3.5 h-3.5 text-[#8C7769] shrink-0" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[#BE5103] shrink-0" />
                    )}
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={soundVol}
                      onChange={handleVolumeChange}
                      aria-label="Completion chime volume"
                      className="flex-1 accent-[#BE5103] cursor-pointer h-1.5"
                    />
                    <span
                      className="text-[11px] font-mono font-semibold text-[#5C4638] w-8 text-right"
                      style={{ fontFeatureSettings: '"tnum"' }}
                    >
                      {soundVol}%
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 max-h-64 overflow-y-auto pr-0.5">
                    {COMPLETION_SOUNDS.map((opt) => {
                      const isSelected = soundId === opt.id;
                      const isPlaying = playingPreviewId === opt.id;
                      return (
                        <div
                          key={opt.id}
                          onClick={() => handleSelectSound(opt.id)}
                          className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#FFF4ED] border-[#BE5103]/60 shadow-2xs'
                              : 'bg-white border-transparent hover:bg-[#FAF5F0] hover:border-[#EBDCD0]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full flex items-center justify-center border shrink-0 ${
                                isSelected
                                  ? 'bg-[#BE5103] border-[#BE5103] text-white'
                                  : 'bg-white border-[#D6C2B4]'
                              }`}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11.5px] font-bold text-[#352115] truncate">
                                {opt.name}
                              </p>
                              <p className="text-[10px] text-[#8C7769] truncate">{opt.desc}</p>
                            </div>
                          </div>

                          {opt.id !== 'off' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerPreview(opt.id, soundVol);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold transition-all shrink-0 cursor-pointer ${
                                isPlaying
                                  ? 'bg-[#BE5103] border-[#BE5103] text-white scale-95'
                                  : 'bg-[#FFFDFB] border-[#EBDCD0] text-[#5C4638] hover:border-[#BE5103] hover:text-[#BE5103]'
                              }`}
                              title={`Play ${opt.name}`}
                            >
                              <Play className="w-2.5 h-2.5 fill-current" />
                              <span>{isPlaying ? 'Playing' : 'Play'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={onOpenFollowUp}
              className={`hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all duration-300 select-none cursor-pointer backdrop-blur-md ${
                dueFollowUps > 0
                  ? 'bg-[#FFF9F6] border-[#F7C4B2] text-[#9A3412] hover:border-[#BE5103] shadow-xs'
                  : 'bg-[#FFFDFB] border-[#EBDCD0] text-[#6E594D] hover:border-[#BE5103] hover:text-[#352115]'
              }`}
              title={`Outreach Vault: ${dueFollowUps} recruiter${dueFollowUps === 1 ? '' : 's'} reached 5+ days ago ready for follow-up.`}
            >
              <Bell className={`w-3.5 h-3.5 ${dueFollowUps > 0 ? 'text-[#BE5103]' : 'text-[#8C7769]'}`} />
              <span className="font-bold text-[11.5px] text-[#352115]">Follow-ups:</span>
              <span
                className={`font-mono font-black text-[12.5px] px-2 py-0.5 rounded-md border leading-none ${
                  dueFollowUps > 0
                    ? 'bg-[#FEF3C7] text-[#92400E] border-[#FCD34D] animate-pulse'
                    : 'bg-white text-[#7A6355] border-[#EBDCD0]'
                }`}
                style={{ fontFeatureSettings: '"tnum"' }}
              >
                {dueFollowUps}
              </span>
            </button>

            <div
              className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all duration-300 select-none cursor-default backdrop-blur-md ${badgeStyles.container}`}
              title={`24-Hour Delivered: ${sentCount} email${sentCount === 1 ? '' : 's'} sent/delivered in the last 24 hours.\nQueued on Exchange (Scheduled): +${scheduledCount}\nCombined Total: ${sentCount} + ${scheduledCount} = ${combinedTotal} (Safe 24h target: <300).\n${lastSentTime ? `Last live send: ${formatElapsed(secondsAgo)}.` : 'Standing by — ready to dispatch.'}`}
            >

              <span className="relative flex h-2 w-2 flex-shrink-0">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${badgeStyles.pulse}`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${badgeStyles.dot}`}></span>
              </span>

              {badgeStyles.icon}

              {scheduledCount === 0 && (
                <span className="font-bold text-[#352115] tracking-tight text-[11.5px]">24h Sent:</span>
              )}

              <span
                className={`font-mono font-black min-w-[28px] text-center px-2 py-0.5 rounded-md border leading-none tracking-normal ${
                  scheduledCount > 0
                    ? 'text-[15px] bg-white text-[#18181B] border-[#DFCFC2] shadow-xs'
                    : `text-[14px] ${badgeStyles.number}`
                }`}
                style={{ fontFeatureSettings: '"tnum"' }}
              >
                {sentCount}
              </span>

              {scheduledCount > 0 ? (
                <>
                  <span className="text-xs font-extrabold text-[#6E594D]">+</span>
                  <span
                    className="inline-flex items-center justify-center gap-1.5 font-mono font-black text-[15px] min-w-[30px] px-2 py-0.5 rounded-md border bg-white text-[#18181B] border-[#DFCFC2] shadow-xs leading-none tracking-normal"
                    style={{ fontFeatureSettings: '"tnum"' }}
                    title={`Scheduled in Exchange queue: ${scheduledCount}`}
                  >
                    <Calendar className="w-3.5 h-3.5 text-[#18181B] flex-shrink-0" />
                    <span>{scheduledCount}</span>
                  </span>
                  <span className="text-xs font-extrabold text-[#6E594D]">=</span>
                  <span
                    className={`font-mono font-black text-[15px] min-w-[32px] text-center px-2.5 py-0.5 rounded-md border leading-none shadow-xs ${
                      combinedTotal > 300
                        ? 'bg-[#FEE2E2] text-[#B91C1C] border-[#F87171]'
                        : 'bg-white text-[#DC2626] border-[#FCA5A5]'
                    }`}
                    style={{ fontFeatureSettings: '"tnum"' }}
                  >
                    {combinedTotal}
                  </span>
                </>
              ) : (
                <>
                  <span className="opacity-30 font-light mx-0.5">·</span>
                  <div className={`flex items-center gap-1 font-mono text-[11px] font-normal ${badgeStyles.timerText}`}>
                    <Clock className="w-3 h-3 opacity-60" />
                    <span>{formatElapsed(secondsAgo)}</span>
                  </div>
                </>
              )}
            </div>

            <div className="hidden sm:block h-4 w-px bg-[#EAD9CF]"></div>

            <div className="flex items-center gap-2 text-xs font-medium text-[#6E594D]">
              <div
                className="w-6 h-6 rounded-full flex items-center justify-center text-white flex-shrink-0 shadow-xs"
                style={{ background: 'linear-gradient(135deg, #069494, #047A7A)' }}
              >
                <User className="w-3.5 h-3.5" />
              </div>
              <span className="max-w-[210px] truncate text-[#3C2415] font-semibold tracking-tight">
                {account ? account.username : '23u02133@iiitbhopal.ac.in'}
              </span>
            </div>

            {account && (
              <button
                onClick={handleLogout}
                className="btn-ghost text-xs text-[#8C7769] hover:text-[#B7410E] hover:bg-[#FDF4F0] py-1.5 px-2.5 rounded-lg border border-transparent hover:border-[#F7C4B2] transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
