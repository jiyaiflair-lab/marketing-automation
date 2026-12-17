import { createContext, useContext, useEffect, useState } from 'react'
import { getSettings, saveSettings } from '../services/settingsStore'

const ThemeContext = createContext(null)

const STORAGE_KEY = 'marketflow-theme'
const VALID_MODES = new Set(['light', 'dark', 'system'])

function getSystemDark() {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

function getInitialThemeMode() {
  if (typeof window === 'undefined') return 'light'
  const settingsMode = getSettings()?.appearance?.themeMode
  if (VALID_MODES.has(settingsMode)) return settingsMode
  const saved = window.localStorage.getItem(STORAGE_KEY)
  if (VALID_MODES.has(saved)) return saved
  return 'system'
}

/**
 * Provides light/dark/system theme mode state and resolved theme controls synced with settings.
 */
export function ThemeProvider({ children }) {
  const [themeMode, setThemeModeState] = useState(getInitialThemeMode)
  const [systemDark, setSystemDark] = useState(getSystemDark)

  const theme = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = (e) => setSystemDark(e.matches)
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    window.localStorage.setItem(STORAGE_KEY, themeMode)
  }, [theme, themeMode])

  const setThemeMode = (nextMode) => {
    const validMode = VALID_MODES.has(nextMode) ? nextMode : 'system'
    setThemeModeState(validMode)
    const current = getSettings()
    if (current.appearance?.themeMode !== validMode) {
      saveSettings({
        ...current,
        appearance: { ...current.appearance, themeMode: validMode },
      })
    }
  }

  const toggleTheme = () => {
    const nextResolved = theme === 'dark' ? 'light' : 'dark'
    setThemeMode(nextResolved)
  }

  return (
    <ThemeContext.Provider
      value={{ theme, themeMode, setThemeMode, setTheme: setThemeMode, toggleTheme }}
    >
      {children}
    </ThemeContext.Provider>
  )
}

/**
 * Accesses the current theme state, mode, and toggle function.
 */
export function useTheme() {
  const context = useContext(ThemeContext)
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}
