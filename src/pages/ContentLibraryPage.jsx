import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { ContentFilterBar } from '../components/library/ContentFilterBar'
import { ContentLibraryTable } from '../components/library/ContentLibraryTable'
import { ContentViewModal } from '../components/library/ContentViewModal'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ScheduleModal } from '../components/ui/ScheduleModal'
import { useToast } from '../context/ToastContext'
import { useContentStore } from '../hooks/useContentStore'
import { useSettingsStore } from '../hooks/useSettingsStore'
import {
  revertContentToDraftOnBackend,
  scheduleContentOnBackend,
} from '../services/apiClient'
import {
  deleteContent,
  getCampaignById,
  setActiveCampaignId,
  upsertContent,
} from '../services/contentStore'
import { formatDisplayDateTime } from '../services/dateUtils'

/**
 * Content Library page for browsing, searching, filtering, viewing, scheduling, editing, and deleting content.
 */
export function ContentLibraryPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { contents } = useContentStore()
  const { settings } = useSettingsStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [platformFilter, setPlatformFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [viewTarget, setViewTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [editWarningTarget, setEditWarningTarget] = useState(null)
  const [scheduleTarget, setScheduleTarget] = useState(null)

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return contents.filter((item) => {
      const matchesQuery =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.campaignName.toLowerCase().includes(query)
      const matchesPlatform = platformFilter === 'All' || item.platform === platformFilter
      const matchesStatus = statusFilter === 'All' || item.status === statusFilter
      return matchesQuery && matchesPlatform && matchesStatus
    })
  }, [contents, searchQuery, platformFilter, statusFilter])

  const approvedItems = useMemo(
    () => contents.filter((item) => item.status === 'Approved'),
    [contents]
  )

  const hasActiveFilters = Boolean(
    searchQuery.trim() || platformFilter !== 'All' || statusFilter !== 'All'
  )

  const handleClearFilters = () => {
    setSearchQuery('')
    setPlatformFilter('All')
    setStatusFilter('All')
  }

  const navigateToWorkspace = (item) => {
    setViewTarget(null)
    setActiveCampaignId(item.campaign_id)
    navigate(
      `/create?campaignId=${encodeURIComponent(item.campaign_id)}&contentId=${encodeURIComponent(item.content_id)}`
    )
  }

  const handleRequestEdit = (item) => {
    if (item.status === 'Approved' || item.status === 'Scheduled') {
      setViewTarget(null)
      setEditWarningTarget(item)
      return
    }
    navigateToWorkspace(item)
  }

  const handleConfirmEditLocked = async () => {
    if (!editWarningTarget) return
    const actorName = settings.profile?.name?.trim() || 'Maya Lin'
    try {
      const updated = await revertContentToDraftOnBackend(editWarningTarget.content_id, actorName)
      upsertContent(updated, { syncBackend: false })
      showToast({
        title: 'Returned to Draft',
        description: `"${editWarningTarget.title}" was moved back to Draft for editing.`,
        type: 'info',
      })
      setEditWarningTarget(null)
      navigateToWorkspace(updated)
    } catch (error) {
      showToast({
        title: 'Revert failed',
        description: error?.message || 'Unable to revert item to Draft.',
        type: 'error',
      })
      setEditWarningTarget(null)
    }
  }

  const handleScheduleConfirm = async (contentId, scheduledAt) => {
    const actorName = settings.profile?.name?.trim() || 'Maya Lin'
    const timeZone = settings.workspace?.timeZone || 'UTC'
    try {
      const updated = await scheduleContentOnBackend(contentId, {
        scheduledAt,
        timeZone,
        actor: actorName,
      })
      upsertContent(updated, { syncBackend: false })
      showToast({
        title: 'Content scheduled',
        description: updated.googleEventId
          ? `"${updated.title}" scheduled for ${formatDisplayDateTime(scheduledAt)} and synced to Google Calendar.`
          : `"${updated.title}" scheduled for ${formatDisplayDateTime(scheduledAt)}.`,
        type: 'success',
      })
      setScheduleTarget(null)
    } catch (error) {
      showToast({
        title: 'Scheduling failed',
        description: error?.message || 'Unable to schedule content.',
        type: 'error',
      })
    }
  }

  const handleCreateNew = () => {
    setActiveCampaignId(null)
    navigate('/create')
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) return
    deleteContent(deleteTarget.content_id)
    showToast({
      title: 'Content deleted',
      description: `Removed "${deleteTarget.title}" from Content Library.`,
      type: 'info',
    })
    setDeleteTarget(null)
  }

  const linkedCampaign = viewTarget ? getCampaignById(viewTarget.campaign_id) : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Browse, preview, schedule, edit, and manage saved marketing assets across campaigns.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateNew}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
        >
          <Plus className="h-4 w-4" />
          New Campaign Brief
        </button>
      </div>

      <ContentFilterBar
        searchQuery={searchQuery}
        platformFilter={platformFilter}
        statusFilter={statusFilter}
        onSearchChange={setSearchQuery}
        onPlatformChange={setPlatformFilter}
        onStatusChange={setStatusFilter}
        onClearFilters={handleClearFilters}
        resultCount={filteredItems.length}
        totalCount={contents.length}
      />

      <ContentLibraryTable
        items={filteredItems}
        hasActiveFilters={hasActiveFilters}
        onView={setViewTarget}
        onEdit={handleRequestEdit}
        onSchedule={setScheduleTarget}
        onDelete={setDeleteTarget}
        onClearFilters={handleClearFilters}
        onCreateNew={handleCreateNew}
      />

      <ContentViewModal
        content={viewTarget}
        campaign={linkedCampaign}
        onClose={() => setViewTarget(null)}
        onEdit={handleRequestEdit}
      />

      <ScheduleModal
        isOpen={Boolean(scheduleTarget)}
        approvedItems={approvedItems}
        initialContentId={scheduleTarget?.content_id || ''}
        onSchedule={handleScheduleConfirm}
        onClose={() => setScheduleTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(editWarningTarget)}
        title={`Edit ${editWarningTarget?.status?.toLowerCase() || ''} content?`}
        message={`Editing "${editWarningTarget?.title || ''}" will return its status to Draft and remove any scheduled date and time. Continue?`}
        confirmLabel="Return to Draft & Edit"
        variant="warning"
        onConfirm={handleConfirmEditLocked}
        onCancel={() => setEditWarningTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete content item?"
        message={`Are you sure you want to permanently delete "${deleteTarget?.title || ''}"? This action cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  )
}
