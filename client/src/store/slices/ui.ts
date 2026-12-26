import type { Spot } from '../../types'
import type { SetFn } from '../types'

/** Map click-to-pick mode, used while a spot form temporarily yields the map. */
export type MapPickMode = 'new-form' | 'new-map' | 'edit'

export interface UiState {
  spotPoolOpen: boolean
  dayPlanOpen: boolean
  dayPlanEditDayId: string | null
  tripWizardOpen: boolean
  /** Full-page start form shown over the map to edit trip meta. */
  startEditOpen: boolean
  /** While active, clicking the map picks a location for the spot form. */
  mapPickMode: MapPickMode | null
  /** Reference drawer/modal with gestures and troubleshooting. */
  helpOpen: boolean
  /** One-time (or replayed) three-step map guide card. */
  guideOpen: boolean
  spotDetailSpot: Spot | null
  poolCityFilter: string
  pendingMapCoords: { lat: number; lng: number } | null
  pendingMapSuggestedName: string | null
  pendingMapSuggestedAddress: string | null
  mapFocusDayId: string | null
  mapFocusSpotId: string | null
  mapRedrawNonce: number
}

export interface UiActions {
  setSpotPoolOpen: (v: boolean) => void
  setDayPlanOpen: (v: boolean) => void
  openDayPlanFor: (dayId: string) => void
  setTripWizardOpen: (v: boolean) => void
  setStartEditOpen: (v: boolean) => void
  setMapPickMode: (mode: MapPickMode | null) => void
  setHelpOpen: (v: boolean) => void
  setGuideOpen: (v: boolean) => void
  setSpotDetail: (s: Spot | null) => void
  setPoolCityFilter: (v: string) => void
  setPendingMapCoords: (c: { lat: number; lng: number } | null) => void
  setPendingMapSuggestion: (name: string | null, address: string | null) => void
  setMapFocusDayId: (id: string | null) => void
  setMapFocusSpotId: (id: string | null) => void
  clearMapFocus: () => void
  bumpMapRedraw: () => void
}

export const initialUiState: UiState = {
  spotPoolOpen: false,
  dayPlanOpen: false,
  dayPlanEditDayId: null,
  tripWizardOpen: false,
  startEditOpen: false,
  mapPickMode: null,
  helpOpen: false,
  guideOpen: false,
  spotDetailSpot: null,
  poolCityFilter: '',
  pendingMapCoords: null,
  pendingMapSuggestedName: null,
  pendingMapSuggestedAddress: null,
  mapFocusDayId: null,
  mapFocusSpotId: null,
  mapRedrawNonce: 0,
}

export function createUiActions(set: SetFn): UiActions {
  return {
    setSpotPoolOpen: (v) => set({ spotPoolOpen: v }),
    setDayPlanOpen: (v) =>
      set({ dayPlanOpen: v, ...(v ? {} : { dayPlanEditDayId: null }) }),
    openDayPlanFor: (dayId) =>
      set({ dayPlanOpen: true, dayPlanEditDayId: dayId }),
    setTripWizardOpen: (v) => set({ tripWizardOpen: v }),
    setStartEditOpen: (v) => set({ startEditOpen: v }),
    setMapPickMode: (mode) => set({ mapPickMode: mode }),
    setHelpOpen: (v) => set({ helpOpen: v }),
    setGuideOpen: (v) => set({ guideOpen: v }),
    setSpotDetail: (spot) => set({ spotDetailSpot: spot }),
    setPoolCityFilter: (v) => set({ poolCityFilter: v }),
    setPendingMapCoords: (c) =>
      set({
        pendingMapCoords: c,
        pendingMapSuggestedName: null,
        pendingMapSuggestedAddress: null,
      }),
    setPendingMapSuggestion: (name, address) =>
      set({ pendingMapSuggestedName: name, pendingMapSuggestedAddress: address }),
    setMapFocusDayId: (id) => set({ mapFocusDayId: id, mapFocusSpotId: null }),
    setMapFocusSpotId: (id) => set({ mapFocusSpotId: id, mapFocusDayId: null }),
    clearMapFocus: () => set({ mapFocusDayId: null, mapFocusSpotId: null }),
    bumpMapRedraw: () => set((s) => ({ mapRedrawNonce: s.mapRedrawNonce + 1 })),
  }
}
