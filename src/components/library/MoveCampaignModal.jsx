import { useEffect, useState } from 'react'
import { FolderInput, Loader2, Plus, X } from 'lucide-react'

/**
 * Modal for moving a post/content item to another existing campaign or a brand-new campaign.
 */
export function MoveCampaignModal({
  content,
  campaigns = [],
  isMoving = false,
  onConfirm,
  onClose,
}) {
  const otherCampaigns = campaigns.filter((c) => c.campaign_id !== content?.campaign_id)
  const [mode, setMode] = useState(otherCampaigns.length > 0 ? 'existing' : 'new')
  const [targetCampaignId, setTargetCampaignId] = useState(otherCampaigns[0]?.campaign_id || '')
  const [newCampaignName, setNewCampaignName] = useState('')
  const [updateTitlePrefix, setUpdateTitlePrefix] = useState(true)

  useEffect(() => {
    if (!content) return
    const available = campaigns.filter((c) => c.campaign_id !== content.campaign_id)
    setMode(available.length > 0 ? 'existing' : 'new')
    setTargetCampaignId(available[0]?.campaign_id || '')
    setNewCampaignName('')
    setUpdateTitlePrefix(true)
  }, [content, campaigns])

  if (!content) return null

  const canSubmit =
    !isMoving &&
    (mode === 'existing' ? Boolean(targetCampaignId) : Boolean(newCampaignName.trim()))

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!canSubmit) return
    onConfirm({
      targetCampaignId: mode === 'existing' ? targetCampaignId : null,
      newCampaignName: mode === 'new' ? newCampaignName.trim() : null,
      updateTitlePrefix,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-campaign-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <FolderInput className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                id="move-campaign-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Move Post to Campaign
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Currently in <span className="font-medium">{content.campaignName}</span> ({content.status})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isMoving}
            aria-label="Close move campaign modal"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-300">
            <p className="font-semibold text-slate-800 dark:text-slate-100">{content.title}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Post copy, generated visual, status, schedule, LinkedIn post URL, comments, and audit
              history stay intact. The post will be removed from the previous campaign.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
            <button
              type="button"
              disabled={otherCampaigns.length === 0 || isMoving}
              onClick={() => setMode('existing')}
              className={[
                'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                mode === 'existing'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
              ].join(' ')}
            >
              Existing Campaign
            </button>
            <button
              type="button"
              disabled={isMoving}
              onClick={() => setMode('new')}
              className={[
                'inline-flex items-center justify-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                mode === 'new'
                  ? 'bg-white text-indigo-600 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white',
              ].join(' ')}
            >
              <Plus className="h-3.5 w-3.5" />
              New Campaign
            </button>
          </div>

          {mode === 'existing' ? (
            <div>
              <label
                htmlFor="target-campaign-select"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Destination Campaign
              </label>
              <select
                id="target-campaign-select"
                value={targetCampaignId}
                onChange={(e) => setTargetCampaignId(e.target.value)}
                disabled={isMoving}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                {otherCampaigns.map((camp) => (
                  <option key={camp.campaign_id} value={camp.campaign_id}>
                    {camp.campaignName || camp.productName || camp.campaign_id}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label
                htmlFor="new-campaign-name-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                New Campaign Name
              </label>
              <input
                id="new-campaign-name-input"
                type="text"
                value={newCampaignName}
                onChange={(e) => setNewCampaignName(e.target.value)}
                disabled={isMoving}
                placeholder="e.g. Q4 Enterprise Expansion"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                Brief metadata (product, audience, tone, approver) will carry over from the source campaign and can be edited later.
              </p>
            </div>
          )}

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:text-slate-300">
            <input
              type="checkbox"
              checked={updateTitlePrefix}
              onChange={(e) => setUpdateTitlePrefix(e.target.checked)}
              disabled={isMoving}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>
              Update post title prefix to match the destination campaign if it currently starts with{' '}
              <strong className="font-semibold">{content.campaignName}</strong>
            </span>
          </label>

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isMoving}
              className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isMoving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Moving...
                </>
              ) : (
                <>
                  <FolderInput className="h-4 w-4" />
                  Move Post
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
