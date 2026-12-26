import { useCallback, useRef, useState } from 'react'
import { useTripStore } from '../store'
import { useSettingsStore } from '../store/settingsStore'
import { useCyclingStore } from '../cycling/store'
import { shortDate } from '../lib/date'

/**
 * Top bar: title, trip name, dates, then text buttons for AI / 骑行路书
 * (same chrome), and settings gear.
 *
 * Easter egg: triple-click the app title to load demo data.
 */
export function Header({ hideTripMeta = false }: { hideTripMeta?: boolean }) {
  const tripTitle = useTripStore((s) => s.tripTitle)
  const tripStart = useTripStore((s) => s.tripStart)
  const tripEnd = useTripStore((s) => s.tripEnd)
  const dataSource = useTripStore((s) => s.dataSource)
  const clearTrip = useTripStore((s) => s.clearTrip)
  const setTripField = useTripStore((s) => s.setTripField)
  const loadDemoData = useTripStore((s) => s.loadDemoData)
  const setStartEditOpen = useTripStore((s) => s.setStartEditOpen)
  const cities = useTripStore((s) => s.cities)
  const setSettingsOpen = useSettingsStore((s) => s.setSettingsOpen)
  const setHelpOpen = useTripStore((s) => s.setHelpOpen)
  const llmApiKey = useSettingsStore((s) => s.llmApiKey)
  const setCyclingOpen = useCyclingStore((s) => s.setOpen)

  // Easter egg: triple-click the title to load demo data
  const clickCountRef = useRef(0)
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleTitleClick = useCallback(() => {
    clickCountRef.current += 1
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current)

    if (clickCountRef.current >= 3) {
      clickCountRef.current = 0
      loadDemoData()
      return
    }

    clickTimerRef.current = setTimeout(() => {
      clickCountRef.current = 0
    }, 800)
  }, [loadDemoData])

  const [dateError, setDateError] = useState<string | null>(null)

  const onStartChange = (value: string) => {
    // The store shifts the return date to keep the current trip length.
    setTripField('tripStart', value)
    setDateError(null)
  }

  const onEndChange = (value: string) => {
    if (!value) {
      setTripField('tripEnd', value)
      setDateError(null)
      return
    }
    // Return must be on or after departure
    if (tripStart && value < tripStart) {
      setDateError(`返程不能早于出发日（${shortDate(tripStart)}）`)
      return
    }
    setTripField('tripEnd', value)
    setDateError(null)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 shadow-sm backdrop-blur-xl">
      <div className="mx-auto max-w-[1600px] px-4 py-3 md:px-6">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1
            className="cursor-default select-none text-xl font-bold tracking-tight text-slate-900 md:text-2xl"
            onClick={handleTitleClick}
            title="连续点击三次加载示例数据（开发彩蛋）"
          >
            旅程攻略
          </h1>
          {dataSource === 'demo' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100/90 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-300/60">
              示例数据
              <button
                type="button"
                className="rounded-full px-1 text-amber-700/80 transition hover:bg-amber-200/80 hover:text-amber-900"
                title="清空示例，回到空白行程"
                onClick={() => {
                  if (window.confirm('退出示例并清空当前行程？此操作不可撤销。')) clearTrip()
                }}
              >
                退出
              </button>
            </span>
          )}
          {!hideTripMeta && (
            <input
              className="min-w-[160px] flex-1 border-0 bg-transparent p-0 text-[14px] font-medium text-slate-500 placeholder:text-slate-400 focus:outline-none focus:ring-0 md:max-w-[420px] md:text-[15px]"
              value={tripTitle}
              onChange={(e) => setTripField('tripTitle', e.target.value)}
              placeholder="给这次行程起个名字…"
              aria-label="行程标题"
            />
          )}
          {!hideTripMeta && (
            <div
              className="inline-flex items-center gap-0.5 rounded-full bg-slate-100/70 px-1.5 py-0.5 text-[12px] font-medium text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
              title="设定出发与返回日期（各选一天；同一天即单日往返）"
            >
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-white/70">
                <span className="text-[11px] text-slate-400">出发</span>
                <span className="text-slate-700">{tripStart ? shortDate(tripStart) : '—'}</span>
                <input
                  type="date"
                  className="sr-only"
                  value={tripStart}
                  onChange={(e) => onStartChange(e.target.value)}
                  aria-label="出发日期"
                />
              </label>
              <span className="text-slate-300" aria-hidden>→</span>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-white/70">
                <span className="text-[11px] text-slate-400">返回</span>
                <span className="text-slate-700">{tripEnd ? shortDate(tripEnd) : '—'}</span>
                <input
                  type="date"
                  className="sr-only"
                  value={tripEnd}
                  min={tripStart || undefined}
                  onChange={(e) => onEndChange(e.target.value)}
                  aria-label="返回日期"
                />
              </label>
              {!tripStart && !tripEnd && (
                <span className="pointer-events-none ml-0.5 text-slate-400">设定日期</span>
              )}
            </div>
          )}
          {!hideTripMeta && dateError && (
            <span className="w-full text-[11px] text-rose-600 sm:w-auto" role="alert">
              {dateError}
            </span>
          )}
          <div className="ml-auto flex items-center gap-2">
            {!hideTripMeta && (cities?.length ?? 0) > 0 && (
              <button
                type="button"
                className="rounded-md border border-slate-200/80 bg-white/60 px-2.5 py-1 text-[12px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-white hover:text-sky-800"
                onClick={() => setStartEditOpen(true)}
                title="返回开始页，修改城市、时间与任务简报"
              >
                编辑信息
              </button>
            )}
            <button
              type="button"
              className="rounded-md border border-slate-200/80 bg-white/60 px-2.5 py-1 text-[12px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-white hover:text-sky-800"
              onClick={() => setCyclingOpen(true)}
              title="打开骑行路书"
            >
              骑行路书
            </button>
            <button
              type="button"
              className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800"
              onClick={() => setHelpOpen(true)}
              title="操作指南"
              aria-label="操作指南"
            >
              <span className="text-[15px] font-semibold leading-none" aria-hidden>
                ?
              </span>
            </button>
            <button
              type="button"
              className="relative flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-200/60 hover:text-slate-800"
              onClick={() => setSettingsOpen(true)}
              title={llmApiKey ? '设置' : '设置（LLM Key 未配置）'}
              aria-label={llmApiKey ? '设置' : '设置（LLM Key 未配置）'}
            >
              {!llmApiKey && (
                <span
                  className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-500"
                  aria-hidden
                />
              )}
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                <path fillRule="evenodd" d="M7.84 1.804A1 1 0 0 1 8.82 1h2.36a1 1 0 0 1 .98.804l.331 1.652a6.993 6.993 0 0 1 1.929 1.115l1.598-.54a1 1 0 0 1 1.186.447l1.18 2.044a1 1 0 0 1-.205 1.251l-1.267 1.113a7.047 7.047 0 0 1 0 2.228l1.267 1.113a1 1 0 0 1 .206 1.25l-1.18 2.045a1 1 0 0 1-1.187.447l-1.598-.54a6.993 6.993 0 0 1-1.929 1.115l-.33 1.652a1 1 0 0 1-.98.804H8.82a1 1 0 0 1-.98-.804l-.331-1.652a6.993 6.993 0 0 1-1.929-1.115l-1.598.54a1 1 0 0 1-1.186-.447l-1.18-2.044a1 1 0 0 1 .205-1.251l1.267-1.114a7.05 7.05 0 0 1 0-2.227L1.821 7.773a1 1 0 0 1-.206-1.25l1.18-2.045a1 1 0 0 1 1.187-.447l1.598.54A6.992 6.992 0 0 1 7.51 3.456l.33-1.652ZM10 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
