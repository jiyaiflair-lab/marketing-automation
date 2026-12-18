import { EMPTY_BRIEF, normalizeTones } from '../data/briefOptions.js'

const SETTINGS_KEY = 'marketflow_settings_v1'
export const SETTINGS_UPDATED_EVENT = 'marketflow:settings-updated'
export const MAX_AVATAR_BYTES = 512 * 1024 // 512 KB

export const LANGUAGE_OPTIONS = [
  'English (US)',
  'English (UK)',
  'Spanish',
  'French',
  'German',
  'Japanese',
]

export function getBrowserTimeZone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz || 'UTC'
  } catch {
    return 'UTC'
  }
}

const BASE_TIMEZONE_OPTIONS = [
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'UTC',
]

const detectedTimeZone = getBrowserTimeZone()

export const TIMEZONE_OPTIONS = BASE_TIMEZONE_OPTIONS.includes(detectedTimeZone)
  ? BASE_TIMEZONE_OPTIONS
  : [detectedTimeZone, ...BASE_TIMEZONE_OPTIONS]

export const DATE_FORMAT_OPTIONS = [
  'MMM D, YYYY',
  'MM/DD/YYYY',
  'DD/MM/YYYY',
  'YYYY-MM-DD',
]

export const DEFAULT_SETTINGS = {
  profile: {
    avatar: '',
    name: 'Maya Lin',
    email: 'maya@marketflow.io',
    jobTitle: 'Content Lead',
    department: 'Marketing',
  },
  workspace: {
    name: 'MarketFlow Studio',
    description: 'Centralized SaaS marketing content planning, review, and scheduling workspace.',
    language: 'English (US)',
    timeZone: detectedTimeZone,
    timeZoneCustomized: false,
    dateFormat: 'MMM D, YYYY',
  },
  appearance: {
    themeMode: 'system',
  },
  contentDefaults: {
    tone: ['Professional'],
    channels: ['LinkedIn'],
    language: 'English (US)',
    hashtags: '#MarketFlow #B2BMarketing',
    callToAction: 'Explore how your team can streamline campaign workflows today.',
  },
  notifications: {
    submitted: true,
    approved: true,
    rejected: true,
    changesRequested: true,
    upcoming: true,
    published: true,
    failed: true,
  },
}

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_SETTINGS))
}

function mergeSettings(raw) {
  const defaults = cloneDefaults()
  if (!raw || typeof raw !== 'object') return defaults

  const rawWorkspace = raw.workspace || {}
  const migratedTimeZone =
    !rawWorkspace.timeZoneCustomized &&
    rawWorkspace.timeZone === 'America/New_York' &&
    detectedTimeZone !== 'America/New_York'
      ? detectedTimeZone
      : rawWorkspace.timeZone || defaults.workspace.timeZone

  return {
    profile: { ...defaults.profile, ...(raw.profile || {}) },
    workspace: {
      ...defaults.workspace,
      ...rawWorkspace,
      timeZone: migratedTimeZone,
    },
    appearance: { ...defaults.appearance, ...(raw.appearance || {}) },
    contentDefaults: {
      ...defaults.contentDefaults,
      ...(raw.contentDefaults || {}),
      tone:
        raw.contentDefaults?.tone !== undefined
          ? normalizeTones(raw.contentDefaults.tone)
          : defaults.contentDefaults.tone,
      channels: Array.isArray(raw.contentDefaults?.channels)
        ? raw.contentDefaults.channels
        : defaults.contentDefaults.channels,
    },
    notifications: { ...defaults.notifications, ...(raw.notifications || {}) },
  }
}

export function getSettings() {
  if (typeof window === 'undefined') return cloneDefaults()
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (raw === null) {
      const defaults = cloneDefaults()
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(defaults))
      return defaults
    }
    return mergeSettings(JSON.parse(raw))
  } catch {
    return cloneDefaults()
  }
}

export function saveSettings(nextSettings) {
  const normalized = mergeSettings(nextSettings)
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(normalized))
    window.dispatchEvent(new CustomEvent(SETTINGS_UPDATED_EVENT))
  }
  return normalized
}

export function resetSettingsToDefault() {
  const defaults = cloneDefaults()
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(defaults))
    window.dispatchEvent(new CustomEvent(SETTINGS_UPDATED_EVENT))
  }
  return defaults
}

export function validateSettings(settings) {
  const errors = {}
  const name = settings.profile?.name?.trim() || ''
  const email = settings.profile?.email?.trim() || ''
  const workspaceName = settings.workspace?.name?.trim() || ''

  if (!name) {
    errors.profileName = 'Name is required.'
  }

  if (!email) {
    errors.profileEmail = 'Email is required.'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.profileEmail = 'Enter a valid email address.'
  }

  if (!workspaceName) {
    errors.workspaceName = 'Workspace name is required.'
  }

  return errors
}

/**
 * Computes up to 2 uppercase initials from a user's display name.
 */
export function getInitials(name) {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'MF'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
}

/**
 * Builds a fresh Campaign Brief prefilled with saved Content Defaults.
 */
export function buildDefaultBrief() {
  const { contentDefaults } = getSettings()
  const notes = []

  if (contentDefaults.language) {
    notes.push(`Language: ${contentDefaults.language}`)
  }
  if (contentDefaults.hashtags?.trim()) {
    notes.push(`Default Hashtags: ${contentDefaults.hashtags.trim()}`)
  }
  if (contentDefaults.callToAction?.trim()) {
    notes.push(`Call to Action: ${contentDefaults.callToAction.trim()}`)
  }

  return {
    ...EMPTY_BRIEF,
    tone: normalizeTones(contentDefaults.tone),
    channels: Array.isArray(contentDefaults.channels) ? [...contentDefaults.channels] : [],
    additionalInstructions: notes.join('\n'),
  }
}
