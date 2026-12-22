const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

// Mirror of the API's working-day counter (Mon-Fri inclusive). The server is authoritative;
// this is only for the live hint in the request form.
export function countWorkingDays(startStr, endStr) {
  if (!isValidDate(startStr) || !isValidDate(endStr)) return -1;
  const start = new Date(`${startStr}T00:00:00Z`);
  const end = new Date(`${endStr}T00:00:00Z`);
  if (end < start) return -1;
  let days = 0;
  for (const cursor = new Date(start); cursor <= end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
    const weekday = cursor.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days += 1;
  }
  return days;
}

export function todayLocalIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function dateParts(value) {
  const d = new Date(`${value}T00:00:00Z`);
  return {
    day: d.getUTCDate(),
    month: d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }),
    year: d.getUTCFullYear(),
  };
}

export function formatDateRange(startDate, endDate) {
  const a = dateParts(startDate);
  const b = dateParts(endDate);
  if (startDate === endDate) return `${a.day} ${a.month} ${a.year}`;
  if (a.year === b.year) return `${a.day} ${a.month} – ${b.day} ${b.month} ${a.year}`;
  return `${a.day} ${a.month} ${a.year} – ${b.day} ${b.month} ${b.year}`;
}

export function formatDateTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const LEAVE_TYPE_LABELS = {
  annual: 'Annual leave',
  sick: 'Sick leave',
  unpaid: 'Unpaid leave',
};

export function leaveTypeLabel(type) {
  return LEAVE_TYPE_LABELS[type] ?? type;
}

export function initials(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}
