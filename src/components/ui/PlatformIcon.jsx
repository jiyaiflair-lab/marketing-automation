import { Briefcase, Camera, FileText, Mail, Megaphone, MessageSquare, Video } from 'lucide-react'

const PLATFORM_ICON_MAP = {
  LinkedIn: Briefcase,
  Instagram: Camera,
  'Internal Announcement': Megaphone,
  Blog: FileText,
  Email: Mail,
  YouTube: Video,
  'X / Twitter': MessageSquare,
}

export const PLATFORM_CALENDAR_STYLES = {
  LinkedIn:
    'border-sky-200/90 bg-sky-50/90 text-sky-900 hover:bg-sky-100/90 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-100 dark:hover:bg-sky-500/25',
  Instagram:
    'border-pink-200/90 bg-pink-50/90 text-pink-900 hover:bg-pink-100/90 dark:border-pink-500/30 dark:bg-pink-500/15 dark:text-pink-100 dark:hover:bg-pink-500/25',
  'Internal Announcement':
    'border-teal-200/90 bg-teal-50/90 text-teal-900 hover:bg-teal-100/90 dark:border-teal-500/30 dark:bg-teal-500/15 dark:text-teal-100 dark:hover:bg-teal-500/25',
  Email:
    'border-indigo-200/90 bg-indigo-50/90 text-indigo-900 hover:bg-indigo-100/90 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-100 dark:hover:bg-indigo-500/25',
}

export const PLATFORM_ACCENT_ICON_COLORS = {
  LinkedIn: 'text-sky-600 dark:text-sky-400',
  Instagram: 'text-pink-600 dark:text-pink-400',
  'Internal Announcement': 'text-teal-600 dark:text-teal-400',
  Email: 'text-indigo-600 dark:text-indigo-400',
}

/**
 * Renders the icon corresponding to a content distribution platform.
 */
export function PlatformIcon({ platform, className = 'h-3.5 w-3.5' }) {
  const Icon = PLATFORM_ICON_MAP[platform] || Megaphone
  const colorClass = PLATFORM_ACCENT_ICON_COLORS[platform] || 'text-indigo-600 dark:text-indigo-400'
  return <Icon className={`${className} ${colorClass}`} aria-hidden="true" />
}
