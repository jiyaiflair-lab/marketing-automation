import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CampaignBriefForm } from '../components/create/CampaignBriefForm'
import { DraftWorkspace } from '../components/create/DraftWorkspace'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useToast } from '../context/ToastContext'
import { EMPTY_BRIEF } from '../data/briefOptions'
import { buildContentTitle, generateChannelDraft } from '../services/draftGenerator'
import {
  getActiveCampaignId,
  getCampaignById,
  getContentsByCampaignId,
  markCampaignSubmitted,
  revertToDraftForEdit,
  saveBriefAsDrafts,
  saveGeneratedCampaignDrafts,
  setActiveCampaignId,
  submitContentForApproval,
  upsertContent,
} from '../services/contentStore'
import { submitCampaignToN8n } from '../services/n8nService'
import { buildDefaultBrief } from '../services/settingsStore'

function validateBrief(brief) {
  const nextErrors = {}
  if (!brief.campaignName.trim()) nextErrors.campaignName = 'Campaign Name is required.'
  if (!brief.productName.trim()) nextErrors.productName = 'Product/Service Name is required.'
  if (!brief.productDescription.trim())
    nextErrors.productDescription = 'Product Description is required.'
  if (!brief.targetAudience.trim()) nextErrors.targetAudience = 'Target Audience is required.'
  if (!brief.objective) nextErrors.objective = 'Please select an objective.'
  if (!brief.tone) nextErrors.tone = 'Please select a tone.'
  if (!brief.channels || brief.channels.length === 0)
    nextErrors.channels = 'Select at least one channel.'
  return nextErrors
}

/**
 * Create Content page combining the Campaign Brief form and Draft Workspace.
 */
export function CreateContentPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()

  const urlCampaignId = searchParams.get('campaignId')
  const urlContentId = searchParams.get('contentId')

  const [brief, setBrief] = useState(() => buildDefaultBrief())
  const [errors, setErrors] = useState({})
  const [drafts, setDrafts] = useState([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isGenerating, setIsGenerating] = useState(false)
  const [hasUnsyncedChanges, setHasUnsyncedChanges] = useState(false)
  const [regenerateTarget, setRegenerateTarget] = useState(null)
  const [unlockEditTarget, setUnlockEditTarget] = useState(null)
  const [unlockedContentId, setUnlockedContentId] = useState(null)

  // Load linked campaign + drafts from URL or active session in localStorage
  useEffect(() => {
    const targetCampaignId = urlCampaignId || getActiveCampaignId()
    if (!targetCampaignId) {
      setBrief(buildDefaultBrief())
      setDrafts([])
      setHasUnsyncedChanges(false)
      return
    }

    const storedCampaign = getCampaignById(targetCampaignId)
    if (storedCampaign) {
      setBrief({
        ...EMPTY_BRIEF,
        ...storedCampaign,
      })
      setDrafts(getContentsByCampaignId(storedCampaign.campaign_id))
      setActiveCampaignId(storedCampaign.campaign_id)
      setHasUnsyncedChanges(false)
    } else {
      setBrief(buildDefaultBrief())
      setDrafts([])
      setHasUnsyncedChanges(false)
    }
  }, [urlCampaignId])

  const handleFieldChange = (field, value) => {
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

  const handleToggleChannel = (channel) => {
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

  const handleSaveBriefAsDraft = () => {
    const { campaign, drafts: savedDrafts } = saveBriefAsDrafts(brief, drafts)
    setBrief((prev) => ({ ...prev, ...campaign }))
    setActiveCampaignId(campaign.campaign_id)
    setSearchParams({ campaignId: campaign.campaign_id }, { replace: true })

    // Merge saved drafts into current workspace state
    if (savedDrafts.length > 0) {
      setDrafts(getContentsByCampaignId(campaign.campaign_id))
    }

    showToast({
      title: 'Brief saved as draft',
      description:
        savedDrafts.length > 0
          ? `${campaign.campaignName} and ${savedDrafts.length} channel draft(s) saved to your library.`
          : `${campaign.campaignName} saved to local storage.`,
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
      await submitCampaignToN8n(brief)
      const syncedCampaign = markCampaignSubmitted(brief)
      setBrief((prev) => ({ ...prev, ...syncedCampaign }))
      setActiveCampaignId(syncedCampaign.campaign_id)
      setSearchParams({ campaignId: syncedCampaign.campaign_id }, { replace: true })
      setHasUnsyncedChanges(false)

      showToast({
        title: 'Campaign details submitted',
        description: `${syncedCampaign.campaignName} synced to Google Sheet. Generate Content is now unlocked.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Webhook submission failed',
        description: error?.message || 'Unable to submit campaign details to n8n.',
        type: 'error',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGenerate = () => {
    if (!brief.sheetSynced) {
      showToast({
        title: 'Submit campaign details first',
        description: 'Please submit your campaign brief to Google Sheet before generating content.',
        type: 'error',
      })
      return
    }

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

    window.setTimeout(() => {
      const generatedItems = brief.channels.map((channel) => ({
        platform: channel,
        text: generateChannelDraft(brief, channel, 0),
        variationIndex: 0,
      }))

      const { campaign, drafts: savedDrafts } = saveGeneratedCampaignDrafts(brief, generatedItems)
      setBrief((prev) => ({ ...prev, ...campaign }))
      setDrafts(savedDrafts)
      setActiveCampaignId(campaign.campaign_id)
      setSearchParams({ campaignId: campaign.campaign_id }, { replace: true })
      setIsGenerating(false)

      showToast({
        title: 'Drafts generated',
        description: `Created ${savedDrafts.length} channel ${
          savedDrafts.length === 1 ? 'draft' : 'drafts'
        } for ${campaign.campaignName}.`,
        type: 'success',
      })
    }, 600)
  }

  const handleResetBrief = () => {
    setBrief(buildDefaultBrief())
    setErrors({})
    setDrafts([])
    setHasUnsyncedChanges(false)
    setActiveCampaignId(null)
    setSearchParams({}, { replace: true })
    showToast({
      title: 'Started new brief',
      description: 'Prefilled with your Content Defaults. Previous drafts remain in Content Library.',
      type: 'info',
    })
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

  const performRegenerate = (draft) => {
    const nextVariation = (draft.variationIndex ?? 0) + 1
    const effectiveBrief = validateBrief(brief)
    const sourceBrief =
      Object.keys(effectiveBrief).length === 0
        ? brief
        : {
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
      title: buildContentTitle(sourceBrief, draft.platform),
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

  const handleSaveDraftCard = (draft) => {
    const updated = upsertContent({
      ...draft,
      campaignName: brief.campaignName?.trim() || draft.campaignName,
      title: buildContentTitle(
        { campaignName: brief.campaignName?.trim() || draft.campaignName },
        draft.platform
      ),
      status: 'Draft',
      isEdited: draft.text !== (draft.generatedText ?? ''),
    })

    setDrafts((prev) =>
      prev.map((item) => (item.content_id === updated.content_id ? updated : item))
    )

    showToast({
      title: 'Draft saved',
      description: `${draft.platform} draft saved to Content Library.`,
      type: 'success',
    })
  }

  const handleSubmitForApproval = (draft) => {
    const campaignTitle = brief.campaignName?.trim() || draft.campaignName
    const updated = submitContentForApproval({
      ...draft,
      campaignName: campaignTitle,
      title: buildContentTitle({ campaignName: campaignTitle }, draft.platform),
      isEdited: draft.text !== (draft.generatedText ?? ''),
    })

    setDrafts((prev) =>
      prev.map((item) => (item.content_id === updated.content_id ? updated : item))
    )

    showToast({
      title:
        draft.status === 'Changes Requested'
          ? 'Resubmitted for approval'
          : 'Submitted for approval',
      description: `${draft.platform} post status updated to Pending Approval.`,
      type: 'success',
    })
  }

  const handleConfirmUnlockEdit = () => {
    if (!unlockEditTarget) return
    const updated = revertToDraftForEdit(unlockEditTarget.content_id)
    if (updated) {
      setDrafts((prev) =>
        prev.map((item) => (item.content_id === updated.content_id ? updated : item))
      )
      setUnlockedContentId(updated.content_id)
      showToast({
        title: 'Returned to Draft',
        description: `${updated.platform} content is now a Draft and any schedule was removed.`,
        type: 'info',
      })
    }
    setUnlockEditTarget(null)
  }

  return (
    <div className="space-y-8">
      <CampaignBriefForm
        brief={brief}
        errors={errors}
        isSubmitting={isSubmitting}
        isGenerating={isGenerating}
        hasActiveCampaign={Boolean(brief.campaign_id || drafts.length > 0)}
        hasUnsyncedChanges={hasUnsyncedChanges}
        onFieldChange={handleFieldChange}
        onToggleChannel={handleToggleChannel}
        onSaveAsDraft={handleSaveBriefAsDraft}
        onSubmitCampaign={handleSubmitCampaign}
        onGenerate={handleGenerate}
        onReset={handleResetBrief}
      />

      <DraftWorkspace
        campaignName={brief.campaignName}
        drafts={drafts}
        isLoading={isGenerating}
        selectedChannels={brief.channels}
        highlightedContentId={urlContentId}
        unlockedContentId={unlockedContentId}
        onTextChange={handleDraftTextChange}
        onRegenerate={handleRequestRegenerate}
        onSaveDraft={handleSaveDraftCard}
        onSubmitApproval={handleSubmitForApproval}
        onRequestUnlockForEdit={setUnlockEditTarget}
      />

      <ConfirmDialog
        isOpen={Boolean(regenerateTarget)}
        title="Overwrite edited draft?"
        message={`Regenerating the ${regenerateTarget?.platform || ''} draft will replace your manual edits with new mock copy.`}
        confirmLabel="Regenerate"
        variant="warning"
        onConfirm={() => regenerateTarget && performRegenerate(regenerateTarget)}
        onCancel={() => setRegenerateTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(unlockEditTarget)}
        title={`Edit ${unlockEditTarget?.status?.toLowerCase() || ''} content?`}
        message={`Editing ${unlockEditTarget?.status?.toLowerCase() || 'this'} content will return it to Draft status and remove its schedule. Continue?`}
        confirmLabel="Return to Draft & Edit"
        variant="warning"
        onConfirm={handleConfirmUnlockEdit}
        onCancel={() => setUnlockEditTarget(null)}
      />
    </div>
  )
}
