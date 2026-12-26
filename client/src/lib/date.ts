const WEEKDAY_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

function parseIsoDate(iso: string): { y: number; mo: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return null
  return { y: Number(m[1]), mo: Number(m[2]), d: Number(m[3]) }
}

/** True for a real YYYY-MM-DD calendar date (e.g. rejects 2026-02-30). */
export function isValidIsoDate(iso: string): boolean {
  const p = parseIsoDate(iso)
  if (!p) return false
  const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d))
  return (
    dt.getUTCFullYear() === p.y &&
    dt.getUTCMonth() === p.mo - 1 &&
    dt.getUTCDate() === p.d
  )
}

/** Add calendar days to a YYYY-MM-DD string; returns '' for invalid input. */
export function addDays(iso: string, delta: number): string {
  const p = parseIsoDate(iso)
  if (!p) return ''
  const dt = new Date(Date.UTC(p.y, p.mo - 1, p.d + delta))
  if (Number.isNaN(dt.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

/** Format YYYY-MM-DD as M/D. Returns raw string on parse failure. */
export function shortDate(iso: string): string {
  const p = parseIsoDate(iso)
  if (!p) return iso
  return `${p.mo}/${p.d}`
}

/** Format YYYY-MM-DD as "M/D 周X". Returns raw string on parse failure. */
export function formatDayLabel(iso: string): string {
  const p = parseIsoDate(iso)
  if (!p) return iso
  const dt = new Date(p.y, p.mo - 1, p.d)
  if (Number.isNaN(dt.getTime())) return iso
  return `${p.mo}/${p.d} ${WEEKDAY_CN[dt.getDay()]}`
}
