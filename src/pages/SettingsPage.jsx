import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Bell,
  Building2,
  Info,
  Link2,
  Palette,
  RotateCcw,
  Save,
  SlidersHorizontal,
  User,
  Users,
} from 'lucide-react'
import { AboutSection } from '../components/settings/AboutSection'
import { AppearanceSection } from '../components/settings/AppearanceSection'
import { ContentDefaultsSection } from '../components/settings/ContentDefaultsSection'
import { IntegrationsSection } from '../components/settings/IntegrationsSection'
import { NotificationsSection } from '../components/settings/NotificationsSection'
import { ProfileSection } from '../components/settings/ProfileSection'
import { TeamSection } from '../components/settings/TeamSection'
import { WorkspaceSection } from '../components/settings/WorkspaceSection'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { normalizeTones } from '../data/briefOptions'
import {
  disconnectGmail,
  disconnectGoogleCalendar,
  disconnectLinkedIn,
  fetchGmailStatus,
  fetchGoogleCalendars,
  fetchGoogleCalendarStatus,
  fetchLinkedInStatus,
  fetchNotificationSettings,
  getGmailAuthUrl,
  getGoogleCalendarAuthUrl,
  getLinkedInAuthUrl,
  saveNotificationSettings,
  selectGoogleCalendar,
  sendGmailTestEmail,
} from '../services/apiClient'
import {
  getSettings,
  resetSettingsToDefault,
  saveSettings,
  validateSettings,
} from '../services/settingsStore'

const BASE_SECTION_LINKS = [
  { id: 'settings-profile', label: 'Profile', icon: User },
  { id: 'settings-workspace', label: 'Workspace', icon: Building2 },
  { id: 'settings-integrations', label: 'Connected Accounts', icon: Link2 },
  { id: 'settings-team', label: 'Team & Roles', icon: Users, approverOnly: true },
  { id: 'settings-appearance', label: 'Appearance', icon: Palette },
  { id: 'settings-content-defaults', label: 'Content Defaults', icon: SlidersHorizontal },
  { id: 'settings-notifications', label: 'Notifications', icon: Bell },
  { id: 'settings-about', label: 'About', icon: Info },
]

/**
 * Settings page managing Profile, Workspace, Connected Accounts, Team, Appearance, Content Defaults, Notifications, and About.
 */
export function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { user, isApprover, updateProfile } = useAuth()
  const { themeMode, setThemeMode } = useTheme()
  const { showToast } = useToast()

  const sectionLinks = BASE_SECTION_LINKS.filter((link) => !link.approverOnly || isApprover)

  const [formState, setFormState] = useState(() => {
    const base = getSettings()
    if (!user) return base
    return {
      ...base,
      profile: {
        ...base.profile,
        name: user.name || base.profile.name,
        email: user.email || base.profile.email,
        jobTitle: user.jobTitle ?? base.profile.jobTitle,
      },
    }
  })

  useEffect(() => {
    if (!user) return
    setFormState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        name: user.name || prev.profile.name,
        email: user.email || prev.profile.email,
        jobTitle: user.jobTitle ?? '',
      },
    }))
  }, [user])
  const [errors, setErrors] = useState({})
  const [resetDialogOpen, setResetDialogOpen] = useState(false)
  const [activeSection, setActiveSection] = useState('settings-profile')
  const [linkedinStatus, setLinkedinStatus] = useState(null)
  const [linkedinLoading, setLinkedinLoading] = useState(false)
  const [gmailStatus, setGmailStatus] = useState(null)
  const [gmailLoading, setGmailLoading] = useState(false)
  const [gmailTestSending, setGmailTestSending] = useState(false)
  const [gcalStatus, setGcalStatus] = useState(null)
  const [gcalCalendars, setGcalCalendars] = useState([])
  const [gcalLoading, setGcalLoading] = useState(false)
  const [notificationConfig, setNotificationConfig] = useState({
    configured: false,
    enabled: true,
    events: {
      draftsGenerated: true,
      submitted: true,
      approved: true,
      rejected: true,
      changesRequested: true,
      scheduled: true,
      published: true,
      failed: true,
      linkedinExpiry: true,
    },
  })
  const [savingNotifications, setSavingNotifications] = useState(false)

  const loadNotificationConfig = useCallback(async () => {
    try {
      const data = await fetchNotificationSettings()
      setNotificationConfig((prev) => ({
        ...prev,
        configured: Boolean(data.configured),
        enabled: data.enabled !== false,
        events: { ...prev.events, ...(data.events || {}) },
      }))
    } catch {
      // Ignore if offline
    }
  }, [])

  const loadLinkedInConnection = useCallback(async () => {
    try {
      const data = await fetchLinkedInStatus()
      setLinkedinStatus(data)
      window.dispatchEvent(new Event('marketflow:linkedin-updated'))
    } catch {
      // Backend offline or unavailable
    }
  }, [])

  const loadGmailConnection = useCallback(async () => {
    try {
      const data = await fetchGmailStatus()
      setGmailStatus(data)
    } catch {
      // Backend offline or unavailable
    }
  }, [])

  const loadGoogleCalendarConnection = useCallback(async () => {
    try {
      const data = await fetchGoogleCalendarStatus()
      setGcalStatus(data)
      if (data?.connected && isApprover) {
        const list = await fetchGoogleCalendars().catch(() => [])
        setGcalCalendars(Array.isArray(list) ? list : [])
      } else {
        setGcalCalendars([])
      }
    } catch {
      // Backend offline or unavailable
    }
  }, [isApprover])

  useEffect(() => {
    loadLinkedInConnection()
    loadGmailConnection()
    loadGoogleCalendarConnection()
    loadNotificationConfig()
  }, [loadLinkedInConnection, loadGmailConnection, loadGoogleCalendarConnection, loadNotificationConfig])

  useEffect(() => {
    const liFlag = searchParams.get('linkedin')
    const liError = searchParams.get('linkedin_error')
    const gmailFlag = searchParams.get('gmail')
    const gmailError = searchParams.get('gmail_error')
    const gcalFlag = searchParams.get('gcal')
    const gcalError = searchParams.get('gcal_error')
    if (liFlag === 'connected') {
      showToast({
        title: 'LinkedIn connected',
        description: 'Scheduled LinkedIn posts will now publish automatically to your profile.',
        type: 'success',
      })
      setSearchParams({}, { replace: true })
      loadLinkedInConnection()
    } else if (liError) {
      showToast({
        title: 'LinkedIn connection failed',
        description: liError,
        type: 'error',
      })
      setSearchParams({}, { replace: true })
    } else if (gmailFlag === 'connected') {
      showToast({
        title: 'Gmail connected',
        description: 'Approved Email campaigns can now be sent through Gmail.',
        type: 'success',
      })
      setSearchParams({}, { replace: true })
      loadGmailConnection()
    } else if (gmailError) {
      showToast({
        title: 'Gmail connection failed',
        description: gmailError,
        type: 'error',
      })
      setSearchParams({}, { replace: true })
    } else if (gcalFlag === 'connected') {
      showToast({
        title: 'Google Calendar connected',
        description: 'Scheduled posts will now sync to Google Calendar.',
        type: 'success',
      })
      setSearchParams({}, { replace: true })
      loadGoogleCalendarConnection()
    } else if (gcalError) {
      showToast({
        title: 'Google Calendar connection failed',
        description: gcalError,
        type: 'error',
      })
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams, showToast, loadLinkedInConnection, loadGmailConnection, loadGoogleCalendarConnection])

  const handleConnectGoogle = async () => {
    setGcalLoading(true)
    try {
      const redirectUrl = `${window.location.origin}/settings`
      const { authUrl } = await getGoogleCalendarAuthUrl(redirectUrl)
      if (!authUrl) {
        throw new Error('Backend did not return a Google authorization URL.')
      }
      window.location.assign(authUrl)
    } catch (error) {
      setGcalLoading(false)
      showToast({
        title: 'Cannot start Google sign-in',
        description: error?.message || 'Check Google OAuth credentials in backend/.env.',
        type: 'error',
      })
    }
  }

  const handleDisconnectGoogle = async () => {
    setGcalLoading(true)
    try {
      const next = await disconnectGoogleCalendar()
      setGcalStatus(next)
      setGcalCalendars([])
      showToast({
        title: 'Google Calendar disconnected',
        description: 'Scheduled posts remain saved in MarketFlow AI.',
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Disconnect failed',
        description: error?.message || 'Unable to disconnect Google Calendar.',
        type: 'error',
      })
    } finally {
      setGcalLoading(false)
    }
  }

  const handleSelectGoogleCalendar = async (calendarId, calendarName) => {
    setGcalLoading(true)
    try {
      const updated = await selectGoogleCalendar(calendarId, calendarName)
      setGcalStatus(updated)
      showToast({
        title: 'Calendar updated',
        description: `Scheduled posts now sync to "${updated.selectedCalendarName}".`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Update failed',
        description: error?.message || 'Unable to update selected calendar.',
        type: 'error',
      })
    } finally {
      setGcalLoading(false)
    }
  }

  const handleConnectGmail = async () => {
    setGmailLoading(true)
    try {
      const redirectUrl = `${window.location.origin}/settings`
      const { authUrl } = await getGmailAuthUrl(redirectUrl)
      if (!authUrl) {
        throw new Error('Backend did not return a Gmail authorization URL.')
      }
      window.location.assign(authUrl)
    } catch (error) {
      setGmailLoading(false)
      showToast({
        title: 'Cannot start Gmail sign-in',
        description: error?.message || 'Check Google OAuth credentials in backend/.env.',
        type: 'error',
      })
    }
  }

  const handleDisconnectGmail = async () => {
    setGmailLoading(true)
    try {
      const next = await disconnectGmail()
      setGmailStatus(next)
      showToast({
        title: 'Gmail disconnected',
        description: 'Email campaigns will not send until Gmail is reconnected.',
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Disconnect failed',
        description: error?.message || 'Unable to disconnect Gmail.',
        type: 'error',
      })
    } finally {
      setGmailLoading(false)
    }
  }

  const handleSendGmailTest = async (toEmail) => {
    setGmailTestSending(true)
    try {
      await sendGmailTestEmail({ toEmail })
      showToast({
        title: 'Test email sent',
        description: `Check ${toEmail} for your test message from MarketFlow AI.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Test email failed',
        description: error?.message || 'Unable to send test email via Gmail.',
        type: 'error',
      })
    } finally {
      setGmailTestSending(false)
    }
  }

  const handleConnectLinkedIn = async () => {
    setLinkedinLoading(true)
    try {
      const redirectUrl = `${window.location.origin}/settings`
      const { authUrl } = await getLinkedInAuthUrl(redirectUrl)
      if (!authUrl) {
        throw new Error('Backend did not return a LinkedIn authorization URL.')
      }
      window.location.assign(authUrl)
    } catch (error) {
      setLinkedinLoading(false)
      showToast({
        title: 'Cannot start LinkedIn sign-in',
        description: error?.message || 'Check your LinkedIn credentials in backend/.env.',
        type: 'error',
      })
    }
  }

  const handleDisconnectLinkedIn = async () => {
    setLinkedinLoading(true)
    try {
      const next = await disconnectLinkedIn()
      setLinkedinStatus(next)
      window.dispatchEvent(new Event('marketflow:linkedin-updated'))
      showToast({
        title: 'LinkedIn disconnected',
        description: 'Your scheduled LinkedIn posts remain saved, but will not auto-publish until reconnected.',
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Disconnect failed',
        description: error?.message || 'Unable to disconnect LinkedIn.',
        type: 'error',
      })
    } finally {
      setLinkedinLoading(false)
    }
  }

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
        ...(section === 'workspace' && field === 'timeZone' ? { timeZoneCustomized: true } : {}),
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

  const handleSaveNotificationConfig = async () => {
    setSavingNotifications(true)
    try {
      const updated = await saveNotificationSettings({
        enabled: notificationConfig.enabled,
        events: notificationConfig.events,
      })
      setNotificationConfig((prev) => ({
        ...prev,
        configured: Boolean(updated.configured),
        enabled: updated.enabled !== false,
        events: { ...prev.events, ...(updated.events || {}) },
      }))
      showToast({
        title: 'Notification preferences saved',
        description: updated.enabled
          ? 'Slack notification routing is enabled.'
          : 'Slack notifications were paused.',
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Could not save notifications',
        description: error?.message || 'Unable to update notification settings.',
        type: 'error',
      })
    } finally {
      setSavingNotifications(false)
    }
  }

  const handleSave = async (e) => {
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
    try {
      if (user) {
        await updateProfile({
          name: formState.profile.name.trim(),
          jobTitle: (formState.profile.jobTitle || '').trim(),
        })
      }
      const saved = saveSettings({
        ...formState,
        appearance: { themeMode },
      })
      setFormState(saved)
      if (isApprover) {
        await saveNotificationSettings({
          enabled: notificationConfig.enabled,
          events: notificationConfig.events,
        })
        await loadNotificationConfig()
      }
      showToast({
        title: 'Settings saved',
        description: 'Your profile, workspace, and content defaults were updated.',
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Save failed',
        description: error?.message || 'Unable to update your profile.',
        type: 'error',
      })
    }
  }

  const handleConfirmReset = () => {
    const defaults = resetSettingsToDefault()
    const nextState = user
      ? saveSettings({
          ...defaults,
          profile: {
            ...defaults.profile,
            avatar: '',
            name: user.name || defaults.profile.name,
            email: user.email || defaults.profile.email,
            jobTitle: user.jobTitle ?? '',
          },
        })
      : defaults
    setFormState(nextState)
    setErrors({})
    setThemeMode(nextState.appearance.themeMode)
    setResetDialogOpen(false)
    showToast({
      title: 'Settings reset to defaults',
      description: 'All preferences were restored. Your account and content library were preserved.',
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
          {sectionLinks.map((link) => {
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
          role={user?.role}
          emailLocked={Boolean(user)}
          errors={errors}
          onChange={(field, value) => updateSectionField('profile', field, value)}
        />

        <WorkspaceSection
          workspace={formState.workspace}
          errors={errors}
          onChange={(field, value) => updateSectionField('workspace', field, value)}
        />

        <IntegrationsSection
          linkedinStatus={linkedinStatus}
          loading={linkedinLoading}
          gmailStatus={gmailStatus}
          gmailLoading={gmailLoading}
          gmailTestSending={gmailTestSending}
          gcalStatus={gcalStatus}
          gcalCalendars={gcalCalendars}
          gcalLoading={gcalLoading}
          canManage={isApprover}
          onConnectLinkedIn={handleConnectLinkedIn}
          onDisconnectLinkedIn={handleDisconnectLinkedIn}
          onConnectGmail={handleConnectGmail}
          onDisconnectGmail={handleDisconnectGmail}
          onSendGmailTest={handleSendGmailTest}
          onConnectGoogle={handleConnectGoogle}
          onDisconnectGoogle={handleDisconnectGoogle}
          onSelectGoogleCalendar={handleSelectGoogleCalendar}
        />

        {isApprover && <TeamSection currentUser={user} />}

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
          config={notificationConfig}
          canManage={isApprover}
          saving={savingNotifications}
          onConfigChange={(patch) =>
            setNotificationConfig((prev) => ({ ...prev, ...patch }))
          }
          onEventToggle={(key, value) =>
            setNotificationConfig((prev) => ({
              ...prev,
              events: { ...prev.events, [key]: value },
            }))
          }
          onSaveConfig={handleSaveNotificationConfig}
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
