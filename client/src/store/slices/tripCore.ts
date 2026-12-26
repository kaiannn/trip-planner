import type { City, DailyPlan, DayBranch, Spot, TransportMode } from '../../types'
import type { AmapPoi } from '../../api/amap'
import { isDuplicateSpot } from '../../lib/geo'
import { deleteImageBlob } from '../../lib/imageStorage'
import { useLogStore } from '../logStore'
import {
  DEMO_CITIES,
  DEMO_DAILY_PLANS,
  DEMO_SPOTS,
  DEMO_TRIP_META,
} from '../../lib/demoData'
import type { SetFn, GetFn } from '../types'
import { uid, convertAmapPois, enrichSpotPhotos } from '../utils'
import { fetchAmapPoiList, pickPoiPhoto } from '../../api/amap'
import { useSettingsStore } from '../settingsStore'
import { allPlannedSpotIds } from '../../lib/resolveDayPath'
import { packSpotsIntoDays, type PackableSpot } from '../../lib/dayPack'
import { effectiveVisitMinutes } from '../../lib/visitTime'
import type { TaskPace } from '../../lib/taskBrief'
import { addDays } from '../../lib/date'
import type { ImportedTrip } from '../../lib/tripImport'
import {
  dateRangeDayCount,
  normalizeTripTiming,
  normalizeStartCities,
  validateStartTrip,
  type StartTripInput,
} from '../../lib/startTrip'

/** empty = no trip; demo = sample loaded; user = real edits (or non-demo data). */
export type TripDataSource = 'empty' | 'demo' | 'user'

function sameOrder(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i])
}

export interface TripCoreState {
  cities: City[]
  spots: Spot[]
  dailyPlans: DailyPlan[]
  tripTitle: string
  tripStart: string
  tripEnd: string
  /** Free-form notes / 旅行期望. Time packing is no longer written here. */
  tripExpectation: string
  tripType: string
  /** Fuzzy period, e.g. “五一前后”. First-class (not buried in expectation). */
  tripRoughTime: string
  autoSeedPending: { city: City; pois: AmapPoi[] } | null
  dataSource: TripDataSource
}

export interface TripCoreActions {
  setTripField: (
    field: keyof Pick<
      TripCoreState,
      'tripTitle' | 'tripStart' | 'tripEnd' | 'tripExpectation' | 'tripType' | 'tripRoughTime'
    >,
    value: string,
  ) => void
  addCity: (name: string, lat?: number, lng?: number) => City
  updateCityLocation: (cityId: string, lat: number, lng: number) => void
  moveCity: (cityId: string, delta: number) => void
  deleteCity: (cityId: string) => void
  addSpot: (spot: Omit<Spot, 'id'>) => boolean
  updateSpot: (spotId: string, patch: Partial<Omit<Spot, 'id'>>) => void
  removeSpot: (spotId: string) => void
  saveDay: (payload: {
    dayIndex: number
    cityId: string
    date?: string
    lodging: { name?: string; address?: string }
    spotOrder: string[]
    transportMode?: string
  }) => void
  deleteDay: (dayId: string) => void
  setDaySpotOrder: (dayId: string, spotOrder: string[]) => void
  reorderDays: (activeDayId: string, overDayId: string) => void
  setSegmentMode: (dayId: string, fromSpotId: string, toSpotId: string, mode: TransportMode) => void
  assignSpotToDay: (spotId: string, dayId: string) => void
  removeSpotFromDay: (spotId: string, dayId: string) => void
  moveSpotBetweenDays: (spotId: string, fromDayId: string, toDayId: string) => void
  /** Decision tree: add a condition branch (clones current active path as start). */
  addDayBranch: (dayId: string, when: string, label: string) => string | null
  removeDayBranch: (dayId: string, branchId: string) => void
  setActiveBranch: (dayId: string, branchId: string | null) => void
  renameDayBranch: (dayId: string, branchId: string, label: string) => void
  /** Append a spot onto the day's active path (default or selected branch). */
  assignSpotToActivePath: (spotId: string, dayId: string) => void
  ensureDaysForDateRange: () => number
  /** Rebuild the day list to match the current trip duration/date inputs. */
  syncDaysToTiming: () => void
  /** Greedy-pack unassigned pool spots into day spotOrders (no LLM). */
  packUnassignedSpots: () => { packed: number; leftover: number; daysTouched: number }
  confirmAutoSeed: () => void
  cancelAutoSeed: () => void
  /** Start page: seed cities + trip meta + task brief without calling LLM. */
  startTrip: (input: StartTripInput) => boolean
  /**
   * Start page save when a trip already exists: sync ordered cities
   * (keep existing ids / spots) and rewrite meta + brief.
   */
  saveStartTrip: (input: StartTripInput) => boolean
  /** Replace the current trip with a validated JSON import. */
  importTrip: (data: ImportedTrip) => void
  loadDemoData: () => void
  clearTrip: () => void
  /** Promote demo → user when the traveler edits the trip. */
  markUserTrip: () => void
}

export const initialTripCoreState: TripCoreState = {
  cities: [],
  spots: [],
  dailyPlans: [],
  tripTitle: '',
  tripStart: '',
  tripEnd: '',
  tripExpectation: '',
  tripType: '',
  tripRoughTime: '',
  autoSeedPending: null,
  dataSource: 'empty',
}

/** Demo spots ship without photos — look them up by name when a Web Service key exists. */
async function fillDemoPhotosByName(set: SetFn, get: GetFn) {
  if (!useSettingsStore.getState().amapWebServiceKey) return
  const cityName = get().cities[0]?.name || '杭州'
  let filled = 0
  for (const sp of get().spots.slice(0, 8)) {
    if (sp.imageUrl || !sp.name.trim()) continue
    try {
      const pois = await fetchAmapPoiList({ city: cityName, keywords: sp.name.trim() })
      if (!pois.length) continue
      const name = sp.name.trim()
      const hit = pois.find((p) => (p.name || '').trim() === name) ?? pois[0]
      const photo = pickPoiPhoto(hit)
      const amapId = hit.id || undefined
      if (!photo && !amapId) continue
      set({
        spots: get().spots.map((x) =>
          x.id === sp.id
            ? { ...x, imageUrl: photo ?? x.imageUrl, amapId: amapId ?? x.amapId }
            : x,
        ),
      })
      filled += 1
    } catch {
      /* skip */
    }
  }
  if (filled) useLogStore.getState().pushLog(`已为 ${filled} 个示例景点补全图片。`)
}

export function createTripCoreActions(set: SetFn, get: GetFn): TripCoreActions {
  const markUserTrip = () => {
    if (get().dataSource === 'demo') set({ dataSource: 'user' })
  }

  /**
   * Make dailyPlans match the current timing inputs. With shrink=true the day
   * list follows the requested count in both directions; with shrink=false it
   * only grows (used by "ensure at least one day" paths).
   */
  const applyDaysSync = (shrink: boolean): number => {
    markUserTrip()
    const s = get()
    const timing = normalizeTripTiming({
      tripStart: s.tripStart,
      tripEnd: s.tripEnd,
      taskDays: s.taskDays,
    })
    const target = timing.taskDays
    const sorted = s.dailyPlans.slice().sort((a, b) => a.dayIndex - b.dayIndex)
    if (!shrink && sorted.length >= target) return sorted.length

    const kept = shrink ? sorted.slice(0, Math.min(sorted.length, target)) : sorted
    const removed = sorted.slice(kept.length)
    const dateFor = (i: number) =>
      timing.tripStart ? addDays(timing.tripStart, i) : undefined
    const nextKept = kept.map((d, i) => ({
      ...d,
      dayIndex: i + 1,
      date: dateFor(i),
    }))
    const cityId = nextKept[nextKept.length - 1]?.cityId ?? s.cities[0]?.id ?? ''
    const newDays: DailyPlan[] = []
    for (let i = nextKept.length; i < target; i++) {
      newDays.push({
        id: uid('day'),
        dayIndex: i + 1,
        date: dateFor(i),
        cityId,
        lodging: {},
        spotOrder: [],
      })
    }

    const nextPlans = [...nextKept, ...newDays]
    set({
      dailyPlans: nextPlans,
      tripStart: timing.tripStart,
      tripEnd: timing.tripEnd,
      taskDays: timing.taskDays,
    })
    if (newDays.length) {
      useLogStore.getState().pushLog(`已按行程天数生成 ${newDays.length} 天日程。`)
    }
    if (removed.length) {
      useLogStore.getState().pushLog(
        `已按行程天数移除 ${removed.length} 天日程；被移除天的景点回到景点池。`,
        'warn',
      )
    }
    if (newDays.length || removed.length) get().bumpMapRedraw()
    return nextPlans.length
  }

  return {
    markUserTrip,

    setTripField: (field, value) => {
      markUserTrip()
      if (field === 'tripStart' || field === 'tripEnd') {
        const s = get()
        if (!value) {
          // Dates are an optional pair; clearing either endpoint clears both.
          set({ tripStart: '', tripEnd: '' })
          applyDaysSync(true)
          return
        }
        if (field === 'tripStart') {
          const days =
            s.taskDays ?? dateRangeDayCount(s.tripStart, s.tripEnd) ?? 1
          const timing = normalizeTripTiming({
            tripStart: value,
            tripEnd: s.tripEnd,
            taskDays: days,
          })
          set({
            tripStart: timing.tripStart,
            tripEnd: timing.tripEnd,
            taskDays: timing.taskDays,
          })
          applyDaysSync(true)
          return
        }
        if (s.tripStart && value < s.tripStart) return
        const days = s.tripStart
          ? (dateRangeDayCount(s.tripStart, value) ?? s.taskDays ?? 1)
          : (s.taskDays ?? 1)
        const timing = normalizeTripTiming({
          tripStart: s.tripStart,
          tripEnd: value,
          taskDays: days,
        })
        set({
          tripStart: timing.tripStart,
          tripEnd: timing.tripEnd,
          taskDays: timing.taskDays,
        })
        applyDaysSync(true)
        return
      }
      set({ [field]: value } as Partial<TripCoreState>)
    },

    addCity: (name, lat, lng) => {
      markUserTrip()
      const city: City = {
        id: uid('city'),
        name: name.trim(),
        order: get().cities.length,
      }
      if (lat !== undefined && lng !== undefined && !Number.isNaN(lat) && !Number.isNaN(lng)) {
        city.location = { lat, lng }
      }
      set((s) => ({ cities: [...s.cities, city] }))
      useLogStore.getState().pushLog(`已添加城市：${city.name}`)
      return city
    },

    updateCityLocation: (cityId, lat, lng) => {
      markUserTrip()
      const city = get().cities.find((c) => c.id === cityId)
      set((s) => ({
        cities: s.cities.map((c) =>
          c.id === cityId ? { ...c, location: { lat, lng } } : c,
        ),
      }))
      if (city) {
        void get().autoSeedPoisForCity({ ...city, location: { lat, lng } })
      }
    },

    moveCity: (cityId, delta) => {
      markUserTrip()
      const cities = [...get().cities]
      const index = cities.findIndex((c) => c.id === cityId)
      if (index === -1) return
      const newIndex = index + delta
      if (newIndex < 0 || newIndex >= cities.length) return
      ;[cities[index], cities[newIndex]] = [cities[newIndex], cities[index]]
      cities.forEach((c, i) => { c.order = i })
      set({ cities })
      get().scheduleAiRefresh()
    },

    deleteCity: (cityId) => {
      markUserTrip()
      set((s) => ({
        cities: s.cities.filter((c) => c.id !== cityId),
        spots: s.spots.filter((sp) => sp.cityId !== cityId),
        dailyPlans: s.dailyPlans.filter((d) => d.cityId !== cityId),
      }))
      useLogStore.getState().pushLog('已删除城市及其关联的景点和行程', 'warn')
      get().scheduleAiRefresh()
    },

    addSpot: (spotData) => {
      markUserTrip()
      const { spots } = get()
      if (isDuplicateSpot(spots, spotData.cityId, spotData.name, spotData.location.lat, spotData.location.lng)) {
        useLogStore.getState().pushLog('该景点在当前城市中已经存在或位置非常接近，已自动跳过重复添加。', 'warn')
        return false
      }
      const spot: Spot = { ...spotData, id: uid('spot') }
      set((s) => ({ spots: [...s.spots, spot] }))
      useLogStore.getState().pushLog(`已添加景点：${spot.name}`)
      get().scheduleAiRefresh()
      return true
    },

    removeSpot: (spotId) => {
      markUserTrip()
      const target = get().spots.find((x) => x.id === spotId)
      if (target?.imageBlobId) {
        void deleteImageBlob(target.imageBlobId).catch(() => {})
      }
      set((s) => ({
        spots: s.spots.filter((x) => x.id !== spotId),
        dailyPlans: s.dailyPlans.map((d) => ({
          ...d,
          spotOrder: d.spotOrder.filter((sid) => sid !== spotId),
          dayBranches: d.dayBranches
            ?.map((b) => ({ ...b, spotOrder: b.spotOrder.filter((id) => id !== spotId) }))
            .filter((b) => b.spotOrder.length > 0),
        })),
      }))
      get().invalidateTrip()
    },

    updateSpot: (spotId, patch) => {
      markUserTrip()
      set((s) => ({
        spots: s.spots.map((x) => (x.id === spotId ? { ...x, ...patch } : x)),
      }))
      get().invalidateTrip()
    },

    saveDay: ({ dayIndex, cityId, date, lodging, spotOrder, transportMode }) => {
      markUserTrip()
      const plans = [...get().dailyPlans]
      const existingIndex = plans.findIndex((d) => d.dayIndex === dayIndex)
      if (existingIndex >= 0) {
        plans[existingIndex] = {
          ...plans[existingIndex],
          cityId,
          date,
          lodging,
          spotOrder,
          transportMode,
          dayBranches: plans[existingIndex].dayBranches,
          activeBranchId: plans[existingIndex].activeBranchId,
          segmentModes: plans[existingIndex].segmentModes,
        }
        useLogStore.getState().pushLog(`已更新第 ${dayIndex} 天行程`)
      } else {
        plans.push({ id: uid('day'), dayIndex, cityId, date, lodging, spotOrder, transportMode })
        useLogStore.getState().pushLog(`已保存第 ${dayIndex} 天行程`)
      }
      set({ dailyPlans: plans })
      get().scheduleAiRefresh()
    },

    deleteDay: (dayId) => {
      markUserTrip()
      const s = get()
      if (!s.dailyPlans.some((d) => d.id === dayId)) return
      if (s.dailyPlans.length <= 1) {
        useLogStore.getState().pushLog('至少保留一天日程。', 'warn')
        return
      }
      const remaining = s.dailyPlans
        .filter((d) => d.id !== dayId)
        .slice()
        .sort((a, b) => a.dayIndex - b.dayIndex)
      set({
        dailyPlans: remaining,
        taskDays: remaining.length,
        ...(s.mapFocusDayId === dayId ? { mapFocusDayId: null } : {}),
      })
      applyDaysSync(true)
      get().scheduleAiRefresh()
    },

    setDaySpotOrder: (dayId, spotOrder) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) return d
          const branchId = d.activeBranchId
          if (!branchId) return { ...d, spotOrder }
          return {
            ...d,
            dayBranches: d.dayBranches?.map((b) =>
              b.id === branchId ? { ...b, spotOrder } : b,
            ),
          }
        }),
      }))
      get().scheduleAiRefresh()
    },

    reorderDays: (activeDayId, overDayId) => {
      markUserTrip()
      if (activeDayId === overDayId) return
      set((s) => {
        const active = s.dailyPlans.find((d) => d.id === activeDayId)
        const over = s.dailyPlans.find((d) => d.id === overDayId)
        if (!active || !over) return s
        return {
          dailyPlans: s.dailyPlans.map((d) => {
            if (d.id === activeDayId) return { ...d, dayIndex: over.dayIndex }
            if (d.id === overDayId) return { ...d, dayIndex: active.dayIndex }
            return d
          }),
        }
      })
      get().bumpMapRedraw()
      // Day order change affects AI prompt context — dirty only, no LLM.
      get().scheduleAiRefresh()
    },

    setSegmentMode: (dayId, fromSpotId, toSpotId, mode) => {
      markUserTrip()
      const key = `${fromSpotId}|${toSpotId}`
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) return d
          const next = { ...(d.segmentModes ?? {}) }
          if (mode === 'driving') { delete next[key] } else { next[key] = mode }
          return { ...d, segmentModes: next }
        }),
      }))
      get().bumpMapRedraw()
    },

    assignSpotToDay: (spotId, dayId) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) {
            return d.spotOrder.includes(spotId)
              ? { ...d, spotOrder: d.spotOrder.filter((id) => id !== spotId) }
              : d
          }
          if (d.spotOrder.includes(spotId)) return d
          return { ...d, spotOrder: [...d.spotOrder, spotId] }
        }),
      }))
      get().invalidateTrip()
    },

    assignSpotToActivePath: (spotId, dayId) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) return d
          const branchId = d.activeBranchId
          if (!branchId) {
            if (d.spotOrder.includes(spotId)) return d
            return { ...d, spotOrder: [...d.spotOrder, spotId] }
          }
          const branches = (d.dayBranches ?? []).map((b) => {
            if (b.id !== branchId) return b
            if (b.spotOrder.includes(spotId)) return b
            return { ...b, spotOrder: [...b.spotOrder, spotId] }
          })
          return { ...d, dayBranches: branches }
        }),
      }))
      get().invalidateTrip()
    },

    removeSpotFromDay: (spotId, dayId) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) return d
          return {
            ...d,
            spotOrder: d.spotOrder.filter((id) => id !== spotId),
            dayBranches: d.dayBranches?.map((b) => ({
              ...b,
              spotOrder: b.spotOrder.filter((id) => id !== spotId),
            })),
          }
        }),
      }))
      get().invalidateTrip()
    },

    addDayBranch: (dayId, when, label) => {
      markUserTrip()
      const day = get().dailyPlans.find((d) => d.id === dayId)
      if (!day) return null
      const branchId = uid('branch')
      const seed = day.activeBranchId
        ? day.dayBranches?.find((b) => b.id === day.activeBranchId)?.spotOrder ?? day.spotOrder
        : day.spotOrder
      const branch: DayBranch = {
        id: branchId,
        when,
        label: label.trim() || when,
        spotOrder: [...seed],
      }
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) =>
          d.id === dayId
            ? {
                ...d,
                dayBranches: [...(d.dayBranches ?? []), branch],
                activeBranchId: branchId,
              }
            : d,
        ),
      }))
      useLogStore.getState().pushLog(`已添加状况「${branch.label}」，可修改该分支计划`)
      get().invalidateTrip()
      return branchId
    },

    removeDayBranch: (dayId, branchId) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id !== dayId) return d
          const branches = (d.dayBranches ?? []).filter((b) => b.id !== branchId)
          return {
            ...d,
            dayBranches: branches.length ? branches : undefined,
            activeBranchId:
              d.activeBranchId === branchId ? null : d.activeBranchId,
          }
        }),
      }))
      get().invalidateTrip()
    },

    setActiveBranch: (dayId, branchId) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) =>
          d.id === dayId ? { ...d, activeBranchId: branchId } : d,
        ),
      }))
      get().invalidateTrip()
    },

    renameDayBranch: (dayId, branchId, label) => {
      markUserTrip()
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) =>
          d.id === dayId
            ? {
                ...d,
                dayBranches: d.dayBranches?.map((b) =>
                  b.id === branchId ? { ...b, label: label.trim() || b.label } : b,
                ),
              }
            : d,
        ),
      }))
      get().invalidateTrip()
    },

    moveSpotBetweenDays: (spotId, fromDayId, toDayId) => {
      markUserTrip()
      if (fromDayId === toDayId) return
      set((s) => ({
        dailyPlans: s.dailyPlans.map((d) => {
          if (d.id === fromDayId) return { ...d, spotOrder: d.spotOrder.filter((id) => id !== spotId) }
          if (d.id === toDayId) return d.spotOrder.includes(spotId) ? d : { ...d, spotOrder: [...d.spotOrder, spotId] }
          return d
        }),
      }))
      get().invalidateTrip()
    },

    ensureDaysForDateRange: () => applyDaysSync(false),

    syncDaysToTiming: () => {
      applyDaysSync(true)
    },

    packUnassignedSpots: () => {
      markUserTrip()
      const s = get()
      const spots = s.spots
      const dailyPlans = s.dailyPlans.slice().sort((a, b) => a.dayIndex - b.dayIndex)

      if (!dailyPlans.length) {
        useLogStore.getState().pushLog('还没有每日行程，无法装箱。请先创建天数或日期范围。', 'warn')
        return { packed: 0, leftover: 0, daysTouched: 0 }
      }

      const assigned = new Set<string>()
      dailyPlans.forEach((d) => allPlannedSpotIds(d).forEach((id) => assigned.add(id)))
      const unassigned = spots.filter((sp) => !assigned.has(sp.id))
      if (!unassigned.length) {
        useLogStore.getState().pushLog('景点池里没有未分配的景点可装箱。')
        return { packed: 0, leftover: 0, daysTouched: 0 }
      }

      const toPackable = (sp: Spot): PackableSpot => ({
        id: sp.id,
        cityId: sp.cityId,
        name: sp.name,
        location: sp.location,
        kind: sp.kind,
        visitMinutes: sp.visitMinutes,
        visitTimeText: sp.kind === 'sight' ? sp.visitTimeText : undefined,
      })
      const byId = new Map(spots.map((sp) => [sp.id, sp]))

      const dayInputs = dailyPlans.map((d) => ({
        dayId: d.id,
        dayIndex: d.dayIndex,
        cityId: d.cityId,
        existing: d.spotOrder
          .map((id) => byId.get(id))
          .filter((sp): sp is Spot => Boolean(sp))
          .map(toPackable),
      }))

      const pace = (s.taskPace || '') as TaskPace | ''
      const result = packSpotsIntoDays(dayInputs, unassigned.map(toPackable), {
        pace,
      })

      let daysTouched = 0
      const nextPlans = dailyPlans.map((d) => {
        const next = result.dayOrders[d.id]
        if (!next || sameOrder(next, d.spotOrder)) return d
        daysTouched++
        // Only rewrite default path — keep dayBranches intact for weather alternatives.
        return { ...d, spotOrder: next }
      })

      if (!daysTouched) {
        useLogStore.getState().pushLog(
          `装箱完成：${result.leftoverIds.length} 个因容量/城市不匹配未能入日（已有顺序未变）。`,
          result.leftoverIds.length ? 'warn' : 'info',
        )
        return { packed: 0, leftover: result.leftoverIds.length, daysTouched: 0 }
      }

      set({ dailyPlans: nextPlans })
      const packed =
        result.dayOrders &&
        Object.values(result.dayOrders).reduce((n, o) => n + o.length, 0) -
          dayInputs.reduce((n, d) => n + d.existing.length, 0)

      // Backfill numeric visitMinutes on newly packed spots from text
      const patched = spots.map((sp) => {
        if (sp.visitMinutes != null) return sp
        const m = effectiveVisitMinutes(sp)
        return { ...sp, visitMinutes: m }
      })
      set({ spots: patched })

      useLogStore.getState().pushLog(
        `已贪心装箱：${Math.max(0, packed)} 个景点入日，覆盖 ${daysTouched} 天；` +
          `${result.leftoverIds.length} 个未入日（可拖拽或改天数后再试）。`,
      )
      get().bumpMapRedraw()
      get().scheduleAiRefresh()
      return {
        packed: Math.max(0, packed),
        leftover: result.leftoverIds.length,
        daysTouched,
      }
    },

    confirmAutoSeed: () => {
      markUserTrip()
      const pending = get().autoSeedPending
      if (!pending) return
      const { city, pois } = pending
      const existing = get().spots
      const { spots, added } = convertAmapPois(pois, city.id, existing, 'spot_amap_seed')
      set({ spots, autoSeedPending: null })
      useLogStore.getState().pushLog(
        added
          ? `已为城市「${city.name}」自动加入 ${added} 个来自高德的候选景点，可在景点池中进一步筛选。`
          : '自动加入高德景点时未发现新的候选点（可能都已存在）。',
      )
      get().scheduleAiRefresh()
      void enrichSpotPhotos(spots, set, get).then((n) => {
        if (n) useLogStore.getState().pushLog(`已为 ${n} 个景点补全图片。`)
      })
    },

    cancelAutoSeed: () => {
      set({ autoSeedPending: null })
      useLogStore.getState().pushLog('已取消自动加入高德景点，你可以稍后在景点池中手动获取。')
    },

    startTrip: (input) => {
      const error = validateStartTrip(input)
      if (error) {
        useLogStore.getState().pushLog(error, 'warn')
        return false
      }
      const cities = normalizeStartCities(input.cities)
      if (!cities.length) return false

      // A new trip must not inherit recommendations or brief fields from the
      // previous one (clear → start, demo → start, etc.).
      get().resetAi()

      // Seed destination list first (order follows input sequence).
      cities.forEach((c) => {
        get().addCity(c.name, c.lat, c.lng)
      })

      set({
        tripTitle: input.tripTitle.trim(),
        tripStart: input.tripStart,
        tripEnd: input.tripEnd,
        // notes only — rough time is tripRoughTime; days are taskDays
        tripExpectation: input.notes.trim(),
        tripType: input.tripType.trim(),
        tripRoughTime: input.roughTime.trim(),
        aiBudget: input.aiBudget.trim(),
        taskPace: input.taskPace,
        taskInterests: input.taskInterests.filter((x) => x.trim()),
        taskDays: input.taskDays,
        dataSource: 'user',
        aiDirty: true,
        startEditOpen: false,
        mapPickMode: null,
        helpOpen: false,
        guideOpen: false,
      })

      // Generating the day list from the chosen count/dates is part of starting
      // a trip; a fresh trip must never land on the map with zero plans.
      get().syncDaysToTiming()

      const names = cities.map((c) => c.name).join(' → ')
      const timeBits: string[] = []
      const timed = get()
      if (timed.tripStart && timed.tripEnd) {
        timeBits.push(`${timed.tripStart} ~ ${timed.tripEnd}`)
      } else if (timed.taskDays) {
        timeBits.push(`约 ${timed.taskDays} 天`)
      }
      if (input.roughTime.trim()) timeBits.push(input.roughTime.trim())
      useLogStore.getState().pushLog(
        `已开始行程：${names}${timeBits.length ? `（${timeBits.join('，')}）` : ''}。行程信息已写入简报，未自动调用 AI。`,
      )
      return true
    },

    saveStartTrip: (input) => {
      const error = validateStartTrip(input)
      if (error) {
        useLogStore.getState().pushLog(error, 'warn')
        return false
      }
      const existing = get().cities
      if (!existing.length) return get().startTrip(input)

      const incoming = normalizeStartCities(input.cities)
      if (!incoming.length) return false

      const byId = new Map(existing.map((c) => [c.id, c]))
      const nextCities: City[] = incoming.map((c, order) => {
        const match = c.id ? byId.get(c.id) : undefined
        const location =
          c.lat !== undefined && c.lng !== undefined
            ? { lat: c.lat, lng: c.lng }
            : match?.location
        return {
          id: match?.id ?? uid('city'),
          name: c.name,
          order,
          ...(location ? { location } : {}),
        }
      })
      const nextIds = new Set(nextCities.map((c) => c.id))
      const removedCityIds = existing
        .filter((c) => !nextIds.has(c.id))
        .map((c) => c.id)

      set((s) => ({
        cities: nextCities,
        spots: removedCityIds.length
          ? s.spots.filter((sp) => !removedCityIds.includes(sp.cityId))
          : s.spots,
        dailyPlans: removedCityIds.length
          ? s.dailyPlans.filter((d) => !removedCityIds.includes(d.cityId))
          : s.dailyPlans,
        tripTitle: input.tripTitle.trim(),
        tripStart: input.tripStart,
        tripEnd: input.tripEnd,
        tripExpectation: input.notes.trim(),
        tripType: input.tripType.trim(),
        tripRoughTime: input.roughTime.trim(),
        aiBudget: input.aiBudget.trim(),
        taskPace: input.taskPace,
        taskInterests: input.taskInterests.filter((x) => x.trim()),
        taskDays: input.taskDays,
        dataSource: 'user',
        aiDirty: true,
        startEditOpen: false,
        mapPickMode: null,
        helpOpen: false,
        guideOpen: false,
      }))

      get().syncDaysToTiming()

      const names = nextCities.map((c) => c.name).join(' → ')
      useLogStore.getState().pushLog(
        `已更新行程信息：${names}。日程已按新的行程天数同步；未自动调用 AI。`,
      )
      if (removedCityIds.length) {
        useLogStore.getState().pushLog(
          `已移除 ${removedCityIds.length} 个未在列表中的城市及其关联景点/日程。`,
          'warn',
        )
      }
      get().scheduleAiRefresh()
      return true
    },

    importTrip: (data) => {
      // Imported trips are the traveler's own data, never the demo flag and
      // never carrying recommendations from the trip that was just replaced.
      get().resetAi()
      set({
        cities: data.cities,
        spots: data.spots,
        dailyPlans: data.dailyPlans,
        tripTitle: data.tripTitle,
        tripStart: data.tripStart,
        tripEnd: data.tripEnd,
        tripExpectation: data.tripExpectation,
        tripType: data.tripType,
        tripRoughTime: data.tripRoughTime,
        aiBudget: data.aiBudget,
        taskPace: data.taskPace,
        taskInterests: data.taskInterests,
        taskDays: data.taskDays,
        dataSource: 'user',
        aiDirty: true,
        autoSeedPending: null,
        startEditOpen: false,
        mapPickMode: null,
        helpOpen: false,
        guideOpen: false,
        dayPlanOpen: false,
        dayPlanEditDayId: null,
        spotDetailSpot: null,
        pendingMapCoords: null,
        pendingMapSuggestedName: null,
        pendingMapSuggestedAddress: null,
        mapFocusDayId: null,
        mapFocusSpotId: null,
        poolCityFilter: '',
      })
      useLogStore.getState().pushLog(
        `已导入行程：${data.cities.length} 个城市、${data.spots.length} 个景点、${data.dailyPlans.length} 天。`,
      )
      get().bumpMapRedraw()
    },

    loadDemoData: () => {
      get().resetAi()
      set({
        cities: [...DEMO_CITIES],
        spots: [...DEMO_SPOTS],
        dailyPlans: DEMO_DAILY_PLANS.map((d) => ({ ...d, spotOrder: [...d.spotOrder] })),
        tripTitle: DEMO_TRIP_META.title,
        tripStart: DEMO_TRIP_META.start,
        tripEnd: DEMO_TRIP_META.end,
        tripExpectation: DEMO_TRIP_META.expectation,
        tripType: DEMO_TRIP_META.type,
        tripRoughTime: '',
        autoSeedPending: null,
        dataSource: 'demo',
        mapFocusDayId: null,
        mapFocusSpotId: null,
        startEditOpen: false,
        mapPickMode: null,
        helpOpen: false,
        guideOpen: false,
        dayPlanOpen: false,
        dayPlanEditDayId: null,
      } as Partial<TripCoreState>)
      useLogStore.getState().pushLog('已加载示例数据：杭州 3 天（仅演示，编辑后会变为你的行程）。')
      get().bumpMapRedraw()
      void enrichSpotPhotos(get().spots, set, get)
      void fillDemoPhotosByName(set, get)
    },

    clearTrip: () => {
      get().resetAi()
      set({
        cities: [],
        spots: [],
        dailyPlans: [],
        tripTitle: '',
        tripStart: '',
        tripEnd: '',
        tripExpectation: '',
        tripType: '',
        tripRoughTime: '',
        autoSeedPending: null,
        dataSource: 'empty',
        mapFocusDayId: null,
        mapFocusSpotId: null,
        startEditOpen: false,
        mapPickMode: null,
        helpOpen: false,
        guideOpen: false,
        dayPlanOpen: false,
        dayPlanEditDayId: null,
        spotDetailSpot: null,
        pendingMapCoords: null,
        pendingMapSuggestedName: null,
        pendingMapSuggestedAddress: null,
      } as Partial<TripCoreState>)
      useLogStore.getState().pushLog('已清空行程数据。')
      get().bumpMapRedraw()
    },
  }
}
