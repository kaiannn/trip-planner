import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Tip = AMap.AutoCompleteTip

export interface PlaceAutoCompleteValue {
  name: string
  address?: string
  lat?: number
  lng?: number
  adcode?: string
  poiId?: string
}

interface Props {
  city?: string
  value: string
  onChange: (name: string) => void
  onPick: (v: PlaceAutoCompleteValue) => void
  placeholder?: string
  className?: string
  disabled?: boolean
}

interface MenuPos {
  left: number
  top: number
  width: number
  maxHeight: number
}

/**
 * AMap-powered as-you-type search.
 *
 * - `onChange(name)` fires on every keystroke (for controlled input)
 * - `onPick(value)` fires when the user selects a suggestion; the
 *   parent can then fill in coords / address / poiId.
 *
 * The suggestion menu is portaled to document.body so parent
 * `overflow: auto` (e.g. start-page city list) cannot clip it.
 *
 * If the AMap script hasn't loaded yet, the component degrades to a
 * plain text input so the form still works.
 */
export function PlaceAutoComplete({
  city,
  value,
  onChange,
  onPick,
  placeholder,
  className,
  disabled,
}: Props) {
  const [tips, setTips] = useState<Tip[]>([])
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [menuPos, setMenuPos] = useState<MenuPos | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const reqSeq = useRef(0)
  const acRef = useRef<AMap.AutoComplete | null>(null)
  const psRef = useRef<AMap.PlaceSearch | null>(null)

  // Rebuild AMap helpers when `city` changes so `citylimit` applies.
  useEffect(() => {
    if (!window.AMap?.AutoComplete) return
    acRef.current = new window.AMap.AutoComplete({
      city: city || '全国',
      citylimit: Boolean(city),
    })
    if (window.AMap.PlaceSearch) {
      psRef.current = new window.AMap.PlaceSearch({
        city: city || '全国',
        citylimit: Boolean(city),
        pageSize: 1,
      })
    }
  }, [city])

  // Debounced keyword search.
  useEffect(() => {
    if (!value.trim() || disabled) {
      setTips([])
      setOpen(false)
      return
    }
    const ac = acRef.current
    if (!ac) {
      // Script not ready; silently skip suggestions.
      return
    }
    const mySeq = ++reqSeq.current
    const t = setTimeout(() => {
      ac.search(value.trim(), (status, result) => {
        if (mySeq !== reqSeq.current) return
        if (status !== 'complete' || !result.tips) {
          setTips([])
          return
        }
        // Filter out results without a location — they're district-only hits.
        const keep = result.tips.filter((tip) => {
          if (!tip.location) return false
          if (typeof tip.location === 'string') return tip.location.trim() !== ''
          return true
        })
        setTips(keep.slice(0, 8))
        setOpen(keep.length > 0)
        setHighlight(0)
      })
    }, 200)
    return () => clearTimeout(t)
  }, [value, disabled])

  const syncMenuPos = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const gap = 4
    const below = window.innerHeight - rect.bottom - gap
    const above = rect.top - gap
    const preferBelow = below >= 220 || below >= above
    const maxHeight = Math.max(160, Math.min(280, preferBelow ? below : above))
    setMenuPos({
      left: rect.left,
      top: preferBelow ? rect.bottom + gap : rect.top - gap - maxHeight,
      width: rect.width,
      maxHeight,
    })
  }, [])

  useLayoutEffect(() => {
    if (!open || tips.length === 0) return
    syncMenuPos()
  }, [open, tips.length, syncMenuPos])

  // Close on outside click (portal menu is outside boxRef).
  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node | null
      if (!t) return
      if (boxRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  // Keep menu glued to the input while scrolling / resizing.
  useEffect(() => {
    if (!open) return
    const onMove = () => syncMenuPos()
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [open, syncMenuPos])

  const parseLocation = (
    loc: Tip['location'],
  ): { lng: number; lat: number } | undefined => {
    if (!loc) return undefined
    if (typeof loc === 'string') {
      const [lng, lat] = loc.split(',').map(Number)
      if (Number.isFinite(lng) && Number.isFinite(lat)) return { lng, lat }
      return undefined
    }
    return { lng: loc.lng, lat: loc.lat }
  }

  const emitPick = (tip: Tip) => {
    const loc = parseLocation(tip.location)
    const address =
      typeof tip.address === 'string'
        ? tip.address
        : Array.isArray(tip.address)
          ? tip.address.join('')
          : undefined
    onChange(tip.name)
    onPick({
      name: tip.name,
      address,
      lat: loc?.lat,
      lng: loc?.lng,
      adcode: tip.adcode,
      poiId: tip.id,
    })
    setOpen(false)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || tips.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setHighlight((h) => (h + 1) % tips.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => (h - 1 + tips.length) % tips.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      emitPick(tips[highlight])
    } else if (e.key === 'Escape') {
      // Dismiss only the suggestion menu. Without this, the keydown bubbles
      // to the Modal's document listener and closes the whole dialog.
      e.stopPropagation()
      setOpen(false)
    }
  }

  const showMenu = open && tips.length > 0 && menuPos

  return (
    <div ref={boxRef} className={`relative ${className ?? ''}`}>
      <input
        ref={inputRef}
        className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => tips.length > 0 && setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showMenu &&
        createPortal(
          <ul
            className="fixed z-[6000] overflow-auto rounded-lg border border-slate-200 bg-white shadow-xl shadow-slate-900/10"
            style={{
              left: menuPos.left,
              top: menuPos.top,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
            role="listbox"
          >
            {tips.map((tip, i) => {
              const addr =
                typeof tip.address === 'string'
                  ? tip.address
                  : Array.isArray(tip.address)
                    ? tip.address.join('')
                    : ''
              const secondary = [tip.district, addr].filter(Boolean).join(' · ')
              return (
                <li
                  key={`${tip.id ?? ''}-${i}`}
                  role="option"
                  aria-selected={i === highlight}
                  onMouseDown={(e) => {
                    e.preventDefault()
                    emitPick(tip)
                  }}
                  onMouseEnter={() => setHighlight(i)}
                  className={`cursor-pointer px-3 py-2 text-sm ${
                    i === highlight ? 'bg-sky-50 text-sky-900' : 'text-slate-700'
                  }`}
                >
                  <div className="font-medium">{tip.name}</div>
                  {secondary && (
                    <div className="mt-0.5 text-xs text-slate-500">{secondary}</div>
                  )}
                </li>
              )
            })}
          </ul>,
          document.body,
        )}
    </div>
  )
}
