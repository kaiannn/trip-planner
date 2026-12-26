import { useRef, useState, type ChangeEvent } from 'react'
import { useTripStore } from '../../store'
import {
  parseTripImport,
  type TripImportPreview,
} from '../../lib/tripImport'
import { Btn } from '../ui'

const MAX_IMPORT_BYTES = 10 * 1024 * 1024

/** File picker + validation preview + explicit overwrite confirmation. */
export function TripImportPanel({ onImported }: { onImported?: () => void }) {
  const importTrip = useTripStore((s) => s.importTrip)
  const currentCities = useTripStore((s) => s.cities)
  const currentSpots = useTripStore((s) => s.spots)
  const currentPlans = useTripStore((s) => s.dailyPlans)
  const fileRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<TripImportPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    setPreview(null)
    setFileName(file.name)
    if (file.size > MAX_IMPORT_BYTES) {
      setError('文件超过 10 MB，无法导入。')
      return
    }
    setBusy(true)
    try {
      const text = await file.text()
      let raw: unknown
      try {
        raw = JSON.parse(text)
      } catch {
        setError('文件不是有效的 JSON。')
        return
      }
      const result = parseTripImport(raw)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setPreview(result.preview)
    } catch {
      setError('读取文件失败，请重试。')
    } finally {
      setBusy(false)
    }
  }

  const confirm = () => {
    if (!preview) return
    importTrip(preview.data)
    setPreview(null)
    setError(null)
    onImported?.()
  }

  const reset = () => {
    setPreview(null)
    setError(null)
    setFileName('')
  }

  const hasCurrentTrip =
    currentCities.length > 0 || currentSpots.length > 0 || currentPlans.length > 0

  return (
    <div className="mt-3">
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        aria-label="选择行程 JSON 文件"
        onChange={(event) => void handleFile(event)}
      />
      <Btn
        variant="secondary"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
      >
        {busy ? '读取中…' : '导入行程 JSON'}
      </Btn>

      {error && (
        <p
          role="alert"
          className="mt-2 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-[12px] text-red-700"
        >
          {error}
        </p>
      )}

      {preview && (
        <div
          className="mt-3 rounded-lg border border-sky-200 bg-sky-50/70 p-3 text-[12px] leading-relaxed text-slate-700"
          role="status"
        >
          <div className="font-semibold text-slate-800">
            准备导入：{preview.data.tripTitle || '未命名行程'}
          </div>
          <div className="mt-1 text-slate-500">
            {fileName}
            {' · '}版本 v{preview.version}
            {preview.exportedAt ? ` · 导出于 ${preview.exportedAt.slice(0, 10)}` : ''}
          </div>
          <div className="mt-1">
            导入后：{preview.data.cities.length} 个城市 /{' '}
            {preview.data.spots.length} 个景点 / {preview.data.dailyPlans.length} 天
          </div>
          {hasCurrentTrip && (
            <div className="mt-1 text-amber-700">
              当前行程（{currentCities.length} 个城市 / {currentSpots.length} 个景点 /{' '}
              {currentPlans.length} 天）将被覆盖。
            </div>
          )}
          <ul className="mt-2 list-disc space-y-0.5 pl-4 text-slate-600">
            {preview.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn
              variant="primary"
              className="!py-1 !text-[12px]"
              onClick={confirm}
            >
              确认覆盖并导入
            </Btn>
            <Btn className="!py-1 !text-[12px]" onClick={reset}>
              取消
            </Btn>
          </div>
        </div>
      )}
    </div>
  )
}
