import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { MapContext, type MapApi } from '../map/MapContext'
import { useTripStore } from '../store'
import type { City } from '../types'
import { useAmapScript } from './map/useAmapScript'
import { MapLegend } from './map/MapLegend'
import { MapErrorOverlay } from './map/MapErrorOverlay'
import { MapTools } from './map/MapTools'
import { useMapRoutes } from '../hooks/useMapRoutes'
import type { PlaceAutoCompleteValue } from './PlaceAutoComplete'
import { injectMapMarkerStyles, spotMarkerHtml } from '../lib/mapMarker'

export function MapPanel({
  sidebar,
  className,
}: {
  sidebar?: React.ReactNode
  className?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<AMap.Map | null>(null)
  const cityMarkersRef = useRef<AMap.Marker[]>([])
  const spotMarkersRef = useRef<AMap.Marker[]>([])
  const routePolylinesRef = useRef<AMap.Polyline[]>([])
  const distanceLabelsRef = useRef<AMap.Text[]>([])
  const infoWindowRef = useRef<AMap.InfoWindow | null>(null)
  const pendingMarkerRef = useRef<AMap.Marker | null>(null)
  const mapMenuRef = useRef<HTMLDivElement>(null)
  const drawSeqRef = useRef(0)
  const hasInitialFitRef = useRef(false)

  const [legend, setLegend] = useState<
    { key: string; color: string; label: string; dashed?: boolean }[]
  >([])
  const [mapMenu, setMapMenu] = useState<{
    x: number
    y: number
    lat: number
    lng: number
  } | null>(null)

  const cities = useTripStore((s) => s.cities)
  const spots = useTripStore((s) => s.spots)
  const dailyPlans = useTripStore((s) => s.dailyPlans)
  const mapFocusDayId = useTripStore((s) => s.mapFocusDayId)
  const mapFocusSpotId = useTripStore((s) => s.mapFocusSpotId)
  const clearMapFocus = useTripStore((s) => s.clearMapFocus)
  const mapRedrawNonce = useTripStore((s) => s.mapRedrawNonce)
  const setSegmentMode = useTripStore((s) => s.setSegmentMode)
  const updateCityLocation = useTripStore((s) => s.updateCityLocation)
  const setPendingMapCoords = useTripStore((s) => s.setPendingMapCoords)
  const setPendingMapSuggestion = useTripStore((s) => s.setPendingMapSuggestion)
  const pendingMapCoords = useTripStore((s) => s.pendingMapCoords)
  const mapPickMode = useTripStore((s) => s.mapPickMode)
  const setMapPickMode = useTripStore((s) => s.setMapPickMode)
  const setSpotPoolOpen = useTripStore((s) => s.setSpotPoolOpen)
  const setSpotDetail = useTripStore((s) => s.setSpotDetail)
  const pushLog = useTripStore((s) => s.pushLog)

  const reportMapError = useCallback(
    (msg: string) => { pushLog(msg, 'error') },
    [pushLog],
  )

  const handleAssignSpotToDay = useCallback((spotId: string, dayId: string) => {
    const state = useTripStore.getState()
    const day = state.dailyPlans.find((d) => d.id === dayId)
    state.assignSpotToActivePath(spotId, dayId)
    if (day) state.pushLog(`已将景点加入第 ${day.dayIndex} 天。`)
  }, [])

  const handleMoveSpot = useCallback((spotId: string, lat: number, lng: number) => {
    const state = useTripStore.getState()
    const spot = state.spots.find((s) => s.id === spotId)
    state.updateSpot(spotId, { location: { lat, lng } })
    state.pushLog(
      `已移动「${spot?.name ?? '景点'}」到 ${lat.toFixed(4)}, ${lng.toFixed(4)}。`,
    )
  }, [])

  const handleRemoveSpot = useCallback((spotId: string) => {
    const state = useTripStore.getState()
    const spot = state.spots.find((s) => s.id === spotId)
    if (!spot) return false
    if (!window.confirm(`确定从行程中删除景点「${spot.name}」？`)) return false
    state.removeSpot(spotId)
    state.pushLog(`已删除景点：${spot.name}`)
    return true
  }, [])

  const { scriptReady, mapLoadError } = useAmapScript(reportMapError)

  const routeRefs = useMemo(() => ({
    routePolylinesRef: routePolylinesRef,
    distanceLabelsRef: distanceLabelsRef,
    cityMarkersRef: cityMarkersRef,
    spotMarkersRef: spotMarkersRef,
    infoWindowRef: infoWindowRef,
    drawSeqRef: drawSeqRef,
    hasInitialFitRef: hasInitialFitRef,
  }), [])

  const { drawRoutes } = useMapRoutes(cities, spots, dailyPlans, mapFocusSpotId, routeRefs, {
    setSegmentMode,
    setSpotDetail,
    assignSpotToDay: handleAssignSpotToDay,
    moveSpot: handleMoveSpot,
    removeSpot: handleRemoveSpot,
    setLegend,
  })

  useEffect(() => {
    if (!scriptReady || !containerRef.current || !window.AMap) return
    let map: AMap.Map
    try {
      map = new window.AMap.Map(containerRef.current, {
        viewMode: '2D',
        zoom: 4,
        center: [110.0, 34.0],
        mapStyle: 'amap://styles/whitesmoke',
      })
    } catch (e) {
      queueMicrotask(() => reportMapError(`地图初始化异常：${e instanceof Error ? e.message : String(e)}`))
      return
    }
    mapRef.current = map
    infoWindowRef.current = new window.AMap.InfoWindow({ offset: new window.AMap.Pixel(0, -30) })
    window.AMap.plugin(['AMap.Geocoder', 'AMap.Driving', 'AMap.Walking', 'AMap.Transfer', 'AMap.Riding', 'AMap.AutoComplete', 'AMap.PlaceSearch', 'AMap.Weather'], () => {})

    const reverseGeocodePoint = (lat: number, lng: number) => {
      const AMapNs = window.AMap
      if (AMapNs?.Geocoder) {
        try {
          const g = new AMapNs.Geocoder({ radius: 200, extensions: 'all' })
          g.getAddress([lng, lat], (status, result) => {
            if (status !== 'complete' || result.info !== 'OK' || !result.regeocode) return
            const current = useTripStore.getState().pendingMapCoords
            if (!current || current.lat !== lat || current.lng !== lng) return
            const re = result.regeocode
            const suggestedName = re.pois?.[0]?.name || re.addressComponent?.building?.name || re.addressComponent?.neighborhood?.name || null
            const address = re.formatted_address || null
            if (suggestedName || address) {
              useTripStore.getState().setPendingMapSuggestion(suggestedName, address)
            }
          })
        } catch { /* ignore */ }
      }
    }

    const pickMapPoint = (lat: number, lng: number) => {
      setPendingMapCoords({ lat, lng })
      reverseGeocodePoint(lat, lng)
    }

    map.on('click', (e: AMap.MapEvent) => {
      const lat = e.lnglat.getLat(); const lng = e.lnglat.getLng()
      setMapMenu(null)
      const state = useTripStore.getState()
      const mode = state.mapPickMode
      if (!mode) return
      pickMapPoint(lat, lng)
      state.setMapPickMode(null)
      if (mode === 'new-map') state.setSpotPoolOpen(true)
    })

    map.on('rightclick', (e: AMap.MapEvent) => {
      const state = useTripStore.getState()
      if (state.mapPickMode) return
      const lat = e.lnglat.getLat(); const lng = e.lnglat.getLng()
      pickMapPoint(lat, lng)
      let x = 0; let y = 0
      try {
        const pixel = map.lngLatToContainer(e.lnglat)
        const rect = containerRef.current?.getBoundingClientRect()
        if (rect) { x = rect.left + pixel.x; y = rect.top + pixel.y }
      } catch { /* ignore */ }
      setMapMenu({ x, y, lat, lng })
    })

    const doResize = () => { try { if (typeof map.resize === 'function') map.resize() } catch { /* ignore */ } }
    requestAnimationFrame(doResize); setTimeout(doResize, 100); setTimeout(doResize, 400)
    const el = containerRef.current
    const ro = el && typeof ResizeObserver !== 'undefined' && new ResizeObserver(() => { doResize() })
    if (el && ro) ro.observe(el)
    return () => { if (el && ro) ro.disconnect(); map.destroy(); mapRef.current = null }
  }, [scriptReady, pushLog, setPendingMapCoords, reportMapError])

  useEffect(() => {
    if (!mapMenu) return
    const onDown = (e: MouseEvent) => {
      if (mapMenuRef.current && !mapMenuRef.current.contains(e.target as Node)) {
        setMapMenu(null)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapMenu(null)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [mapMenu])

  useEffect(() => {
    if (!mapPickMode) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMapPickMode(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mapPickMode, setMapPickMode])

  useEffect(() => {
    if (pendingMarkerRef.current) {
      pendingMarkerRef.current.setMap(null)
      pendingMarkerRef.current = null
    }
    const map = mapRef.current
    if (!map || !window.AMap || !pendingMapCoords) return
    injectMapMarkerStyles()
    const marker = new window.AMap.Marker({
      position: [pendingMapCoords.lng, pendingMapCoords.lat],
      title: '待添加地点',
      content: spotMarkerHtml({
        fill: '#0284c7',
        glyph: '+',
        label: '待添加',
        focused: true,
        showLabel: true,
      }),
      zIndex: 250,
    })
    marker.setMap(map)
    pendingMarkerRef.current = marker
    return () => {
      marker.setMap(null)
      if (pendingMarkerRef.current === marker) pendingMarkerRef.current = null
    }
  }, [pendingMapCoords, scriptReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    drawRoutes(map, mapFocusDayId)
    // The map instance is created only once the SDK is ready; redraw as soon
    // as that happens so spots/routes don't wait for an unrelated data change.
  }, [drawRoutes, mapFocusDayId, cities, spots, dailyPlans, mapRedrawNonce, scriptReady])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapFocusSpotId) return
    const spot = useTripStore.getState().spots.find((s) => s.id === mapFocusSpotId)
    if (!spot) return
    try { requestAnimationFrame(() => { map.panTo([spot.location.lng, spot.location.lat]); map.setZoom(13) }) } catch { /* ignore */ }
  }, [mapFocusSpotId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapFocusDayId) return
    const state = useTripStore.getState()
    const day = state.dailyPlans.find((d) => d.id === mapFocusDayId)
    if (!day || !day.spotOrder.length) return
    const dayMarkers = spotMarkersRef.current.filter((_, i) => { const spotId = state.spots[i]?.id; return spotId ? day.spotOrder.includes(spotId) : false })
    if (dayMarkers.length) { try { map.setFitView(dayMarkers) } catch { /* ignore */ } }
  }, [mapFocusDayId])

  const geocodeCity = useCallback(
    (city: City) => {
      const map = mapRef.current
      if (!map || !window.AMap?.Geocoder) { pushLog(`当前环境不支持自动定位城市【${city.name}】的经纬度。`, 'warn'); return }
      const geocoder = new window.AMap.Geocoder({ city: '全国' })
      geocoder.getLocation(city.name, (status: string, result: { info: string; geocodes: { location: { lng: number; lat: number } }[] }) => {
        if (status === 'complete' && result.info === 'OK' && result.geocodes?.length) {
          const loc = result.geocodes[0].location
          updateCityLocation(city.id, loc.lat, loc.lng)
          pushLog(`已根据城市名自动定位：${city.name} -> (${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)})`)
          const m = mapRef.current; if (m) drawRoutes(m, useTripStore.getState().mapFocusDayId)
        } else { pushLog(`无法根据城市名自动获取经纬度：${city.name}，请手动填写。`, 'warn') }
      })
    },
    [drawRoutes, pushLog, updateCityLocation],
  )

  const redraw = useCallback(() => { const m = mapRef.current; if (m) drawRoutes(m, useTripStore.getState().mapFocusDayId) }, [drawRoutes])
  const api = useMemo<MapApi>(() => ({ geocodeCity, redraw }), [geocodeCity, redraw])

  const handleResetView = useCallback(() => {
    clearMapFocus()
    const map = mapRef.current
    const AMapNs = window.AMap
    if (map && AMapNs) {
      const overlays: AMap.Overlay[] = [...cityMarkersRef.current, ...spotMarkersRef.current, ...routePolylinesRef.current]
      if (overlays.length) { try { map.setFitView(overlays) } catch { /* ignore */ } }
    }
  }, [clearMapFocus])

  const showResetButton = !!(mapFocusSpotId || mapFocusDayId)

  const handlePlacePick = useCallback(
    (place: PlaceAutoCompleteValue) => {
      if (typeof place.lat !== 'number' || typeof place.lng !== 'number') return
      setMapMenu(null)
      setPendingMapCoords({ lat: place.lat, lng: place.lng })
      setPendingMapSuggestion(place.name, place.address ?? null)
      setSpotPoolOpen(true)
      const map = mapRef.current
      if (map) {
        try {
          map.panTo([place.lng, place.lat])
          map.setZoom(Math.max(map.getZoom(), 12))
        } catch { /* ignore */ }
      }
    },
    [setPendingMapCoords, setPendingMapSuggestion, setSpotPoolOpen],
  )

  const startPickFromMap = useCallback(() => {
    setMapMenu(null)
    setPendingMapCoords(null)
    setMapPickMode('new-map')
  }, [setMapPickMode, setPendingMapCoords])

  const cancelPick = useCallback(() => {
    setMapPickMode(null)
  }, [setMapPickMode])

  const openAddFromMenu = () => {
    setMapMenu(null)
    setSpotPoolOpen(true)
  }

  const copyMapCoords = () => {
    if (!mapMenu) return
    const text = `${mapMenu.lat}, ${mapMenu.lng}`
    setMapMenu(null)
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(
        () => pushLog(`已复制坐标：${text}`),
        () => pushLog(`复制坐标失败，坐标为 ${text}`, 'warn'),
      )
    } else {
      pushLog(`坐标为 ${text}`, 'warn')
    }
  }

  const menuX = mapMenu ? Math.max(8, Math.min(mapMenu.x, window.innerWidth - 196)) : 0
  const menuY = mapMenu ? Math.max(8, Math.min(mapMenu.y, window.innerHeight - 136)) : 0

  return (
    <MapContext.Provider value={api}>
      <div className={clsx('flex min-h-0 flex-1', className)}>
        {sidebar && <div className="w-[min(380px,38vw)] shrink-0">{sidebar}</div>}
        <div className="relative flex min-h-[320px] w-full flex-1 flex-col overflow-hidden bg-slate-100">
          <MapTools
            picking={mapPickMode !== null}
            canPick={scriptReady && cities.length > 0}
            onPlacePick={handlePlacePick}
            onStartPick={startPickFromMap}
            onCancelPick={cancelPick}
          />
          <MapLegend items={legend} onResetView={showResetButton ? handleResetView : undefined} />
          <div className="relative flex min-h-0 flex-1 flex-col">
            {mapLoadError && <MapErrorOverlay error={mapLoadError} />}
            <div
              ref={containerRef}
              className={clsx('min-h-0 w-full flex-1', mapPickMode && 'cursor-crosshair')}
              onContextMenu={(e) => e.preventDefault()}
            />
          </div>
          {mapMenu && (
            <div
              ref={mapMenuRef}
              className="fixed z-[1200] min-w-[184px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl ring-1 ring-slate-900/[0.04]"
              style={{ left: menuX, top: menuY }}
              role="menu"
            >
              <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
                地图操作 · {mapMenu.lat.toFixed(4)}, {mapMenu.lng.toFixed(4)}
              </div>
              <ul className="py-1">
                <li>
                  <button
                    type="button"
                    onClick={openAddFromMenu}
                    className="w-full px-3 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                    role="menuitem"
                  >
                    在此添加景点
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={copyMapCoords}
                    className="w-full px-3 py-1.5 text-left text-[12px] text-slate-700 transition hover:bg-slate-50"
                    role="menuitem"
                  >
                    复制坐标
                  </button>
                </li>
              </ul>
            </div>
          )}
        </div>
      </div>
    </MapContext.Provider>
  )
}
