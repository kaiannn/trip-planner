import { useEffect } from 'react'
import { Header } from './components/Header'
import { MapLayout } from './components/layout/MapLayout'
import { StartTripPage } from './components/onboarding/StartTripPage'
import { SettingsModal } from './components/modals/SettingsModal'
import { HelpModal } from './components/modals/HelpModal'
import { SpotDetailModal } from './components/modals/SpotDetailModal'
import { SpotPoolModal } from './components/modals/SpotPoolModal'
import { TripWizardModal } from './components/modals/TripWizardModal'
import { useSettingsStore } from './store/settingsStore'
import { seedWebServiceKeyFromEnv } from './lib/amapKey'
import { hasSeenMapGuide } from './lib/onboarding'
import { useTripStore } from './store'
import { CyclingRouteBookModal } from './cycling/CyclingRouteBookModal'
import { ToastHost } from './components/feedback/ToastHost'

export default function App() {
  const checkKeys = useSettingsStore((s) => s.checkKeys)
  const settingsOpen = useSettingsStore((s) => s.settingsOpen)
  const cities = useTripStore((s) => s.cities)
  const spots = useTripStore((s) => s.spots)
  const startEditOpen = useTripStore((s) => s.startEditOpen)

  useEffect(() => {
    seedWebServiceKeyFromEnv()
    checkKeys()
  }, [checkKeys])

  // Legacy pool spots may lack imageUrl/amapId — one-shot photo backfill
  useEffect(() => {
    const t = window.setTimeout(() => {
      void useTripStore.getState().backfillSpotPhotos()
    }, 800)
    return () => window.clearTimeout(t)
  }, [])

  // Defensive against bad rehydrate — do not crash the shell.
  const safeCities = cities ?? []
  const safeSpots = spots ?? []
  const isEmptyTrip = safeCities.length === 0 && safeSpots.length === 0
  const showStartPage = isEmptyTrip || startEditOpen

  // First visit to the map workspace gets a lightweight, dismissible guide.
  useEffect(() => {
    if (showStartPage || settingsOpen) return
    if (hasSeenMapGuide()) return
    useTripStore.getState().setGuideOpen(true)
  }, [showStartPage, settingsOpen])

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-100">
      <Header hideTripMeta={showStartPage} />
      {/* Full-page start/edit vs map workspace — not an overlay on the map. */}
      <main className="relative min-h-0 flex-1">
        {showStartPage ? (
          <StartTripPage
            key={isEmptyTrip ? 'create' : 'edit'}
            editMode={!isEmptyTrip}
          />
        ) : (
          <MapLayout />
        )}
      </main>
      <SpotPoolModal />
      <HelpModal />
      <TripWizardModal />
      <SpotDetailModal />
      <SettingsModal />
      <CyclingRouteBookModal />
      <ToastHost />
    </div>
  )
}
