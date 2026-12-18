import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MessageSquareWarning,
  RefreshCw,
  XCircle,
} from 'lucide-react'
import { ApprovalQueueTable } from '../components/approvals/ApprovalQueueTable'
import { ReviewPanel } from '../components/approvals/ReviewPanel'
import { ContentFilterBar } from '../components/library/ContentFilterBar'
import { StatCard } from '../components/ui/StatCard'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { APPROVAL_QUEUE_STATUSES } from '../data/briefOptions'
import { useSettingsStore } from '../hooks/useSettingsStore'
import {
  fetchActiveApprovers,
  fetchApprovalQueue,
  reassignApprovalItem,
  reviewApprovalItem,
} from '../services/apiClient'
import {
  setActiveCampaignId,
  syncGeneratedDraftsToCache,
  upsertContent,
} from '../services/contentStore'

const EMPTY_COUNTS = {
  pendingApproval: 0,
  approved: 0,
  rejected: 0,
  changesRequested: 0,
  assignedToMe: 0,
  unassigned: 0,
}

/**
 * Approval Queue page backed directly by PostgreSQL records.
 */
export function ApprovalQueuePage() {
  const navigate = useNavigate()
  const { isApprover, user } = useAuth()
  const { showToast } = useToast()
  const { settings } = useSettingsStore()

  const [items, setItems] = useState([])
  const [campaignsById, setCampaignsById] = useState({})
  const [counts, setCounts] = useState(EMPTY_COUNTS)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [platformFilter, setPlatformFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [assignmentFilter, setAssignmentFilter] = useState('all')
  const [approvers, setApprovers] = useState([])
  const [selectedContentId, setSelectedContentId] = useState(null)

  useEffect(() => {
    fetchActiveApprovers()
      .then((list) => setApprovers(Array.isArray(list) ? list : []))
      .catch(() => {})
  }, [])

  const loadQueue = useCallback(async () => {
    setIsLoading(true)
    setLoadError(null)
    try {
      const data = await fetchApprovalQueue({
        search: searchQuery,
        platform: platformFilter,
        status: statusFilter,
        assignment: assignmentFilter,
      })
      const queueItems = data.items || []
      setItems(queueItems)
      setCampaignsById(data.campaigns || {})
      setCounts(data.counts || EMPTY_COUNTS)
      syncGeneratedDraftsToCache(queueItems)
    } catch (error) {
      setLoadError(error?.message || 'Unable to load approval queue from PostgreSQL.')
      setItems([])
      setCounts(EMPTY_COUNTS)
    } finally {
      setIsLoading(false)
    }
  }, [searchQuery, platformFilter, statusFilter, assignmentFilter])

  useEffect(() => {
    loadQueue()
  }, [loadQueue])

  const totalQueueCount =
    counts.pendingApproval + counts.approved + counts.rejected + counts.changesRequested

  const summaryCards = useMemo(
    () => [
      {
        id: 'pending-approval',
        title: 'Pending Approval',
        value: String(counts.pendingApproval),
        change: 'Awaiting decision',
        tone: 'amber',
        icon: Clock,
      },
      {
        id: 'approved',
        title: 'Approved',
        value: String(counts.approved),
        change: 'Ready to schedule',
        tone: 'emerald',
        icon: CheckCircle2,
      },
      {
        id: 'rejected',
        title: 'Rejected',
        value: String(counts.rejected),
        change: 'Needs rework',
        tone: 'violet',
        icon: XCircle,
      },
      {
        id: 'changes-requested',
        title: 'Changes Requested',
        value: String(counts.changesRequested),
        change: 'With creator',
        tone: 'indigo',
        icon: MessageSquareWarning,
      },
    ],
    [counts]
  )

  const activeReviewItem = useMemo(
    () => items.find((item) => item.content_id === selectedContentId) || null,
    [items, selectedContentId]
  )

  const activeCampaign = activeReviewItem
    ? campaignsById[activeReviewItem.campaign_id] || null
    : null

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      platformFilter !== 'All' ||
      statusFilter !== 'All' ||
      assignmentFilter !== 'all'
  )

  const handleClearFilters = () => {
    setSearchQuery('')
    setPlatformFilter('All')
    setStatusFilter('All')
    setAssignmentFilter('all')
  }

  const reviewerName = user?.name?.trim() || settings.profile?.name?.trim() || 'Approver'

  const handleSaveCopy = async (contentId, text) => {
    try {
      const updated = await reviewApprovalItem(contentId, {
        decision: 'save_copy',
        text,
        actor: reviewerName,
      })
      upsertContent(updated, { syncBackend: false })
      setItems((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      showToast({
        title: 'Copy updated',
        description: `Saved preview edits for "${updated.title}".`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Save failed',
        description: error?.message || 'Unable to save preview edits.',
        type: 'error',
      })
    }
  }

  const handleApprove = async (contentId, { text, comment }) => {
    try {
      const updated = await reviewApprovalItem(contentId, {
        decision: 'approve',
        text,
        comment,
        actor: reviewerName,
      })
      upsertContent(updated, { syncBackend: false })
      setSelectedContentId(null)
      await loadQueue()
      showToast({
        title: 'Content approved',
        description: `"${updated.title}" is now Approved and ready for scheduling.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Approval failed',
        description: error?.message || 'Unable to approve content item.',
        type: 'error',
      })
    }
  }

  const handleReject = async (contentId, { text, reason }) => {
    try {
      const updated = await reviewApprovalItem(contentId, {
        decision: 'reject',
        text,
        comment: reason,
        actor: reviewerName,
      })
      upsertContent(updated, { syncBackend: false })
      setSelectedContentId(null)
      await loadQueue()
      showToast({
        title: 'Content rejected',
        description: `"${updated.title}" marked as Rejected.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Rejection failed',
        description: error?.message || 'Unable to reject content item.',
        type: 'error',
      })
    }
  }

  const handleRequestChanges = async (contentId, { text, comment }) => {
    try {
      const updated = await reviewApprovalItem(contentId, {
        decision: 'request_changes',
        text,
        comment,
        actor: reviewerName,
      })
      upsertContent(updated, { syncBackend: false })
      setSelectedContentId(null)
      await loadQueue()
      showToast({
        title: 'Changes requested',
        description: `Feedback sent to creator for "${updated.title}".`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Request changes failed',
        description: error?.message || 'Unable to save change request.',
        type: 'error',
      })
    }
  }

  const handleReassignApprover = async (contentId, approverId) => {
    try {
      const updated = await reassignApprovalItem(contentId, approverId)
      upsertContent(updated, { syncBackend: false })
      await loadQueue()
      showToast({
        title: 'Reviewer updated',
        description: updated.assignedApproverName
          ? `"${updated.title}" assigned to ${updated.assignedApproverName}.`
          : `"${updated.title}" moved to Any Approver pool.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Reassignment failed',
        description: error?.message || 'Unable to reassign approver.',
        type: 'error',
      })
    }
  }

  const handleOpenInWorkspace = (item) => {
    setSelectedContentId(null)
    setActiveCampaignId(item.campaign_id)
    navigate(
      `/create?campaignId=${encodeURIComponent(item.campaign_id)}&contentId=${encodeURIComponent(item.content_id)}`
    )
  }

  return (
    <div className="space-y-6">
      {/* 4 Summary Cards */}
      <section
        aria-label="Approval metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {summaryCards.map((card) => (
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

      {isApprover && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'all', label: 'All Queue', count: totalQueueCount },
            { id: 'mine', label: 'Assigned to Me', count: counts.assignedToMe },
            { id: 'unassigned', label: 'Unassigned (Any Approver)', count: counts.unassigned },
          ].map((tab) => {
            const active = assignmentFilter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAssignmentFilter(tab.id)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]',
                ].join(' ')}
              >
                <span>{tab.label}</span>
                <span
                  className={[
                    'tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
                  ].join(' ')}
                >
                  {tab.count}
                </span>
              </button>
            )
          })}
        </div>
      )}

      <ContentFilterBar
        searchQuery={searchQuery}
        platformFilter={platformFilter}
        statusFilter={statusFilter}
        statusOptions={APPROVAL_QUEUE_STATUSES}
        onSearchChange={setSearchQuery}
        onPlatformChange={setPlatformFilter}
        onStatusChange={setStatusFilter}
        onClearFilters={handleClearFilters}
        resultCount={items.length}
        totalCount={totalQueueCount}
      />

      {loadError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 px-5 py-4 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="font-semibold">Failed to load Approval Queue</p>
              <p className="mt-0.5 text-xs opacity-90">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={loadQueue}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-500/30 dark:bg-slate-900 dark:text-rose-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      ) : isLoading && items.length === 0 ? (
        <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-white/[0.08] dark:bg-[#0F1625]">
          {[1, 2, 3].map((row) => (
            <div key={row} className="h-12 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/60" />
          ))}
        </div>
      ) : (
        <ApprovalQueueTable
          items={items}
          hasActiveFilters={hasActiveFilters}
          onReview={(item) => setSelectedContentId(item.content_id)}
          onClearFilters={handleClearFilters}
        />
      )}

      <ReviewPanel
        item={activeReviewItem}
        campaign={activeCampaign}
        canReview={isApprover}
        currentUserId={user?.user_id || null}
        approvers={approvers}
        onClose={() => setSelectedContentId(null)}
        onSaveCopy={handleSaveCopy}
        onApprove={handleApprove}
        onReject={handleReject}
        onRequestChanges={handleRequestChanges}
        onReassignApprover={handleReassignApprover}
        onOpenInWorkspace={handleOpenInWorkspace}
      />
    </div>
  )
}
