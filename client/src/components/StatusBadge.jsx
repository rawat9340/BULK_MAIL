import { CheckCircle2, Clock, Hourglass, AlertCircle, Loader2, Calendar } from 'lucide-react';

const STATUS_MAP = {
  pending:    { label: 'Pending',     cls: 'badge-pending',   Icon: Clock },
  delayed:    { label: 'Queued',      cls: 'badge-queued',    Icon: Hourglass },
  waiting:    { label: 'Waiting',     cls: 'badge-queued',    Icon: Hourglass },
  scheduling: { label: 'Scheduling…', cls: 'badge-active',    Icon: Loader2 },
  scheduled:  { label: 'Scheduled',   cls: 'badge-scheduled', Icon: Calendar },
  active:     { label: 'Sending…',    cls: 'badge-active',    Icon: Loader2 },
  completed:  { label: 'Sent',        cls: 'badge-sent',      Icon: CheckCircle2 },
  failed:     { label: 'Failed',      cls: 'badge-failed',    Icon: AlertCircle },
  unknown:    { label: 'Unknown',     cls: 'badge-pending',   Icon: Clock },
};

export default function StatusBadge({ status }) {

  const info = typeof status === 'object' && status !== null
    ? status
    : { state: status || 'pending' };

  const stateKey = info.state || 'pending';
  const config = STATUS_MAP[stateKey] ?? STATUS_MAP.pending;
  let BadgeIcon = config.Icon;
  let badgeCls = config.cls;
  let shouldSpin = stateKey === 'active';

  const tmplNote = info.templateTitle ? ` • Template: "${info.templateTitle}"` : '';
  let labelText = config.label;
  let titleText = `${config.label}${tmplNote}`;

  if (stateKey === 'completed') {
    if (info.delaySec !== undefined && info.delaySec !== null) {
      labelText = `Sent (+${info.delaySec}s)`;
      titleText = `Sent ${info.sentAt ? `at ${info.sentAt} ` : ''}(${info.delaySec}s ${info.isFirst ? 'initial delay' : 'after previous email'})${tmplNote}`;
    } else {
      labelText = 'Sent ✅';
      titleText = `Sent successfully${tmplNote}`;
    }
  } else if (stateKey === 'delayed' || stateKey === 'waiting') {
    if (info.countdownSec !== undefined && info.countdownSec !== null && info.countdownSec > 0) {
      labelText = `In ${info.countdownSec}s…`;
      titleText = `Waiting ${info.countdownSec}s before sending (${info.isFirst ? 'initial delay' : 'delay after previous email'})${tmplNote}`;
    } else if (info.delaySec !== undefined && info.delaySec !== null) {
      labelText = `Queued (${info.delaySec}s)`;
      titleText = `Scheduled with ${info.delaySec}s delay${tmplNote}`;
    } else {
      labelText = 'Queued';
      titleText = `Queued in line${tmplNote}`;
    }
  } else if (stateKey === 'scheduling') {
    if (info.countdownSec !== undefined && info.countdownSec !== null && info.countdownSec > 0) {
      BadgeIcon = Hourglass;
      badgeCls = 'badge-queued';
      shouldSpin = false;
      labelText = `Sched in ${info.countdownSec}s…`;
      titleText = `Waiting ${info.countdownSec}s before staging${info.scheduledFull ? ` for ${info.scheduledFull}` : ''}${tmplNote}`;
    } else if (info.isActiveStaging) {
      BadgeIcon = Loader2;
      badgeCls = 'badge-active';
      shouldSpin = true;
      labelText = 'Scheduling…';
      titleText = `Staging to Exchange${info.scheduledFull ? ` for ${info.scheduledFull}` : ''}${tmplNote}`;
    } else {
      BadgeIcon = Clock;
      badgeCls = 'badge-queued';
      shouldSpin = false;
      labelText = 'Scheduling';
      titleText = info.scheduledFull
        ? `Queued in schedule batch for ${info.scheduledFull}${tmplNote}`
        : `Queued in schedule batch — awaiting staging${tmplNote}`;
    }
  } else if (stateKey === 'scheduled') {
    labelText = info.scheduledFormatted || 'Scheduled';
    titleText = `Scheduled for delivery: ${info.scheduledFull || info.scheduledFormatted || 'at target window'}${tmplNote}`;
  } else if (stateKey === 'failed') {
    if (info.delaySec !== undefined && info.delaySec !== null) {
      labelText = `Failed (+${info.delaySec}s)`;
    }
    titleText = `Failed${tmplNote}${info.error ? ` — Error: ${info.error}` : ''}`;
  }

  return (
    <span
      className={`${badgeCls} transition-all duration-200 select-none font-medium whitespace-nowrap`}
      style={{ fontFeatureSettings: '"tnum"' }}
      title={titleText}
    >
      <BadgeIcon className={`w-3.5 h-3.5 flex-shrink-0 ${shouldSpin ? 'animate-spin' : ''}`} />
      <span>{labelText}</span>
    </span>
  );
}
