import { AlertCircle, Loader2, Sparkles } from 'lucide-react'
import { DraftCard } from './DraftCard'

/**
 * Workspace displaying generated channel drafts with live request status and empty states.
 */
export function DraftWorkspace({
  campaignName,
  drafts,
  isLoading,
  generationStatus,
  generationError,
  selectedChannels,
  highlightedContentId,
  unlockedContentId,
  canManageLocked = true,
  imageConfigured = true,
  generatingImageId = null,
  submittingContentId = null,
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
  const skeletonChannels = selectedChannels?.length ? selectedChannels : ['LinkedIn', 'Instagram']
  const lockedStatuses = new Set([
    'Pending Approval',
    'Approved',
    'Scheduled',
    'Ready to Publish',
    'Publishing',
    'Published',
  ])
  const activeDrafts = drafts.filter((draft) => !lockedStatuses.has(draft.status))
  const historyPosts = drafts.filter((draft) => lockedStatuses.has(draft.status))

  const renderCard = (draft) => (
    <DraftCard
      key={draft.content_id}
      draft={draft}
      campaignName={campaignName}
      isHighlighted={draft.content_id === highlightedContentId}
      unlockedContentId={unlockedContentId}
      canManageLocked={canManageLocked}
      imageConfigured={imageConfigured}
      isGeneratingImage={generatingImageId === draft.content_id}
      isSubmittingApproval={submittingContentId === draft.content_id}
      onTitleChange={onTitleChange}
      onTextChange={onTextChange}
      onEmailFieldsChange={onEmailFieldsChange}
      onRegenerate={onRegenerate}
      onGenerateImage={onGenerateImage}
      onUploadImage={onUploadImage}
      onRemoveImage={onRemoveImage}
      onSaveDraft={onSaveDraft}
      onSubmitApproval={onSubmitApproval}
      onRequestUnlockForEdit={onRequestUnlockForEdit}
    />
  )

  return (
    <section aria-label="Draft Workspace" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Draft Workspace
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Review, edit, regenerate, or submit channel drafts for approval.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {generationStatus && (
            <span
              className={[
                'rounded-full px-2.5 py-1 text-xs font-medium',
                generationStatus === 'Completed'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                  : generationStatus === 'Failed'
                    ? 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                    : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
              ].join(' ')}
            >
              Status: {generationStatus}
            </span>
          )}
          {!isLoading && drafts.length > 0 && (
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}
            </span>
          )}
        </div>
      </div>

      {generationStatus === 'Failed' && generationError && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-sm text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <div>
            <p className="font-semibold">Content generation failed</p>
            <p className="mt-0.5 text-xs opacity-90">{generationError}</p>
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5 rounded-2xl border border-indigo-200/80 bg-indigo-50/70 px-4 py-3 text-sm font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              {generationStatus ? `${generationStatus}: ` : ''}
              Preparing tailored drafts for {skeletonChannels.join(', ')}...
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {skeletonChannels.map((channel) => (
              <div
                key={channel}
                className="animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800/80 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <div className="h-6 w-24 rounded-lg bg-slate-200 dark:bg-slate-800" />
                  <div className="h-6 w-16 rounded-full bg-slate-200 dark:bg-slate-800" />
                </div>
                <div className="mt-4 space-y-2.5">
                  <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-11/12 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3.5 w-3/5 rounded bg-slate-200 dark:bg-slate-800" />
                </div>
                <div className="mt-6 flex justify-between border-t border-slate-100 pt-3.5 dark:border-slate-800">
                  <div className="h-8 w-36 rounded-xl bg-slate-200 dark:bg-slate-800" />
                  <div className="h-8 w-44 rounded-xl bg-slate-200 dark:bg-slate-800" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : drafts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900/50">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
            No drafts generated yet
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Complete the required Campaign Brief fields, submit campaign details, and click{' '}
            <span className="font-medium text-indigo-600 dark:text-indigo-400">
              Generate Content
            </span>{' '}
            to create channel-ready drafts.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {activeDrafts.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {activeDrafts.map(renderCard)}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-6 text-center dark:border-slate-800 dark:bg-slate-900/50">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                All existing posts in this campaign are already submitted, scheduled, or published below.
                Click <span className="font-semibold text-indigo-600 dark:text-indigo-400">Generate Content</span> above to create follow-up posts.
              </p>
            </div>
          )}

          {historyPosts.length > 0 && (
            <div className="space-y-3 border-t border-slate-200/80 pt-5 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Submitted, Scheduled &amp; Published Posts
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Preserved campaign posts — follow-up generations will not overwrite these.
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {historyPosts.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {historyPosts.map(renderCard)}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
