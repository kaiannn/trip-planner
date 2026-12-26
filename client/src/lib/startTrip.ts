/** Input payload for the start page → store `startTrip` action. */

import { addDays, isValidIsoDate } from './date'

export interface StartTripCityInput {
  /** Existing City.id when editing; undefined for brand-new rows. */
  id?: string
  name: string
  lat?: number
  lng?: number
}

export interface StartTripInput {
  /** Ordered destinations; at least one non-empty name required. */
  cities: StartTripCityInput[]
  tripTitle: string
  /** Exact ISO dates (YYYY-MM-DD); optional when days/roughTime given. */
  tripStart: string
  tripEnd: string
  /** Fuzzy day count when dates are unknown. */
  taskDays: number | null
  /** Free-form timing note, e.g. “五一前后”. */
  roughTime: string
  tripType: string
  notes: string
  aiBudget: string
  taskPace: string
  taskInterests: string[]
}

/** Inclusive calendar days between two ISO dates, or null when invalid. */
export function dateRangeDayCount(start: string, end: string): number | null {
  if (!isValidIsoDate(start) || !isValidIsoDate(end)) return null
  const a = new Date(start)
  const b = new Date(end)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return null
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000) + 1
}

/**
 * Day count implied by the timing inputs: explicit day count first, then an
 * exact date range, then one day so a fresh trip never lands on the map with
 * zero daily plans.
 */
export function requestedDayCount(input: {
  tripStart: string
  tripEnd: string
  taskDays: number | null
}): number {
  const days = input.taskDays
  if (days !== null && Number.isFinite(days) && days > 0) return Math.max(1, Math.floor(days))
  const fromDates = dateRangeDayCount(input.tripStart, input.tripEnd)
  if (fromDates !== null) return fromDates
  return 1
}

export interface NormalizedTripTiming {
  tripStart: string
  tripEnd: string
  taskDays: number
}

/**
 * Resolve timing into a consistent triple. The day count drives the date list:
 * a start date anchors it; an end-date-only input is back-calculated. Missing
 * dates stay missing, and missing day count falls back to one day.
 */
export function normalizeTripTiming(input: {
  tripStart: string
  tripEnd: string
  taskDays: number | null
}): NormalizedTripTiming {
  const days = requestedDayCount(input)
  const start = isValidIsoDate(input.tripStart) ? input.tripStart : ''
  const end = isValidIsoDate(input.tripEnd) ? input.tripEnd : ''

  if (start) {
    return { tripStart: start, tripEnd: addDays(start, days - 1), taskDays: days }
  }
  if (end) {
    return {
      tripStart: addDays(end, -(days - 1)),
      tripEnd: end,
      taskDays: days,
    }
  }
  return { tripStart: '', tripEnd: '', taskDays: days }
}

/** Normalize city list: trim names, drop blanks, drop duplicate names (keep first). */
export function normalizeStartCities(
  cities: StartTripCityInput[],
): StartTripCityInput[] {
  const seen = new Set<string>()
  const out: StartTripCityInput[] = []
  for (const c of cities) {
    const name = c.name.trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    out.push({
      id: c.id,
      name,
      lat: Number.isFinite(c.lat) ? c.lat : undefined,
      lng: Number.isFinite(c.lng) ? c.lng : undefined,
    })
  }
  return out
}

/**
 * Split stored `tripExpectation` back into rough time + free notes.
 * Leading “时间：约 N 天，…” line becomes roughTime (days live in taskDays).
 */
export function parseTripExpectation(text: string): {
  roughTime: string
  notes: string
} {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  let roughTime = ''
  const noteLines: string[] = []
  for (const line of lines) {
    if (line.startsWith('时间：') || line.startsWith('时间:')) {
      const body = line.replace(/^时间：?/, '')
      const parts = body
        .split(/[，,]/)
        .map((p) => p.trim())
        .filter((p) => p && !/^约\s*\d+\s*天$/.test(p))
      roughTime = parts.join('，')
    } else {
      noteLines.push(line)
    }
  }
  return { roughTime, notes: noteLines.join('\n') }
}

/**
 * Compose `tripExpectation` from rough time + notes.
 * Exact dates live in tripStart/tripEnd — not duplicated here.
 */
export function composeTripExpectation(input: {
  taskDays: number | null
  roughTime: string
  notes: string
}): string {
  const lines: string[] = []
  const days = input.taskDays
  const rough = input.roughTime.trim()
  if ((days !== null && days > 0) || rough) {
    const parts: string[] = []
    if (days !== null && days > 0) parts.push(`约 ${days} 天`)
    if (rough) parts.push(rough)
    lines.push(`时间：${parts.join('，')}`)
  }
  const notes = input.notes.trim()
  if (notes) lines.push(notes)
  return lines.join('\n')
}

/** Return an error message, or null when the form can submit. */
export function validateStartTrip(input: StartTripInput): string | null {
  if (!normalizeStartCities(input.cities).length) {
    return '请至少填写一个城市。'
  }
  if (input.tripStart && input.tripEnd && input.tripEnd < input.tripStart) {
    return '返程日期不能早于出发日期。'
  }
  const days = input.taskDays
  if (days !== null && (!Number.isFinite(days) || days < 1)) {
    return '天数至少为 1 天。'
  }
  if (days === null && !input.tripStart && !input.roughTime.trim()) {
    // Soft requirement: still allow, but make the gap obvious in UI.
    return null
  }
  return null
}

/** True when neither exact dates nor day count can resolve duration. */
export function needsDaysHint(input: StartTripInput): boolean {
  const hasDates = Boolean(input.tripStart && input.tripEnd)
  const hasDays = input.taskDays !== null && input.taskDays > 0
  return !hasDates && !hasDays
}
