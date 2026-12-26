const MAP_GUIDE_SEEN_KEY = 'trip-planner.map-guide-seen.v1'

/** Whether the map workspace's one-time three-step guide has been dismissed. */
export function hasSeenMapGuide(): boolean {
  try {
    return (
      typeof localStorage !== 'undefined' &&
      localStorage.getItem(MAP_GUIDE_SEEN_KEY) === '1'
    )
  } catch {
    return false
  }
}

export function markMapGuideSeen(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MAP_GUIDE_SEEN_KEY, '1')
    }
  } catch {
    // Private browsing or storage disabled: the guide just shows again.
  }
}
