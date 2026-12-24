import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, CheckCircle2, Clock, FileText, PenSquare } from 'lucide-react'
import { RecentContentTable } from '../components/overview/RecentContentTable'
import { StatCard } from '../components/ui/StatCard'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useContentStore } from '../hooks/useContentStore'
import { useSettingsStore } from '../hooks/useSettingsStore'
import { publishContentToLinkedIn } from '../services/apiClient'
import { upsertContent } from '../services/contentStore'

/**
 * Overview dashboard page displaying key live metrics, quick actions, and recent content.
 */
export function OverviewPage() {
  const { contents } = useContentStore()
  const { settings } = useSettingsStore()
  const { isApprover, user } = useAuth()
  const { showToast } = useToast()
  const [retryingId, setRetryingId] = useState(null)

  const handleRetryPublish = async (item) => {
    const actorName = user?.name?.trim() || settings.profile?.name?.trim() || 'Approver'
    setRetryingId(item.content_id)
    try {
      const updated = await publishContentToLinkedIn(item.content_id, actorName)
      upsertContent(updated, { syncBackend: false })
      if (updated.status === 'Published') {
        showToast({
          title: 'Published to LinkedIn',
          description: `"${updated.title}" is now live on your LinkedIn profile.`,
          type: 'success',
        })
      } else {
        showToast({
          title: 'LinkedIn publish failed',
          description: updated.publishError || 'Unable to publish to LinkedIn.',
          type: 'error',
        })
      }
    } catch (error) {
      showToast({
        title: 'LinkedIn publish failed',
        description: error?.message || 'Unable to publish to LinkedIn.',
        type: 'error',
      })
    } finally {
      setRetryingId(null)
    }
  }

  const totalCount = contents.length
  const pendingCount = contents.filter((item) => item.status === 'Pending Approval').length
  const scheduledCount = contents.filter((item) => item.status === 'Scheduled').length
  const readyToPublishCount = contents.filter((item) => item.status === 'Ready to Publish').length
  const publishedCount = contents.filter((item) => item.status === 'Published').length
  const draftCount = contents.filter((item) => item.status === 'Draft').length
  const changesRequestedCount = contents.filter(
    (item) => item.status === 'Changes Requested'
  ).length

  const cards = [
    {
      id: 'total-content',
      title: 'Total Content',
      value: String(totalCount),
      change: `${draftCount} in draft`,
      tone: 'indigo',
      icon: FileText,
    },
    {
      id: 'pending-approvals',
      title: 'Pending Approvals',
      value: String(pendingCount),
      change:
        changesRequestedCount > 0
          ? `${changesRequestedCount} changes requested`
          : 'Awaiting review',
      tone: 'amber',
      icon: Clock,
    },
    {
      id: 'scheduled-posts',
      title: 'Scheduled Posts',
      value: String(scheduledCount),
      change:
        readyToPublishCount > 0
          ? `${readyToPublishCount} ready to publish now`
          : 'Queued on calendar',
      tone: 'violet',
      icon: CalendarClock,
    },
    {
      id: 'published',
      title: 'Published',
      value: String(publishedCount),
      change: 'Live assets',
      tone: 'emerald',
      icon: CheckCircle2,
    },
  ]

  const recentItems = [...contents]
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
    .slice(0, 6)

  return (
    <div className="space-y-6">
      {/* Sleek Workspace Header Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-white">
            Welcome back, {(user?.name || settings.profile.name).split(' ')[0]}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Here is your live content pipeline across {settings.workspace.name}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/approvals"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
          >
            Review Queue
            {pendingCount > 0 && (
              <span className="tabular-nums rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                {pendingCount}
              </span>
            )}
          </Link>
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500"
          >
            <PenSquare className="h-3.5 w-3.5" />
            Create Content
          </Link>
        </div>
      </div>

      {/* Action Banner: Ready to Publish manual posts */}
      {readyToPublishCount > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-fuchsia-200/90 bg-fuchsia-50/80 px-4 py-3 text-xs text-fuchsia-900 sm:flex-row sm:items-center sm:justify-between dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-200">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-fuchsia-500" />
            <span>
              <span className="font-semibold">
                {readyToPublishCount} manual post{readyToPublishCount === 1 ? '' : 's'} Ready to Publish.
              </span>{' '}
              Open Content Library to copy text, download visuals, and mark as Published.
            </span>
          </div>
          <Link
            to="/library?status=Ready%20to%20Publish"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-fuchsia-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-fuchsia-500"
          >
            View Posts
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* 4 Summary Cards */}
      <section
        aria-label="Content metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {cards.map((card) => (
          <StatCard
            key={card.id}
            title={card.title}
            value={card.value}
            change={card.change}
            tone={card.tone}
            icon={card.icon}
          />
        ))}
      </section>

      {/* Recent Content Table */}
      <div className="space-y-2">
        <RecentContentTable
          items={recentItems}
          retryingId={retryingId}
          onRetryPublish={isApprover ? handleRetryPublish : undefined}
        />
        <div className="flex justify-end">
          <Link
            to="/library"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 transition-colors hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            View all in Content Library
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  )
}
