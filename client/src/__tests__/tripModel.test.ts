import { describe, it, expect } from 'vitest'
import {
  aiItemToLodging,
  aiItemToSpotDraft,
  documentDays,
  formatBriefLineFromDocument,
  normalizeAiSections,
  parseRoughFromExpectation,
  selectTripDocument,
  toAiPlaceItems,
  formatTripDocumentForAi,
  type TripDocumentSource,
} from '../lib/tripModel'

const baseSource: TripDocumentSource = {
  tripTitle: '杭州之旅',
  tripType: '情侣',
  tripExpectation: '喜欢安静的地方',
  tripStart: '2025-04-01',
  tripEnd: '2025-04-03',
  taskDays: null,
  tripRoughTime: '五一前后',
  aiBudget: '500',
  taskPace: 'relaxed',
  taskInterests: ['美食', '自然'],
  cities: [
    { id: 'c1', name: '杭州', order: 0, location: { lat: 30.2, lng: 120.1 } },
  ],
  spots: [
    {
      kind: 'sight',
      id: 's1',
      cityId: 'c1',
      name: '西湖',
      location: { lat: 30.2, lng: 120.1 },
      visitTimeText: '2-3小时',
    },
  ],
  dailyPlans: [
    {
      id: 'd1',
      dayIndex: 1,
      cityId: 'c1',
      lodging: { name: '某酒店' },
      spotOrder: ['s1'],
    },
  ],
}

describe('selectTripDocument', () => {
  it('maps store fields into one document', () => {
    const doc = selectTripDocument(baseSource)
    expect(doc.title).toBe('杭州之旅')
    expect(doc.tripType).toBe('情侣')
    expect(doc.notes).toBe('喜欢安静的地方')
    expect(doc.timing.roughTime).toBe('五一前后')
    expect(doc.timing.startDate).toBe('2025-04-01')
    expect(doc.brief.budgetPerDay).toBe(500)
    expect(doc.brief.pace).toBe('relaxed')
    expect(doc.brief.interests).toEqual(['美食', '自然'])
    expect(documentDays(doc)).toBe(1) // daily plans win
  })

  it('prefers plannedDays when no dates or plans', () => {
    const doc = selectTripDocument({
      ...baseSource,
      tripStart: '',
      tripEnd: '',
      dailyPlans: [],
      taskDays: 4,
    })
    expect(documentDays(doc)).toBe(4)
  })
})

describe('parseRoughFromExpectation', () => {
  it('extracts rough segment and ignores 约 N 天', () => {
    expect(parseRoughFromExpectation('时间：约 4 天，五一前后\n想住湖边')).toBe(
      '五一前后',
    )
  })
})

describe('AI wire normalize + apply', () => {
  it('normalizes sections and maps spots', () => {
    const sections = normalizeAiSections([
      {
        type: 'spots',
        items: [
          { title: '灵隐寺', summary: '2小时', lat: 30.24, lng: 120.1, guideUrl: 'https://x' },
          { title: '  ' },
        ],
      },
      {
        type: 'lodging',
        items: [{ title: '西湖边酒店', meta: '杭州市西湖区' }],
      },
    ])
    expect(sections[0]?.type).toBe('spots')
    expect(sections[0]?.items).toHaveLength(1)

    const places = toAiPlaceItems(sections)
    expect(places[0]?.kind).toBe('sight')
    expect(places[1]?.kind).toBe('hotel')

    const draft = aiItemToSpotDraft(places[0]!, 'c1')
    expect(draft).toMatchObject({
      kind: 'sight',
      cityId: 'c1',
      name: '灵隐寺',
      visitTimeText: '2小时',
      guideUrl: 'https://x',
    })

    expect(aiItemToLodging(places[1]!)).toEqual({
      name: '西湖边酒店',
      address: '杭州市西湖区',
    })
  })

  it('returns null spot draft without coordinates', () => {
    const places = toAiPlaceItems([
      { type: 'spots', items: [{ title: '无坐标点' }] },
    ])
    expect(aiItemToSpotDraft(places[0]!, 'c1')).toBeNull()
  })
})

describe('formatTripDocumentForAi / brief line', () => {
  it('embeds the same brief fields the UI shows', () => {
    const doc = selectTripDocument(baseSource)
    const prompt = formatTripDocumentForAi(doc)
    expect(prompt).toContain('五一前后')
    expect(prompt).toContain('500 元')
    expect(prompt).toContain('喜欢安静的地方')
    expect(prompt).toContain('西湖')

    const line = formatBriefLineFromDocument(doc)
    expect(line).toContain('杭州')
    expect(line).toContain('五一前后')
    expect(line).toContain('¥500/天')
  })
})
