/**
 * Visa / official-use itinerary sheet builder.
 *
 * Every field is copied from TripDocument as-is (no invented hotels,
 * flights, or times). Output is a structured sheet + print HTML so the
 * user can save-as-PDF via the browser print dialog.
 */

import type { DailyPlan, Spot, SpotKind } from '../types'
import { resolveDaySpotOrder } from './resolveDayPath'
import {
  documentCityNames,
  documentDays,
  type TripDocument,
} from './tripModel'
import { PACE_LABELS } from './taskBrief'
import { collectTripDocument } from '../store/utils'
import { useTripStore } from '../store'
import { useLogStore } from '../store/logStore'

export interface TripGuideSpotLine {
  name: string
  kindLabel: string
  /** Stored visit duration text only (sight); empty if absent. */
  visitTimeText?: string
  /** Hotel price tag / restaurant link as stored. */
  extra?: string
  /** Free-form note/description as stored. */
  note?: string
  /** Exact stored coordinates when present. */
  lat?: number
  lng?: number
}

export interface TripGuideDay {
  dayIndex: number
  date?: string
  cityName?: string
  lodgingName?: string
  lodgingAddress?: string
  /** Active day path (default or selected branch), resolved in order. */
  spots: TripGuideSpotLine[]
}

export interface TripGuideSheet {
  /** ISO timestamp when the sheet was generated (not trip content). */
  generatedAt: string
  title: string
  titleSource: 'tripTitle' | 'fallback'
  startDate: string
  endDate: string
  dateRangeText: string
  roughTime: string
  tripType: string
  cityRoute: string
  resolvedDays: number | null
  notes: string
  budgetPerDay: number | null
  budgetText: string
  paceLabel: string
  interests: string[]
  days: TripGuideDay[]
  /** Spots in the pool that are not on any day path (transparency). */
  unassignedSpots: TripGuideSpotLine[]
  /** True when the document has no cities and no days — caller should refuse. */
  isEmpty: boolean
}

function kindLabel(kind: SpotKind): string {
  if (kind === 'hotel') return '酒店'
  if (kind === 'restaurant') return '餐厅'
  return '景点'
}

function spotToLine(sp: Spot): TripGuideSpotLine {
  const extra =
    sp.kind === 'hotel'
      ? sp.price
      : sp.kind === 'restaurant'
        ? sp.link
        : undefined
  return {
    name: sp.name,
    kindLabel: kindLabel(sp.kind),
    visitTimeText: sp.kind === 'sight' ? sp.visitTimeText : undefined,
    extra,
    note: sp.description,
    lat: sp.location?.lat,
    lng: sp.location?.lng,
  }
}

function dayToGuideDay(day: DailyPlan, spotsById: Map<string, Spot>, cityName?: string): TripGuideDay {
  const ids = resolveDaySpotOrder(day)
  return {
    dayIndex: day.dayIndex,
    date: day.date,
    cityName,
    lodgingName: day.lodging?.name,
    lodgingAddress: day.lodging?.address,
    spots: ids
      .map((id) => spotsById.get(id))
      .filter((sp): sp is Spot => Boolean(sp))
      .map(spotToLine),
  }
}

function formatDateText(iso: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Build the guide sheet purely from the canonical document.
 * Same names / dates / lodging / order as the app stores them.
 */
export function buildTripGuideSheet(
  doc: TripDocument,
  generatedAt: Date = new Date(),
): TripGuideSheet {
  const cityNames = documentCityNames(doc)
  const cityById = new Map(doc.cities.map((c) => [c.id, c]))
  const spotsById = new Map(doc.spots.map((s) => [s.id, s]))

  const sortedDays = doc.dailyPlans
    .slice()
    .sort((a, b) => a.dayIndex - b.dayIndex)
  const days = sortedDays.map((d) =>
    dayToGuideDay(d, spotsById, cityById.get(d.cityId)?.name),
  )

  const onPlan = new Set<string>()
  for (const d of doc.dailyPlans) {
    for (const id of resolveDaySpotOrder(d)) onPlan.add(id)
    d.spotOrder.forEach((id) => onPlan.add(id))
    d.dayBranches?.forEach((b) => b.spotOrder.forEach((id) => onPlan.add(id)))
  }
  const unassignedSpots = doc.spots
    .filter((sp) => !onPlan.has(sp.id))
    .map(spotToLine)

  const start = formatDateText(doc.timing.startDate)
  const end = formatDateText(doc.timing.endDate)
  const dateRangeText = start && end ? `${start} — ${end}` : (start || end || '未填写')
  const title = doc.title.trim()
  const resolved = documentDays(doc)

  const isEmpty = doc.cities.length === 0 && days.length === 0

  return {
    generatedAt: generatedAt.toISOString(),
    title: title || '旅行行程说明',
    titleSource: title ? 'tripTitle' : 'fallback',
    startDate: doc.timing.startDate,
    endDate: doc.timing.endDate,
    dateRangeText,
    roughTime: doc.timing.roughTime,
    tripType: doc.tripType,
    cityRoute: cityNames.join(' → '),
    resolvedDays: resolved,
    notes: doc.notes,
    budgetPerDay: doc.brief.budgetPerDay,
    budgetText:
      doc.brief.budgetPerDay !== null ? `¥${doc.brief.budgetPerDay}/天` : '',
    paceLabel: doc.brief.pace ? PACE_LABELS[doc.brief.pace] : '',
    interests: doc.brief.interests.slice(),
    days,
    unassignedSpots,
    isEmpty,
  }
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function coordText(lat?: number, lng?: number): string {
  if (typeof lat !== 'number' || typeof lng !== 'number') return ''
  return `(${lat}, ${lng})`
}

/**
 * Self-contained print HTML. Data lines come only from TripGuideSheet.
 * Open in a new tab and use “Save as PDF” for visa attachments.
 */
export function buildTripGuideHtml(sheet: TripGuideSheet): string {
  const esc = escapeHtml
  const metaRows: string[] = []
  metaRows.push(
    `<tr><th>行程名称</th><td>${esc(sheet.title)}${
      sheet.titleSource === 'fallback' ? ' <span class="muted">（未命名行程）</span>' : ''
    }</td></tr>`,
  )
  metaRows.push(
    `<tr><th>出行日期</th><td>${esc(sheet.dateRangeText)}</td></tr>`,
  )
  if (sheet.roughTime) {
    metaRows.push(`<tr><th>大致时间</th><td>${esc(sheet.roughTime)}</td></tr>`)
  }
  if (sheet.cityRoute) {
    metaRows.push(`<tr><th>城市路线</th><td>${esc(sheet.cityRoute)}</td></tr>`)
  }
  if (sheet.resolvedDays !== null) {
    metaRows.push(`<tr><th>天数</th><td>${sheet.resolvedDays} 天</td></tr>`)
  }
  if (sheet.tripType) {
    metaRows.push(`<tr><th>出行类型</th><td>${esc(sheet.tripType)}</td></tr>`)
  }
  if (sheet.budgetText) {
    metaRows.push(`<tr><th>每日预算</th><td>${esc(sheet.budgetText)}</td></tr>`)
  }
  if (sheet.paceLabel) {
    metaRows.push(`<tr><th>节奏</th><td>${esc(sheet.paceLabel)}</td></tr>`)
  }
  if (sheet.interests.length) {
    metaRows.push(
      `<tr><th>兴趣重点</th><td>${esc(sheet.interests.join('、'))}</td></tr>`,
    )
  }
  if (sheet.notes) {
    metaRows.push(
      `<tr><th>备注</th><td class="pre">${esc(sheet.notes)}</td></tr>`,
    )
  }

  const daySections = sheet.days
    .map((d) => {
      const head = [
        `第 ${d.dayIndex} 天`,
        d.date ? formatDateText(d.date) : '',
        d.cityName || '',
      ]
        .filter(Boolean)
        .join(' · ')
      const lodging =
        d.lodgingName || d.lodgingAddress
          ? `<p class="lodging">住宿：${esc(d.lodgingName || '')}${
              d.lodgingAddress ? ` 地址：${esc(d.lodgingAddress)}` : ''
            }</p>`
          : `<p class="lodging muted">住宿：（未填写）</p>`
      const spots =
        d.spots.length > 0
          ? `<ol class="spots">${d.spots
              .map((sp) => {
                const bits = [
                  `<span class="kind">${esc(sp.kindLabel)}</span>`,
                  `<strong>${esc(sp.name)}</strong>`,
                ]
                if (sp.visitTimeText) {
                  bits.push(`<span class="muted">停留：${esc(sp.visitTimeText)}</span>`)
                }
                if (sp.extra) {
                  bits.push(`<span class="muted">${esc(sp.extra)}</span>`)
                }
                const coord = coordText(sp.lat, sp.lng)
                if (coord) bits.push(`<span class="coord">${esc(coord)}</span>`)
                if (sp.note) {
                  bits.push(`<span class="muted pre">${esc(sp.note)}</span>`)
                }
                return `<li>${bits.join(' ')}</li>`
              })
              .join('')}</ol>`
          : `<p class="muted">当日尚未安排景点。</p>`
      return `<section class="day"><h2>${esc(head)}</h2>${lodging}${spots}</section>`
    })
    .join('')

  const unassigned =
    sheet.unassignedSpots.length > 0
      ? `<section class="pool">
          <h2>景点池（尚未编入日程，${sheet.unassignedSpots.length} 项）</h2>
          <ul class="spots">${sheet.unassignedSpots
            .map(
              (sp) =>
                `<li><span class="kind">${esc(sp.kindLabel)}</span> <strong>${esc(sp.name)}</strong>${
                  sp.visitTimeText
                    ? ` <span class="muted">停留：${esc(sp.visitTimeText)}</span>`
                    : ''
                }${
                  coordText(sp.lat, sp.lng)
                    ? ` <span class="coord">${esc(coordText(sp.lat, sp.lng))}</span>`
                    : ''
                }</li>`,
            )
            .join('')}</ul>
        </section>`
      : ''

  const generated = new Date(sheet.generatedAt)
  const generatedLocal = Number.isNaN(generated.getTime())
    ? sheet.generatedAt
    : generated.toLocaleString('zh-CN')

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(sheet.title)} · 行程说明</title>
<style>
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif;
    color: #0f172a;
    font-size: 12px;
    line-height: 1.55;
    margin: 0;
    background: #fff;
  }
  .page { max-width: 720px; margin: 0 auto; padding: 24px 20px 40px; }
  header { border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
  h1 { font-size: 20px; margin: 0 0 6px; letter-spacing: 0.02em; }
  .sub { color: #475569; font-size: 11px; }
  table.meta { width: 100%; border-collapse: collapse; margin: 12px 0 20px; }
  table.meta th, table.meta td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; }
  table.meta th { width: 22%; background: #f8fafc; font-weight: 600; white-space: nowrap; }
  section.day { break-inside: avoid; margin: 0 0 16px; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px; }
  section.day h2, section.pool h2 { font-size: 13px; margin: 0 0 8px; }
  .lodging { margin: 0 0 6px; }
  ol.spots, ul.spots { margin: 0; padding-left: 1.25em; }
  ol.spots li, ul.spots li { margin: 3px 0; }
  .kind { display: inline-block; min-width: 2.5em; color: #0369a1; font-size: 11px; }
  .muted { color: #64748b; font-weight: 400; }
  .pre { white-space: pre-wrap; }
  .coord { color: #94a3b8; font-size: 10px; }
  section.pool { border-top: 1px dashed #cbd5e1; padding-top: 12px; margin-top: 8px; }
  footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e8f0; color: #64748b; font-size: 10px; }
  .toolbar { max-width: 720px; margin: 12px auto 0; padding: 0 20px; }
  .toolbar button {
    appearance: none; border: 0; border-radius: 8px; background: #0284c7; color: #fff;
    font: inherit; font-weight: 600; padding: 10px 16px; cursor: pointer;
  }
  @media print {
    .toolbar { display: none !important; }
    .page { padding: 0; max-width: none; }
    body { font-size: 11.5px; }
  }
</style>
</head>
<body>
  <div class="toolbar"><button type="button" onclick="window.print()">打印 / 另存为 PDF</button></div>
  <div class="page">
    <header>
      <h1>${esc(sheet.title)}</h1>
      <div class="sub">行程说明（数据导出自旅行规划应用，与应用内行程一致）</div>
    </header>
    <table class="meta">${metaRows.join('')}</table>
    ${daySections || '<p class="muted">尚未创建每日行程。</p>'}
    ${unassigned}
    <footer>
      生成时间：${esc(generatedLocal)} | 本文件仅包含应用中已填写的行程信息，不含未填写的航班、证件或个人资料。
    </footer>
  </div>
</body>
</html>`
}

/** Open print dialog in a new window (Save as PDF). */
export function openTripGuidePrint(sheet: TripGuideSheet): boolean {
  if (sheet.isEmpty) return false
  const html = buildTripGuideHtml(sheet)
  const win = window.open('', '_blank', 'noopener,noreferrer,width=900,height=1100')
  if (!win) return false
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  // Give layout a tick, then open print for Save-as-PDF.
  window.setTimeout(() => {
    try {
      win.print()
    } catch {
      /* user can still click the toolbar button */
    }
  }, 250)
  return true
}

export function exportTripGuidePrint(): boolean {
  const doc = collectTripDocument(useTripStore.getState)
  const sheet = buildTripGuideSheet(doc)
  if (sheet.isEmpty) {
    useLogStore.getState().pushLog('当前行程为空，无法导出 PDF 攻略。', 'warn')
    return false
  }
  const ok = openTripGuidePrint(sheet)
  if (!ok) {
    useLogStore.getState().pushLog('无法打开打印窗口（可能被浏览器拦截）。', 'warn')
    return false
  }
  useLogStore.getState().pushLog('已打开行程 PDF 打印页，请在对话框中选择「另存为 PDF」。')
  return true
}
