import { CheckSquare, ClipboardCheck } from 'lucide-react'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Responsive table listing approval queue items with a Review action.
 */
export function ApprovalQueueTable({ items, hasActiveFilters, onReview, onClearFilters }) {
  if (items.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900/50">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
          <CheckSquare className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
          {hasActiveFilters ? 'No matching approval items' : 'Approval Queue is clear'}
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {hasActiveFilters
            ? 'Try adjusting your search query or filters.'
            : 'Drafts submitted for approval will appear here for review.'}
        </p>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Clear Filters
          </button>
        )}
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
                Submitted Date
              </th>
              <th scope="col" className="px-5 py-3.5">
                Assigned To
              </th>
              <th scope="col" className="px-5 py-3.5">
                Status
              </th>
              <th scope="col" className="px-5 py-3.5 text-right">
                Review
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
                  {item.submittedAt || item.date}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  {item.assignedApproverName ? (
                    <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 ring-1 ring-inset ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30">
                      {item.assignedApproverName}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      Any Approver
                    </span>
                  )}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <StatusBadge status={item.status} />
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap text-right">
                  <button
                    type="button"
                    onClick={() => onReview(item)}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors',
                      item.status === 'Pending Approval'
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs hover:from-indigo-500 hover:to-violet-500'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                    ].join(' ')}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Review
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
