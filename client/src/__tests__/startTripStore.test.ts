import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/ai', () => ({
  abortPendingAiRequest: vi.fn(),
  fetchAiRecommend: vi.fn(async () => []),
  streamAiRecommend: vi.fn(async () => []),
  fetchAiPoiCoarseFilter: vi.fn(async () => []),
}))

vi.mock('../api/amap', () => ({
  fetchAmapPoiList: vi.fn(async () => []),
  fetchAmapPoiDetail: vi.fn(async () => null),
  fetchAmapPoiAround: vi.fn(async () => []),
  parseAmapLocation: vi.fn(() => null),
  pickPoiPhoto: vi.fn(() => undefined),
}))

import { useTripStore } from '../store'
import type { StartTripInput } from '../lib/startTrip'

const baseInput: StartTripInput = {
  cities: [{ name: '杭州' }],
  tripTitle: '杭州',
  tripStart: '',
  tripEnd: '',
  taskDays: 4,
  roughTime: '',
  tripType: '',
  notes: '',
  aiBudget: '',
  taskPace: '',
  taskInterests: [],
}

describe('startTrip creates daily plans', () => {
  beforeEach(() => {
    useTripStore.setState({
      cities: [],
      spots: [],
      dailyPlans: [],
      tripTitle: '',
      tripStart: '',
      tripEnd: '',
      taskDays: null,
      dataSource: 'empty',
      aiSections: [],
      aiStatus: '未请求',
      aiDirty: false,
      startEditOpen: false,
    })
  })

  it('creates one blank plan per explicit day', () => {
    expect(useTripStore.getState().startTrip(baseInput)).toBe(true)

    const s = useTripStore.getState()
    const cityId = s.cities[0]?.id
    expect(s.dailyPlans).toHaveLength(4)
    expect(s.dailyPlans.map((d) => d.dayIndex)).toEqual([1, 2, 3, 4])
    expect(s.dailyPlans.every((d) => d.spotOrder.length === 0)).toBe(true)
    expect(s.dailyPlans.every((d) => d.cityId === cityId)).toBe(true)
    expect(s.dailyPlans.every((d) => d.date === undefined)).toBe(true)
  })

  it('lets the explicit day count drive the generated date list', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      tripStart: '2026-05-15',
      tripEnd: '2026-05-17',
      taskDays: 8,
    })

    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(8)
    expect(s.dailyPlans.map((d) => d.date)).toEqual([
      '2026-05-15',
      '2026-05-16',
      '2026-05-17',
      '2026-05-18',
      '2026-05-19',
      '2026-05-20',
      '2026-05-21',
      '2026-05-22',
    ])
    expect(s.tripEnd).toBe('2026-05-22')
    expect(s.taskDays).toBe(8)
  })

  it('derives the count from the exact date range when days are absent', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      tripStart: '2026-05-15',
      tripEnd: '2026-05-17',
      taskDays: null,
    })

    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(3)
    expect(s.dailyPlans.map((d) => d.date)).toEqual([
      '2026-05-15',
      '2026-05-16',
      '2026-05-17',
    ])
    expect(s.taskDays).toBe(3)
  })

  it('falls back to one blank day when neither dates nor days are given', () => {
    useTripStore.getState().startTrip({ ...baseInput, taskDays: null })
    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(1)
    expect(s.dailyPlans[0]?.date).toBeUndefined()
  })

  it('ensureDaysForDateRange honors taskDays for an existing trip', () => {
    useTripStore.setState({
      cities: [{ id: 'city_0', name: '绍兴', order: 0 }],
      dailyPlans: [],
      tripStart: '',
      tripEnd: '',
      taskDays: 5,
    })
    expect(useTripStore.getState().ensureDaysForDateRange()).toBe(5)
    expect(useTripStore.getState().dailyPlans).toHaveLength(5)
  })

  it('does not silently truncate long trips at 14 days', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      taskDays: 20,
      tripStart: '2026-05-01',
    })
    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(20)
    expect(s.tripEnd).toBe('2026-05-20')
  })

  it('grows, shrinks, shifts, and clears the generated day list without prompts', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      taskDays: 4,
      tripStart: '2026-05-01',
    })

    useTripStore.getState().setTaskDays(2)
    let s = useTripStore.getState()
    expect(s.dailyPlans.map((d) => d.date)).toEqual(['2026-05-01', '2026-05-02'])
    expect(s.tripEnd).toBe('2026-05-02')
    expect(s.taskDays).toBe(2)

    useTripStore.getState().setTaskDays(5)
    s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(5)
    expect(s.dailyPlans.map((d) => d.dayIndex)).toEqual([1, 2, 3, 4, 5])
    expect(s.tripEnd).toBe('2026-05-05')
    expect(s.dailyPlans[4]?.date).toBe('2026-05-05')

    useTripStore.getState().setTripField('tripStart', '2026-05-10')
    s = useTripStore.getState()
    expect(s.tripEnd).toBe('2026-05-14')
    expect(s.dailyPlans[0]?.date).toBe('2026-05-10')
    expect(s.dailyPlans[4]?.date).toBe('2026-05-14')

    useTripStore.getState().setTripField('tripEnd', '2026-05-12')
    s = useTripStore.getState()
    expect(s.taskDays).toBe(3)
    expect(s.dailyPlans).toHaveLength(3)
    expect(s.dailyPlans.map((d) => d.date)).toEqual([
      '2026-05-10',
      '2026-05-11',
      '2026-05-12',
    ])

    useTripStore.getState().setTripField('tripEnd', '')
    s = useTripStore.getState()
    expect(s.tripStart).toBe('')
    expect(s.tripEnd).toBe('')
    expect(s.taskDays).toBe(3)
    expect(s.dailyPlans.every((d) => d.date === undefined)).toBe(true)
  })

  it('removes a day and reindexes the generated date list', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      taskDays: 3,
      tripStart: '2026-05-01',
    })
    const second = useTripStore.getState().dailyPlans[1]!

    useTripStore.getState().deleteDay(second.id)
    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(2)
    expect(s.dailyPlans.map((d) => d.dayIndex)).toEqual([1, 2])
    expect(s.dailyPlans.map((d) => d.date)).toEqual(['2026-05-01', '2026-05-02'])
    expect(s.taskDays).toBe(2)
    expect(s.tripEnd).toBe('2026-05-02')
  })

  it('keeps at least one day when deleting', () => {
    useTripStore.setState({
      dailyPlans: [
        {
          id: 'only',
          dayIndex: 1,
          cityId: 'c1',
          lodging: {},
          spotOrder: [],
        },
      ],
      taskDays: 1,
    })
    useTripStore.getState().deleteDay('only')
    expect(useTripStore.getState().dailyPlans).toHaveLength(1)
  })
})
