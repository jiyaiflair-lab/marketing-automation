import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Clock, MessageSquareWarning, XCircle } from 'lucide-react'
import { ApprovalQueueTable } from '../components/approvals/ApprovalQueueTable'
import { ReviewPanel } from '../components/approvals/ReviewPanel'
import { ContentFilterBar } from '../components/library/ContentFilterBar'
import { StatCard } from '../components/ui/StatCard'
import { useToast } from '../context/ToastContext'
import { APPROVAL_QUEUE_STATUSES } from '../data/briefOptions'
import { useContentStore } from '../hooks/useContentStore'
import {
  approveContent,
  getCampaignById,
  rejectContent,
  requestContentChanges,
  saveReviewCopyEdit,
  setActiveCampaignId,
} from '../services/contentStore'

const QUEUE_STATUS_SET = new Set(APPROVAL_QUEUE_STATUSES)
const STATUS_PRIORITY = {
  'Pending Approval': 0,
  'Changes Requested': 1,
  Approved: 2,
  Rejected: 3,
}

/**
 * Approval Queue page for reviewing, approving, rejecting, and requesting changes on submitted content.
 */
export function ApprovalQueuePage() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { contents } = useContentStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [platformFilter, setPlatformFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedContentId, setSelectedContentId] = useState(null)

  const queueItems = useMemo(() => {
    return contents
      .filter((item) => QUEUE_STATUS_SET.has(item.status))
      .sort((a, b) => {
        const rankDiff = (STATUS_PRIORITY[a.status] ?? 9) - (STATUS_PRIORITY[b.status] ?? 9)
        if (rankDiff !== 0) return rankDiff
        return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
      })
  }, [contents])

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return queueItems.filter((item) => {
      const matchesQuery =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.campaignName.toLowerCase().includes(query)
      const matchesPlatform = platformFilter === 'All' || item.platform === platformFilter
      const matchesStatus = statusFilter === 'All' || item.status === statusFilter
      return matchesQuery && matchesPlatform && matchesStatus
    })
  }, [queueItems, searchQuery, platformFilter, statusFilter])

  const summaryCards = useMemo(() => {
    const countBy = (status) => queueItems.filter((item) => item.status === status).length
    return [
      {
        id: 'pending-approval',
        title: 'Pending Approval',
        value: String(countBy('Pending Approval')),
        change: 'Awaiting decision',
        tone: 'amber',
        icon: Clock,
      },
      {
        id: 'approved',
        title: 'Approved',
        value: String(countBy('Approved')),
        change: 'Ready to schedule',
        tone: 'emerald',
        icon: CheckCircle2,
      },
      {
        id: 'rejected',
        title: 'Rejected',
        value: String(countBy('Rejected')),
        change: 'Needs rework',
        tone: 'violet',
        icon: XCircle,
      },
      {
        id: 'changes-requested',
        title: 'Changes Requested',
        value: String(countBy('Changes Requested')),
        change: 'With creator',
        tone: 'indigo',
        icon: MessageSquareWarning,
      },
    ]
  }, [queueItems])

  const activeReviewItem = useMemo(
    () => contents.find((item) => item.content_id === selectedContentId) || null,
    [contents, selectedContentId]
  )

  const activeCampaign = activeReviewItem ? getCampaignById(activeReviewItem.campaign_id) : null

  const hasActiveFilters = Boolean(
    searchQuery.trim() || platformFilter !== 'All' || statusFilter !== 'All'
  )

  const handleClearFilters = () => {
    setSearchQuery('')
    setPlatformFilter('All')
    setStatusFilter('All')
  }

  const handleSaveCopy = (contentId, text) => {
    const updated = saveReviewCopyEdit(contentId, text)
    if (updated) {
      showToast({
        title: 'Copy updated',
        description: `Saved preview edits for "${updated.title}".`,
        type: 'info',
      })
    }
  }

  const handleApprove = (contentId, { text, comment }) => {
    const updated = approveContent(contentId, { text, comment })
    if (updated) {
      showToast({
        title: 'Content approved',
        description: `"${updated.title}" is now Approved and ready for scheduling.`,
        type: 'success',
      })
    }
    setSelectedContentId(null)
  }

  const handleReject = (contentId, { text, reason }) => {
    const updated = rejectContent(contentId, { text, reason })
    if (updated) {
      showToast({
        title: 'Content rejected',
        description: `"${updated.title}" marked as Rejected.`,
        type: 'info',
      })
    }
    setSelectedContentId(null)
  }

  const handleRequestChanges = (contentId, { text, comment }) => {
    const updated = requestContentChanges(contentId, { text, comment })
    if (updated) {
      showToast({
        title: 'Changes requested',
        description: `Feedback sent to creator for "${updated.title}".`,
        type: 'info',
      })
    }
    setSelectedContentId(null)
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

      <ContentFilterBar
        searchQuery={searchQuery}
        platformFilter={platformFilter}
        statusFilter={statusFilter}
        statusOptions={APPROVAL_QUEUE_STATUSES}
        onSearchChange={setSearchQuery}
        onPlatformChange={setPlatformFilter}
        onStatusChange={setStatusFilter}
        onClearFilters={handleClearFilters}
        resultCount={filteredItems.length}
        totalCount={queueItems.length}
      />

      <ApprovalQueueTable
        items={filteredItems}
        hasActiveFilters={hasActiveFilters}
        onReview={(item) => setSelectedContentId(item.content_id)}
        onClearFilters={handleClearFilters}
      />

      <ReviewPanel
        item={activeReviewItem}
        campaign={activeCampaign}
        onClose={() => setSelectedContentId(null)}
        onSaveCopy={handleSaveCopy}
        onApprove={handleApprove}
        onReject={handleReject}
        onRequestChanges={handleRequestChanges}
        onOpenInWorkspace={handleOpenInWorkspace}
      />
    </div>
  )
}
