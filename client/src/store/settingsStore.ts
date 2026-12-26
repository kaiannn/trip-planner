import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface SettingsState {
  llmApiKey: string
  llmBaseUrl: string
  llmModel: string
  /** Web 服务 Key（restapi）— 与地图 JS Key 不是同一个 */
  amapWebServiceKey: string
  settingsOpen: boolean
  /** The first-run LLM setup dialog has been shown and dismissed once. */
  llmSetupDismissed: boolean
}

interface SettingsActions {
  setLlmApiKey: (v: string) => void
  setLlmBaseUrl: (v: string) => void
  setLlmModel: (v: string) => void
  setAmapWebServiceKey: (v: string) => void
  setSettingsOpen: (v: boolean) => void
  dismissLlmSetup: () => void
  checkKeys: () => void
}

export const useSettingsStore = create<SettingsState & SettingsActions>()(
  persist(
    (set, get) => ({
      llmApiKey: '',
      llmBaseUrl: 'https://api.deepseek.com/v1',
      llmModel: 'deepseek-chat',
      amapWebServiceKey: '',
      settingsOpen: false,
      llmSetupDismissed: false,

      setLlmApiKey: (v) => set({ llmApiKey: v }),
      setLlmBaseUrl: (v) => set({ llmBaseUrl: v }),
      setLlmModel: (v) => set({ llmModel: v }),
      setAmapWebServiceKey: (v) => set({ amapWebServiceKey: v }),
      setSettingsOpen: (v) => set({ settingsOpen: v }),
      dismissLlmSetup: () =>
        set({ llmSetupDismissed: true, settingsOpen: false }),

      checkKeys: () => {
        if (!get().llmApiKey && !get().llmSetupDismissed) {
          set({ settingsOpen: true })
        }
      },
    }),
    {
      name: 'trip-planner-settings',
      partialize: (state) => ({
        llmApiKey: state.llmApiKey,
        llmBaseUrl: state.llmBaseUrl,
        llmModel: state.llmModel,
        amapWebServiceKey: state.amapWebServiceKey,
        llmSetupDismissed: state.llmSetupDismissed,
      }),
    },
  ),
)
