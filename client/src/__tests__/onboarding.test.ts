import { afterEach, describe, expect, it, vi } from 'vitest'
import { hasSeenMapGuide, markMapGuideSeen } from '../lib/onboarding'

class MemoryStorage {
  private data = new Map<string, string>()

  getItem(key: string) {
    return this.data.get(key) ?? null
  }

  setItem(key: string, value: string) {
    this.data.set(key, value)
  }
}

describe('map guide flag', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('remembers that the guide was dismissed', () => {
    vi.stubGlobal('localStorage', new MemoryStorage())
    expect(hasSeenMapGuide()).toBe(false)
    markMapGuideSeen()
    expect(hasSeenMapGuide()).toBe(true)
  })

  it('fails safely when browser storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    })
    expect(hasSeenMapGuide()).toBe(false)
    expect(() => markMapGuideSeen()).not.toThrow()
  })
})
