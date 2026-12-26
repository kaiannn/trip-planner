import type { City, DailyPlan, Spot } from '../types'
import type { TaskBrief } from './taskBrief'
import {
  formatTripDocumentForAi,
  selectTripDocument,
  type TripDocument,
} from './tripModel'

/** Legacy shape kept for callers that already hold raw store fields. */
export interface TripContextPayload {
  title: string
  startDate: string
  endDate: string
  travelExpectation: string
  tripType: string
  cities: City[]
  spots: Spot[]
  dailyPlans: DailyPlan[]
}

export interface BuildAiPromptOptions {
  /** Prefer this when available — single canonical source. */
  document?: TripDocument
  /** Fallback: build document from legacy payload + brief inputs. */
  trip?: TripContextPayload
  focusCityId?: string
  budgetPerDay?: number
  focus?: 'all' | 'spots' | 'lodging'
  /** Optional override; when document is given, brief is embedded inside it. */
  brief?: TaskBrief
  plannedDays?: number | null
  roughTime?: string
}

function documentFromLegacy(
  trip: TripContextPayload,
  opts: {
    budgetPerDay?: number
    plannedDays?: number | null
    roughTime?: string
  },
): TripDocument {
  return selectTripDocument({
    tripTitle: trip.title,
    tripType: trip.tripType,
    tripExpectation: trip.travelExpectation,
    tripStart: trip.startDate,
    tripEnd: trip.endDate,
    taskDays: opts.plannedDays ?? null,
    tripRoughTime: opts.roughTime ?? '',
    aiBudget: opts.budgetPerDay ? String(opts.budgetPerDay) : '',
    taskPace: '',
    taskInterests: [],
    cities: trip.cities,
    spots: trip.spots,
    dailyPlans: trip.dailyPlans,
  })
}

/**
 * Build the full LLM user prompt from a TripDocument (or legacy payload).
 * Role instructions stay here; all trip content comes from tripModel.
 */
export function buildAiPrompt({
  document,
  trip,
  focusCityId = '',
  budgetPerDay = 0,
  focus = 'all',
  brief,
  plannedDays,
  roughTime,
}: BuildAiPromptOptions): string {
  let doc: TripDocument
  if (document) {
    doc = document
    if (budgetPerDay > 0 && doc.brief.budgetPerDay === null) {
      doc = {
        ...doc,
        brief: { ...doc.brief, budgetPerDay },
      }
    }
  } else if (trip) {
    doc = documentFromLegacy(trip, { budgetPerDay, plannedDays, roughTime })
    // Prefer explicit brief destination/pacing when provided by older callers.
    if (brief) {
      doc = {
        ...doc,
        timing: {
          ...doc.timing,
          plannedDays: brief.days ?? doc.timing.plannedDays,
        },
        brief: {
          budgetPerDay: brief.budgetPerDay ?? doc.brief.budgetPerDay,
          pace: brief.pace ?? doc.brief.pace,
          interests: brief.interestFocus.length
            ? brief.interestFocus
            : doc.brief.interests,
          targetDays: brief.days ?? doc.brief.targetDays,
        },
      }
    }
  } else {
    doc = documentFromLegacy(
      {
        title: '',
        startDate: '',
        endDate: '',
        travelExpectation: '',
        tripType: '',
        cities: [],
        spots: [],
        dailyPlans: [],
      },
      { budgetPerDay },
    )
  }

  const focusCity = doc.cities.find((c) => c.id === focusCityId)
  const budget = doc.brief.budgetPerDay ?? (budgetPerDay > 0 ? budgetPerDay : null)

  const lines: string[] = []
  lines.push(
    '你是一个旅游规划助手。下面【当前行程信息】与【用户旅行期望】会在每次请求时完整提供，请把它们视为唯一可信上下文；不要假设上下文中没有写明的航班号、精确起飞降落时间等（若用户写在「旅行期望」里则可引用）。',
  )
  lines.push(
    '用户有一个「景点池」，景点类推荐应可进入景点池；住宿单独推荐。若发现日程过紧、过松或可能存在可利用的空档，可用 type="other" 的 items 写 1～3 条简短提示（例如动线优化、休息建议）；不要编造用户未提供的精确时刻表。',
  )
  lines.push('要求：')
  lines.push('1. 只输出 JSON，不要输出任何解释文本。')
  lines.push('2. JSON 顶层结构为 {"sections":[...]}。')
  lines.push(
    '3. sections 每一项结构为：{"id":字符串,"title":字符串,"type":字符串("spots"或"lodging"或"other"),"items":[...]}。',
  )
  lines.push(
    '4. items 每一项结构为：{"title":字符串,"summary":字符串,"detail":字符串,"meta":字符串可选,"lat":数值可选,"lng":数值可选,"guideUrl":字符串可选,"innerTransport":字符串可选,"priceLevel":字符串可选}。',
  )
  lines.push('5. 不要包含 JSON 以外的任何文字，不要使用 markdown。')
  lines.push('')
  lines.push(
    '若简报某项为「未确定」，不要凭空承诺精确数值；可在推荐里给可选方案。',
  )
  lines.push('')
  lines.push(formatTripDocumentForAi(doc))
  lines.push('')
  if (focusCity) {
    lines.push(`重点关注城市：${focusCity.name}`)
  }
  if (budget && budget > 0) {
    lines.push(`用户预期预算：每天约 ${budget} 元人民币。`)
  } else {
    lines.push('用户未提供预算，你可以给出不同价位的选项并简单标注价格等级。')
  }
  lines.push('')
  lines.push(
    '请根据以上信息（尤其旅行期望）返回 sections：1）优先给出「景点推荐」type=spots；2）可为未填住宿的天推荐 type=lodging；3）行程松紧、空档利用、注意事项等用 type=other（每条 item 的 title/summary 力求简短可扫读）。',
  )

  if (focus === 'spots') {
    lines.push('')
    lines.push(
      '【本轮任务】请只输出 type="spots" 的 sections，不要输出 lodging 或 other。',
    )
  } else if (focus === 'lodging') {
    lines.push('')
    lines.push(
      '【本轮任务】请只输出 type="lodging" 的 sections，不要输出 spots 或 other。',
    )
  }

  return lines.join('\n')
}
