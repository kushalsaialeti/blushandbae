/**
 * Display helpers. Headlines are lowercase Jost with exactly one Pinyon Script phrase
 * (section 4.2): for product names the part after a comma, otherwise the last word.
 */
export function splitScript(text: string): { plain: string; script: string } {
  const t = text.trim().toLowerCase();
  const comma = t.lastIndexOf(', ');
  if (comma > 0) return { plain: t.slice(0, comma + 2), script: t.slice(comma + 2) };
  const space = t.lastIndexOf(' ');
  if (space > 0) return { plain: t.slice(0, space + 1), script: t.slice(space + 1) };
  return { plain: '', script: t };
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
] as const;

/** "2026-11-24" → "mon, 24 nov" (the canvas style). */
export function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${DAYS[d.getUTCDay()] ?? ''}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()] ?? ''}`;
}

/** "3 pieces" / "1 piece". */
export function pieces(n: number): string {
  return `${n} ${n === 1 ? 'piece' : 'pieces'}`;
}
