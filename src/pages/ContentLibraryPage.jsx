import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { ContentFilterBar } from '../components/library/ContentFilterBar'
import { ContentLibraryTable } from '../components/library/ContentLibraryTable'
import { ContentViewModal } from '../components/library/ContentViewModal'
import { MoveCampaignModal } from '../components/library/MoveCampaignModal'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ScheduleModal } from '../components/ui/ScheduleModal'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useContentStore } from '../hooks/useContentStore'
import { useSettingsStore } from '../hooks/useSettingsStore'
import {
  fetchCampaignsFromBackend,
  fetchLinkedInStatus,
  getLinkedInAuthUrl,
  markContentPublished,
  moveContentCampaignOnBackend,
  publishContentToLinkedIn,
  revertContentToDraftOnBackend,
  scheduleContentOnBackend,
  sendContentEmail,
} from '../services/apiClient'
import {
  deleteContent,
  getCampaignById,
  saveCampaign,
  setActiveCampaignId,
  upsertContent,
} from '../services/contentStore'
import { formatDisplayDateTime } from '../services/dateUtils'

/**
 * Content Library page for browsing, searching, filtering, viewing, scheduling, editing, and deleting content.
 */
export function ContentLibraryPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { isApprover, user } = useAuth()
  const { showToast } = useToast()
  const { contents, campaigns: storeCampaigns } = useContentStore()
  const { settings } = useSettingsStore()

  const urlSearch = searchParams.get('search') || ''
  const urlStatus = searchParams.get('status') || ''
  const urlContentId = searchParams.get('contentId') || ''
  const [searchQuery, setSearchQuery] = useState(urlSearch)
  const [platformFilter, setPlatformFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState(urlStatus || 'All')

  useEffect(() => {
    if (urlSearch) {
      setSearchQuery(urlSearch)
    }
  }, [urlSearch])

  useEffect(() => {
    if (urlStatus) {
      setStatusFilter(urlStatus)
    }
  }, [urlStatus])

  useEffect(() => {
    if (!urlContentId || contents.length === 0) return
    const target = contents.find((item) => item.content_id === urlContentId)
    if (target) {
      setViewTarget(target)
    }
  }, [urlContentId, contents])
  const [viewTarget, setViewTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [editWarningTarget, setEditWarningTarget] = useState(null)
  const [scheduleTarget, setScheduleTarget] = useState(null)
  const [moveTarget, setMoveTarget] = useState(null)
  const [isMovingCampaign, setIsMovingCampaign] = useState(false)
  const [backendCampaigns, setBackendCampaigns] = useState([])
  const [linkedinStatus, setLinkedinStatus] = useState(null)
  const [retryingId, setRetryingId] = useState(null)

  useEffect(() => {
    fetchLinkedInStatus()
      .then(setLinkedinStatus)
      .catch(() => {})
    fetchCampaignsFromBackend()
      .then((list) => {
        if (!Array.isArray(list)) return
        list.forEach((camp) => saveCampaign(camp))
        setBackendCampaigns(list)
      })
      .catch(() => {})
  }, [])

  const availableCampaigns = backendCampaigns.length > 0 ? backendCampaigns : storeCampaigns || []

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

  const schedulableItems = useMemo(
    () => contents.filter((item) => item.status === 'Approved' || item.status === 'Failed'),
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
    if (item.status === 'Published') {
      showToast({
        title: 'Published post is locked',
        description: 'Published LinkedIn posts cannot be edited in place.',
        type: 'info',
      })
      return
    }
    const creatorLockedStatuses = ['Pending Approval', 'Approved', 'Scheduled', 'Publishing']
    if (!isApprover && creatorLockedStatuses.includes(item.status)) {
      showToast({
        title: 'Approver access required',
        description: `Content with status "${item.status}" is locked for Creators.`,
        type: 'info',
      })
      return
    }
    if (item.status === 'Approved' || item.status === 'Scheduled' || item.status === 'Failed') {
      setViewTarget(null)
      setEditWarningTarget(item)
      return
    }
    navigateToWorkspace(item)
  }

  const handleConnectLinkedIn = async () => {
    try {
      const { authUrl } = await getLinkedInAuthUrl(`${window.location.origin}/settings`)
      if (!authUrl) {
        throw new Error('Backend did not return a LinkedIn authorization URL.')
      }
      window.location.assign(authUrl)
    } catch (error) {
      showToast({
        title: 'Cannot start LinkedIn sign-in',
        description: error?.message || 'Check your LinkedIn credentials in backend/.env.',
        type: 'error',
      })
    }
  }

  const handleRetryPublish = async (item) => {
    setRetryingId(item.content_id)
    try {
      const updated = await publishContentToLinkedIn(item.content_id, actorName)
      upsertContent(updated, { syncBackend: false })
      if (viewTarget?.content_id === item.content_id) {
        setViewTarget(updated)
      }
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

  const actorName = user?.name?.trim() || settings.profile?.name?.trim() || 'Approver'

  const handleConfirmEditLocked = async () => {
    if (!editWarningTarget) return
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

  const handleSendEmail = async (item) => {
    setRetryingId(item.content_id)
    try {
      const updated = await sendContentEmail(item.content_id)
      upsertContent(updated, { syncBackend: false })
      setViewTarget(updated)
      showToast({
        title: updated.status === 'Published' ? 'Email campaign sent' : 'Email send failed',
        description:
          updated.status === 'Published'
            ? `Delivered to ${updated.emailSentCount || 0} recipient${updated.emailSentCount === 1 ? '' : 's'}${updated.emailFailedCount ? ` (${updated.emailFailedCount} failed)` : ''}.`
            : updated.publishError || 'Unable to deliver email campaign via Gmail.',
        type: updated.status === 'Published' ? 'success' : 'error',
      })
    } catch (error) {
      showToast({
        title: 'Email send failed',
        description: error?.message || 'Check your Gmail connection and contacts list.',
        type: 'error',
      })
    } finally {
      setRetryingId(null)
    }
  }

  const handleMarkPublished = async (item, { postUrl = '', note = '' } = {}) => {
    setRetryingId(item.content_id)
    try {
      const updated = await markContentPublished(item.content_id, { postUrl, note })
      upsertContent(updated, { syncBackend: false })
      setViewTarget((prev) => (prev?.content_id === updated.content_id ? updated : prev))
      showToast({
        title: 'Marked as Published',
        description: `"${updated.title}" marked as published on ${updated.platform}.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Could not mark as published',
        description: error?.message || 'Unable to update post status.',
        type: 'error',
      })
    } finally {
      setRetryingId(null)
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

  const handleOpenMoveCampaign = (item) => {
    setViewTarget(null)
    setMoveTarget(item)
  }

  const handleConfirmMoveCampaign = async ({
    targetCampaignId,
    newCampaignName,
    updateTitlePrefix,
  }) => {
    if (!moveTarget) return
    setIsMovingCampaign(true)
    try {
      const updated = await moveContentCampaignOnBackend(moveTarget.content_id, {
        targetCampaignId,
        newCampaignName,
        updateTitlePrefix,
      })
      upsertContent(updated, { syncBackend: false })
      try {
        const refreshedCampaigns = await fetchCampaignsFromBackend()
        if (Array.isArray(refreshedCampaigns)) {
          refreshedCampaigns.forEach((camp) => saveCampaign(camp))
          setBackendCampaigns(refreshedCampaigns)
        }
      } catch {
        // Keep existing campaign list if refresh fails
      }
      showToast({
        title: 'Post moved to campaign',
        description: `"${updated.title}" is now listed under "${updated.campaignName}".`,
        type: 'success',
      })
      setMoveTarget(null)
    } catch (error) {
      showToast({
        title: 'Could not move post',
        description: error?.message || 'Unable to move post to the selected campaign.',
        type: 'error',
      })
    } finally {
      setIsMovingCampaign(false)
    }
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
        retryingId={retryingId}
        canManageLocked={isApprover}
        onView={setViewTarget}
        onEdit={handleRequestEdit}
        onMoveCampaign={handleOpenMoveCampaign}
        onSchedule={isApprover ? setScheduleTarget : undefined}
        onRetryPublish={isApprover ? handleRetryPublish : undefined}
        onMarkPublished={isApprover ? handleMarkPublished : undefined}
        onDelete={setDeleteTarget}
        onClearFilters={handleClearFilters}
        onCreateNew={handleCreateNew}
      />

      <ContentViewModal
        content={viewTarget}
        campaign={linkedCampaign}
        retrying={Boolean(viewTarget && retryingId === viewTarget.content_id)}
        sendingEmail={Boolean(viewTarget && retryingId === viewTarget.content_id)}
        markingPublished={Boolean(viewTarget && retryingId === viewTarget.content_id)}
        canManageLocked={isApprover}
        onClose={() => setViewTarget(null)}
        onEdit={handleRequestEdit}
        onMoveCampaign={handleOpenMoveCampaign}
        onRetryPublish={isApprover ? handleRetryPublish : undefined}
        onSendEmail={isApprover ? handleSendEmail : undefined}
        onMarkPublished={isApprover ? handleMarkPublished : undefined}
      />

      <MoveCampaignModal
        content={moveTarget}
        campaigns={availableCampaigns}
        isMoving={isMovingCampaign}
        onConfirm={handleConfirmMoveCampaign}
        onClose={() => setMoveTarget(null)}
      />

      {isApprover && (
        <ScheduleModal
          isOpen={Boolean(scheduleTarget)}
          approvedItems={schedulableItems}
          initialContentId={scheduleTarget?.content_id || ''}
          timeZone={settings.workspace?.timeZone || 'UTC'}
          linkedinStatus={linkedinStatus}
          onConnectLinkedIn={handleConnectLinkedIn}
          onSchedule={handleScheduleConfirm}
          onClose={() => setScheduleTarget(null)}
        />
      )}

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
