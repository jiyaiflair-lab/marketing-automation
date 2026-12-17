import { useCallback, useEffect, useState } from 'react'
import { getSettings, SETTINGS_UPDATED_EVENT } from '../services/settingsStore'

/**
 * Subscribes to persisted application settings in localStorage.
 */
export function useSettingsStore() {
  const [settings, setSettings] = useState(() => getSettings())

  const refresh = useCallback(() => {
    setSettings(getSettings())
  }, [])

  useEffect(() => {
    const handleUpdate = () => refresh()
    window.addEventListener(SETTINGS_UPDATED_EVENT, handleUpdate)
    window.addEventListener('storage', handleUpdate)
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, handleUpdate)
      window.removeEventListener('storage', handleUpdate)
    }
  }, [refresh])

  return { settings, refresh }
}
