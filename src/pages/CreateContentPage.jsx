import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CampaignBriefForm } from '../components/create/CampaignBriefForm'
import { DraftWorkspace } from '../components/create/DraftWorkspace'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { EMPTY_BRIEF, normalizeTones } from '../data/briefOptions'
import {
  fetchActiveApprovers,
  fetchCampaignDetailFromBackend,
  fetchCampaignsFromBackend,
  fetchGenerationStatus,
  fetchImageConfig,
  generatePostImageOnBackend,
  regenerateContentOnBackend,
  removePostImageOnBackend,
  revertContentToDraftOnBackend,
  saveCampaignToBackend,
  triggerContentGeneration,
  uploadPostImageOnBackend,
  upsertContentOnBackend,
} from '../services/apiClient'
import {
  createId,
  getActiveCampaignId,
  getCampaignById,
  getCampaigns,
  getContentsByCampaignId,
  markCampaignSubmitted,
  saveBriefAsDrafts,
  saveCampaign,
  setActiveCampaignId,
  submitContentForApproval,
  syncGeneratedDraftsToCache,
  upsertContent,
} from '../services/contentStore'
import { buildContentTitle, generateChannelDraft } from '../services/draftGenerator'
import { buildDefaultBrief } from '../services/settingsStore'

const POLL_INTERVAL_MS = 3000

function validateBrief(brief) {
  const nextErrors = {}
  if (!brief.campaignName.trim()) nextErrors.campaignName = 'Campaign Name is required.'
  if (!brief.productName.trim()) nextErrors.productName = 'Product/Service Name is required.'
  if (!brief.productDescription.trim())
    nextErrors.productDescription = 'Product Description is required.'
  if (!brief.targetAudience.trim()) nextErrors.targetAudience = 'Target Audience is required.'
  if (!brief.objective) nextErrors.objective = 'Please select an objective.'
  if (!brief.tone || normalizeTones(brief.tone).length === 0)
    nextErrors.tone = 'Select at least one tone.'
  if (!brief.channels || brief.channels.length === 0)
    nextErrors.channels = 'Select at least one channel.'
  return nextErrors
}

/**
 * Create Content page combining Campaign Brief submission, idempotent generation,
 * 3-second status polling, and the Draft Workspace.
 */
export function CreateContentPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { isApprover, user } = useAuth()
  const { showToast } = useToast()

  const urlCampaignId = searchParams.get('campaignId')
  const urlContentId = searchParams.get('contentId')
  const urlRequestId = searchParams.get('requestId')

  const [brief, setBrief] = useState(() => ({
    ...buildDefaultBrief(),
    assignedApproverId: user?.defaultApproverId || '',
  }))
  const [approvers, setApprovers] = useState([])
  const [campaigns, setCampaigns] = useState(() => getCampaigns())
  const [generationMode, setGenerationMode] = useState('append')
  const [errors, setErrors] = useState({})
  const [drafts, setDrafts] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [generationStatus, setGenerationStatus] = useState(null)
  const [generationError, setGenerationError] = useState(null)
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false)
  const [regenerateTarget, setRegenerateTarget] = useState(null)
  const [unlockEditTarget, setUnlockEditTarget] = useState(null)
  const [unlockedContentId, setUnlockedContentId] = useState(null)
  const [imageConfig, setImageConfig] = useState({ configured: true })
  const [generatingImageId, setGeneratingImageId] = useState(null)
  const [submittingContentId, setSubmittingContentId] = useState(null)

  const idempotencyKeyRef = useRef(createId('idem'))
  const pollTimerRef = useRef(null)

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  useEffect(() => () => stopPolling(), [stopPolling])

  useEffect(() => {
    fetchActiveApprovers()
      .then((list) => setApprovers(Array.isArray(list) ? list : []))
      .catch(() => {})
    fetchImageConfig()
      .then(setImageConfig)
      .catch(() => {})
    fetchCampaignsFromBackend()
      .then((list) => {
        if (!Array.isArray(list)) return
        list.forEach((camp) => saveCampaign({ ...camp, tone: normalizeTones(camp.tone) }))
        setCampaigns(list)
      })
      .catch(() => {
        setCampaigns(getCampaigns())
      })
  }, [])

  const pollRequestStatus = useCallback(
    (requestId, campaignId) => {
      stopPolling()
      setIsGenerating(true)

      const check = async () => {
        try {
          const statusData = await fetchGenerationStatus(requestId)
          setGenerationStatus(statusData.status)

          if (statusData.status === 'Completed') {
            stopPolling()
            const returnedDrafts = syncGeneratedDraftsToCache(statusData.results || [])
            try {
              const detail = await fetchCampaignDetailFromBackend(campaignId)
              if (detail?.contents) {
                syncGeneratedDraftsToCache(detail.contents)
                setDrafts(detail.contents)
              } else {
                setDrafts(getContentsByCampaignId(campaignId))
              }
            } catch {
              setDrafts(getContentsByCampaignId(campaignId))
            }
            setIsGenerating(false)
            setGenerationError(null)
            idempotencyKeyRef.current = createId('idem')

            setSearchParams({ campaignId }, { replace: true })
            showToast({
              title: 'Drafts generated',
              description: `Created ${returnedDrafts.length} channel ${
                returnedDrafts.length === 1 ? 'draft' : 'drafts'
              }.`,
              type: 'success',
            })
            return
          }

          if (statusData.status === 'Failed') {
            stopPolling()
            setIsGenerating(false)
            setGenerationError(statusData.error_message || 'Content generation failed.')
            idempotencyKeyRef.current = createId('idem')
            setSearchParams({ campaignId }, { replace: true })
            showToast({
              title: 'Generation failed',
              description: statusData.error_message || 'Please try generating again.',
              type: 'error',
            })
            return
          }

          // Continue polling every 3 seconds while Queued or Processing
          pollTimerRef.current = window.setTimeout(check, POLL_INTERVAL_MS)
        } catch (error) {
          stopPolling()
          setIsGenerating(false)
          setGenerationStatus('Failed')
          setGenerationError(error?.message || 'Unable to check generation status.')
          showToast({
            title: 'Status check failed',
            description: error?.message || 'Lost connection while polling generation status.',
            type: 'error',
          })
        }
      }

      check()
    },
    [setSearchParams, showToast, stopPolling]
  )

  // Load linked campaign + drafts from PostgreSQL (with local cache fallback)
  useEffect(() => {
    let cancelled = false
    const targetCampaignId = urlCampaignId || getActiveCampaignId()

    if (!targetCampaignId) {
      setBrief({
        ...buildDefaultBrief(),
        assignedApproverId: user?.defaultApproverId || '',
      })
      setDrafts([])
      setHasUnsyncedChanges(false)
      setGenerationStatus(null)
      setGenerationError(null)
      return
    }

    const cachedCampaign = getCampaignById(targetCampaignId)
    if (cachedCampaign) {
      setBrief({
        ...EMPTY_BRIEF,
        ...cachedCampaign,
        tone: normalizeTones(cachedCampaign.tone),
      })
      setDrafts(getContentsByCampaignId(cachedCampaign.campaign_id))
      setActiveCampaignId(cachedCampaign.campaign_id)
      setHasUnsyncedChanges(false)
    }

    fetchCampaignDetailFromBackend(targetCampaignId)
      .then((detail) => {
        if (cancelled || !detail?.campaign) return
        const normalizedCampaign = {
          ...detail.campaign,
          tone: normalizeTones(detail.campaign.tone),
        }
        const savedCamp = saveCampaign(normalizedCampaign)
        syncGeneratedDraftsToCache(detail.contents || [])
        setBrief({ ...EMPTY_BRIEF, ...savedCamp, tone: normalizeTones(savedCamp.tone) })
        setDrafts(detail.contents || [])
        setActiveCampaignId(savedCamp.campaign_id)
        setHasUnsyncedChanges(false)
        setCampaigns((prev) => {
          const exists = prev.some((c) => c.campaign_id === savedCamp.campaign_id)
          return exists
            ? prev.map((c) => (c.campaign_id === savedCamp.campaign_id ? savedCamp : c))
            : [savedCamp, ...prev]
        })
      })
      .catch(() => {
        // Keep local cache if campaign isn't in DB yet
      })

    return () => {
      cancelled = true
    }
  }, [urlCampaignId, user?.defaultApproverId])

  // Resume polling if page was refreshed while a generation request was active
  useEffect(() => {
    if (urlRequestId && urlCampaignId) {
      pollRequestStatus(urlRequestId, urlCampaignId)
    }
  }, [urlRequestId, urlCampaignId, pollRequestStatus])

  const handleFieldChange = (field, value) => {
    if (field === 'additionalInstructions') {
      idempotencyKeyRef.current = createId('idem')
    }
    setBrief((prev) => {
      if (prev.sheetSynced) setHasUnsyncedChanges(true)
      return { ...prev, [field]: value }
    })
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
  }

  const handleToggleTone = (toneOption) => {
    setBrief((prev) => {
      if (prev.sheetSynced) setHasUnsyncedChanges(true)
      const current = normalizeTones(prev.tone)
      const exists = current.includes(toneOption)
      const nextTones = exists
        ? current.filter((t) => t !== toneOption)
        : [...current, toneOption]
      return { ...prev, tone: nextTones }
    })
    if (errors.tone) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next.tone
        return next
      })
    }
  }

  const handleToggleChannel = (channel) => {
    idempotencyKeyRef.current = createId('idem')
    setBrief((prev) => {
      if (prev.sheetSynced) setHasUnsyncedChanges(true)
      const exists = prev.channels.includes(channel)
      const nextChannels = exists
        ? prev.channels.filter((c) => c !== channel)
        : [...prev.channels, channel]
      return { ...prev, channels: nextChannels }
    })
    if (errors.channels) {
      setErrors((prev) => {
        const next = { ...prev }
        delete next.channels
        return next
      })
    }
  }

  const handleSaveBriefAsDraft = async () => {
    const { campaign, drafts: savedDrafts } = saveBriefAsDrafts(brief, drafts)
    setBrief((prev) => ({ ...prev, ...campaign }))
    setActiveCampaignId(campaign.campaign_id)
    setSearchParams({ campaignId: campaign.campaign_id }, { replace: true })

    try {
      await saveCampaignToBackend({ ...campaign, sheetSynced: Boolean(campaign.sheetSynced) })
    } catch {
      // Local draft remains saved even if incomplete fields fail strict backend validation
    }

    if (savedDrafts.length > 0) {
      setDrafts(getContentsByCampaignId(campaign.campaign_id))
    }

    showToast({
      title: 'Brief saved as draft',
      description:
        savedDrafts.length > 0
          ? `${campaign.campaignName} and ${savedDrafts.length} channel draft(s) saved.`
          : `${campaign.campaignName} saved as draft.`,
      type: 'success',
    })
  }

  const handleSubmitCampaign = async () => {
    const validationErrors = validateBrief(brief)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      showToast({
        title: 'Missing required fields',
        description: 'Complete all required campaign fields before submitting.',
        type: 'error',
      })
      return
    }

    setErrors({})
    setIsSubmitting(true)

    try {
      const savedFromDb = await saveCampaignToBackend({
        ...brief,
        sheetSynced: true,
      })
      const syncedCampaign = markCampaignSubmitted({ ...brief, ...savedFromDb })
      setBrief((prev) => ({ ...prev, ...syncedCampaign }))
      setActiveCampaignId(syncedCampaign.campaign_id)
      setSearchParams({ campaignId: syncedCampaign.campaign_id }, { replace: true })
      setHasUnsyncedChanges(false)
      idempotencyKeyRef.current = createId('idem')
      setCampaigns((prev) => {
        const exists = prev.some((c) => c.campaign_id === syncedCampaign.campaign_id)
        return exists
          ? prev.map((c) => (c.campaign_id === syncedCampaign.campaign_id ? syncedCampaign : c))
          : [syncedCampaign, ...prev]
      })

      showToast({
        title: 'Campaign details submitted',
        description: `${syncedCampaign.campaignName} saved to PostgreSQL. Generate Content is now unlocked.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Campaign submission failed',
        description: error?.message || 'Unable to save campaign details to backend.',
        type: 'error',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGenerate = async () => {
    if (!brief.sheetSynced || !brief.campaign_id) {
      showToast({
        title: 'Submit campaign details first',
        description: 'Please submit your campaign brief before generating content.',
        type: 'error',
      })
      return
    }

    if (hasUnsyncedChanges) {
      showToast({
        title: 'Re-submit campaign details first',
        description: 'Your brief has unsaved changes. Click Re-submit Campaign Details before generating.',
        type: 'error',
      })
      return
    }

    if (isGenerating || isSubmitting) return

    const validationErrors = validateBrief(brief)
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      showToast({
        title: 'Missing required fields',
        description: 'Please complete all highlighted brief fields before generating.',
        type: 'error',
      })
      return
    }

    setErrors({})
    setIsGenerating(true)
    setGenerationError(null)
    setGenerationStatus('Queued')

    try {
      const response = await triggerContentGeneration({
        campaign_id: brief.campaign_id,
        channels: brief.channels,
        additional_instructions: brief.additionalInstructions,
        idempotency_key: idempotencyKeyRef.current,
        mode: generationMode,
      })

      setGenerationStatus(response.status)

      if (response.status === 'Completed') {
        const returnedDrafts = syncGeneratedDraftsToCache(response.results || [])
        try {
          const detail = await fetchCampaignDetailFromBackend(brief.campaign_id)
          if (detail?.contents) {
            syncGeneratedDraftsToCache(detail.contents)
            setDrafts(detail.contents)
          } else {
            setDrafts(getContentsByCampaignId(brief.campaign_id))
          }
        } catch {
          setDrafts(getContentsByCampaignId(brief.campaign_id))
        }
        setIsGenerating(false)
        idempotencyKeyRef.current = createId('idem')
        showToast({
          title: 'Drafts ready',
          description: `Loaded ${returnedDrafts.length} generated channel drafts.`,
          type: 'success',
        })
        return
      }

      setSearchParams(
        { campaignId: brief.campaign_id, requestId: response.request_id },
        { replace: true }
      )
      pollRequestStatus(response.request_id, brief.campaign_id)
    } catch (error) {
      setIsGenerating(false)
      setGenerationStatus('Failed')
      setGenerationError(error?.message || 'Unable to trigger content generation.')
      showToast({
        title: 'Generation request failed',
        description: error?.message || 'Could not start content generation.',
        type: 'error',
      })
    }
  }

  const handleResetBrief = () => {
    stopPolling()
    setBrief({
      ...buildDefaultBrief(),
      assignedApproverId: user?.defaultApproverId || '',
    })
    setErrors({})
    setDrafts([])
    setIsGenerating(false)
    setGenerationStatus(null)
    setGenerationError(null)
    setGenerationMode('append')
    setHasUnsyncedChanges(false)
    idempotencyKeyRef.current = createId('idem')
    setActiveCampaignId(null)
    setSearchParams({}, { replace: true })
    showToast({
      title: 'Started new brief',
      description: 'Prefilled with your Content Defaults. Previous drafts remain in Content Library.',
      type: 'info',
    })
  }

  const handleSelectExistingCampaign = (campaignId) => {
    if (!campaignId) {
      handleResetBrief()
      return
    }
    stopPolling()
    setErrors({})
    setIsGenerating(false)
    setGenerationStatus(null)
    setGenerationError(null)
    setGenerationMode('append')
    setHasUnsyncedChanges(false)
    idempotencyKeyRef.current = createId('idem')
    setActiveCampaignId(campaignId)
    setSearchParams({ campaignId }, { replace: true })
  }

  const handleGenerationModeChange = (nextMode) => {
    setGenerationMode(nextMode)
    idempotencyKeyRef.current = createId('idem')
  }

  const handleDraftTitleChange = (contentId, nextTitle) => {
    setDrafts((prev) =>
      prev.map((item) => (item.content_id === contentId ? { ...item, title: nextTitle } : item))
    )
  }

  const handleDraftEmailFieldsChange = (contentId, patch) => {
    setDrafts((prev) =>
      prev.map((item) => (item.content_id === contentId ? { ...item, ...patch } : item))
    )
  }

  const handleDraftTextChange = (contentId, nextText) => {
    setDrafts((prev) =>
      prev.map((item) => {
        if (item.content_id !== contentId) return item
        const isEdited = nextText !== (item.generatedText ?? '')
        return { ...item, text: nextText, isEdited }
      })
    )
  }

  const performRegenerate = async (draft) => {
    try {
      const updated = await regenerateContentOnBackend(
        draft.content_id,
        brief.additionalInstructions
      )
      upsertContent(updated, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      setRegenerateTarget(null)
      showToast({
        title: `${draft.platform} draft regenerated`,
        description: 'Generated an alternate variation and saved to PostgreSQL.',
        type: 'info',
      })
      return
    } catch {
      // Fallback to local template variation if backend is unreachable
    }

    const nextVariation = (draft.variationIndex ?? 0) + 1
    const sourceBrief = {
      ...EMPTY_BRIEF,
      campaignName: brief.campaignName || draft.campaignName || 'Campaign Update',
      productName: brief.productName || draft.campaignName || 'Product',
      productDescription:
        brief.productDescription || 'Delivering streamlined value for modern teams.',
      targetAudience: brief.targetAudience || 'Marketing teams',
      objective: brief.objective || 'Brand Awareness',
      tone: brief.tone || 'Professional',
      keyMessages: brief.keyMessages || '',
      additionalInstructions: brief.additionalInstructions || '',
      channels: brief.channels?.length ? brief.channels : [draft.platform],
    }

    const newText = generateChannelDraft(sourceBrief, draft.platform, nextVariation)
    const updated = upsertContent({
      ...draft,
      title: draft.title?.trim() || buildContentTitle(sourceBrief, draft.platform),
      campaignName: sourceBrief.campaignName,
      text: newText,
      generatedText: newText,
      variationIndex: nextVariation,
      isEdited: false,
    })

    setDrafts((prev) =>
      prev.map((item) => (item.content_id === updated.content_id ? updated : item))
    )
    setRegenerateTarget(null)

    showToast({
      title: `${draft.platform} draft regenerated`,
      description: 'Generated an alternate variation based on your brief.',
      type: 'info',
    })
  }

  const handleRequestRegenerate = (draft) => {
    const hasEdits = Boolean(draft.isEdited || draft.text !== (draft.generatedText ?? ''))
    if (hasEdits) {
      setRegenerateTarget(draft)
      return
    }
    performRegenerate(draft)
  }

  const handleSaveDraftCard = async (draft) => {
    const campaignTitle = brief.campaignName?.trim() || draft.campaignName
    const localSaved = upsertContent(
      {
        ...draft,
        campaignName: campaignTitle,
        title:
          draft.title?.trim() ||
          buildContentTitle({ campaignName: campaignTitle }, draft.platform),
        status: 'Draft',
        isEdited: draft.text !== (draft.generatedText ?? ''),
      },
      { syncBackend: false }
    )

    setDrafts((prev) =>
      prev.map((item) => (item.content_id === localSaved.content_id ? localSaved : item))
    )

    try {
      const persisted = await upsertContentOnBackend(localSaved)
      upsertContent(persisted, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === persisted.content_id ? persisted : item))
      )
    } catch {
      // Local cache remains saved if backend sync fails
    }

    showToast({
      title: 'Draft saved',
      description: `${draft.platform} draft saved to Content Library.`,
      type: 'success',
    })
  }

  const handleSubmitForApproval = async (draft) => {
    if (submittingContentId === draft.content_id || draft.status === 'Pending Approval') {
      return
    }
    setSubmittingContentId(draft.content_id)
    const campaignTitle = brief.campaignName?.trim() || draft.campaignName
    const localUpdated = submitContentForApproval(
      {
        ...draft,
        campaignName: campaignTitle,
        title:
          draft.title?.trim() ||
          buildContentTitle({ campaignName: campaignTitle }, draft.platform),
        assignedApproverId: brief.assignedApproverId || draft.assignedApproverId || null,
        isEdited: draft.text !== (draft.generatedText ?? ''),
      },
      user?.name || 'Creator',
      { syncBackend: false }
    )

    try {
      const persisted = await upsertContentOnBackend(localUpdated)
      upsertContent(persisted, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === persisted.content_id ? persisted : item))
      )

      showToast({
        title:
          draft.status === 'Changes Requested'
            ? 'Resubmitted for approval'
            : 'Submitted for approval',
        description: `${draft.platform} post saved to PostgreSQL as Pending Approval.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Submission sync failed',
        description: error?.message || 'Unable to save Pending Approval status to PostgreSQL.',
        type: 'error',
      })
    } finally {
      setSubmittingContentId((prev) => (prev === draft.content_id ? null : prev))
    }
  }

  const handleConfirmUnlockEdit = async () => {
    if (!unlockEditTarget) return
    try {
      const updated = await revertContentToDraftOnBackend(unlockEditTarget.content_id)
      upsertContent(updated, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      setUnlockedContentId(updated.content_id)
      showToast({
        title: 'Returned to Draft',
        description: `${updated.platform} content is now a Draft and any schedule was removed.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Revert failed',
        description: error?.message || 'Unable to revert content to Draft.',
        type: 'error',
      })
    } finally {
      setUnlockEditTarget(null)
    }
  }

  const handleGenerateImage = async (draft, options) => {
    setGeneratingImageId(draft.content_id)
    try {
      const updated = await generatePostImageOnBackend(draft.content_id, options)
      upsertContent(updated, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      showToast({
        title: 'Post image generated',
        description: `Created visual for ${updated.platform} via Cloudflare Workers AI.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Image generation failed',
        description: error?.message || 'Unable to generate image.',
        type: 'error',
      })
    } finally {
      setGeneratingImageId(null)
    }
  }

  const handleUploadImage = async (draft, file) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
    if (!allowed.includes(file.type)) {
      showToast({
        title: 'Unsupported file type',
        description: 'Please upload a PNG, JPEG, WebP, or GIF image.',
        type: 'error',
      })
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast({
        title: 'Image too large',
        description: 'Please upload an image 8 MB or smaller.',
        type: 'error',
      })
      return
    }

    setGeneratingImageId(draft.content_id)
    try {
      const imageData = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read the selected file.'))
        reader.readAsDataURL(file)
      })
      const updated = await uploadPostImageOnBackend(draft.content_id, {
        imageData,
        filename: file.name,
      })
      upsertContent(updated, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      showToast({
        title: 'Custom image uploaded',
        description: `Attached "${file.name}" to your ${updated.platform} draft.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Image upload failed',
        description: error?.message || 'Unable to upload custom image.',
        type: 'error',
      })
    } finally {
      setGeneratingImageId(null)
    }
  }

  const handleRemoveImage = async (draft) => {
    setGeneratingImageId(draft.content_id)
    try {
      const updated = await removePostImageOnBackend(draft.content_id)
      upsertContent(updated, { syncBackend: false })
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      showToast({
        title: 'Image removed',
        description: `${updated.platform} draft returned to text-only.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Could not remove image',
        description: error?.message || 'Unable to remove attached image.',
        type: 'error',
      })
    } finally {
      setGeneratingImageId(null)
    }
  }

  return (
    <div className="space-y-8">
      <CampaignBriefForm
        brief={brief}
        errors={errors}
        approvers={approvers}
        campaigns={campaigns}
        generationMode={generationMode}
        hasEditableDrafts={drafts.some((item) => item.status === 'Draft')}
        isSubmitting={isSubmitting}
        isGenerating={isGenerating}
        hasActiveCampaign={Boolean(brief.campaign_id || drafts.length > 0)}
        hasUnsyncedChanges={hasUnsyncedChanges}
        onFieldChange={handleFieldChange}
        onToggleTone={handleToggleTone}
        onToggleChannel={handleToggleChannel}
        onSelectExistingCampaign={handleSelectExistingCampaign}
        onGenerationModeChange={handleGenerationModeChange}
        onSaveAsDraft={handleSaveBriefAsDraft}
        onSubmitCampaign={handleSubmitCampaign}
        onGenerate={handleGenerate}
        onReset={handleResetBrief}
      />

      <DraftWorkspace
        campaignName={brief.campaignName}
        drafts={drafts}
        isLoading={isGenerating}
        generationStatus={generationStatus}
        generationError={generationError}
        selectedChannels={brief.channels}
        highlightedContentId={urlContentId}
        unlockedContentId={unlockedContentId}
        canManageLocked={isApprover}
        imageConfigured={imageConfig?.configured !== false}
        generatingImageId={generatingImageId}
        submittingContentId={submittingContentId}
        onTitleChange={handleDraftTitleChange}
        onTextChange={handleDraftTextChange}
        onEmailFieldsChange={handleDraftEmailFieldsChange}
        onRegenerate={handleRequestRegenerate}
        onGenerateImage={handleGenerateImage}
        onUploadImage={handleUploadImage}
        onRemoveImage={handleRemoveImage}
        onSaveDraft={handleSaveDraftCard}
        onSubmitApproval={handleSubmitForApproval}
        onRequestUnlockForEdit={setUnlockEditTarget}
      />

      <ConfirmDialog
        isOpen={Boolean(regenerateTarget)}
        title="Overwrite edited draft?"
        message={`Regenerating the ${regenerateTarget?.platform || ''} draft will replace your manual edits with new copy.`}
        confirmLabel="Regenerate"
        variant="warning"
        onConfirm={() => regenerateTarget && performRegenerate(regenerateTarget)}
        onCancel={() => setRegenerateTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(unlockEditTarget)}
        title={`Edit ${unlockEditTarget?.status?.toLowerCase() || ''} content?`}
        message={
          unlockEditTarget?.scheduledAt
            ? `Editing ${unlockEditTarget?.status?.toLowerCase() || 'this'} content will return it to Draft status and remove its schedule. Continue?`
            : `Editing ${unlockEditTarget?.status?.toLowerCase() || 'this'} content will return it to Draft status. Continue?`
        }
        confirmLabel="Return to Draft & Edit"
        variant="warning"
        onConfirm={handleConfirmUnlockEdit}
        onCancel={() => setUnlockEditTarget(null)}
      />
    </div>
  )
}
