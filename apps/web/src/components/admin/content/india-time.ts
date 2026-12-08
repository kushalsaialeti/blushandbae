/**
 * Scheduled publishes are picked and shown in India time (Asia/Kolkata, UTC+05:30, no daylight
 * saving), whatever the admin's own computer is set to. Stored as UTC instants.
 */
const IST_OFFSET = '+05:30';
const IST_MS = (5 * 60 + 30) * 60_000;

/** "2026-12-24T18:30" for a `datetime-local` input, as the time in India. */
export function toIndiaInput(date: Date): string {
  return new Date(date.getTime() + IST_MS).toISOString().slice(0, 16);
}

/** The input's value read as India time, as an ISO instant with offset; null when incomplete. */
export function fromIndiaInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const iso = `${value}:00${IST_OFFSET}`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

/** "24 Dec 2026, 6:30 pm IST". */
export function indiaTime(iso: string): string {
  return `${new Date(iso).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  })} IST`;
}
