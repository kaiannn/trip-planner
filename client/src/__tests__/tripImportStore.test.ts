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
import { parseTripImport } from '../lib/tripImport'

const importedRaw = {
  version: 2,
  exportedAt: '2026-12-26T00:00:00.000Z',
  trip: {
    title: '导入的杭州行程',
    tripType: '朋友',
    notes: '想吃小馆子',
    timing: {
      startDate: '2026-05-01',
      endDate: '2026-05-02',
      plannedDays: 2,
      roughTime: '五一前后',
    },
    brief: {
      budgetPerDay: 300,
      pace: 'moderate',
      interests: ['美食'],
      targetDays: 2,
    },
    cities: [{ id: 'c_new', name: '杭州', order: 0 }],
    spots: [
      {
        id: 's_new',
        cityId: 'c_new',
        name: '西湖',
        kind: 'sight',
        location: { lat: 30.24, lng: 120.13 },
      },
    ],
    dailyPlans: [
      {
        id: 'd_new',
        dayIndex: 1,
        cityId: 'c_new',
        lodging: {},
        spotOrder: ['s_new'],
      },
      {
        id: 'd_new2',
        dayIndex: 2,
        cityId: 'c_new',
        lodging: {},
        spotOrder: [],
      },
    ],
  },
}

describe('importTrip store action', () => {
  beforeEach(() => {
    useTripStore.setState({
      cities: [],
      spots: [],
      dailyPlans: [],
      tripTitle: '',
      tripStart: '',
      tripEnd: '',
      tripExpectation: '',
      tripType: '',
      tripRoughTime: '',
      taskDays: null,
      aiBudget: '',
      taskPace: '',
      taskInterests: [],
      dataSource: 'empty',
      aiSections: [],
      aiStatus: '未请求',
      aiDirty: false,
      startEditOpen: false,
      dayPlanOpen: false,
      dayPlanEditDayId: null,
      spotDetailSpot: null,
      pendingMapCoords: null,
      pendingMapSuggestedName: null,
      pendingMapSuggestedAddress: null,
      poolCityFilter: '',
      autoSeedPending: null,
    })
  })

  it('replaces the trip, brief, and stale AI/UI state', () => {
    useTripStore.setState({
      cities: [{ id: 'old', name: '旧城市', order: 0 }],
      spots: [],
      dailyPlans: [
        { id: 'old-day', dayIndex: 1, cityId: 'old', lodging: {}, spotOrder: [] },
      ],
      tripTitle: '旧行程',
      aiSections: [{ title: '旧推荐', items: [{ title: '旧景点' }] }],
      aiStatus: '旧的 AI 推荐',
      startEditOpen: true,
      dayPlanOpen: true,
      dayPlanEditDayId: 'old-day',
      poolCityFilter: 'old',
      autoSeedPending: { city: { id: 'old', name: '旧城市', order: 0 }, pois: [] },
    })

    const parsed = parseTripImport(importedRaw)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    useTripStore.getState().importTrip(parsed.preview.data)

    const s = useTripStore.getState()
    expect(s.cities.map((c) => c.id)).toEqual(['c_new'])
    expect(s.spots.map((spot) => spot.id)).toEqual(['s_new'])
    expect(s.dailyPlans.map((day) => day.id)).toEqual(['d_new', 'd_new2'])
    expect(s.tripTitle).toBe('导入的杭州行程')
    expect(s.tripType).toBe('朋友')
    expect(s.tripExpectation).toBe('想吃小馆子')
    expect(s.tripRoughTime).toBe('五一前后')
    expect(s.tripStart).toBe('2026-05-01')
    expect(s.tripEnd).toBe('2026-05-02')
    expect(s.taskDays).toBe(2)
    expect(s.aiBudget).toBe('300')
    expect(s.taskPace).toBe('moderate')
    expect(s.taskInterests).toEqual(['美食'])
    expect(s.dataSource).toBe('user')
    expect(s.aiSections).toEqual([])
    expect(s.aiStatus).toBe('未请求')
    expect(s.startEditOpen).toBe(false)
    expect(s.dayPlanOpen).toBe(false)
    expect(s.dayPlanEditDayId).toBeNull()
    expect(s.poolCityFilter).toBe('')
    expect(s.autoSeedPending).toBeNull()
  })
})
