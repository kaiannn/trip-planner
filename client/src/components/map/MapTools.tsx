import { useState } from 'react'
import {
  PlaceAutoComplete,
  type PlaceAutoCompleteValue,
} from '../PlaceAutoComplete'

interface Props {
  picking: boolean
  canPick: boolean
  onPlacePick: (place: PlaceAutoCompleteValue) => void
  onStartPick: () => void
  onCancelPick: () => void
}

/** Search + click-to-pick controls floating at the top of the map. */
export function MapTools({
  picking,
  canPick,
  onPlacePick,
  onStartPick,
  onCancelPick,
}: Props) {
  const [value, setValue] = useState('')

  return (
    <div className="absolute left-1/2 top-3 z-30 w-[min(24rem,calc(100%-24px))] -translate-x-1/2">
      {picking ? (
        <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/95 px-3 py-2 text-[12px] font-medium text-sky-900 shadow-lg backdrop-blur">
          <span className="h-2 w-2 animate-pulse rounded-full bg-sky-600" aria-hidden />
          <span>点击地图选择位置</span>
          <span className="text-[11px] font-normal text-sky-700/70">Esc 取消</span>
          <button
            type="button"
            className="ml-auto rounded-md border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-800 transition hover:bg-sky-100"
            onClick={onCancelPick}
          >
            取消
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-lg backdrop-blur">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="ml-1.5 h-4 w-4 shrink-0 text-slate-400"
            aria-hidden
          >
            <path
              fillRule="evenodd"
              d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM2 9a7 7 0 1 1 12.452 4.391l3.328 3.329a.75.75 0 1 1-1.06 1.06l-3.329-3.328A7 7 0 0 1 2 9Z"
              clipRule="evenodd"
            />
          </svg>
          <div className="min-w-0 flex-1 [&_input]:!border-0 [&_input]:!bg-transparent [&_input]:!px-2 [&_input]:!py-1.5 [&_input]:!text-[13px] [&_input]:!shadow-none">
            <PlaceAutoComplete
              value={value}
              onChange={setValue}
              onPick={(place) => {
                onPlacePick(place)
                setValue('')
              }}
              placeholder="搜索地点，加入景点池…"
            />
          </div>
          <button
            type="button"
            className="shrink-0 rounded-lg border border-slate-200 px-2 py-1.5 text-[12px] font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 disabled:pointer-events-none disabled:opacity-40"
            onClick={onStartPick}
            disabled={!canPick}
            title="点击按钮后在地图上点选位置"
          >
            点选添加
          </button>
        </div>
      )}
    </div>
  )
}
