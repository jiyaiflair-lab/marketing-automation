import { Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useTheme } from '../../context/ThemeContext'
import { SettingsSectionCard } from './SettingsSectionCard'

const APPEARANCE_MODES = [
  {
    id: 'light',
    label: 'Light',
    description: 'Clean bright workspace',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Low-glare dark workspace',
    icon: Moon,
  },
  {
    id: 'system',
    label: 'System',
    description: 'Match device preference',
    icon: Monitor,
  },
]

/**
 * Appearance settings section synced with the global ThemeContext and top bar toggle.
 */
export function AppearanceSection({ onSelectMode }) {
  const { themeMode, setThemeMode } = useTheme()

  const handleSelect = (mode) => {
    setThemeMode(mode)
    onSelectMode?.(mode)
  }

  return (
    <SettingsSectionCard
      id="settings-appearance"
      icon={Palette}
      title="Appearance"
      description="Choose Light, Dark, or System mode. Synced with the top bar theme toggle."
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Theme mode">
        {APPEARANCE_MODES.map((option) => {
          const Icon = option.icon
          const selected = themeMode === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => handleSelect(option.id)}
              className={[
                'flex items-start gap-3 rounded-2xl border p-4 text-left transition-all',
                selected
                  ? 'border-indigo-500 bg-gradient-to-br from-indigo-50 to-violet-50 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:from-indigo-500/15 dark:to-violet-500/15'
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:bg-slate-800/70',
              ].join(' ')}
            >
              <div
                className={[
                  'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                  selected
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                ].join(' ')}
              >
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div>
                <p
                  className={[
                    'text-sm font-semibold',
                    selected
                      ? 'text-indigo-900 dark:text-indigo-200'
                      : 'text-slate-900 dark:text-white',
                  ].join(' ')}
                >
                  {option.label}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {option.description}
                </p>
              </div>
            </button>
          )
        })}
      </div>
    </SettingsSectionCard>
  )
}
