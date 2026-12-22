import { CalendarPlus, CheckCircle2, ExternalLink, Eye, FolderInput, FolderOpen, Loader2, Pencil, RotateCw, Trash2 } from 'lucide-react'
import { isAutoPublishChannel } from '../../data/briefOptions'
import { formatDisplayDateTime } from '../../services/dateUtils'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Responsive table displaying saved marketing content items and row actions.
 */
export function ContentLibraryTable({
  items,
  hasActiveFilters,
  retryingId = null,
  canManageLocked = true,
  onView,
  onEdit,
  onMoveCampaign,
  onSchedule,
  onRetryPublish,
  onMarkPublished,
  onDelete,
  onClearFilters,
  onCreateNew,
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
          <FolderOpen className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
          {hasActiveFilters ? 'No matching content found' : 'Your Content Library is empty'}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {hasActiveFilters
            ? 'Try adjusting your search query or clearing the platform and status filters.'
            : 'Create a campaign brief to generate and save drafts to your library.'}
        </p>
        <div className="mt-4 flex justify-center gap-2">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Clear Filters
            </button>
          ) : (
            <button
              type="button"
              onClick={onCreateNew}
              className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500"
            >
              Create Content
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800/80 dark:bg-slate-900">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/70 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:border-slate-800/80 dark:bg-slate-800/40 dark:text-slate-400">
              <th scope="col" className="px-5 py-3.5">
                Title
              </th>
              <th scope="col" className="px-5 py-3.5">
                Campaign
              </th>
              <th scope="col" className="px-5 py-3.5">
                Platform
              </th>
              <th scope="col" className="px-5 py-3.5">
                Date
              </th>
              <th scope="col" className="px-5 py-3.5">
                Status
              </th>
              <th scope="col" className="px-5 py-3.5 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {items.map((item) => (
              <tr
                key={item.content_id}
                className="transition-colors hover:bg-indigo-50/30 dark:hover:bg-slate-800/40"
              >
                <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-slate-100">
                  {item.title}
                </td>
                <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                  {item.campaignName}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <PlatformBadge platform={item.platform} />
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
                  <div>{item.date}</div>
                  {(item.status === 'Scheduled' || item.status === 'Ready to Publish' || item.status === 'Failed') && item.scheduledAt && (
                    <div className="text-[11px] text-indigo-600 dark:text-indigo-400">
                      {formatDisplayDateTime(item.scheduledAt)}
                    </div>
                  )}
                </td>
                <td className="px-5 py-3.5">
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge status={item.status} />
                    {item.status === 'Failed' && item.publishError && (
                      <p
                        title={item.publishError}
                        className="max-w-[240px] truncate text-[11px] font-medium text-rose-600 dark:text-rose-400"
                      >
                        {item.publishError}
                      </p>
                    )}
                    {item.status === 'Published' && item.linkedinPostUrl && (
                      <a
                        href={item.linkedinPostUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                      >
                        View on LinkedIn
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    {!isAutoPublishChannel(item.platform) &&
                      item.status === 'Ready to Publish' &&
                      onMarkPublished && (
                        <button
                          type="button"
                          disabled={retryingId === item.content_id}
                          onClick={() => onMarkPublished(item)}
                          aria-label={`Mark ${item.title} as published`}
                          className="mr-1 inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
                        >
                          {retryingId === item.content_id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Mark Published
                        </button>
                      )}
                    {item.platform === 'LinkedIn' &&
                      item.status === 'Failed' &&
                      onRetryPublish && (
                        <button
                          type="button"
                          disabled={retryingId === item.content_id}
                          onClick={() => onRetryPublish(item)}
                          aria-label={`Retry publishing ${item.title}`}
                          className="mr-1 inline-flex h-8 items-center gap-1 rounded-lg bg-sky-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
                        >
                          {retryingId === item.content_id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RotateCw className="h-3.5 w-3.5" />
                          )}
                          Retry
                        </button>
                      )}
                    {(item.status === 'Approved' || item.status === 'Failed') && onSchedule && (
                      <button
                        type="button"
                        onClick={() => onSchedule(item)}
                        aria-label={`Schedule ${item.title}`}
                        title={item.status === 'Failed' ? 'Reschedule' : 'Schedule'}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-indigo-600 transition-colors hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-500/15"
                      >
                        <CalendarPlus className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onView(item)}
                      aria-label={`View ${item.title}`}
                      title="View"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    {onMoveCampaign &&
                      (canManageLocked ||
                        ![
                          'Pending Approval',
                          'Approved',
                          'Scheduled',
                          'Ready to Publish',
                          'Publishing',
                          'Published',
                        ].includes(item.status)) && (
                        <button
                          type="button"
                          onClick={() => onMoveCampaign(item)}
                          aria-label={`Move ${item.title} to another campaign`}
                          title="Move to Campaign"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                        >
                          <FolderInput className="h-4 w-4" />
                        </button>
                      )}
                    {item.status !== 'Published' &&
                      (canManageLocked ||
                        !['Pending Approval', 'Approved', 'Scheduled', 'Ready to Publish', 'Publishing'].includes(
                          item.status
                        )) && (
                        <>
                          <button
                            type="button"
                            onClick={() => onEdit(item)}
                            aria-label={`Edit ${item.title}`}
                            title="Edit in Workspace"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDelete(item)}
                            aria-label={`Delete ${item.title}`}
                            title="Delete"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </>
                      )}
                    {item.status === 'Published' && canManageLocked && (
                      <button
                        type="button"
                        onClick={() => onDelete(item)}
                        aria-label={`Delete ${item.title}`}
                        title="Delete"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
