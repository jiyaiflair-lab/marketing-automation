import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'

const TOAST_STYLES = {
  success: {
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 dark:text-emerald-400',
    ringClass: 'border-emerald-200/80 dark:border-emerald-500/30',
  },
  error: {
    icon: AlertCircle,
    iconClass: 'text-rose-600 dark:text-rose-400',
    ringClass: 'border-rose-200/80 dark:border-rose-500/30',
  },
  info: {
    icon: Info,
    iconClass: 'text-indigo-600 dark:text-indigo-400',
    ringClass: 'border-indigo-200/80 dark:border-indigo-500/30',
  },
}

/**
 * Renders active toast notifications in the bottom-right viewport corner.
 */
export function Toaster({ toasts, onDismiss }) {
  if (!toasts.length) return null

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2.5 pl-4 sm:right-6 sm:bottom-6"
    >
      {toasts.map((toast) => {
        const config = TOAST_STYLES[toast.type] || TOAST_STYLES.info
        const Icon = config.icon
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border bg-white/95 p-3.5 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-all dark:bg-slate-900/95 dark:shadow-black/40 ${config.ringClass}`}
          >
            <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${config.iconClass}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
