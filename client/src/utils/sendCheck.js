import { findLogicBlocks, resolveField } from './templateEngine';

// Sign-off text from the sample templates that the user has to replace with their own name.
const UNEDITED_NAME = /\[Your full name\]|\bYour Name\b/;

// Text outside [[ ... ]] logic blocks. Those blocks may test for empty fields on purpose.
function textOutsideLogic(template = '') {
  let out = '';
  let cursor = 0;
  for (const block of findLogicBlocks(template)) {
    out += template.slice(cursor, block.start);
    cursor = block.unclosed ? template.length : block.end;
  }
  return out + template.slice(cursor);
}

function missingFields(text, recipient) {
  const names = [...textOutsideLogic(text).matchAll(/\{([A-Za-z_]\w*)\}/g)].map(m => m[1]);
  return [...new Set(names)].filter(name => resolveField(name, recipient) === '');
}

/**
 * Checks emails before they are sent. Each item is { subject, body, recipient }.
 * Returns an error message, or null when everything is filled in.
 */
export function findSendProblem(items = [], maxListed = 3) {
  if (items.some(({ subject, body }) => UNEDITED_NAME.test(`${subject || ''} ${body || ''}`))) {
    return 'Replace the sample sign-off ("[Your full name]" or "Your Name") with your own name before sending.';
  }

  const incomplete = items
    .map(({ subject, body, recipient }) => ({
      email: recipient?.email || 'a row',
      missing: missingFields(`${subject || ''} ${body || ''}`, recipient),
    }))
    .filter(row => row.missing.length > 0);
  if (incomplete.length === 0) return null;

  const listed = incomplete
    .slice(0, maxListed)
    .map(row => `${row.email} is missing ${row.missing.join(', ')}`)
    .join('; ');
  const extra = incomplete.length - maxListed;
  return `Fill these before sending: ${listed}${extra > 0 ? `; and ${extra} more` : ''}`;
}

/** Same check for sheet rows. Replies in a thread reuse the original subject, so only their body counts. */
export function findSheetProblem(subject, body, rows = []) {
  return findSendProblem(rows.map(recipient => ({
    subject: recipient.isFollowUp && recipient.threadMode !== 'new_email' ? '' : subject,
    body,
    recipient,
  })));
}
