import { Calendar, Edit3, X } from 'lucide-react'
import { formatToneDisplay } from '../../data/briefOptions'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Modal for viewing full content details and linked campaign brief metadata.
 */
export function ContentViewModal({ content, campaign, onClose, onEdit }) {
  if (!content) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="content-view-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={content.platform} />
              <StatusBadge status={content.status} />
            </div>
            <h3
              id="content-view-title"
              className="mt-2 truncate text-lg font-semibold text-slate-900 dark:text-white"
            >
              {content.title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Campaign: {content.campaignName}</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {content.date}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {campaign && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Product / Service
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {campaign.productName || '—'}
                </span>
              </div>
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Objective
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {campaign.objective || '—'}
                </span>
              </div>
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Tone
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {formatToneDisplay(campaign.tone)}
                </span>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold tracking-wide uppercase">Content Copy</span>
              <span>{(content.text || '').length.toLocaleString()} characters</span>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
              {content.text}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 px-6 py-4 sm:flex-row sm:justify-end dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onEdit(content)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
          >
            <Edit3 className="h-4 w-4" />
            Edit in Workspace
          </button>
        </div>
      </div>
    </div>
  )
}
