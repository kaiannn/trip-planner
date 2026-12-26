/**
 * Canonical trip domain model.
 *
 * Single source of truth for:
 * - AI prompt input (TripDocument → text)
 * - AI recommendation output (wire sections → normalized items → Spot / lodging)
 * - UI brief (TaskBrief derived from the same document)
 *
 * Store fields map 1:1 into TripDocument via `selectTripDocument`.
 */

import type {
  City,
  DailyPlan,
  HotelSpot,
  RestaurantSpot,
  SightSpot,
  Spot,
  SpotKind,
} from '../types'
import type { TaskPace } from './taskBrief'
import { PACE_LABELS } from './taskBrief'

// ── Document ──

export interface TripTiming {
  /** ISO date YYYY-MM-DD or '' when unknown / fuzzy. */
  startDate: string
  endDate: string
  /** Explicit day count when dates are missing or incomplete. */
  plannedDays: number | null
  /** Free-form period, e.g. “五一前后”. */
  roughTime: string
}

export interface TripBriefCanonical {
  budgetPerDay: number | null
  pace: TaskPace | null
  interests: string[]
  /**
   * Explicit target days from start form / brief chips.
   * UI “current days” still uses documentDays (plans → dates → plannedDays);
   * AI brief line can show targetDays when the user set one.
   */
  targetDays: number | null
}

/**
 * Full trip snapshot. Everything that leaves the store for AI / export /
 * brief UI goes through this shape — not ad-hoc field lists.
 */
export interface TripDocument {
  title: string
  tripType: string
  /** Free-form user expectation / notes (what they told us). */
  notes: string
  timing: TripTiming
  brief: TripBriefCanonical
  cities: City[]
  spots: Spot[]
  dailyPlans: DailyPlan[]
}

export interface TripDocumentSource {
  tripTitle: string
  tripType: string
  tripExpectation: string
  tripStart: string
  tripEnd: string
  taskDays: number | null
  tripRoughTime?: string
  aiBudget: string
  taskPace: string
  taskInterests: string[]
  cities: City[]
  spots: Spot[]
  dailyPlans: DailyPlan[]
}

export function parseBudgetPerDay(raw: string): number | null {
  const n = Number.parseFloat(raw.trim())
  return Number.isFinite(n) && n > 0 ? n : null
}

export function isTaskPace(v: string): v is TaskPace {
  return v === 'relaxed' || v === 'moderate' || v === 'packed'
}

/** Build the canonical document from flat store fields. */
export function selectTripDocument(src: TripDocumentSource): TripDocument {
  const rough =
    (src.tripRoughTime ?? '').trim() ||
    // Legacy: rough time was packed into tripExpectation as “时间：…”
    parseRoughFromExpectation(src.tripExpectation)
  return {
    title: (src.tripTitle ?? '').trim(),
    tripType: (src.tripType ?? '').trim(),
    notes: (src.tripExpectation ?? '').trim(),
    timing: {
      startDate: src.tripStart ?? '',
      endDate: src.tripEnd ?? '',
      plannedDays:
        src.taskDays !== null && Number.isFinite(src.taskDays) && src.taskDays > 0
          ? src.taskDays
          : null,
      roughTime: rough,
    },
    brief: {
      budgetPerDay: parseBudgetPerDay(src.aiBudget ?? ''),
      pace: isTaskPace(src.taskPace ?? '')
        ? (src.taskPace as TaskPace)
        : null,
      interests: (src.taskInterests ?? []).map((x) => x.trim()).filter(Boolean),
      targetDays:
        src.taskDays !== null && Number.isFinite(src.taskDays) && src.taskDays > 0
          ? src.taskDays
          : null,
    },
    cities: src.cities ?? [],
    spots: src.spots ?? [],
    dailyPlans: src.dailyPlans ?? [],
  }
}

/** Legacy expectation may embed “时间：约 N 天，五一前后”. */
export function parseRoughFromExpectation(text: string): string {
  for (const line of (text ?? '').split('\n')) {
    const t = line.trim()
    if (!t.startsWith('时间：') && !t.startsWith('时间:')) continue
    const body = t.replace(/^时间：?/, '')
    return body
      .split(/[，,]/)
      .map((p) => p.trim())
      .filter((p) => p && !/^约\s*\d+\s*天$/.test(p))
      .join('，')
  }
  return ''
}

/** Ordered city names for brief destination. */
export function documentCityNames(doc: TripDocument): string[] {
  return doc.cities
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((c) => c.name)
}

/** Resolve effective day count: plans → exact dates → plannedDays. */
export function documentDays(doc: TripDocument): number | null {
  if (doc.dailyPlans.length > 0) return doc.dailyPlans.length
  const { startDate, endDate } = doc.timing
  if (startDate && endDate) {
    const a = new Date(startDate)
    const b = new Date(endDate)
    if (!Number.isNaN(a.getTime()) && !Number.isNaN(b.getTime()) && b >= a) {
      return Math.round((b.getTime() - a.getTime()) / 86_400_000) + 1
    }
  }
  return doc.timing.plannedDays
}

// ── AI wire format (LLM output contract) ──

export type AiSectionType = 'spots' | 'lodging' | 'other'

export interface AiWireItem {
  title?: string
  summary?: string
  detail?: string
  meta?: string
  lat?: number
  lng?: number
  guideUrl?: string
  innerTransport?: string
  priceLevel?: string
}

export interface AiWireSection {
  id?: string
  title?: string
  type?: string
  items?: AiWireItem[]
}

/** Normalized recommendation item used by apply path + UI. */
export interface AiPlaceItem {
  kind: SpotKind | 'other'
  name: string
  summary?: string
  detail?: string
  meta?: string
  location?: { lat: number; lng: number }
  guideUrl?: string
  innerTransport?: string
  /** Hotel price tag or free-form price note. */
  priceLabel?: string
  sectionType: AiSectionType
  sectionTitle?: string
}

export function sectionTypeOf(raw: string | undefined): AiSectionType {
  const t = (raw || '').toLowerCase()
  if (t === 'lodging' || t === 'hotel') return 'lodging'
  if (t === 'other' || t === 'tips' || t === 'note') return 'other'
  return 'spots'
}

export function kindForSection(sectionType: AiSectionType): SpotKind | 'other' {
  if (sectionType === 'lodging') return 'hotel'
  if (sectionType === 'other') return 'other'
  return 'sight'
}

/** Coerce LLM JSON into a stable section list (drop empty titles-less noise). */
export function normalizeAiSections(raw: AiWireSection[]): AiWireSection[] {
  if (!Array.isArray(raw)) return []
  return raw.map((sec, i) => {
    const type = sectionTypeOf(sec?.type)
    const items: AiWireItem[] = []
    if (Array.isArray(sec?.items)) {
      for (const it of sec.items) {
        const title = typeof it?.title === 'string' ? it.title.trim() : ''
        if (!title) continue
        const lat = typeof it.lat === 'number' ? it.lat : undefined
        const lng = typeof it.lng === 'number' ? it.lng : undefined
        items.push({
          title,
          summary: typeof it.summary === 'string' ? it.summary : undefined,
          detail: typeof it.detail === 'string' ? it.detail : undefined,
          meta: typeof it.meta === 'string' ? it.meta : undefined,
          lat,
          lng: typeof lat === 'number' && typeof lng === 'number' ? lng : undefined,
          guideUrl: typeof it.guideUrl === 'string' ? it.guideUrl : undefined,
          innerTransport:
            typeof it.innerTransport === 'string' ? it.innerTransport : undefined,
          priceLevel:
            typeof it.priceLevel === 'string' ? it.priceLevel : undefined,
        })
      }
    }
    return {
      id: typeof sec?.id === 'string' && sec.id ? sec.id : `sec_${i}`,
      title:
        typeof sec?.title === 'string' && sec.title
          ? sec.title
          : type === 'spots'
            ? '景点推荐'
            : type === 'lodging'
              ? '住宿推荐'
              : '提示',
      type,
      items,
    }
  })
}

/** Flatten normalized wire sections into place items for apply / UI. */
export function toAiPlaceItems(sections: AiWireSection[]): AiPlaceItem[] {
  const out: AiPlaceItem[] = []
  for (const sec of sections) {
    const sectionType = sectionTypeOf(sec.type)
    const kind = kindForSection(sectionType)
    for (const it of sec.items ?? []) {
      if (!it.title) continue
      const hasCoords =
        typeof it.lat === 'number' &&
        typeof it.lng === 'number' &&
        Number.isFinite(it.lat) &&
        Number.isFinite(it.lng)
      out.push({
        kind,
        name: it.title,
        summary: it.summary,
        detail: it.detail,
        meta: it.meta,
        location: hasCoords ? { lat: it.lat!, lng: it.lng! } : undefined,
        guideUrl: it.guideUrl,
        innerTransport: it.innerTransport,
        priceLabel: it.priceLevel,
        sectionType,
        sectionTitle: sec.title,
      })
    }
  }
  return out
}

/** Map one AI place item onto a pool Spot draft (no id). */
export function aiItemToSpotDraft(
  item: AiPlaceItem,
  cityId: string,
):
  | Omit<SightSpot, 'id'>
  | Omit<HotelSpot, 'id'>
  | Omit<RestaurantSpot, 'id'>
  | null {
  if (item.kind === 'other') return null
  if (!item.location) return null
  const base = {
    cityId,
    name: item.name,
    location: item.location,
    innerTransport: item.innerTransport ?? item.meta,
    description: item.detail ?? item.summary,
  }
  if (item.kind === 'hotel') {
    return {
      ...base,
      kind: 'hotel',
      price: item.priceLabel ?? item.summary,
    } satisfies Omit<HotelSpot, 'id'>
  }
  if (item.kind === 'restaurant') {
    return {
      ...base,
      kind: 'restaurant',
      link: item.guideUrl,
    } satisfies Omit<RestaurantSpot, 'id'>
  }
  return {
    ...base,
    kind: 'sight',
    guideUrl: item.guideUrl,
    visitTimeText: item.summary,
  } satisfies Omit<SightSpot, 'id'>
}

/** Map AI lodging item onto DailyPlan.lodging. */
export function aiItemToLodging(item: AiPlaceItem): {
  name?: string
  address?: string
} {
  return {
    name: item.name || 'AI 推荐住宿',
    address: item.meta || item.detail || item.summary || '',
  }
}

// ── AI prompt (input) from document ──

export function formatTimingForAi(doc: TripDocument): string[] {
  const lines: string[] = []
  const { startDate, endDate, plannedDays, roughTime } = doc.timing
  lines.push(
    `出发日期：${startDate || '（未填写，可用模糊时间）'}`,
    `结束日期：${endDate || '（未填写，可用模糊时间）'}`,
  )
  if (plannedDays !== null) lines.push(`计划天数：约 ${plannedDays} 天`)
  if (roughTime) lines.push(`大致时间：${roughTime}`)
  return lines
}

export function formatBriefBlock(doc: TripDocument): string {
  const names = documentCityNames(doc)
  const days = doc.brief.targetDays ?? documentDays(doc)
  const lines: string[] = ['【任务简报（结构化约束，优先于散文期望）】']
  lines.push(`- 目的地：${names.length ? names.join(' → ') : '未确定'}`)
  lines.push(`- 天数：${days !== null ? `${days} 天` : '未确定'}`)
  lines.push(
    `- 每日预算：${doc.brief.budgetPerDay !== null ? `${doc.brief.budgetPerDay} 元` : '未确定'}`,
  )
  lines.push(
    `- 节奏：${doc.brief.pace ? PACE_LABELS[doc.brief.pace] : '未确定'}`,
  )
  lines.push(
    `- 兴趣重点：${doc.brief.interests.length ? doc.brief.interests.join('、') : '未确定'}`,
  )
  if (doc.timing.roughTime) lines.push(`- 大致时间：${doc.timing.roughTime}`)
  if (doc.tripType) lines.push(`- 出行类型：${doc.tripType}`)
  if (doc.notes) lines.push(`- 用户备注：${doc.notes}`)
  return lines.join('\n')
}

/** Compact one-liner for UI chips — same source as AI brief. */
export function formatBriefLineFromDocument(doc: TripDocument): string {
  const parts: string[] = []
  const names = documentCityNames(doc)
  if (names.length) parts.push(names.join(' → '))
  const days = doc.brief.targetDays ?? documentDays(doc)
  if (days !== null) parts.push(`${days} 天`)
  if (doc.timing.roughTime) parts.push(doc.timing.roughTime)
  if (doc.brief.budgetPerDay !== null) {
    parts.push(`预算 ¥${doc.brief.budgetPerDay}/天`)
  }
  if (doc.brief.pace) parts.push(PACE_LABELS[doc.brief.pace])
  if (doc.brief.interests.length) parts.push(doc.brief.interests.join('·'))
  return parts.join(' · ')
}

/** Full trip graph + brief as AI prompt body (not the role instructions). */
export function formatTripDocumentForAi(doc: TripDocument): string {
  const lines: string[] = []
  lines.push(formatBriefBlock(doc))
  lines.push('')
  lines.push('【用户旅行期望】（请重点结合此条推荐）')
  lines.push(doc.notes ? `用户说：${doc.notes}` : '（用户未填写）')
  lines.push('')
  lines.push('【当前行程信息】')
  lines.push(`行程标题：${doc.title || '（未填写）'}`)
  lines.push(...formatTimingForAi(doc))
  if (doc.tripType) {
    lines.push(
      `出行类型：${doc.tripType}（请在行程强度、景点类型和用语风格上适当贴合这一类型）`,
    )
  } else {
    lines.push('出行类型：未指定，可适当给出适合不同人群的建议。')
  }
  lines.push('')
  lines.push('城市列表（按顺序）：')
  documentCityNames(doc).forEach((name, idx) => {
    const c = doc.cities
      .slice()
      .sort((a, b) => a.order - b.order)[idx]
    const loc =
      c?.location && typeof c.location.lat === 'number'
        ? `(${c.location.lat},${c.location.lng})`
        : '(无坐标)'
    lines.push(`- 第${idx + 1} 个城市：${name}，坐标：${loc}`)
  })
  if (!doc.cities.length) lines.push('- （尚未添加城市）')
  lines.push('')
  lines.push('景点列表：')
  const cityById = new Map(doc.cities.map((c) => [c.id, c]))
  doc.spots.forEach((s) => {
    const cityName = cityById.get(s.cityId)?.name ?? '未知城市'
    const kindLabel =
      s.kind === 'hotel' ? '酒店' : s.kind === 'restaurant' ? '餐厅' : '景点'
    lines.push(
      `- ${kindLabel}:${s.name}(城市:${cityName}),坐标:(${s.location.lat},${s.location.lng})`,
    )
    if (s.kind === 'sight') {
      if (s.visitTimeText) lines.push(`  预计时间:${s.visitTimeText}`)
      if (s.guideUrl) lines.push(`  攻略链接:${s.guideUrl}`)
    }
    if (s.kind === 'hotel' && s.price) lines.push(`  价格:${s.price}`)
    if (s.kind === 'restaurant' && s.link) lines.push(`  链接:${s.link}`)
    if (s.innerTransport) lines.push(`  城市内交通:${s.innerTransport}`)
  })
  if (!doc.spots.length) lines.push('- （尚未添加任何景点）')
  lines.push('')
  lines.push('每日行程：')
  const spotById = new Map(doc.spots.map((sp) => [sp.id, sp]))
  doc.dailyPlans
    .slice()
    .sort((a, b) => a.dayIndex - b.dayIndex)
    .forEach((d) => {
      const cityName = cityById.get(d.cityId)?.name ?? '未知城市'
      lines.push(
        `- 第 ${d.dayIndex} 天（${d.date || '日期未填'}），城市：${cityName}`,
      )
      const lodgingName = d.lodging?.name || '（住宿未填）'
      const lodgingAddr = d.lodging?.address || ''
      lines.push(
        `  住宿：${lodgingName}${lodgingAddr ? '，地址：' + lodgingAddr : ''}`,
      )
      if (d.spotOrder.length) {
        const names = d.spotOrder
          .map((sid) => spotById.get(sid)?.name || '已删除景点')
          .join(' -> ')
        lines.push(`  景点顺序：${names}`)
      } else {
        lines.push('  该天尚未安排景点')
      }
    })
  if (!doc.dailyPlans.length) {
    lines.push('- （尚未创建任何每日行程）')
  }
  return lines.join('\n')
}
