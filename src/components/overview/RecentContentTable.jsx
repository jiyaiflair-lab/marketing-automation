import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Displays the Recent Content table on the Overview dashboard.
 */
export function RecentContentTable({ items }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#0F1625]">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-white/[0.07]">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
            Recent Content
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Latest marketing assets across active campaigns
          </p>
        </div>
        <span className="tabular-nums rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          {items.length} items
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
              <th scope="col" className="px-5 py-3">
                Title
              </th>
              <th scope="col" className="px-5 py-3">
                Campaign
              </th>
              <th scope="col" className="px-5 py-3">
                Platform
              </th>
              <th scope="col" className="px-5 py-3">
                Date
              </th>
              <th scope="col" className="px-5 py-3">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {items.map((row) => (
              <tr
                key={row.content_id || row.id}
                className="transition-colors hover:bg-indigo-50/35 dark:hover:bg-white/[0.025]"
              >
                <td className="px-5 py-3.5 text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                  {row.title}
                </td>
                <td className="px-5 py-3.5 text-[13px] text-slate-600 dark:text-slate-300">
                  {row.campaignName || row.campaign}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <PlatformBadge platform={row.platform} />
                </td>
                <td className="tabular-nums px-5 py-3.5 text-xs whitespace-nowrap text-slate-500 dark:text-slate-400">
                  {row.date}
                </td>
                <td className="px-5 py-3.5 whitespace-nowrap">
                  <StatusBadge status={row.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
