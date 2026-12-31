import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  History,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserCheck,
} from 'lucide-react'
import { CHANNELS } from '../data/briefOptions'
import { fetchAuditLog } from '../services/apiClient'
import { PlatformBadge } from '../components/ui/PlatformBadge'
import { StatusBadge } from '../components/ui/StatusBadge'

const CATEGORY_TABS = [
  { id: 'all', label: 'All Activity' },
  { id: 'approval', label: 'Approvals & Reviews' },
  { id: 'publishing', label: 'Published' },
  { id: 'failures', label: 'Failures' },
  { id: 'scheduling', label: 'Scheduling' },
]

function getActionBadge(entry) {
  const lowered = (entry.action || '').toLowerCase()
  if (lowered.includes('failed')) {
    return {
      icon: AlertTriangle,
      classes:
        'bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
    }
  }
  if (lowered.includes('published')) {
    return {
      icon: Send,
      classes:
        'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30',
    }
  }
  if (lowered.includes('approved')) {
    return {
      icon: CheckCircle2,
      classes:
        'bg-teal-50 text-teal-700 ring-teal-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-500/30',
    }
  }
  if (entry.category === 'approval') {
    return {
      icon: UserCheck,
      classes:
        'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
    }
  }
  if (entry.category === 'scheduling') {
    return {
      icon: CalendarClock,
      classes:
        'bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30',
    }
  }
  return {
    icon: Sparkles,
    classes:
      'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  }
}

/**
 * Workspace-wide Audit Log showing who generated, reviewed, approved, scheduled, and published content.
 */
export function AuditLogPage() {
  const [entries, setEntries] = useState([])
  const [summary, setSummary] = useState({
    total: 0,
    approvals: 0,
    publishes: 0,
    failures: 0,
    scheduling: 0,
  })
  const [category, setCategory] = useState('all')
  const [platform, setPlatform] = useState('All')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadAuditLog = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchAuditLog({ search, category, platform })
      setEntries(Array.isArray(data?.entries) ? data.entries : [])
      if (data?.summary) {
        setSummary(data.summary)
      }
    } catch (err) {
      setError(err?.message || 'Unable to load audit log.')
    } finally {
      setLoading(false)
    }
  }, [search, category, platform])

  useEffect(() => {
    loadAuditLog()
  }, [loadAuditLog])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Track who approved, scheduled, and published every campaign post across your workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAuditLog}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Log
        </button>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
          <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Total Events
          </p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
          <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Approvals & Reviews
          </p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-teal-600 dark:text-teal-400">
            {summary.approvals}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
          <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Published Posts
          </p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {summary.publishes}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
          <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
            Publish Failures
          </p>
          <p className="tabular-nums mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {summary.failures}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={[
                  'rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/[0.1]',
                ].join(' ')}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_200px]">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by actor, post title, campaign, or action..."
              aria-label="Search audit log"
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:bg-slate-950"
            />
          </div>
          <select
            aria-label="Filter audit log by platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-sm text-slate-700 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-200 dark:focus:border-indigo-400 dark:focus:bg-slate-950"
          >
            <option value="All">All Platforms</option>
            {CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Audit Table */}
      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      ) : entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <History className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            {loading ? 'Loading audit trail...' : 'No audit events found'}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            Approval decisions, schedule updates, and LinkedIn publishing activity will appear here.
          </p>
        </div>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#0F1625]">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-400">
                  <th scope="col" className="px-5 py-3">
                    When
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Who
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Action
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Post & Campaign
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Current Status
                  </th>
                  <th scope="col" className="px-5 py-3">
                    Details
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {entries.map((entry) => {
                  const badge = getActionBadge(entry)
                  const ActionIcon = badge.icon
                  const isLiveUrl =
                    typeof entry.note === 'string' && entry.note.startsWith('https://')

                  return (
                    <tr
                      key={`${entry.content_id}-${entry.id}`}
                      className="transition-colors hover:bg-indigo-50/25 dark:hover:bg-white/[0.025]"
                    >
                      <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {entry.createdAt ||
                          (entry.timestamp
                            ? new Date(entry.timestamp).toLocaleString()
                            : '—')}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                          {entry.actor}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${badge.classes}`}
                        >
                          <ActionIcon className="h-3 w-3" />
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-col gap-1">
                          <span className="text-[13px] font-medium text-slate-900 dark:text-slate-100">
                            {entry.title}
                          </span>
                          <div className="flex items-center gap-2">
                            <PlatformBadge platform={entry.platform} />
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {entry.campaignName}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <StatusBadge status={entry.currentStatus} />
                      </td>
                      <td className="max-w-xs px-5 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                        {isLiveUrl ? (
                          <a
                            href={entry.note}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            View live post
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : entry.note ? (
                          <span className="line-clamp-2">{entry.note}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
