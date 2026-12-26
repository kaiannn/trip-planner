import { beforeEach, describe, expect, it } from 'vitest'
import { useSettingsStore } from '../store/settingsStore'

describe('first-run LLM setup prompt', () => {
  beforeEach(() => {
    useSettingsStore.setState({
      llmApiKey: '',
      llmSetupDismissed: false,
      settingsOpen: false,
    })
  })

  it('opens once, then stays out of the way after dismissal', () => {
    useSettingsStore.getState().checkKeys()
    expect(useSettingsStore.getState().settingsOpen).toBe(true)

    useSettingsStore.getState().dismissLlmSetup()
    expect(useSettingsStore.getState().settingsOpen).toBe(false)
    expect(useSettingsStore.getState().llmSetupDismissed).toBe(true)

    useSettingsStore.getState().checkKeys()
    expect(useSettingsStore.getState().settingsOpen).toBe(false)
  })

  it('does not open when an LLM key already exists', () => {
    useSettingsStore.setState({ llmApiKey: 'sk-test' })
    useSettingsStore.getState().checkKeys()
    expect(useSettingsStore.getState().settingsOpen).toBe(false)
  })
})
