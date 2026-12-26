import { describe, it, expect } from 'vitest'
import {
  buildTripGuideSheet,
  buildTripGuideHtml,
  escapeHtml,
} from '../lib/tripGuide'
import { selectTripDocument, type TripDocumentSource } from '../lib/tripModel'

const source: TripDocumentSource = {
  tripTitle: '江南四日',
  tripType: '情侣',
  tripExpectation: '想住湖边',
  tripStart: '2026-05-01',
  tripEnd: '2026-05-04',
  taskDays: null,
  tripRoughTime: '五一前后',
  aiBudget: '400',
  taskPace: 'relaxed',
  taskInterests: ['人文', '美食'],
  cities: [
    { id: 'c1', name: '杭州', order: 0, location: { lat: 30.2, lng: 120.1 } },
    { id: 'c2', name: '绍兴', order: 1 },
  ],
  spots: [
    {
      kind: 'sight',
      id: 's1',
      cityId: 'c1',
      name: '西湖',
      location: { lat: 30.25, lng: 120.16 },
      visitTimeText: '3小时',
      description: '环湖步行',
    },
    {
      kind: 'hotel',
      id: 'h1',
      cityId: 'c1',
      name: '湖滨酒店',
      location: { lat: 30.26, lng: 120.15 },
      price: '¥400/晚',
    },
    {
      kind: 'sight',
      id: 's2',
      cityId: 'c1',
      name: '雷峰塔',
      location: { lat: 30.23, lng: 120.15 },
    },
  ],
  dailyPlans: [
    {
      id: 'd1',
      dayIndex: 1,
      date: '2026-05-01',
      cityId: 'c1',
      lodging: { name: '湖滨酒店', address: '杭州市上城区' },
      spotOrder: ['s1', 'h1'],
    },
    {
      id: 'd2',
      dayIndex: 2,
      date: '2026-05-02',
      cityId: 'c1',
      lodging: {},
      spotOrder: [],
    },
  ],
}

describe('buildTripGuideSheet', () => {
  it('copies document fields without inventing content', () => {
    const doc = selectTripDocument(source)
    const sheet = buildTripGuideSheet(doc, new Date('2026-04-01T00:00:00Z'))

    expect(sheet.title).toBe('江南四日')
    expect(sheet.titleSource).toBe('tripTitle')
    expect(sheet.dateRangeText).toBe('2026-05-01 — 2026-05-04')
    expect(sheet.roughTime).toBe('五一前后')
    expect(sheet.cityRoute).toBe('杭州 → 绍兴')
    expect(sheet.resolvedDays).toBe(2)
    expect(sheet.notes).toBe('想住湖边')
    expect(sheet.budgetPerDay).toBe(400)
    expect(sheet.paceLabel).toBe('松弛')
    expect(sheet.interests).toEqual(['人文', '美食'])
    expect(sheet.isEmpty).toBe(false)

    expect(sheet.days).toHaveLength(2)
    expect(sheet.days[0]).toMatchObject({
      dayIndex: 1,
      date: '2026-05-01',
      cityName: '杭州',
      lodgingName: '湖滨酒店',
      lodgingAddress: '杭州市上城区',
    })
    expect(sheet.days[0]?.spots.map((s) => s.name)).toEqual(['西湖', '湖滨酒店'])
    expect(sheet.days[0]?.spots[0]).toMatchObject({
      kindLabel: '景点',
      visitTimeText: '3小时',
      note: '环湖步行',
      lat: 30.25,
      lng: 120.16,
    })
    expect(sheet.days[0]?.spots[1]).toMatchObject({
      kindLabel: '酒店',
      extra: '¥400/晚',
    })
    // Day 2 has no spots — not filled with inventions
    expect(sheet.days[1]?.spots).toEqual([])
    expect(sheet.days[1]?.lodgingName).toBeUndefined()

    // 雷峰塔 is in pool but not on any day path
    expect(sheet.unassignedSpots.map((s) => s.name)).toEqual(['雷峰塔'])
  })

  it('marks empty document', () => {
    const empty = selectTripDocument({
      ...source,
      cities: [],
      spots: [],
      dailyPlans: [],
    })
    expect(buildTripGuideSheet(empty).isEmpty).toBe(true)
  })
})

describe('buildTripGuideHtml', () => {
  it('escapes user text and embeds stored itinerary data', () => {
    const doc = selectTripDocument({
      ...source,
      tripTitle: 'A<b>行程</b>',
      tripExpectation: '备注 & "引号"',
    })
    const html = buildTripGuideHtml(buildTripGuideSheet(doc))
    expect(html).toContain('A&lt;b&gt;行程&lt;/b&gt;')
    expect(html).not.toContain('<b>行程</b>')
    expect(html).toContain('备注 &amp; &quot;引号&quot;')
    expect(html).toContain('西湖')
    expect(html).toContain('湖滨酒店')
    expect(html).toContain('2026-05-01')
    expect(html).toContain('杭州 → 绍兴')
  })
})

describe('escapeHtml', () => {
  it('escapes critical characters', () => {
    expect(escapeHtml('<a href="x">&\'</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
    )
  })
})
