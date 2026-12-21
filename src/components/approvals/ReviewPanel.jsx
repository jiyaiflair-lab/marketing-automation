import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  MessageSquare,
  RotateCcw,
  Save,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react'
import { formatToneDisplay, PLATFORM_CHAR_GUIDANCE } from '../../data/briefOptions'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Slide-over Review Panel displaying campaign brief, editable preview, reviewer comments,
 * activity history, and Approve / Reject / Request Changes actions.
 */
export function ReviewPanel({
  item,
  campaign,
  canReview = true,
  currentUserId = null,
  approvers = [],
  onClose,
  onSaveCopy,
  onApprove,
  onReject,
  onRequestChanges,
  onReassignApprover,
  onOpenInWorkspace,
}) {
  const [previewText, setPreviewText] = useState('')
  const [feedbackInput, setFeedbackInput] = useState('')
  const [feedbackError, setFeedbackError] = useState('')
  const [reassigning, setReassigning] = useState(false)

  useEffect(() => {
    if (!item) return
    setPreviewText(item.text || '')
    setFeedbackInput('')
    setFeedbackError('')
  }, [item])

  if (!item) return null

  const isPending = item.status === 'Pending Approval'
  const canEditInReview = isPending && canReview
  const copyModified = previewText !== (item.text || '')
  const assignedToOtherApprover = Boolean(
    canReview &&
      isPending &&
      item.assignedApproverId &&
      currentUserId &&
      item.assignedApproverId !== currentUserId
  )
  const maxGuidance = PLATFORM_CHAR_GUIDANCE[item.platform]
  const comments = item.reviewerComments || []
  const history = [...(item.activityHistory || [])].reverse()

  const handleRejectClick = () => {
    if (!feedbackInput.trim()) {
      setFeedbackError('A reason is required to reject this content.')
      return
    }
    setFeedbackError('')
    onReject(item.content_id, { text: previewText, reason: feedbackInput })
  }

  const handleRequestChangesClick = () => {
    if (!feedbackInput.trim()) {
      setFeedbackError('A comment is required when requesting changes.')
      return
    }
    setFeedbackError('')
    onRequestChanges(item.content_id, { text: previewText, comment: feedbackInput })
  }

  const handleApproveClick = () => {
    setFeedbackError('')
    onApprove(item.content_id, { text: previewText, comment: feedbackInput })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-panel-title"
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200/80 px-5 py-4 sm:px-6 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={item.platform} />
              <StatusBadge status={item.status} />
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                <UserCheck className="h-3 w-3" />
                {item.assignedApproverName
                  ? `Assigned to ${item.assignedApproverName}`
                  : 'Any Approver'}
              </span>
            </div>
            <h2
              id="review-panel-title"
              className="mt-2 truncate text-lg font-semibold text-slate-900 dark:text-white"
            >
              {item.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Submitted {item.submittedAt || item.date} · Campaign: {item.campaignName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close review panel"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Soft Assignment Notice + Reassign Control */}
          {(assignedToOtherApprover || (canReview && onReassignApprover)) && (
            <div
              className={[
                'flex flex-col gap-3 rounded-2xl border p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between',
                assignedToOtherApprover
                  ? 'border-amber-200 bg-amber-50/85 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                  : 'border-slate-200/80 bg-slate-50/70 text-slate-700 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300',
              ].join(' ')}
            >
              <div className="flex items-start gap-2">
                {assignedToOtherApprover ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                )}
                <div>
                  <p className="font-semibold">
                    {assignedToOtherApprover
                      ? `Assigned to ${item.assignedApproverName}`
                      : `Reviewer: ${item.assignedApproverName || 'Any Approver'}`}
                  </p>
                  {assignedToOtherApprover && (
                    <p className="mt-0.5 opacity-90">
                      You can still step in to review if needed, or reassign it.
                    </p>
                  )}
                </div>
              </div>

              {canReview && onReassignApprover && (
                <select
                  aria-label="Reassign approver"
                  disabled={reassigning}
                  value={item.assignedApproverId || ''}
                  onChange={async (e) => {
                    setReassigning(true)
                    try {
                      await onReassignApprover(item.content_id, e.target.value || null)
                    } finally {
                      setReassigning(false)
                    }
                  }}
                  className="h-8 shrink-0 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="">Any Approver</option>
                  {approvers.map((ap) => (
                    <option key={ap.user_id} value={ap.user_id}>
                      {ap.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Campaign Brief Summary */}
          <section className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
            <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Campaign Brief
            </h3>
            {campaign ? (
              <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-slate-400 dark:text-slate-500">Product / Service</span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {campaign.productName}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 dark:text-slate-500">Objective</span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {campaign.objective}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 dark:text-slate-500">Target Audience</span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {campaign.targetAudience}
                  </p>
                </div>
                <div>
                  <span className="text-slate-400 dark:text-slate-500">Tone</span>
                  <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {formatToneDisplay(campaign.tone)}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-400 dark:text-slate-500">Description</span>
                  <p className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-300">
                    {campaign.productDescription}
                  </p>
                </div>
                {campaign.keyMessages && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-400 dark:text-slate-500">Key Messages</span>
                    <p className="mt-0.5 whitespace-pre-line leading-relaxed text-slate-700 dark:text-slate-300">
                      {campaign.keyMessages}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Campaign brief details unavailable for this item.
              </p>
            )}
          </section>

          {/* Editable Content Preview */}
          <section>
            <div className="mb-2 flex items-center justify-between gap-2">
              <label
                htmlFor="review-editable-preview"
                className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
              >
                {canEditInReview ? 'Editable Content Preview' : 'Content Preview'}
              </label>
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {previewText.length.toLocaleString()} chars
                  {maxGuidance ? ` / ${maxGuidance.toLocaleString()}` : ''}
                </span>
                {canEditInReview && copyModified && (
                  <button
                    type="button"
                    onClick={() => onSaveCopy(item.content_id, previewText)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    <Save className="h-3 w-3" />
                    Save Edit
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="review-editable-preview"
              rows={8}
              value={previewText}
              readOnly={!canEditInReview}
              onChange={(e) => setPreviewText(e.target.value)}
              className={[
                'w-full resize-y rounded-xl border p-3.5 text-sm leading-relaxed focus:outline-none',
                canEditInReview
                  ? 'border-slate-200 bg-white text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100'
                  : 'border-slate-200/80 bg-slate-50/70 text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300',
              ].join(' ')}
            />
          </section>

          {item.imageUrl && (
            <section>
              <span className="mb-2 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Attached Post Image
              </span>
              <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50">
                <img
                  src={item.imageUrl}
                  alt={`${item.platform} attached visual`}
                  className="max-h-72 w-full object-contain"
                />
                {item.imagePrompt && (
                  <p className="border-t border-slate-200/70 px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Prompt: {item.imagePrompt}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* Reviewer Comments */}
          <section>
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Reviewer Comments ({comments.length})</span>
            </div>
            {comments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No reviewer comments yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {comments.map((cmt) => (
                  <div
                    key={cmt.id}
                    className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {cmt.author}
                        </span>
                        <StatusBadge status={cmt.action} />
                      </div>
                      <span className="text-[11px] text-slate-400 dark:text-slate-500">
                        {cmt.createdAt}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-700 dark:text-slate-300">
                      {cmt.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Activity History */}
          <section>
            <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              <History className="h-3.5 w-3.5" />
              <span>Activity History</span>
            </div>
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">No activity recorded.</p>
            ) : (
              <ol className="space-y-2.5 border-l border-slate-200 pl-4 dark:border-slate-800">
                {history.map((entry) => (
                  <li key={entry.id} className="relative text-xs">
                    <span className="absolute top-1.5 -left-[21px] h-2 w-2 rounded-full bg-indigo-500 ring-4 ring-white dark:bg-indigo-400 dark:ring-slate-900" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        <span className="font-semibold">{entry.actor}</span> — {entry.action}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                        <Clock className="h-3 w-3" />
                        {entry.createdAt}
                      </span>
                    </div>
                    {entry.note && (
                      <p className="mt-0.5 text-slate-500 dark:text-slate-400">{entry.note}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        {/* Footer Decision Controls */}
        <div className="border-t border-slate-200/80 bg-slate-50/70 px-5 py-4 sm:px-6 dark:border-slate-800 dark:bg-slate-950/60">
          {isPending && canReview ? (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="review-feedback-input"
                  className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Review Comment / Rejection Reason
                </label>
                <textarea
                  id="review-feedback-input"
                  rows={2}
                  value={feedbackInput}
                  onChange={(e) => {
                    setFeedbackInput(e.target.value)
                    if (feedbackError) setFeedbackError('')
                  }}
                  placeholder="Optional note for approval; required to reject or request changes..."
                  className={[
                    'w-full rounded-xl border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500',
                    feedbackError
                      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700',
                  ].join(' ')}
                />
                {feedbackError && (
                  <p className="mt-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    {feedbackError}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleRejectClick}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                >
                  <XCircle className="h-4 w-4" />
                  Reject
                </button>
                <button
                  type="button"
                  onClick={handleRequestChangesClick}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-700 transition-colors hover:bg-orange-100 dark:border-orange-500/30 dark:bg-orange-500/15 dark:text-orange-300 dark:hover:bg-orange-500/25"
                >
                  <RotateCcw className="h-4 w-4" />
                  Request Changes
                </button>
                <button
                  type="button"
                  onClick={handleApproveClick}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Current status: <strong className="text-slate-700 dark:text-slate-200">{item.status}</strong>
                {isPending && !canReview ? ' · Only an Approver can review or approve pending posts.' : ''}
              </span>
              <div className="flex items-center gap-2">
                {item.status === 'Changes Requested' && (
                  <button
                    type="button"
                    onClick={() => onOpenInWorkspace(item)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit & Resubmit in Workspace
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
