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

  it('uses the exact date range and fills day dates', () => {
    useTripStore.getState().startTrip({
      ...baseInput,
      tripStart: '2026-05-15',
      tripEnd: '2026-05-17',
      taskDays: 8,
    })

    const s = useTripStore.getState()
    expect(s.dailyPlans).toHaveLength(3)
    expect(s.dailyPlans.map((d) => d.date)).toEqual([
      '2026-05-15',
      '2026-05-16',
      '2026-05-17',
    ])
  })

  it('falls back to three days when neither dates nor days are given', () => {
    useTripStore.getState().startTrip({ ...baseInput, taskDays: null })
    expect(useTripStore.getState().dailyPlans).toHaveLength(3)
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
})
