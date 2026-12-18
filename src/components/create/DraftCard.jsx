import { useEffect, useRef, useState } from 'react'
import { Check, Edit3, MessageSquareWarning, RefreshCw, Save, Send } from 'lucide-react'
import { PLATFORM_CHAR_GUIDANCE } from '../../data/briefOptions'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Individual channel draft card in the Draft Workspace.
 */
export function DraftCard({
  draft,
  campaignName,
  isHighlighted,
  unlockedContentId,
  canManageLocked = true,
  onTextChange,
  onRegenerate,
  onSaveDraft,
  onSubmitApproval,
  onRequestUnlockForEdit,
}) {
  const isApprovedOrScheduled =
    draft.status === 'Approved' ||
    draft.status === 'Scheduled' ||
    draft.status === 'Publishing' ||
    draft.status === 'Published'
  const isCreatorPendingLock = !canManageLocked && draft.status === 'Pending Approval'
  const isLockedStatus = isApprovedOrScheduled || isCreatorPendingLock
  const canUnlock =
    (draft.status === 'Approved' || draft.status === 'Scheduled') && canManageLocked
  const [isEditing, setIsEditing] = useState(isHighlighted && !isLockedStatus)
  const textareaRef = useRef(null)
  const cardRef = useRef(null)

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
        <div className="min-w-0 space-y-1">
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
          <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            {campaignName || draft.campaignName}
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

      {/* Card Actions */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
        {isLockedStatus ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {draft.status === 'Published'
                ? 'Published posts are locked.'
                : isCreatorPendingLock
                  ? 'Locked while awaiting Approver review.'
                  : canUnlock
                    ? 'Locked — unlock to return to Draft for editing.'
                    : `Locked (${draft.status}) — only Approvers can unlock.`}
            </span>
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
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRequestEdit}
                className={[
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors',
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
                onClick={() => onRegenerate(draft)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Regenerate
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false)
                  onSaveDraft(draft)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsEditing(false)
                  onSubmitApproval(draft)
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
              >
                <Send className="h-3.5 w-3.5" />
                {draft.status === 'Changes Requested'
                  ? 'Resubmit for Approval'
                  : 'Submit for Approval'}
              </button>
            </div>
          </>
        )}
      </div>
    </article>
  )
}
