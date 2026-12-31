import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Check,
  Edit3,
  ExternalLink,
  ImagePlus,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { PLATFORM_CHAR_GUIDANCE } from '../../data/briefOptions'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

const IMAGE_STYLES = [
  '',
  'Modern SaaS Editorial',
  'Clean Minimalist Studio',
  'Warm Lifestyle Photography',
  '3D Isometric Abstract',
]

/**
 * Individual channel draft card in the Draft Workspace.
 */
export function DraftCard({
  draft,
  campaignName,
  isHighlighted,
  unlockedContentId,
  canManageLocked = true,
  imageConfigured = true,
  isGeneratingImage = false,
  isSubmittingApproval = false,
  onTitleChange,
  onTextChange,
  onEmailFieldsChange,
  onRegenerate,
  onGenerateImage,
  onUploadImage,
  onRemoveImage,
  onSaveDraft,
  onSubmitApproval,
  onRequestUnlockForEdit,
}) {
  const isLockedStatus =
    draft.status === 'Pending Approval' ||
    draft.status === 'Approved' ||
    draft.status === 'Scheduled' ||
    draft.status === 'Ready to Publish' ||
    draft.status === 'Publishing' ||
    draft.status === 'Published'
  const isCreatorPendingLock = !canManageLocked && draft.status === 'Pending Approval'
  const isApproverPendingLock = canManageLocked && draft.status === 'Pending Approval'
  const canUnlock =
    (draft.status === 'Pending Approval' ||
      draft.status === 'Approved' ||
      draft.status === 'Scheduled') &&
    canManageLocked
  const [isEditing, setIsEditing] = useState(isHighlighted && !isLockedStatus)
  const [imagePromptOpen, setImagePromptOpen] = useState(false)
  const [customPrompt, setCustomPrompt] = useState('')
  const [imageStyle, setImageStyle] = useState('')
  const [aspectRatio, setAspectRatio] = useState('')
  const textareaRef = useRef(null)
  const cardRef = useRef(null)
  const fileInputRef = useRef(null)

  useEffect(() => {
    if (isHighlighted) {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      if (!isLockedStatus) {
        setIsEditing(true)
        textareaRef.current?.focus()
      }
    }
  }, [isHighlighted, isLockedStatus])

  useEffect(() => {
    if (unlockedContentId && unlockedContentId === draft.content_id) {
      setIsEditing(true)
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
    }
  }, [unlockedContentId, draft.content_id])

  const charCount = draft.text.length
  const maxGuidance = PLATFORM_CHAR_GUIDANCE[draft.platform]
  const overLimit = maxGuidance ? charCount > maxGuidance : false
  const reviewerComments = draft.reviewerComments || []
  const hasFeedbackBanner =
    reviewerComments.length > 0 &&
    (draft.status === 'Changes Requested' || draft.status === 'Rejected')

  const handleRequestEdit = () => {
    if (isLockedStatus) {
      if (canUnlock) {
        onRequestUnlockForEdit?.(draft)
      }
      return
    }
    if (!isEditing) {
      setIsEditing(true)
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
    } else {
      setIsEditing(false)
    }
  }

  return (
    <article
      ref={cardRef}
      className={[
        'flex flex-col rounded-2xl border bg-white p-5 shadow-xs transition-all dark:bg-slate-900',
        isHighlighted
          ? 'border-indigo-400 ring-2 ring-indigo-500/20 dark:border-indigo-500'
          : 'border-slate-200/80 dark:border-slate-800/80',
      ].join(' ')}
    >
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <PlatformBadge platform={draft.platform} />
            <StatusBadge status={draft.status} />
            {draft.assignedApproverName && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                Reviewer: {draft.assignedApproverName}
              </span>
            )}
            {draft.isEdited && (
              <span className="rounded-md bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                Edited
              </span>
            )}
          </div>
          {isLockedStatus ? (
            <p className="truncate text-xs font-semibold text-slate-700 dark:text-slate-200">
              {draft.title || campaignName || draft.campaignName}
            </p>
          ) : (
            <input
              type="text"
              aria-label="Post title"
              value={draft.title || ''}
              onChange={(e) => onTitleChange?.(draft.content_id, e.target.value)}
              placeholder={`${campaignName || draft.campaignName || 'Campaign'} — ${draft.platform} Post`}
              className="w-full rounded-lg border border-transparent bg-transparent px-1.5 py-0.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-200 focus:border-indigo-400 focus:bg-white focus:outline-none dark:text-slate-200 dark:hover:border-slate-700 dark:focus:bg-slate-950"
            />
          )}
          <p className="truncate text-[11px] text-slate-400 dark:text-slate-500">
            Campaign: {campaignName || draft.campaignName}
          </p>
        </div>
      </div>

      {/* Reviewer Feedback Callout (for Changes Requested / Rejected / comments) */}
      {reviewerComments.length > 0 && (
        <div
          className={[
            'mt-3.5 rounded-xl border p-3 text-xs',
            hasFeedbackBanner
              ? 'border-orange-200/90 bg-orange-50/80 text-orange-900 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-100'
              : 'border-slate-200/80 bg-slate-50/80 text-slate-700 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300',
          ].join(' ')}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <MessageSquareWarning className="h-3.5 w-3.5 shrink-0 text-orange-600 dark:text-orange-400" />
            <span>Reviewer Feedback</span>
          </div>
          <div className="mt-1.5 space-y-1.5">
            {reviewerComments.slice(-2).map((cmt) => (
              <div key={cmt.id} className="leading-relaxed">
                <span className="font-semibold">{cmt.author}</span>{' '}
                <span className="opacity-75">({cmt.action}):</span> {cmt.text}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editable Draft Text */}
      <div className="mt-4 flex-1">
        {draft.platform === 'Email' && (
          <div className="mb-3 space-y-2 rounded-xl border border-indigo-200/75 bg-indigo-50/50 p-3 dark:border-indigo-500/25 dark:bg-indigo-500/10">
            <div>
              <label
                htmlFor={`email-subject-${draft.content_id}`}
                className="mb-1 block text-[11px] font-semibold text-indigo-900 dark:text-indigo-200"
              >
                Email Subject
              </label>
              {isLockedStatus ? (
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  {draft.emailSubject || '(Auto-detected from copy / title)'}
                </p>
              ) : (
                <input
                  id={`email-subject-${draft.content_id}`}
                  type="text"
                  value={draft.emailSubject || ''}
                  onChange={(e) =>
                    onEmailFieldsChange?.(draft.content_id, { emailSubject: e.target.value })
                  }
                  placeholder="Optional (defaults to Subject: line in body or title)"
                  className="h-8 w-full rounded-lg border border-indigo-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
            </div>
            <div>
              <label
                htmlFor={`email-tags-${draft.content_id}`}
                className="mb-1 block text-[11px] font-semibold text-indigo-900 dark:text-indigo-200"
              >
                Recipient Tags (comma-separated)
              </label>
              {isLockedStatus ? (
                <p className="text-xs text-slate-700 dark:text-slate-200">
                  {draft.emailTargetTags?.length
                    ? draft.emailTargetTags.join(', ')
                    : 'All subscribed contacts'}
                </p>
              ) : (
                <input
                  id={`email-tags-${draft.content_id}`}
                  type="text"
                  value={(draft.emailTargetTags || []).join(', ')}
                  onChange={(e) =>
                    onEmailFieldsChange?.(draft.content_id, {
                      emailTargetTags: e.target.value
                        .split(/[,;]+/)
                        .map((t) => t.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Leave blank to send to all subscribed contacts (e.g. leads, vip)"
                  className="h-8 w-full rounded-lg border border-indigo-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
              <p className="mt-1 text-[10px] text-indigo-700/80 dark:text-indigo-300/80">
                Supports <code className="font-mono">{'{{name}}'}</code> and{' '}
                <code className="font-mono">{'{{company}}'}</code> personalization. Unsubscribe
                links are added automatically.
              </p>
            </div>
          </div>
        )}
        <label htmlFor={`draft-text-${draft.content_id}`} className="sr-only">
          {draft.platform} draft text
        </label>
        <textarea
          ref={textareaRef}
          id={`draft-text-${draft.content_id}`}
          rows={9}
          value={draft.text}
          readOnly={!isEditing || isLockedStatus}
          onClick={() => {
            if (isLockedStatus) {
              if (canUnlock) {
                onRequestUnlockForEdit?.(draft)
              }
            } else if (!isEditing) {
              setIsEditing(true)
            }
          }}
          onChange={(e) => onTextChange(draft.content_id, e.target.value)}
          className={[
            'w-full resize-y rounded-xl border p-3.5 text-sm leading-relaxed transition-all focus:outline-none',
            isEditing && !isLockedStatus
              ? 'border-indigo-400 bg-white text-slate-900 ring-2 ring-indigo-500/15 dark:border-indigo-500 dark:bg-slate-950 dark:text-slate-100'
              : 'cursor-text border-slate-200/80 bg-slate-50/70 text-slate-800 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200 dark:hover:border-slate-700',
          ].join(' ')}
        />

        {/* Character Count */}
        <div className="mt-2 flex items-center justify-between text-xs">
          <span
            className={
              overLimit
                ? 'font-medium text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }
          >
            {charCount.toLocaleString()} characters
            {maxGuidance ? ` / ${maxGuidance.toLocaleString()} recommended` : ''}
          </span>
          {isEditing && !isLockedStatus && (
            <span className="font-medium text-indigo-600 dark:text-indigo-400">
              Editing active
            </span>
          )}
        </div>
      </div>

      {/* Post Visual / Image Section */}
      <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <ImagePlus className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Post Visual
          </span>

          {!isLockedStatus && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) {
                    onUploadImage?.(draft, file)
                  }
                }}
              />
              <button
                type="button"
                disabled={isGeneratingImage}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3 w-3" />
                {draft.imageUrl ? 'Replace Image' : 'Upload Image'}
              </button>
              <button
                type="button"
                onClick={() => setImagePromptOpen((prev) => !prev)}
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
              >
                {imagePromptOpen ? 'Hide Details' : 'AI Details'}
              </button>
              <button
                type="button"
                disabled={isGeneratingImage || !imageConfigured}
                onClick={() =>
                  onGenerateImage?.(draft, {
                    prompt: customPrompt,
                    style: imageStyle,
                    aspectRatio,
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
              >
                {isGeneratingImage ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                {isGeneratingImage
                  ? 'Working...'
                  : draft.imageUrl
                    ? 'Regenerate AI'
                    : 'Generate AI'}
              </button>
              {draft.imageUrl && (
                <button
                  type="button"
                  disabled={isGeneratingImage}
                  onClick={() => onRemoveImage?.(draft)}
                  aria-label="Remove post image"
                  title="Remove image"
                  className="inline-flex items-center rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>

        {!imageConfigured && !isLockedStatus && (
          <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
            Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (or CLOUDFLARE_WORKER_URL) in
            backend/.env to enable AI image generation.
          </p>
        )}

        {imagePromptOpen && !isLockedStatus && (
          <div className="mt-3 space-y-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
            <textarea
              rows={2}
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Optional additional image details (automatically combined with your post & campaign context)..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                aria-label="Image visual style"
                value={imageStyle}
                onChange={(e) => setImageStyle(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {IMAGE_STYLES.map((st) => (
                  <option key={st || 'default'} value={st}>
                    {st ? `Style: ${st}` : 'Style: Auto'}
                  </option>
                ))}
              </select>
              <select
                aria-label="Image aspect ratio"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="">
                  Size: Auto ({draft.platform === 'Instagram' ? 'Square' : 'Landscape 1.91:1'})
                </option>
                <option value="landscape">Size: Landscape (1200×628)</option>
                <option value="square">Size: Square (1024×1024)</option>
                <option value="portrait">Size: Portrait (4:5)</option>
              </select>
            </div>
          </div>
        )}

        {isGeneratingImage ? (
          <div className="mt-3 flex h-36 items-center justify-center rounded-xl border border-dashed border-indigo-300 bg-indigo-50/40 text-xs font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Processing post visual...
          </div>
        ) : draft.imageUrl ? (
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
            <img
              src={draft.imageUrl}
              alt={`${draft.platform} generated visual`}
              className="max-h-64 w-full bg-slate-100 object-contain dark:bg-slate-950"
            />
            {draft.imagePrompt && (
              <p className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500 line-clamp-2 dark:border-slate-800 dark:text-slate-400">
                Prompt: {draft.imagePrompt}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
            No image attached — this post will publish as text-only unless you generate a visual.
          </p>
        )}
      </div>

      {/* Card Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
        {isLockedStatus ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {draft.status === 'Published'
                ? 'Published posts are locked.'
                : isCreatorPendingLock
                  ? 'Locked while awaiting Approver review.'
                  : isApproverPendingLock
                    ? 'Awaiting Approver review — edit in Approval Queue or unlock to Draft.'
                    : canUnlock
                      ? 'Locked — unlock to return to Draft for editing.'
                      : `Locked (${draft.status}) — only Approvers can unlock.`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isApproverPendingLock && (
                <Link
                  to={`/approvals?contentId=${encodeURIComponent(draft.content_id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Review in Queue
                </Link>
              )}
              {canUnlock && (
                <button
                  type="button"
                  onClick={handleRequestEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Unlock & Edit
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSubmittingApproval}
                onClick={handleRequestEdit}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60',
                  isEditing
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                ].join(' ')}
              >
                {isEditing ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Done
                  </>
                ) : (
                  <>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSubmittingApproval}
                onClick={() => onRegenerate(draft)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isSubmittingApproval}
                onClick={() => {
                  setIsEditing(false)
                  onSaveDraft(draft)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>

              <button
                type="button"
                disabled={isSubmittingApproval}
                onClick={() => {
                  setIsEditing(false)
                  onSubmitApproval(draft)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmittingApproval ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5" />
                    {draft.status === 'Changes Requested'
                      ? 'Resubmit for Approval'
                      : 'Submit for Approval'}
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  )
}
