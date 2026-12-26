import type {
  City,
  DailyLodging,
  DailyPlan,
  DayBranch,
  Spot,
  SpotKind,
  TransportMode,
} from '../types'
import type { TaskPace } from './taskBrief'
import { isValidIsoDate } from './date'
import { dateRangeDayCount, parseTripExpectation } from './startTrip'

const SPOT_KINDS: SpotKind[] = ['sight', 'hotel', 'restaurant']
const PACES: TaskPace[] = ['relaxed', 'moderate', 'packed']
const TRANSPORT_MODES: TransportMode[] = ['driving', 'walking', 'transit']

/** Store-ready data extracted from an exported trip JSON file. */
export interface ImportedTrip {
  tripTitle: string
  tripStart: string
  tripEnd: string
  tripExpectation: string
  tripType: string
  tripRoughTime: string
  taskDays: number | null
  aiBudget: string
  taskPace: TaskPace | ''
  taskInterests: string[]
  cities: City[]
  spots: Spot[]
  dailyPlans: DailyPlan[]
}

export interface TripImportPreview {
  version: number
  exportedAt: string
  data: ImportedTrip
  warnings: string[]
}

export type TripImportResult =
  | { ok: true; preview: TripImportPreview }
  | { ok: false; error: string }

type UnknownRecord = Record<string, unknown>

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function fail(message: string): never {
  throw new Error(message)
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function requiredString(value: unknown, message: string): string {
  if (typeof value !== 'string' || !value.trim()) fail(message)
  return value
}

function optionalPositiveInt(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  return Math.floor(value)
}

function optionalLocation(value: unknown): { lat: number; lng: number } | undefined {
  if (!isRecord(value)) return undefined
  if (typeof value.lat !== 'number' || typeof value.lng !== 'number') return undefined
  if (!Number.isFinite(value.lat) || !Number.isFinite(value.lng)) return undefined
  return { lat: value.lat, lng: value.lng }
}

function parseCities(raw: unknown[]): City[] {
  return raw.map((value, index) => {
    const label = `第 ${index + 1} 个城市`
    if (!isRecord(value)) fail(`${label}格式不正确。`)
    const id = requiredString(value.id, `${label}缺少 id。`)
    const name = requiredString(value.name, `${label}缺少名称。`)
    const order =
      typeof value.order === 'number' && Number.isFinite(value.order)
        ? value.order
        : index
    const location = optionalLocation(value.location)
    return { id, name, order, ...(location ? { location } : {}) }
  })
}

function parseSpots(raw: unknown[]): Spot[] {
  return raw.map((value, index) => {
    const label = `第 ${index + 1} 个景点`
    if (!isRecord(value)) fail(`${label}格式不正确。`)
    const id = requiredString(value.id, `${label}缺少 id。`)
    const cityId = requiredString(value.cityId, `${label}缺少城市 id。`)
    const name = requiredString(value.name, `${label}缺少名称。`)
    const location = optionalLocation(value.location)
    if (!location) fail(`${label}缺少有效坐标。`)

    const rawKind = value.kind
    const kind: SpotKind =
      rawKind === undefined || rawKind === null
        ? 'sight'
        : SPOT_KINDS.includes(rawKind as SpotKind)
          ? (rawKind as SpotKind)
          : fail(`${label}的类型无法识别：${String(rawKind)}。`)

    const common = {
      id,
      cityId,
      name,
      location,
      ...(optionalString(value.innerTransport)
        ? { innerTransport: value.innerTransport as string }
        : {}),
      ...(optionalString(value.imageUrl)
        ? { imageUrl: value.imageUrl as string }
        : {}),
      ...(optionalString(value.imageBlobId)
        ? { imageBlobId: value.imageBlobId as string }
        : {}),
      ...(optionalString(value.amapId)
        ? { amapId: value.amapId as string }
        : {}),
      ...(optionalString(value.description)
        ? { description: value.description as string }
        : {}),
      ...(optionalPositiveInt(value.visitMinutes)
        ? { visitMinutes: optionalPositiveInt(value.visitMinutes)! }
        : {}),
    }

    if (kind === 'sight') {
      const xhs = Array.isArray(value.xiaohongshuUrls)
        ? value.xiaohongshuUrls.filter((url): url is string => typeof url === 'string')
        : undefined
      return {
        ...common,
        kind: 'sight' as const,
        ...(optionalString(value.guideUrl)
          ? { guideUrl: value.guideUrl as string }
          : {}),
        ...(optionalString(value.visitTimeText)
          ? { visitTimeText: value.visitTimeText as string }
          : {}),
        ...(optionalString(value.videoUrl)
          ? { videoUrl: value.videoUrl as string }
          : {}),
        ...(xhs && xhs.length ? { xiaohongshuUrls: xhs } : {}),
      }
    }
    if (kind === 'hotel') {
      return {
        ...common,
        kind: 'hotel' as const,
        ...(optionalString(value.price) ? { price: value.price as string } : {}),
      }
    }
    return {
      ...common,
      kind: 'restaurant' as const,
      ...(optionalString(value.link) ? { link: value.link as string } : {}),
    }
  })
}

function parseStringList(
  value: unknown,
  message: string,
): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    fail(message)
  }
  return value.slice() as string[]
}

function parseLodging(value: unknown): DailyLodging {
  if (!isRecord(value)) return {}
  const name = optionalString(value.name)
  const address = optionalString(value.address)
  return {
    ...(name !== undefined ? { name } : {}),
    ...(address !== undefined ? { address } : {}),
  }
}

function parseBranches(value: unknown, dayIndex: number): DayBranch[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) fail(`第 ${dayIndex} 天的备选方案格式不正确。`)
  return value.map((item, index) => {
    const label = `第 ${dayIndex} 天的第 ${index + 1} 个备选方案`
    if (!isRecord(item)) fail(`${label}格式不正确。`)
    const id = requiredString(item.id, `${label}缺少 id。`)
    const when = requiredString(item.when, `${label}缺少触发条件。`)
    const branchLabel =
      typeof item.label === 'string' && item.label.trim()
        ? item.label
        : when
    const spotOrder = parseStringList(
      item.spotOrder,
      `${label}的景点列表格式不正确。`,
    )
    return { id, when, label: branchLabel, spotOrder }
  })
}

function parseSegmentModes(value: unknown): Record<string, TransportMode> | undefined {
  if (!isRecord(value)) return undefined
  const out: Record<string, TransportMode> = {}
  for (const [key, mode] of Object.entries(value)) {
    if (TRANSPORT_MODES.includes(mode as TransportMode)) {
      out[key] = mode as TransportMode
    }
  }
  return Object.keys(out).length ? out : undefined
}

function parseDailyPlans(raw: unknown[]): DailyPlan[] {
  return raw.map((value, index) => {
    const label = `第 ${index + 1} 天日程`
    if (!isRecord(value)) fail(`${label}格式不正确。`)
    const id = requiredString(value.id, `${label}缺少 id。`)
    const cityId = requiredString(value.cityId, `${label}缺少城市 id。`)
    const dayIndex = optionalPositiveInt(value.dayIndex)
    if (dayIndex === undefined) fail(`${label}缺少有效天数序号。`)
    const spotOrder = parseStringList(
      value.spotOrder,
      `${label}的景点列表格式不正确。`,
    )
    const date =
      typeof value.date === 'string' && isValidIsoDate(value.date)
        ? value.date
        : undefined
    const activeBranchId =
      value.activeBranchId === null
        ? null
        : optionalString(value.activeBranchId)
    const segmentModes = parseSegmentModes(value.segmentModes)
    const dayBranches = parseBranches(value.dayBranches, dayIndex)

    return {
      id,
      dayIndex,
      cityId,
      lodging: parseLodging(value.lodging),
      spotOrder,
      ...(date ? { date } : {}),
      ...(optionalString(value.transportMode)
        ? { transportMode: value.transportMode as string }
        : {}),
      ...(segmentModes ? { segmentModes } : {}),
      ...(dayBranches && dayBranches.length ? { dayBranches } : {}),
      ...(activeBranchId !== undefined ? { activeBranchId } : {}),
    }
  })
}

function warnAboutImages(spots: Spot[], warnings: string[]) {
  const localImages = spots.filter((spot) => spot.imageBlobId).length
  if (localImages) {
    warnings.push(
      `有 ${localImages} 个景点使用本地上传图片；图片文件不在 JSON 里，换设备后可能只显示占位图。`,
    )
  }
}

/**
 * Validate and normalize an exported trip JSON document.
 * Accepts v1 flat exports and v2 exports with a canonical `trip` document.
 */
export function parseTripImport(raw: unknown): TripImportResult {
  try {
    if (!isRecord(raw)) fail('文件不是有效的行程 JSON。')
    const version = raw.version
    if (version !== 1 && version !== 2) {
      fail(
        version === undefined
          ? '缺少导出版本号。'
          : `不支持的导出版本：${String(version)}。`,
      )
    }

    const tripDoc = version === 2 && isRecord(raw.trip) ? raw.trip : null
    const docHasArrays =
      tripDoc &&
      Array.isArray(tripDoc.cities) &&
      Array.isArray(tripDoc.spots) &&
      Array.isArray(tripDoc.dailyPlans)
    const source: UnknownRecord = docHasArrays ? tripDoc : raw
    if (
      !Array.isArray(source.cities) ||
      !Array.isArray(source.spots) ||
      !Array.isArray(source.dailyPlans)
    ) {
      fail('缺少城市、景点或日程数据。')
    }

    const cities = parseCities(source.cities)
    const spots = parseSpots(source.spots)
    const dailyPlans = parseDailyPlans(source.dailyPlans)
    if (!cities.length && !spots.length && !dailyPlans.length) {
      fail('文件里没有可导入的行程数据。')
    }

    const timing =
      tripDoc && isRecord(tripDoc.timing) ? tripDoc.timing : null
    const brief = tripDoc && isRecord(tripDoc.brief) ? tripDoc.brief : null
    const flatExpectation = optionalString(raw.tripExpectation) ?? ''
    const v1Expectation =
      version === 1
        ? parseTripExpectation(flatExpectation)
        : { roughTime: '', notes: flatExpectation }

    const rawStart =
      optionalString(timing?.startDate) ??
      optionalString(raw.tripStart) ??
      ''
    const rawEnd =
      optionalString(timing?.endDate) ??
      optionalString(raw.tripEnd) ??
      ''
    const tripStart = isValidIsoDate(rawStart) ? rawStart : ''
    const tripEnd = isValidIsoDate(rawEnd) ? rawEnd : ''

    const plannedDays =
      optionalPositiveInt(timing?.plannedDays) ??
      optionalPositiveInt(brief?.targetDays) ??
      null
    const dateDays = dateRangeDayCount(tripStart, tripEnd)
    const taskDays =
      plannedDays ??
      (dailyPlans.length || dateDays || null)

    const budget = optionalPositiveInt(brief?.budgetPerDay)
    const rawPace = optionalString(brief?.pace)
    const taskPace =
      rawPace && PACES.includes(rawPace as TaskPace)
        ? (rawPace as TaskPace)
        : ''
    const rawInterests = brief?.interests
    const taskInterests = Array.isArray(rawInterests)
      ? rawInterests
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
      : []

    const warnings = [
      '骑行路书单独存储，不包含在 JSON 中；本次导入不会改动它。',
    ]
    warnAboutImages(spots, warnings)
    if (version === 1) {
      warnings.push('这是早期 v1 导出格式，任务简报中的预算、节奏和兴趣可能没有恢复。')
    }

    return {
      ok: true,
      preview: {
        version,
        exportedAt: optionalString(raw.exportedAt) ?? '',
        warnings,
        data: {
          tripTitle:
            optionalString(tripDoc?.title) ??
            optionalString(raw.tripTitle) ??
            '',
          tripStart,
          tripEnd,
          tripExpectation:
            optionalString(tripDoc?.notes) ?? v1Expectation.notes,
          tripType:
            optionalString(tripDoc?.tripType) ??
            optionalString(raw.tripType) ??
            '',
          tripRoughTime:
            optionalString(timing?.roughTime) ?? v1Expectation.roughTime,
          taskDays,
          aiBudget: budget ? String(budget) : '',
          taskPace,
          taskInterests,
          cities,
          spots,
          dailyPlans,
        },
      },
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : '导入文件解析失败。',
    }
  }
}
