import { useMemo, useState } from 'react'
import { useTripStore } from '../store'
import {
  INTEREST_OPTIONS,
  MISSING_SLOT_LABELS,
  PACE_OPTIONS,
  missingSlots,
  type TaskBrief,
  type TaskPace,
} from '../lib/taskBrief'
import {
  documentCityNames,
  documentDays,
  formatBriefLineFromDocument,
  selectTripDocument,
} from '../lib/tripModel'
import { inputClass } from './ui'

const DAY_CHOICES = [2, 3, 4, 5, 7]
const BUDGET_CHOICES = [200, 300, 500, 800]

/**
 * Structured constraint strip on the AI card: fill missing brief slots
 * with chips / tiny inputs — no LLM call.
 */
export function TaskBriefBar() {
  // Subscribe to stable references only — never map/slice inside the selector
  // (new array each time → useSyncExternalStore infinite re-render).
  const cities = useTripStore((s) => s.cities)
  const tripStart = useTripStore((s) => s.tripStart)
  const tripEnd = useTripStore((s) => s.tripEnd)
  const dailyPlans = useTripStore((s) => s.dailyPlans)
  const aiBudget = useTripStore((s) => s.aiBudget)
  const taskPace = useTripStore((s) => s.taskPace)
  const taskInterests = useTripStore((s) => s.taskInterests)
  const taskDays = useTripStore((s) => s.taskDays)
  const tripTitle = useTripStore((s) => s.tripTitle)
  const tripType = useTripStore((s) => s.tripType)
  const tripExpectation = useTripStore((s) => s.tripExpectation)
  const tripRoughTime = useTripStore((s) => s.tripRoughTime)
  const spots = useTripStore((s) => s.spots)
  const setTaskPace = useTripStore((s) => s.setTaskPace)
  const toggleTaskInterest = useTripStore((s) => s.toggleTaskInterest)
  const setTaskDays = useTripStore((s) => s.setTaskDays)
  const setAiBudget = useTripStore((s) => s.setAiBudget)
  // null = follow the missing-slot default (open while pace/interests are
  // missing); explicit true/false lets the traveler expand or collapse.
  const [expanded, setExpanded] = useState<boolean | null>(null)

  /** Same TripDocument the AI prompt uses — UI and LLM stay aligned. */
  const doc = useMemo(
    () =>
      selectTripDocument({
        tripTitle,
        tripType,
        tripExpectation,
        tripStart,
        tripEnd,
        taskDays,
        tripRoughTime,
        aiBudget,
        taskPace,
        taskInterests,
        cities,
        spots,
        dailyPlans,
      }),
    [
      tripTitle,
      tripType,
      tripExpectation,
      tripStart,
      tripEnd,
      taskDays,
      tripRoughTime,
      aiBudget,
      taskPace,
      taskInterests,
      cities,
      spots,
      dailyPlans,
    ],
  )

  const brief: TaskBrief = useMemo(
    () => ({
      destination: documentCityNames(doc).length
        ? documentCityNames(doc).join(' → ')
        : null,
      days: documentDays(doc),
      budgetPerDay: doc.brief.budgetPerDay,
      pace: doc.brief.pace,
      interestFocus: doc.brief.interests,
    }),
    [doc],
  )
  const missing = useMemo(() => missingSlots(brief), [brief])

  const line = formatBriefLineFromDocument(doc)
  const needDays = missing.includes('days')
  const needBudget = missing.includes('budget')
  const needPace = missing.includes('pace')
  const needInterest = missing.includes('interest_focus')
  const needDest = missing.includes('destination')
  const tripStartVal = doc.timing.startDate
  const showDetail = expanded ?? (needPace || needInterest)

  return (
    <div className="space-y-2 rounded-xl border border-slate-200/70 bg-slate-50/70 p-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            任务简报
          </div>
          <div className="truncate text-[12px] text-slate-700" title={line}>
            {line || '未填写 — 点击下方标签补齐（不调用 LLM）'}
          </div>
        </div>
        <button
          type="button"
          className="shrink-0 rounded text-[11px] text-slate-400 hover:text-slate-600"
          onClick={() => setExpanded(!showDetail)}
          title={showDetail ? '收起节奏与兴趣设置' : '展开节奏与兴趣设置'}
          aria-expanded={showDetail}
        >
          {showDetail ? '收起' : '编辑'}
        </button>
      </div>

      {needDest && (
        <MissingHint label={MISSING_SLOT_LABELS.destination} hint="请先添加城市" />
      )}

      {needDays && (
        <ChipRow label={MISSING_SLOT_LABELS.days}>
          {DAY_CHOICES.map((d) => (
            <button
              key={d}
              type="button"
              className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800 hover:border-amber-400"
              onClick={() => {
                setTaskDays(d)
                // If start is known and end is missing, extend range so days resolve from dates too.
                if (tripStartVal && !tripEnd) {
                  const end = new Date(tripStartVal)
                  end.setDate(end.getDate() + d - 1)
                  useTripStore.getState().setTripField('tripEnd', end.toISOString().slice(0, 10))
                }
              }}
            >
              {d} 天
            </button>
          ))}
        </ChipRow>
      )}

      {needBudget && (
        <ChipRow label={MISSING_SLOT_LABELS.budget}>
          {BUDGET_CHOICES.map((b) => (
            <button
              key={b}
              type="button"
              className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800 hover:border-amber-400"
              onClick={() => setAiBudget(String(b))}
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
            className={`${inputClass} !w-20 !py-0.5 !text-[11px]`}
            value={aiBudget}
            onChange={(e) => setAiBudget(e.target.value)}
          />
        </ChipRow>
      )}

      {showDetail && (
        <ChipRow label={MISSING_SLOT_LABELS.pace}>
          {PACE_OPTIONS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                brief.pace === p.value
                  ? 'border-teal-400 bg-teal-50 text-teal-800'
                  : needPace
                    ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
              }`}
              onClick={() => setTaskPace(brief.pace === p.value ? '' : (p.value as TaskPace))}
            >
              {p.label}
            </button>
          ))}
        </ChipRow>
      )}

      {showDetail && (
        <ChipRow label={MISSING_SLOT_LABELS.interest_focus}>
          {INTEREST_OPTIONS.map((tag) => {
            const active = brief.interestFocus.includes(tag)
            return (
              <button
                key={tag}
                type="button"
                className={`rounded-full border px-2 py-0.5 text-[11px] transition ${
                  active
                    ? 'border-teal-400 bg-teal-50 text-teal-800'
                    : needInterest
                      ? 'border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
                onClick={() => toggleTaskInterest(tag)}
              >
                {tag}
              </button>
            )
          })}
        </ChipRow>
      )}

      {dailyPlans.length === 0 && !needDays && !tripStartVal && (
        <p className="text-[10px] text-slate-400">
          天数来自「天数」标签（开始页或此处填写）；设定起止日期后会以日期为准。
        </p>
      )}
      {dailyPlans.length === 0 && !needDays && tripStartVal && (
        <p className="text-[10px] text-slate-400">
          天数来自日期范围；也可清除日期后用「天数」标签指定。
        </p>
      )}
    </div>
  )
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-8 shrink-0 text-[11px] font-medium text-slate-500">{label}</span>
      {children}
    </div>
  )
}

function MissingHint({ label, hint }: { label: string; hint: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="w-8 shrink-0 text-[11px] font-medium text-slate-500">{label}</span>
      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">
        {hint}
      </span>
    </div>
  )
}
