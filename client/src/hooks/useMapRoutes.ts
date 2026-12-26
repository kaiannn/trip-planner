import { useCallback, useRef } from 'react'
import { distanceInMeters } from '../lib/geo'
import { resolveDaySpotOrder, inactiveBranchSpotIds, allPlannedSpotIds, branchGhostLegs } from '../lib/resolveDayPath'
import {
  DAY_COLORS,
  SPOT_KIND_COLOR,
  SPOT_KIND_LABEL,
} from '../lib/spotKind'
import {
  injectMapMarkerStyles,
  spotMarkerHtml,
  cityMarkerHtml,
  routeLabelTextStyle,
  truncateMapLabel,
} from '../lib/mapMarker'
import {
  fetchAllModes,
  fetchSegment,
  TRANSPORT_LABEL,
  TRANSPORT_MAP_LABEL,
} from '../lib/amapRouting'
import type { City, DailyPlan, Spot, TransportMode } from '../types'

export interface MapRouteRefs {
  routePolylinesRef: React.MutableRefObject<AMap.Polyline[]>
  distanceLabelsRef: React.MutableRefObject<AMap.Text[]>
  cityMarkersRef: React.MutableRefObject<AMap.Marker[]>
  spotMarkersRef: React.MutableRefObject<AMap.Marker[]>
  infoWindowRef: React.MutableRefObject<AMap.InfoWindow | null>
  drawSeqRef: React.MutableRefObject<number>
  hasInitialFitRef: React.MutableRefObject<boolean>
}

export interface MapRouteCallbacks {
  setSegmentMode: (dayId: string, fromId: string, toId: string, mode: TransportMode) => void
  setSpotDetail: (spot: Spot | null) => void
  assignSpotToDay: (spotId: string, dayId: string) => void
  moveSpot: (spotId: string, lat: number, lng: number) => void
  removeSpot: (spotId: string) => boolean
  setLegend: (items: { key: string; color: string; label: string; dashed?: boolean }[]) => void
}

export function useMapRoutes(
  cities: City[],
  spots: Spot[],
  dailyPlans: DailyPlan[],
  mapFocusSpotId: string | null,
  refs: MapRouteRefs,
  callbacks: MapRouteCallbacks,
) {
  const { setSegmentMode, setSpotDetail, assignSpotToDay, moveSpot, removeSpot, setLegend } = callbacks
  const {
    routePolylinesRef, distanceLabelsRef, cityMarkersRef, spotMarkersRef,
    infoWindowRef, drawSeqRef, hasInitialFitRef,
  } = refs

  const openSegmentInfoRef = useRef<AMap.InfoWindow | null>(null)
  const openSegmentKeyRef = useRef<string | null>(null)

  const closeSegmentPopup = useCallback(() => {
    openSegmentInfoRef.current?.close()
    openSegmentInfoRef.current = null
    openSegmentKeyRef.current = null
  }, [])

  const drawRoutes = useCallback(
    (map: AMap.Map, focusDayId: string | null) => {
      drawSeqRef.current += 1
      const mySeq = drawSeqRef.current
      closeSegmentPopup()

      const showSegmentPopup = (
        dayId: string, fromId: string, toId: string,
        a: { lat: number; lng: number }, b: { lat: number; lng: number },
        currentMode: TransportMode, cityName: string | undefined,
      ) => {
        const AMapNs = window.AMap
        if (!AMapNs) return
        const segKey = `${dayId}|${fromId}|${toId}`
        if (openSegmentKeyRef.current === segKey) {
          closeSegmentPopup()
          return
        }
        closeSegmentPopup()
        const wrap = document.createElement('div')
        wrap.className = 'tp-pop'
        const title = document.createElement('div')
        title.className = 'tp-pop-title'
        title.style.marginBottom = '6px'
        const fromName = spots.find((s) => s.id === fromId)?.name ?? '起点'
        const toName = spots.find((s) => s.id === toId)?.name ?? '终点'
        title.textContent = `${fromName} → ${toName}`
        wrap.appendChild(title)
        const list = document.createElement('div')
        list.className = 'tp-pop-mode-list'
        const placeholder = document.createElement('div')
        placeholder.className = 'tp-pop-meta'
        placeholder.textContent = '加载交通方式…'
        list.appendChild(placeholder)
        wrap.appendChild(list)
        const hint = document.createElement('div')
        hint.className = 'tp-pop-meta'
        hint.style.marginTop = '6px'
        hint.textContent = '点击切换 · 再点线条关闭'
        wrap.appendChild(hint)
        const iw = new AMapNs.InfoWindow({ offset: new AMapNs.Pixel(0, -8) })
        iw.setContent(wrap)
        const midLng = (a.lng + b.lng) / 2
        const midLat = (a.lat + b.lat) / 2
        const midPos = new AMapNs.LngLat(midLng, midLat)
        iw.open(map, midPos)
        openSegmentInfoRef.current = iw
        openSegmentKeyRef.current = segKey
        iw.on('close', () => {
          if (openSegmentInfoRef.current === iw) {
            openSegmentInfoRef.current = null
            openSegmentKeyRef.current = null
          }
        })
        fetchAllModes(a, b, { city: cityName }).then((all) => {
          if (openSegmentInfoRef.current !== iw) return
          list.innerHTML = ''
          ;(['driving', 'walking', 'transit'] as TransportMode[]).forEach((m) => {
            const row = document.createElement('button')
            row.type = 'button'
            row.className = `tp-pop-mode${m === currentMode ? ' is-active' : ''}`
            const r = all[m]
            const stats = r
              ? `${r.estimated ? '约 ' : ''}${(r.distance / 1000).toFixed(1)} km · ${Math.max(1, Math.round(r.duration / 60))} 分钟${r.estimated ? '（估）' : ''}`
              : '不可达'
            const head = document.createElement('div')
            head.className = 'tp-pop-mode-head'
            const labelSpan = document.createElement('span')
            labelSpan.className = 'tp-pop-mode-label'
            labelSpan.textContent = TRANSPORT_LABEL[m]
            const statsSpan = document.createElement('span')
            statsSpan.className = 'tp-pop-mode-stats'
            statsSpan.textContent = stats
            head.append(labelSpan, statsSpan)
            row.appendChild(head)
            if (r?.summary) {
              const detail = document.createElement('div')
              detail.className = 'tp-pop-mode-detail'
              detail.textContent = r.summary
              row.appendChild(detail)
            }
            row.addEventListener('click', () => {
              if (openSegmentInfoRef.current === iw) closeSegmentPopup()
              setSegmentMode(dayId, fromId, toId, m)
            })
            list.appendChild(row)
          })
        })
      }

      routePolylinesRef.current.forEach((p) => p.setMap(null)); routePolylinesRef.current = []
      distanceLabelsRef.current.forEach((t) => t.setMap(null)); distanceLabelsRef.current = []
      const leg: { key: string; color: string; label: string; dashed?: boolean }[] = []

      if (!cities.length && !dailyPlans.length) { setLegend([]); return }

      const AMap = window.AMap
      const sortedCities = cities.slice().sort((a, b) => a.order - b.order)
      const cityPath = sortedCities.filter((c) => c.location).map((c) => [c.location!.lng, c.location!.lat])
      if (cityPath.length >= 2) {
        const line = new AMap.Polyline({ path: cityPath, strokeColor: '#64748b', strokeWeight: 4, strokeStyle: 'dashed' })
        map.add(line); routePolylinesRef.current.push(line)
        leg.push({ key: 'city', color: '#64748b', label: '城市间移动', dashed: true })
      }

      const daysToDraw = focusDayId
        ? dailyPlans.filter((d) => d.id === focusDayId)
        : dailyPlans.slice().sort((a, b) => a.dayIndex - b.dayIndex)

      daysToDraw.forEach((day, idx) => {
        const coords: number[][] = []
        const orderedSpots: Spot[] = []
        const activeOrder = resolveDaySpotOrder(day)
        activeOrder.forEach((sid) => { const spot = spots.find((s) => s.id === sid); if (spot?.location) { coords.push([spot.location.lng, spot.location.lat]); orderedSpots.push(spot) } })
        const color = DAY_COLORS[idx % DAY_COLORS.length]
        const cityName = cities.find((c) => c.id === day.cityId)?.name
        if (coords.length >= 2) {
          for (let i = 0; i < orderedSpots.length - 1; i++) {
            const a = orderedSpots[i].location; const b = orderedSpots[i + 1].location
            const fromId = orderedSpots[i].id; const toId = orderedSpots[i + 1].id
            const segKey = `${fromId}|${toId}`
            // segmentModes are keyed by primary ids; remap when an alt swapped in
            const primA = day.spotOrder[i]
            const primB = day.spotOrder[i + 1]
            const rawMode = day.segmentModes?.[segKey]
              ?? day.segmentModes?.[`${primA}|${primB}`]
              ?? 'driving'
            // Legacy trips may still store 'riding' — treat as driving
            const mode: TransportMode = (rawMode as string) === 'riding' ? 'driving' : rawMode
            fetchSegment(mode, a, b, { city: cityName })
              .then((seg) => {
                if (drawSeqRef.current !== mySeq) return
                const line = new AMap.Polyline({ path: seg.path, strokeColor: color, strokeWeight: 5, strokeOpacity: 0.9, strokeStyle: mode === 'driving' ? 'solid' : 'dashed' })
                map.add(line); routePolylinesRef.current.push(line)
                line.on('click', () => showSegmentPopup(day.id, fromId, toId, a, b, mode, cityName))
                const midIdx = Math.floor(seg.path.length / 2); const midPoint = seg.path[midIdx]
                const mid: [number, number] = midPoint && midPoint.length >= 2 ? [midPoint[0], midPoint[1]] : [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2]
                const km = (seg.distance / 1000).toFixed(1); const min = Math.max(1, Math.round(seg.duration / 60))
                const label = new AMap.Text({ text: `${TRANSPORT_MAP_LABEL[mode]} ${seg.estimated ? '约 ' : ''}${km} km · ${min} 分钟`, position: mid, style: routeLabelTextStyle() })
                map.add(label); distanceLabelsRef.current.push(label)
              })
              .catch(() => {
                if (drawSeqRef.current !== mySeq) return
                const line = new AMap.Polyline({ path: [[a.lng, a.lat], [b.lng, b.lat]], strokeColor: color, strokeWeight: 3, strokeOpacity: 0.5, strokeStyle: 'dashed' })
                map.add(line); routePolylinesRef.current.push(line)
                line.on('click', () => showSegmentPopup(day.id, fromId, toId, a, b, mode, cityName))
                const d = distanceInMeters(a.lat, a.lng, b.lat, b.lng)
                const label = new AMap.Text({ text: `${TRANSPORT_MAP_LABEL[mode]} ${(d / 1000).toFixed(1)} km (直线)`, position: [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2], style: routeLabelTextStyle() })
                map.add(label); distanceLabelsRef.current.push(label)
              })
          }
        }
        // Ghost legs for non-active branches (decision tree branches)
        if (focusDayId === day.id && day.dayBranches?.length) {
          const locMap = new Map<string, { lat: number; lng: number }>()
          spots.forEach((sp) => locMap.set(sp.id, sp.location))
          branchGhostLegs(day, locMap).forEach(({ from, to }) => {
            const line = new AMap.Polyline({
              path: [[from.lng, from.lat], [to.lng, to.lat]],
              strokeColor: '#64748b',
              strokeWeight: 2,
              strokeOpacity: 0.55,
              strokeStyle: 'dashed',
            })
            map.add(line); routePolylinesRef.current.push(line)
          })
        }
        if (coords.length >= 1) {
          const city = cities.find((c) => c.id === day.cityId)
          const nBr = day.dayBranches?.length ?? 0
          leg.push({
            key: day.id,
            color,
            label: `第${day.dayIndex}天${city ? ` · ${city.name}` : ''}${nBr ? ` · ${nBr}个状况` : ''}`,
          })
        }
      })
      if (dailyPlans.some((d) => d.dayBranches?.length)) {
        leg.push({ key: 'branch', color: '#94a3b8', label: '状况分支', dashed: true })
      }

      setLegend(leg)

      injectMapMarkerStyles()

      cityMarkersRef.current.forEach((m) => m.setMap(null)); cityMarkersRef.current = []
      sortedCities.forEach((city) => {
        if (!city.location) return
        const marker = new AMap.Marker({
          position: [city.location.lng, city.location.lat],
          title: city.name,
          map,
          content: cityMarkerHtml(city.name),
          offset: new AMap.Pixel(0, 0),
        })
        marker.on('click', () => { const content = document.createElement('div'); content.textContent = `城市：${city.name}`; infoWindowRef.current?.setContent(content); infoWindowRef.current?.open(map, marker.getPosition()) })
        cityMarkersRef.current.push(marker)
      })

      spotMarkersRef.current.forEach((m) => m.setMap(null)); spotMarkersRef.current = []
      const assignedSpotIds = new Set<string>()
      const spotColorById = new Map<string, string>()
      const altOnlyIds = new Set<string>()
      /** Focused day: spot id → visit order (1-based) for pin glyphs. */
      const orderOnFocusDay = new Map<string, number>()
      const zoom = typeof map.getZoom === 'function' ? map.getZoom() : 0
      const denseSpots = spots.length > 15
      daysToDraw.forEach((day, idx) => {
        const color = DAY_COLORS[idx % DAY_COLORS.length]
        allPlannedSpotIds(day).forEach((sid) => {
          assignedSpotIds.add(sid)
          if (!spotColorById.has(sid)) spotColorById.set(sid, color)
        })
        inactiveBranchSpotIds(day).forEach((sid) => altOnlyIds.add(sid))
        if (focusDayId === day.id) {
          resolveDaySpotOrder(day).forEach((sid, i) => {
            if (!orderOnFocusDay.has(sid)) orderOnFocusDay.set(sid, i + 1)
          })
        }
      })

      spots.forEach((spot) => {
        const isPool = !assignedSpotIds.has(spot.id)
        const isAltGhost = altOnlyIds.has(spot.id)
        const dayColor = spotColorById.get(spot.id)
        const isFocused = spot.id === mapFocusSpotId
        const isKindPin = spot.kind === 'hotel' || spot.kind === 'restaurant'
        const fill = isKindPin
          ? SPOT_KIND_COLOR[spot.kind]
          : dayColor ?? SPOT_KIND_COLOR.sight
        const order = orderOnFocusDay.get(spot.id)
        const pinGlyph = isKindPin
          ? (spot.kind === 'hotel' ? '宿' : '食')
          : order != null
            ? String(order)
            : '·'

        const onFocusDay = order != null
        const showLabel =
          isFocused
          || onFocusDay
          || (isKindPin && !isPool && !isAltGhost)
          || (!isPool && !isAltGhost && !denseSpots && !focusDayId && zoom >= 14)
        const label = truncateMapLabel(
          `${spot.name}${isAltGhost ? ' ·备选' : isPool ? ' ·池' : ''}`,
        )

        const marker = new AMap.Marker({
          position: [spot.location.lng, spot.location.lat],
          title: spot.name,
          map,
          content: spotMarkerHtml({
            fill,
            glyph: pinGlyph,
            label,
            focused: isFocused,
            ghost: isAltGhost,
            pool: isPool || isAltGhost,
            showLabel,
          }),
          offset: new AMap.Pixel(0, 0),
          zIndex: isFocused ? 200 : isAltGhost || isPool ? 50 : 100,
          draggable: true,
        })
        marker.on('click', () => {
          const content = document.createElement('div')
          content.className = 'amap-info-content tp-pop'
          const head = document.createElement('div')
          head.className = 'tp-pop-head'
          const nameDiv = document.createElement('div')
          nameDiv.className = 'tp-pop-title'
          nameDiv.textContent = spot.name
          const badge = document.createElement('span')
          badge.className = 'tp-pop-badge'
          badge.textContent = `${SPOT_KIND_LABEL[spot.kind]}${isAltGhost ? ' · 备选' : isPool ? ' · 池' : ''}`
          head.append(nameDiv, badge)
          content.appendChild(head)
          const addMeta = (text: string) => {
            const meta = document.createElement('div')
            meta.className = 'tp-pop-meta'
            meta.textContent = text
            content.appendChild(meta)
          }
          if (spot.kind === 'sight' && spot.visitTimeText) addMeta(`建议时长 ${spot.visitTimeText}`)
          if (spot.kind === 'hotel' && spot.price) addMeta(`价格 ${spot.price}`)
          if (spot.innerTransport) addMeta(`交通 ${spot.innerTransport}`)
          const addLink = (href: string, text: string) => {
            const wrap = document.createElement('div')
            wrap.className = 'tp-pop-meta'
            const a = document.createElement('a')
            a.href = href
            a.target = '_blank'
            a.rel = 'noopener noreferrer'
            a.className = 'tp-pop-link'
            a.textContent = text
            wrap.appendChild(a)
            content.appendChild(wrap)
          }
          if (spot.kind === 'sight' && spot.guideUrl) addLink(spot.guideUrl, '攻略链接')
          if (spot.kind === 'restaurant' && spot.link) addLink(spot.link, '查看链接')
          const sortedDays = dailyPlans.slice().sort((a, b) => a.dayIndex - b.dayIndex)
          const assignedDays = sortedDays.filter((day) => resolveDaySpotOrder(day).includes(spot.id))
          const membership = document.createElement('div')
          membership.className = 'tp-pop-meta'
          membership.textContent = assignedDays.length
            ? `所属：${assignedDays.map((day) => `第${day.dayIndex}天`).join('、')}`
            : '所属：未安排'
          content.appendChild(membership)
          if (dailyPlans.length) {
            const assignRow = document.createElement('div')
            assignRow.className = 'tp-pop-row'
            const assignLabel = document.createElement('span')
            assignLabel.className = 'tp-pop-row-label'
            assignLabel.textContent = '加入：'
            assignRow.appendChild(assignLabel)
            const assignedDayIds = new Set(assignedDays.map((day) => day.id))
            sortedDays.forEach((day) => {
              if (assignedDayIds.has(day.id)) return
              const dayBtn = document.createElement('button')
              dayBtn.type = 'button'
              dayBtn.className = 'tp-pop-btn'
              dayBtn.textContent = `D${day.dayIndex}`
              dayBtn.title = `加入第 ${day.dayIndex} 天`
              dayBtn.addEventListener('click', () => {
                assignSpotToDay(spot.id, day.id)
                infoWindowRef.current?.close()
              })
              assignRow.appendChild(dayBtn)
            })
            if (assignRow.children.length > 1) content.appendChild(assignRow)
          }
          const actionRow = document.createElement('div')
          actionRow.className = 'tp-pop-actions'
          const editBtn = document.createElement('button')
          editBtn.type = 'button'
          editBtn.className = 'tp-pop-btn tp-pop-btn-primary'
          editBtn.textContent = '编辑'
          editBtn.addEventListener('click', () => { setSpotDetail(spot) })
          actionRow.appendChild(editBtn)
          const removeBtn = document.createElement('button')
          removeBtn.type = 'button'
          removeBtn.className = 'tp-pop-btn tp-pop-btn-danger'
          removeBtn.textContent = '删除'
          removeBtn.title = '从行程中删除该景点'
          removeBtn.addEventListener('click', () => {
            if (removeSpot(spot.id)) infoWindowRef.current?.close()
          })
          actionRow.appendChild(removeBtn)
          content.appendChild(actionRow)
          infoWindowRef.current?.setContent(content)
          infoWindowRef.current?.open(map, marker.getPosition())
        })
        marker.on('dragend', () => {
          infoWindowRef.current?.close()
          const pos = marker.getPosition()
          moveSpot(spot.id, pos.getLat(), pos.getLng())
        })
        spotMarkersRef.current.push(marker)
      })

      if (!hasInitialFitRef.current) {
        const overlays: AMap.Overlay[] = [...cityMarkersRef.current, ...spotMarkersRef.current, ...routePolylinesRef.current]
        if (overlays.length) { map.setFitView(overlays); hasInitialFitRef.current = true }
      }
    },
    [cities, spots, dailyPlans, mapFocusSpotId, setSegmentMode, setSpotDetail, assignSpotToDay, moveSpot, removeSpot, setLegend, routePolylinesRef, distanceLabelsRef, cityMarkersRef, spotMarkersRef, infoWindowRef, drawSeqRef, hasInitialFitRef, closeSegmentPopup],
  )

  return { drawRoutes }
}
