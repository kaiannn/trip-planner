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
import type { FullState } from '../store/types'

const pollutedState: Partial<FullState> = {
  cities: [{ id: 'city_old', name: '绍兴', order: 0 }],
  dailyPlans: [
    { id: 'day_old', dayIndex: 1, cityId: 'city_old', lodging: {}, spotOrder: [] },
  ],
  taskDays: 4,
  taskPace: 'relaxed',
  taskInterests: ['美食'],
  aiBudget: '500',
  aiStatus: '旧的 AI 推荐',
  aiSections: [{ title: '旧行程', items: [{ title: '旧景点' }] }],
  aiPromptText: 'old prompt',
  aiDirty: true,
  startEditOpen: true,
  dayPlanOpen: true,
  dayPlanEditDayId: 'day_old',
}

describe('trip-scoped state reset', () => {
  beforeEach(() => {
    useTripStore.setState({
      cities: [],
      spots: [],
      dailyPlans: [],
      tripTitle: '',
      tripStart: '',
      tripEnd: '',
      taskDays: null,
      taskPace: '',
      taskInterests: [],
      aiBudget: '',
      aiStatus: '未请求',
      aiSections: [],
      aiPromptText: '',
      aiDirty: false,
      dataSource: 'empty',
      startEditOpen: false,
      dayPlanOpen: false,
      dayPlanEditDayId: null,
    })
  })

  it('clearTrip drops brief, AI output, and editing UI state', () => {
    useTripStore.setState(pollutedState)
    useTripStore.getState().clearTrip()

    const s = useTripStore.getState()
    expect(s.cities).toEqual([])
    expect(s.dailyPlans).toEqual([])
    expect(s.taskDays).toBeNull()
    expect(s.taskPace).toBe('')
    expect(s.taskInterests).toEqual([])
    expect(s.aiBudget).toBe('')
    expect(s.aiStatus).toBe('未请求')
    expect(s.aiSections).toEqual([])
    expect(s.aiPromptText).toBe('')
    expect(s.startEditOpen).toBe(false)
    expect(s.dayPlanOpen).toBe(false)
    expect(s.dayPlanEditDayId).toBeNull()
  })

  it('loadDemoData resets previous brief/AI and lands on three days', () => {
    useTripStore.setState(pollutedState)
    useTripStore.getState().loadDemoData()

    const s = useTripStore.getState()
    expect(s.dataSource).toBe('demo')
    expect(s.dailyPlans).toHaveLength(3)
    expect(s.taskDays).toBeNull()
    expect(s.taskPace).toBe('')
    expect(s.taskInterests).toEqual([])
    expect(s.aiBudget).toBe('')
    expect(s.aiStatus).toBe('未请求')
    expect(s.aiSections).toEqual([])
    expect(s.startEditOpen).toBe(false)
    expect(s.dayPlanOpen).toBe(false)
  })

  it('startTrip drops recommendations from a previous trip', () => {
    useTripStore.setState(pollutedState)
    useTripStore.getState().startTrip({
      cities: [{ name: '杭州' }],
      tripTitle: '',
      tripStart: '',
      tripEnd: '',
      taskDays: 2,
      roughTime: '',
      tripType: '',
      notes: '',
      aiBudget: '',
      taskPace: '',
      taskInterests: [],
    })

    const s = useTripStore.getState()
    expect(s.aiSections).toEqual([])
    expect(s.aiStatus).toBe('未请求')
    expect(s.dailyPlans).toHaveLength(2)
    expect(s.dataSource).toBe('user')
  })
})
