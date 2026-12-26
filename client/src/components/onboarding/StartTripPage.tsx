import { useMemo, useState, type FormEvent } from 'react'
import { useTripStore } from '../../store'
import { PlaceAutoComplete, type PlaceAutoCompleteValue } from '../PlaceAutoComplete'
import {
  INTEREST_OPTIONS,
  PACE_OPTIONS,
  type TaskPace,
} from '../../lib/taskBrief'
import {
  dateRangeDayCount,
  needsDaysHint,
  normalizeStartCities,
  normalizeTripTiming,
  validateStartTrip,
  type StartTripCityInput,
} from '../../lib/startTrip'
import {
  documentDays,
  parseRoughFromExpectation,
  selectTripDocument,
} from '../../lib/tripModel'
import { Btn, inputClass } from '../ui'

const DAY_CHOICES = [2, 3, 4, 5, 7, 10]
const BUDGET_CHOICES = [200, 300, 500, 800]
const TRIP_TYPE_CHOICES = ['情侣', '亲子', '朋友', '独自', '家庭'] as const

function readInitialForm(editMode: boolean): {
  cityList: StartTripCityInput[]
  title: string
  taskDays: number | null
  roughTime: string
  tripStart: string
  tripEnd: string
  tripType: string
  aiBudget: string
  taskPace: TaskPace | ''
  taskInterests: string[]
  notes: string
} {
  const s = useTripStore.getState()
  if (!editMode) {
    return {
      cityList: [{ name: '' }],
      title: '',
      taskDays: null,
      roughTime: '',
      tripStart: '',
      tripEnd: '',
      tripType: '',
      aiBudget: '',
      taskPace: '',
      taskInterests: [],
      notes: '',
    }
  }
  const doc = selectTripDocument({
    tripTitle: s.tripTitle,
    tripType: s.tripType,
    tripExpectation: s.tripExpectation,
    tripStart: s.tripStart,
    tripEnd: s.tripEnd,
    taskDays: s.taskDays,
    tripRoughTime: s.tripRoughTime,
    aiBudget: s.aiBudget,
    taskPace: s.taskPace,
    taskInterests: s.taskInterests,
    cities: s.cities,
    spots: s.spots,
    dailyPlans: s.dailyPlans,
  })
  return {
    cityList: doc.cities
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((c) => ({
        id: c.id,
        name: c.name,
        lat: c.location?.lat,
        lng: c.location?.lng,
      })),
    title: doc.title,
    taskDays: documentDays(doc),
    roughTime: doc.timing.roughTime || parseRoughFromExpectation(s.tripExpectation),
    tripStart: doc.timing.startDate,
    tripEnd: doc.timing.endDate,
    tripType: doc.tripType,
    aiBudget: doc.brief.budgetPerDay !== null ? String(doc.brief.budgetPerDay) : (s.aiBudget ?? ''),
    taskPace: doc.brief.pace ?? '',
    taskInterests: doc.brief.interests,
    notes: doc.notes,
  }
}

/**
 * Full-page start / edit screen for trip meta + task brief.
 * - Empty trip: create mode (App swaps map out entirely).
 * - Header「编辑信息」: edit mode — save keeps spots/days, syncs cities.
 * Demo load is intentionally not shown here — Header triple-click easter egg only.
 */
export function StartTripPage({ editMode = false }: { editMode?: boolean }) {
  const startTrip = useTripStore((s) => s.startTrip)
  const saveStartTrip = useTripStore((s) => s.saveStartTrip)
  const setStartEditOpen = useTripStore((s) => s.setStartEditOpen)

  const [initial] = useState(() => readInitialForm(editMode))
  const [cityList, setCityList] = useState<StartTripCityInput[]>(
    initial.cityList.length ? initial.cityList : [{ name: '' }],
  )
  const [title, setTitle] = useState(initial.title)
  const [taskDays, setTaskDays] = useState<number | null>(initial.taskDays)
  const [roughTime, setRoughTime] = useState(initial.roughTime)
  const [tripStart, setTripStart] = useState(initial.tripStart)
  const [tripEnd, setTripEnd] = useState(initial.tripEnd)
  const [tripType, setTripType] = useState(initial.tripType)
  const [aiBudget, setAiBudget] = useState(initial.aiBudget)
  const [taskPace, setTaskPace] = useState<TaskPace | ''>(initial.taskPace)
  const [taskInterests, setTaskInterests] = useState<string[]>(
    initial.taskInterests,
  )
  const [notes, setNotes] = useState(initial.notes)
  const [error, setError] = useState<string | null>(null)

  const hintDays = useMemo(
    () =>
      needsDaysHint({
        cities: cityList,
        tripTitle: title,
        tripStart,
        tripEnd,
        taskDays,
        roughTime,
        tripType,
        notes,
        aiBudget,
        taskPace,
        taskInterests,
      }),
    [
      cityList,
      title,
      tripStart,
      tripEnd,
      taskDays,
      roughTime,
      tripType,
      notes,
      aiBudget,
      taskPace,
      taskInterests,
    ],
  )

  const updateCity = (index: number, patch: Partial<StartTripCityInput>) => {
    setCityList((list) =>
      list.map((c, i) => (i === index ? { ...c, ...patch } : c)),
    )
  }

  const addCityRow = () => setCityList((list) => [...list, { name: '' }])

  const removeCityRow = (index: number) => {
    setCityList((list) =>
      list.length <= 1 ? [{ name: '' }] : list.filter((_, i) => i !== index),
    )
  }

  const moveCityRow = (index: number, delta: number) => {
    setCityList((list) => {
      const next = [...list]
      const j = index + delta
      if (j < 0 || j >= next.length) return list
      ;[next[index], next[j]] = [next[j], next[index]]
      return next
    })
  }

  // Number of days drives the generated date list; dates can also drive the
  // count when no explicit number is set. Keep the form fields in sync live.
  const updateDays = (next: number | null) => {
    setError(null)
    setTaskDays(next)
    if (next === null) return
    const timing = normalizeTripTiming({
      tripStart,
      tripEnd,
      taskDays: next,
    })
    setTripStart(timing.tripStart)
    setTripEnd(timing.tripEnd)
  }

  const updateStartDate = (value: string) => {
    setError(null)
    if (!value) {
      // Dates are an optional pair; clearing either endpoint clears the range.
      setTripStart('')
      setTripEnd('')
      return
    }
    if (taskDays === null) {
      setTripStart(value)
      if (tripEnd && value > tripEnd) setTripEnd(value)
      return
    }
    const timing = normalizeTripTiming({
      tripStart: value,
      tripEnd,
      taskDays,
    })
    setTripStart(timing.tripStart)
    setTripEnd(timing.tripEnd)
  }

  const updateEndDate = (value: string) => {
    setError(null)
    if (!value) {
      setTripStart('')
      setTripEnd('')
      return
    }
    if (tripStart && value < tripStart) {
      setError('返程日期不能早于出发日期。')
      return
    }
    if (tripStart) {
      const days = dateRangeDayCount(tripStart, value) ?? 1
      const timing = normalizeTripTiming({
        tripStart,
        tripEnd: value,
        taskDays: days,
      })
      setTripStart(timing.tripStart)
      setTripEnd(timing.tripEnd)
      setTaskDays(timing.taskDays)
      return
    }
    if (taskDays !== null) {
      const timing = normalizeTripTiming({
        tripStart: '',
        tripEnd: value,
        taskDays,
      })
      setTripStart(timing.tripStart)
      setTripEnd(timing.tripEnd)
      return
    }
    setTripEnd(value)
  }

  const toggleInterest = (tag: string) => {
    setTaskInterests((list) =>
      list.includes(tag) ? list.filter((x) => x !== tag) : [...list, tag],
    )
  }

  const applyStart = (e: FormEvent) => {
    e.preventDefault()
    const payload = {
      cities: cityList,
      tripTitle: title,
      tripStart,
      tripEnd,
      taskDays,
      roughTime,
      tripType,
      notes,
      aiBudget,
      taskPace,
      taskInterests,
    }
    const err = validateStartTrip(payload)
    if (err) {
      setError(err)
      return
    }
    if (!normalizeStartCities(cityList).some((c) => c.name.trim())) {
      setError('请至少填写一个城市。')
      return
    }
    setError(null)
    if (editMode) {
      saveStartTrip(payload)
    } else {
      startTrip(payload)
    }
  }

  const cancelEdit = () => setStartEditOpen(false)

  const expectationPreview = (() => {
    const bits: string[] = []
    if (taskDays !== null || roughTime.trim()) {
      const timeParts: string[] = []
      if (taskDays !== null && taskDays > 0) timeParts.push(`约 ${taskDays} 天`)
      if (roughTime.trim()) timeParts.push(roughTime.trim())
      bits.push(`时间：${timeParts.join('，')}`)
    }
    if (notes.trim()) bits.push(notes.trim())
    return bits.join(' · ')
  })()

  const chipClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-[13px] leading-tight transition ${
      active
        ? 'border-teal-400 bg-teal-50 font-medium text-teal-800 shadow-sm shadow-teal-500/10'
        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
    }`

  const labelClass = 'text-[13px] font-medium text-slate-700'

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-gradient-to-b from-sky-50/90 via-slate-50 to-slate-100">
      {/* Mobile: stack + scroll. Desktop: two columns, no page scroll. */}
      <div className="min-h-0 flex-1 overflow-y-auto md:overflow-hidden">
        <div className="mx-auto flex h-full w-full max-w-5xl flex-col justify-center gap-5 px-5 py-6 md:px-8 md:py-6">
          <header className="shrink-0 space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.2em] text-sky-700/80">
              {editMode ? '编辑信息' : '开始规划'}
            </p>
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight text-slate-900 md:text-[2rem]">
                {editMode ? '调整这次旅行' : '这次想怎么走？'}
              </h1>
              <p className="max-w-md text-[13px] leading-relaxed text-slate-500 md:text-sm">
                {editMode
                  ? '修改城市、时间与简报。保存后回到地图；已有景点与日程会保留（删掉的城市会连带删除其景点）。'
                  : '城市与时间可以先模糊填写；预算、节奏等简报会一并写入，不会自动调用 AI。'}
              </p>
            </div>
          </header>

          <form
            onSubmit={applyStart}
            className="grid min-h-0 shrink-0 gap-x-10 gap-y-6 rounded-3xl border border-slate-200/70 bg-white p-6 shadow-xl shadow-slate-900/5 md:grid-cols-2 md:p-8"
          >
            {/* Left: where + when */}
            <div className="flex min-w-0 flex-col gap-6">
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-slate-900">
                    <StepBadge n={1} />
                    目的地
                    <span className="text-[12px] font-normal text-slate-400">
                      按顺序，可多城
                    </span>
                  </h2>
                  <Btn
                    type="button"
                    variant="ghost"
                    className="!px-2.5 !py-1 !text-[13px]"
                    onClick={addCityRow}
                  >
                    + 加城市
                  </Btn>
                </div>
                {/* Cap list height so extra cities don't force page scroll. */}
                <ul className="max-h-[9.5rem] space-y-2 overflow-y-auto pr-0.5">
                  {cityList.map((city, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span
                        className="w-6 shrink-0 text-center text-[12px] font-medium text-slate-400"
                        aria-hidden
                      >
                        {i + 1}
                      </span>
                      <PlaceAutoComplete
                        value={city.name}
                        onChange={(name) => updateCity(i, { name })}
                        onPick={(v: PlaceAutoCompleteValue) =>
                          updateCity(i, {
                            name: v.name,
                            lat: v.lat,
                            lng: v.lng,
                          })
                        }
                        placeholder={i === 0 ? '例如：杭州' : '下一站…'}
                        className="min-w-0 flex-1 [&_input]:!py-2 [&_input]:!text-[14px]"
                      />
                      <div className="flex shrink-0 flex-col">
                        <button
                          type="button"
                          className="rounded px-1 text-[11px] leading-none text-slate-400 hover:text-slate-600 disabled:opacity-30"
                          onClick={() => moveCityRow(i, -1)}
                          disabled={i === 0}
                          title="上移"
                          aria-label={`上移 ${city.name || i + 1}`}
                        >
                          ▲
                        </button>
                        <button
                          type="button"
                          className="rounded px-1 text-[11px] leading-none text-slate-400 hover:text-slate-600 disabled:opacity-30"
                          onClick={() => moveCityRow(i, 1)}
                          disabled={i === cityList.length - 1}
                          title="下移"
                          aria-label={`下移 ${city.name || i + 1}`}
                        >
                          ▼
                        </button>
                      </div>
                      <button
                        type="button"
                        className="shrink-0 rounded-md px-2 py-1.5 text-[14px] text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        onClick={() => removeCityRow(i)}
                        title="移除"
                        aria-label={`移除第 ${i + 1} 个城市`}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="space-y-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-slate-900">
                  <StepBadge n={2} />
                  时间
                  <span className="text-[12px] font-normal text-slate-400">
                    填天数自动生成日程，日期可留空
                  </span>
                </h2>
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>天数</span>
                    {DAY_CHOICES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        className={chipClass(taskDays === d)}
                        onClick={() => updateDays(d)}
                      >
                        {d} 天
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      placeholder="自定义"
                      aria-label="自定义天数"
                      className={`${inputClass} !w-16 !py-1.5 !text-[13px]`}
                      value={taskDays ?? ''}
                      onChange={(e) => {
                        const v = e.target.value
                        if (!v) {
                          updateDays(null)
                          return
                        }
                        const n = Number.parseInt(v, 10)
                        updateDays(Number.isFinite(n) && n > 0 ? n : null)
                      }}
                      onBlur={() => {
                        if (taskDays !== null) return
                        const fallback = dateRangeDayCount(tripStart, tripEnd) ?? 1
                        updateDays(fallback)
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>大致</span>
                    <input
                      className={`${inputClass} min-w-[10rem] flex-1 !py-2 !text-[14px]`}
                      value={roughTime}
                      onChange={(e) => setRoughTime(e.target.value)}
                      placeholder="例如：五一前后、10 月初、暑假"
                      aria-label="大致时间"
                      autoComplete="off"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>确定</span>
                    <label className="inline-flex items-center gap-1.5 text-[13px] text-slate-600">
                      出发
                      <input
                        type="date"
                        className={`${inputClass} !w-auto !py-1.5 !text-[13px]`}
                        value={tripStart}
                        onChange={(e) => updateStartDate(e.target.value)}
                        aria-label="出发日期（可选）"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[13px] text-slate-600">
                      返回
                      <input
                        type="date"
                        className={`${inputClass} !w-auto !py-1.5 !text-[13px]`}
                        value={tripEnd}
                        min={tripStart || undefined}
                        onChange={(e) => updateEndDate(e.target.value)}
                        aria-label="返回日期（可选）"
                      />
                    </label>
                    <span className="text-[12px] text-slate-400">可选</span>
                  </div>
                </div>
                {hintDays && (
                  <p className="rounded-lg bg-sky-50 px-3 py-1.5 text-[12px] text-sky-800 ring-1 ring-sky-200/70">
                    未填天数时先按 1 天处理；填天数即可自动生成每一天的日期，之后可随时修改。
                  </p>
                )}
              </section>

              <section className="grid grid-cols-2 gap-3">
                <label className={`flex min-w-0 flex-col gap-1.5 ${labelClass}`}>
                  行程名称
                  <input
                    className={`${inputClass} !py-2 !text-[14px]`}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="例如：江南春日"
                    autoComplete="off"
                  />
                </label>
                <label className={`flex min-w-0 flex-col gap-1.5 ${labelClass}`}>
                  出行类型
                  <select
                    className={`${inputClass} !py-2 !text-[14px]`}
                    value={tripType}
                    onChange={(e) => setTripType(e.target.value)}
                  >
                    <option value="">未指定</option>
                    {TRIP_TYPE_CHOICES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </section>
            </div>

            {/* Right: brief + submit */}
            <div className="flex min-w-0 flex-col gap-6">
              <section className="flex min-h-0 flex-1 flex-col gap-4 rounded-2xl border border-slate-200/60 bg-slate-50/80 p-5">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-slate-900">
                  <StepBadge n={3} />
                  任务简报
                  <span className="text-[12px] font-normal text-slate-400">
                    可选，影响 AI 与装箱
                  </span>
                </h2>
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>预算</span>
                    {BUDGET_CHOICES.map((b) => (
                      <button
                        key={b}
                        type="button"
                        className={chipClass(aiBudget === String(b))}
                        onClick={() =>
                          setAiBudget(aiBudget === String(b) ? '' : String(b))
                        }
                      >
                        ¥{b}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={0}
                      step={50}
                      placeholder="自定义"
                      aria-label="每日预算"
                      className={`${inputClass} !w-20 !py-1.5 !text-[13px]`}
                      value={aiBudget}
                      onChange={(e) => setAiBudget(e.target.value)}
                    />
                    <span className="text-[12px] text-slate-400">/天</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>节奏</span>
                    {PACE_OPTIONS.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        className={chipClass(taskPace === p.value)}
                        onClick={() =>
                          setTaskPace(taskPace === p.value ? '' : p.value)
                        }
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`${labelClass} w-10 shrink-0`}>兴趣</span>
                    {INTEREST_OPTIONS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className={chipClass(taskInterests.includes(tag))}
                        onClick={() => toggleInterest(tag)}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                  <label className={`block ${labelClass}`}>
                    备注
                    <textarea
                      className={`${inputClass} mt-1.5 min-h-[4rem] resize-none !py-2 !text-[14px]`}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="想住湖边、预算敏感、必须去某家店…"
                      rows={2}
                    />
                  </label>
                  {expectationPreview && (
                    <p className="line-clamp-2 rounded-xl bg-white px-3 py-2 text-[12px] leading-relaxed text-slate-500 ring-1 ring-slate-200/80">
                      将写入旅行期望：{expectationPreview.replace(/\n/g, ' · ')}
                    </p>
                  )}
                </div>
              </section>

              <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-slate-200/70 pt-4">
                <Btn
                  type="submit"
                  variant="primary"
                  disabled={!cityList.some((c) => c.name.trim())}
                  className="!px-6 !py-2.5 !text-[14px] font-semibold"
                >
                  {editMode ? '保存修改' : '开始规划'}
                </Btn>
                {editMode && (
                  <Btn
                    type="button"
                    variant="secondary"
                    className="!px-4 !py-2 !text-[13px]"
                    onClick={cancelEdit}
                  >
                    取消
                  </Btn>
                )}
                <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-slate-500">
                  {editMode
                    ? '取消不会改动当前行程。'
                    : '进入地图后可用 AI 推荐或高德 POI 补充景点。'}
                </p>
              </div>
              {error && (
                <p className="text-[13px] text-rose-600" role="alert">
                  {error}
                </p>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

function StepBadge({ n }: { n: number }) {
  return (
    <span
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-600/10 text-[12px] font-bold text-sky-700 ring-1 ring-sky-600/20"
      aria-hidden
    >
      {n}
    </span>
  )
}
