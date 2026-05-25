const TZ = 'America/Los_Angeles';

function normalizeIso(dt: string): string {
  return dt.includes('Z') || dt.includes('+') ? dt : dt.replace(' ', 'T') + 'Z';
}

/** "Jun 15, 2024" */
export function formatDateShort(dt: string): string {
  return new Date(normalizeIso(dt)).toLocaleDateString('en-US', {
    timeZone: TZ,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** "06/15/2024 14:30" */
export function formatDateTime(dt: string | null): string | null {
  if (!dt) return null;
  const d = new Date(normalizeIso(dt));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const p: Record<string, string> = {};
  parts.forEach(({ type, value }) => { p[type] = value; });
  return `${p.month}/${p.day}/${p.year} ${p.hour}:${p.minute}`;
}
