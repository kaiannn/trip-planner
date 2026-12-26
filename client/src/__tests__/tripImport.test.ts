import { describe, expect, it } from 'vitest'
import { parseTripImport } from '../lib/tripImport'

const city = {
  id: 'c1',
  name: '杭州',
  order: 0,
  location: { lat: 30.25, lng: 120.15 },
}

const spot = {
  id: 's1',
  cityId: 'c1',
  name: '西湖',
  kind: 'sight',
  location: { lat: 30.24, lng: 120.13 },
  description: '清晨看湖',
  visitTimeText: '2-3 小时',
  imageBlobId: 'local-blob',
}

const day = {
  id: 'd1',
  dayIndex: 1,
  cityId: 'c1',
  lodging: { name: '湖边民宿' },
  spotOrder: ['s1'],
}

function makeV2() {
  return {
    version: 2,
    exportedAt: '2026-12-26T00:00:00.000Z',
    trip: {
      title: '杭州',
      tripType: '情侣',
      notes: '想安静',
      timing: {
        startDate: '2026-05-01',
        endDate: '2026-05-04',
        plannedDays: 4,
        roughTime: '五一前后',
      },
      brief: {
        budgetPerDay: 500,
        pace: 'relaxed',
        interests: ['美食', '自然'],
        targetDays: 4,
      },
      cities: [city],
      spots: [spot],
      dailyPlans: [day],
    },
  }
}

describe('parseTripImport', () => {
  it('parses a v2 export and carries the canonical trip fields', () => {
    const result = parseTripImport(makeV2())
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.preview.version).toBe(2)
    expect(result.preview.exportedAt).toBe('2026-12-26T00:00:00.000Z')
    expect(result.preview.data).toMatchObject({
      tripTitle: '杭州',
      tripType: '情侣',
      tripExpectation: '想安静',
      tripStart: '2026-05-01',
      tripEnd: '2026-05-04',
      tripRoughTime: '五一前后',
      taskDays: 4,
      aiBudget: '500',
      taskPace: 'relaxed',
      taskInterests: ['美食', '自然'],
    })
    expect(result.preview.data.cities).toHaveLength(1)
    expect(result.preview.data.spots).toHaveLength(1)
    expect(result.preview.data.dailyPlans).toHaveLength(1)
    expect(result.preview.data.dailyPlans[0]?.lodging.name).toBe('湖边民宿')
    expect(result.preview.warnings.some((w) => w.includes('本地'))).toBe(true)
    expect(result.preview.warnings.some((w) => w.includes('骑行路书'))).toBe(true)
  })

  it('parses a v1 flat export and splits its legacy expectation text', () => {
    const result = parseTripImport({
      version: 1,
      exportedAt: '2026-01-01T00:00:00.000Z',
      tripTitle: '旧行程',
      tripStart: '2026-05-01',
      tripEnd: '2026-05-03',
      tripExpectation: '时间：约 3 天，五一前后\n想住湖边',
      tripType: '朋友',
      cities: [city],
      spots: [spot],
      dailyPlans: [day, { ...day, id: 'd2', dayIndex: 2 }],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.preview.data.tripTitle).toBe('旧行程')
    expect(result.preview.data.tripExpectation).toBe('想住湖边')
    expect(result.preview.data.tripRoughTime).toBe('五一前后')
    expect(result.preview.data.taskDays).toBe(2)
    expect(result.preview.warnings.some((w) => w.includes('v1'))).toBe(true)
  })

  it('derives the day count from dates when a v1 file has no days', () => {
    const result = parseTripImport({
      version: 1,
      tripTitle: '旧行程',
      tripStart: '2026-05-01',
      tripEnd: '2026-05-03',
      cities: [city],
      spots: [spot],
      dailyPlans: [],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.preview.data.taskDays).toBe(3)
    expect(result.preview.data.dailyPlans).toHaveLength(0)
  })

  it('rejects unsupported versions and missing data', () => {
    const version3 = parseTripImport({ ...makeV2(), version: 3 })
    expect(version3.ok).toBe(false)
    if (!version3.ok) expect(version3.error).toContain('不支持的导出版本')

    const noVersion = parseTripImport({})
    expect(noVersion.ok).toBe(false)
    if (!noVersion.ok) expect(noVersion.error).toContain('缺少导出版本号')

    const missingArrays = parseTripImport({ version: 1, tripTitle: '空' })
    expect(missingArrays.ok).toBe(false)
    if (!missingArrays.ok) expect(missingArrays.error).toContain('缺少城市、景点或日程数据')
  })

  it('rejects malformed spots without touching the caller data', () => {
    const malformed = makeV2()
    ;(malformed.trip as { spots: unknown[] }).spots = [
      {
        id: 'bad',
        cityId: 'c1',
        name: '坏景点',
        kind: 'sight',
        location: { lat: '30', lng: 120 },
      },
    ]
    const result = parseTripImport(malformed)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('缺少有效坐标')
  })

  it('rejects an export with no usable trip data', () => {
    const result = parseTripImport({
      version: 2,
      trip: {
        title: '空',
        cities: [],
        spots: [],
        dailyPlans: [],
      },
    })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('没有可导入的行程数据')
  })
})
