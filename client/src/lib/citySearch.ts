/** Pure helpers for city-level destination search (start page). */

/** Strip common admin suffixes and normalize for comparison. */
export function normalizeCityKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[市省县区州盟旗]$/g, '')
}

/**
 * Strict city-name match: 杭州 ↔ 杭州市; reject POI-like partials
 * such as query “rome” vs tip “ROMER” (Hangzhou mall).
 */
export function isStrictCityNameMatch(query: string, candidate: string): boolean {
  const q = normalizeCityKey(query)
  const c = normalizeCityKey(candidate)
  if (!q || !c) return false
  if (q === c) return true
  // Single-character noise
  if (q.length < 2 && q !== c) return false
  // Chinese: candidate may add 市/省 etc. already stripped; also allow prefix city name
  // e.g. query 杭州, candidate 杭州市西湖风景名胜区 is NOT a city match
  // Only allow equal after strip, or candidate equals query + admin word already stripped
  return false
}

/** Rank city suggestions: exact/normalized first. */
export function rankCityNames<T extends { name: string }>(query: string, items: T[]): T[] {
  const q = normalizeCityKey(query)
  return items
    .map((item, index) => ({
      item,
      index,
      score: normalizeCityKey(item.name) === q ? 100 : 0,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.item)
}

/** Commit payload for free-text city (no coords — avoid wrong AMap POI). */
export function typedCityValue(name: string): {
  name: string
  lat?: number
  lng?: number
} {
  return { name: name.trim() }
}
