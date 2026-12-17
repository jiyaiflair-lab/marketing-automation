import { useEffect, useState } from 'react'
import { Bell, Building2, Info, Palette, RotateCcw, Save, SlidersHorizontal, User } from 'lucide-react'
import { AboutSection } from '../components/settings/AboutSection'
import { AppearanceSection } from '../components/settings/AppearanceSection'
import { ContentDefaultsSection } from '../components/settings/ContentDefaultsSection'
import { NotificationsSection } from '../components/settings/NotificationsSection'
import { ProfileSection } from '../components/settings/ProfileSection'
import { WorkspaceSection } from '../components/settings/WorkspaceSection'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { normalizeTones } from '../data/briefOptions'
import {
  getSettings,
  resetSettingsToDefault,
  saveSettings,
  validateSettings,
} from '../services/settingsStore'

const SECTION_LINKS = [
  { id: 'settings-profile', label: 'Profile', icon: User },
  { id: 'settings-workspace', label: 'Workspace', icon: Building2 },
  { id: 'settings-appearance', label: 'Appearance', icon: Palette },
  { id: 'settings-content-defaults', label: 'Content Defaults', icon: SlidersHorizontal },
  { id: 'settings-notifications', label: 'Notifications', icon: Bell },
  { id: 'settings-about', label: 'About', icon: Info },
]

/**
 * Settings page managing Profile, Workspace, Appearance, Content Defaults, Notifications, and About.
 */
export function SettingsPage() {
  const { themeMode, setThemeMode } = useTheme()
  const { showToast } = useToast()

  const [formState, setFormState] = useState(() => getSettings())
  const [errors, setErrors] = useState({})
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [activeSection, setActiveSection] = useState('settings-profile')

  useEffect(() => {
    setFormState((prev) => {
      if (prev.appearance?.themeMode === themeMode) return prev
      return {
        ...prev,
        appearance: { ...prev.appearance, themeMode },
      }
    })
  }, [themeMode])

  const updateSectionField = (section, field, value) => {
    setFormState((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [field]: value,
      },
    }))

    const errorKey =
      section === 'profile' && field === 'name'
        ? 'profileName'
        : section === 'profile' && field === 'email'
          ? 'profileEmail'
          : section === 'workspace' && field === 'name'
            ? 'workspaceName'
            : null

    if (errorKey && errors[errorKey]) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[errorKey]
        return next
      })
    }
  }

  const handleToggleDefaultTone = (toneOption) => {
    setFormState((prev) => {
      const current = normalizeTones(prev.contentDefaults.tone)
      const exists = current.includes(toneOption)
      const nextTones = exists
        ? current.filter((t) => t !== toneOption)
        : [...current, toneOption]
      return {
        ...prev,
        contentDefaults: {
          ...prev.contentDefaults,
          tone: nextTones,
        },
      }
    })
  }

  const handleToggleDefaultChannel = (channel) => {
    setFormState((prev) => {
      const current = prev.contentDefaults.channels || []
      const exists = current.includes(channel)
      const nextChannels = exists
        ? current.filter((c) => c !== channel)
        : [...current, channel]
      return {
        ...prev,
        contentDefaults: {
          ...prev.contentDefaults,
          channels: nextChannels,
        },
      }
    })
  }

  const handleSave = (e) => {
    e.preventDefault()
    const validationErrors = validateSettings(formState)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      showToast({
        title: 'Validation error',
        description: 'Please fix the highlighted settings fields before saving.',
        type: 'error',
      })
      return
    }

    setErrors({})
    const saved = saveSettings({
      ...formState,
      appearance: { themeMode },
    })
    setFormState(saved)
    showToast({
      title: 'Settings saved',
      description: 'Your profile, workspace, and content defaults were updated.',
      type: 'success',
    })
  }

  const handleConfirmReset = () => {
    const defaults = resetSettingsToDefault()
    setFormState(defaults)
    setErrors({})
    setThemeMode(defaults.appearance.themeMode)
    setResetDialogOpen(false)
    showToast({
      title: 'Settings reset to defaults',
      description: 'All preferences were restored. Your saved content library was preserved.',
      type: 'info',
    })
  }

  return (
    <form onSubmit={handleSave} noValidate className="lg:grid lg:grid-cols-[220px_1fr] lg:items-start lg:gap-8">
      {/* Sticky Left Settings Rail (Desktop) + Horizontal Pills (Mobile) */}
      <aside className="mb-6 lg:sticky lg:top-24 lg:mb-0">
        <nav
          aria-label="Settings sections"
          className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {SECTION_LINKS.map((link) => {
            const Icon = link.icon
            const active = activeSection === link.id
            return (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={() => setActiveSection(link.id)}
                className={[
                  'inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors',
                  active
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.04] dark:hover:text-slate-200',
                ].join(' ')}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{link.label}</span>
              </a>
            )
          })}
        </nav>

        <div className="mt-4 hidden space-y-2 border-t border-slate-200/80 pt-4 lg:block dark:border-white/[0.07]">
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Settings
          </button>
          <button
            type="button"
            onClick={() => setResetDialogOpen(true)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Default
          </button>
        </div>
      </aside>

      {/* Main Settings Column */}
      <div className="space-y-6">
        <ProfileSection
          profile={formState.profile}
          errors={errors}
          onChange={(field, value) => updateSectionField('profile', field, value)}
        />

        <WorkspaceSection
          workspace={formState.workspace}
          errors={errors}
          onChange={(field, value) => updateSectionField('workspace', field, value)}
        />

        <AppearanceSection
          onSelectMode={(mode) => updateSectionField('appearance', 'themeMode', mode)}
        />

        <ContentDefaultsSection
          defaults={formState.contentDefaults}
          onChange={(field, value) => updateSectionField('contentDefaults', field, value)}
          onToggleTone={handleToggleDefaultTone}
          onToggleChannel={handleToggleDefaultChannel}
        />

        <NotificationsSection
          notifications={formState.notifications}
          onToggle={(key, value) => updateSectionField('notifications', key, value)}
        />

        <AboutSection />

        {/* Bottom Action Bar */}
        <div className="flex flex-col-reverse gap-2 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08] dark:bg-[#0F1625]">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Changes persist locally in your browser without affecting existing content records.
          </p>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setResetDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Default
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save Settings
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={resetDialogOpen}
        title="Reset settings to defaults?"
        message="This will restore Profile, Workspace, Appearance, Content Defaults, and Notification preferences to their defaults. Your saved campaigns and content items will not be deleted."
        confirmLabel="Reset Settings"
        variant="warning"
        onConfirm={handleConfirmReset}
        onCancel={() => setResetDialogOpen(false)}
      />
    </form>
  )
}
