/** "2", "8시간", "1시간30분", "1.5" → 숫자. 0.5 단위가 아니거나 못 읽으면 null. */
export function parseHours(text: string): number | null {
  const t = text.replace(/\s+/g, '');
  let value: number | null = null;
  let m = t.match(/^(\d+(?:\.\d+)?)시간(?:(\d+)분)?$/);
  if (m) value = Number(m[1]) + (m[2] ? Number(m[2]) / 60 : 0);
  else if ((m = t.match(/^(\d+(?:\.\d+)?)$/))) value = Number(m[1]);
  if (value === null || !Number.isFinite(value) || value <= 0 || value > 24) return null;
  return Number.isInteger(value * 2) ? value : null;
}
