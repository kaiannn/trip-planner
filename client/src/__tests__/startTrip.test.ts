import { describe, it, expect } from 'vitest'
import {
  composeTripExpectation,
  dateRangeDayCount,
  needsDaysHint,
  normalizeStartCities,
  parseTripExpectation,
  requestedDayCount,
  validateStartTrip,
  type StartTripInput,
} from '../lib/startTrip'

const base: StartTripInput = {
  cities: [{ name: '杭州' }],
  tripTitle: '',
  tripStart: '',
  tripEnd: '',
  taskDays: null,
  roughTime: '',
  tripType: '',
  notes: '',
  aiBudget: '',
  taskPace: '',
  taskInterests: [],
}

describe('normalizeStartCities', () => {
  it('trims, drops blanks, keeps first duplicate', () => {
    const out = normalizeStartCities([
      { name: ' 杭州 ', lat: 1, lng: 2 },
      { name: '' },
      { name: '杭州', lat: 9, lng: 9 },
      { name: '绍兴', lat: Number.NaN },
    ])
    expect(out).toEqual([
      { id: undefined, name: '杭州', lat: 1, lng: 2 },
      { id: undefined, name: '绍兴', lat: undefined, lng: undefined },
    ])
  })

  it('keeps city id when present', () => {
    const out = normalizeStartCities([{ id: 'city_1', name: '杭州' }])
    expect(out[0]?.id).toBe('city_1')
  })
})

describe('parseTripExpectation', () => {
  it('splits rough time and notes', () => {
    expect(
      parseTripExpectation('时间：约 4 天，五一前后\n想住湖边'),
    ).toEqual({ roughTime: '五一前后', notes: '想住湖边' })
  })

  it('empty text → empty fields', () => {
    expect(parseTripExpectation('')).toEqual({ roughTime: '', notes: '' })
  })
})

describe('composeTripExpectation', () => {
  it('joins days and rough time into one time line', () => {
    expect(
      composeTripExpectation({
        taskDays: 4,
        roughTime: '五一前后',
        notes: '想住湖边',
      }),
    ).toBe('时间：约 4 天，五一前后\n想住湖边')
  })

  it('notes only when no time info', () => {
    expect(
      composeTripExpectation({ taskDays: null, roughTime: '  ', notes: '带娃' }),
    ).toBe('带娃')
  })

  it('empty when nothing provided', () => {
    expect(
      composeTripExpectation({ taskDays: null, roughTime: '', notes: ' ' }),
    ).toBe('')
  })
})

describe('validateStartTrip', () => {
  it('requires a city', () => {
    expect(validateStartTrip({ ...base, cities: [{ name: '  ' }] })).toMatch(
      /城市/,
    )
    expect(validateStartTrip(base)).toBeNull()
  })

  it('rejects end before start', () => {
    expect(
      validateStartTrip({
        ...base,
        tripStart: '2026-05-02',
        tripEnd: '2026-05-01',
      }),
    ).toMatch(/返程/)
  })

  it('rejects non-positive days', () => {
    expect(validateStartTrip({ ...base, taskDays: 0 })).toMatch(/天数/)
    expect(validateStartTrip({ ...base, taskDays: 3 })).toBeNull()
  })
})

describe('needsDaysHint', () => {
  it('true when no dates and no days', () => {
    expect(needsDaysHint(base)).toBe(true)
    expect(needsDaysHint({ ...base, taskDays: 3 })).toBe(false)
    expect(
      needsDaysHint({ ...base, tripStart: '2026-05-01', tripEnd: '2026-05-03' }),
    ).toBe(false)
  })
})

describe('requestedDayCount', () => {
  it('counts inclusive calendar days from an exact range', () => {
    expect(dateRangeDayCount('2026-05-15', '2026-05-17')).toBe(3)
    expect(dateRangeDayCount('2026-05-15', '2026-05-15')).toBe(1)
    expect(dateRangeDayCount('2026-05-17', '2026-05-15')).toBeNull()
    expect(dateRangeDayCount('', '2026-05-15')).toBeNull()
  })

  it('prefers dates over the explicit day count', () => {
    expect(
      requestedDayCount({
        tripStart: '2026-05-15',
        tripEnd: '2026-05-17',
        taskDays: 8,
      }),
    ).toBe(3)
  })

  it('uses explicit days when dates are absent', () => {
    expect(
      requestedDayCount({ tripStart: '', tripEnd: '', taskDays: 4 }),
    ).toBe(4)
  })

  it('falls back to a visible 3-day plan', () => {
    expect(
      requestedDayCount({ tripStart: '', tripEnd: '', taskDays: null }),
    ).toBe(3)
  })
})
