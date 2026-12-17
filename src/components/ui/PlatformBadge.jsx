import { PlatformIcon } from './PlatformIcon'

const PLATFORM_STYLES = {
  LinkedIn:
    'bg-sky-50/90 text-sky-700 ring-sky-200/70 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/25',
  Blog: 'bg-violet-50/90 text-violet-700 ring-violet-200/70 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25',
  Instagram:
    'bg-pink-50/90 text-pink-700 ring-pink-200/70 dark:bg-pink-500/10 dark:text-pink-300 dark:ring-pink-500/25',
  'Internal Announcement':
    'bg-teal-50/90 text-teal-700 ring-teal-200/70 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/25',
  Email:
    'bg-indigo-50/90 text-indigo-700 ring-indigo-200/70 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/25',
  'X / Twitter':
    'bg-slate-100 text-slate-700 ring-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  YouTube:
    'bg-rose-50/90 text-rose-700 ring-rose-200/70 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/25',
}

/**
 * Reusable badge for displaying a content distribution platform with icon.
 */
export function PlatformBadge({ platform }) {
  const pillClass =
    PLATFORM_STYLES[platform] ||
    'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${pillClass}`}
    >
      <PlatformIcon platform={platform} className="h-3.5 w-3.5 shrink-0" />
      <span>{platform}</span>
    </span>
  )
}
