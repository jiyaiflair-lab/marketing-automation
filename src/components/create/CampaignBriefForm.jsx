import {
  Check,
  CheckCircle2,
  CloudUpload,
  Loader2,
  Lock,
  RotateCcw,
  Save,
  Sparkles,
} from 'lucide-react'
import { CHANNELS, normalizeTones, OBJECTIVES, TONES } from '../../data/briefOptions'

const INPUT_BASE =
  'w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500'

function getInputClass(hasError) {
  return [
    INPUT_BASE,
    hasError
      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20 dark:border-rose-500/70'
      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20 dark:border-slate-700/80 dark:focus:border-indigo-400',
  ].join(' ')
}

function FieldLabel({ htmlFor, label, required }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300"
    >
      {label}
      {required && <span className="ml-0.5 text-rose-500">*</span>}
    </label>
  )
}

function FieldError({ message }) {
  if (!message) return null
  return <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">{message}</p>
}

/**
 * Campaign Brief intake form for creating or editing marketing campaign briefs.
 */
export function CampaignBriefForm({
  brief,
  errors,
  approvers = [],
  campaigns = [],
  generationMode = 'append',
  hasEditableDrafts = false,
  isSubmitting,
  isGenerating,
  hasActiveCampaign,
  hasUnsyncedChanges,
  onFieldChange,
  onToggleTone,
  onToggleChannel,
  onSelectExistingCampaign,
  onGenerationModeChange,
  onSaveAsDraft,
  onSubmitCampaign,
  onGenerate,
  onReset,
}) {
  const isBusy = isSubmitting || isGenerating
  const needsResubmit = Boolean(brief.sheetSynced && hasUnsyncedChanges)
  const canGenerate = Boolean(brief.sheetSynced) && !hasUnsyncedChanges

  return (
    <section className="rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 dark:border-white/[0.08] dark:bg-[#0F1625]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/[0.07]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Campaign Brief
            </h2>
            {brief.sheetSynced ? (
              hasUnsyncedChanges ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                  Modified — Re-submit to sync
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3" />
                  Saved
                </span>
              )
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700">
                Not submitted
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Define your campaign details and target channels. Fields marked with{' '}
            <span className="text-rose-500">*</span> are required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {campaigns.length > 0 && (
            <select
              aria-label="Load existing campaign"
              value={brief.campaign_id || ''}
              onChange={(e) => onSelectExistingCampaign?.(e.target.value)}
              disabled={isBusy}
              className="max-w-[230px] rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <option value="">New campaign / Pick existing...</option>
              {campaigns.map((camp) => (
                <option key={camp.campaign_id} value={camp.campaign_id}>
                  {camp.campaignName || camp.productName || camp.campaign_id}
                </option>
              ))}
            </select>
          )}
          {hasActiveCampaign && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Brief
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          onGenerate()
        }}
        noValidate
        className="mt-5 space-y-5"
      >
        {/* Campaign Name & Product/Service Name */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <FieldLabel htmlFor="campaignName" label="Campaign Name" required />
            <input
              id="campaignName"
              type="text"
              value={brief.campaignName}
              onChange={(e) => onFieldChange('campaignName', e.target.value)}
              placeholder="e.g., Spring Product Launch"
              className={getInputClass(Boolean(errors.campaignName))}
            />
            <FieldError message={errors.campaignName} />
          </div>

          <div>
            <FieldLabel htmlFor="productName" label="Product/Service Name" required />
            <input
              id="productName"
              type="text"
              value={brief.productName}
              onChange={(e) => onFieldChange('productName', e.target.value)}
              placeholder="e.g., MarketFlow Studio 2.0"
              className={getInputClass(Boolean(errors.productName))}
            />
            <FieldError message={errors.productName} />
          </div>
        </div>

        {/* Product Description */}
        <div>
          <FieldLabel htmlFor="productDescription" label="Product Description" required />
          <textarea
            id="productDescription"
            rows={3}
            value={brief.productDescription}
            onChange={(e) => onFieldChange('productDescription', e.target.value)}
            placeholder="Describe what your product or service does and its core value..."
            className={getInputClass(Boolean(errors.productDescription))}
          />
          <FieldError message={errors.productDescription} />
        </div>

        {/* Target Audience & Objective */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <FieldLabel htmlFor="targetAudience" label="Target Audience" required />
            <input
              id="targetAudience"
              type="text"
              value={brief.targetAudience}
              onChange={(e) => onFieldChange('targetAudience', e.target.value)}
              placeholder="e.g., B2B SaaS marketing leads"
              className={getInputClass(Boolean(errors.targetAudience))}
            />
            <FieldError message={errors.targetAudience} />
          </div>

          <div>
            <FieldLabel htmlFor="objective" label="Objective" required />
            <select
              id="objective"
              value={brief.objective}
              onChange={(e) => onFieldChange('objective', e.target.value)}
              className={getInputClass(Boolean(errors.objective))}
            >
              <option value="">Select an objective</option>
              {OBJECTIVES.map((obj) => (
                <option key={obj} value={obj}>
                  {obj}
                </option>
              ))}
            </select>
            <FieldError message={errors.objective} />
          </div>
        </div>

        {/* Key Messages */}
        <div>
          <FieldLabel htmlFor="keyMessages" label="Key Messages" />
          <textarea
            id="keyMessages"
            rows={2}
            value={brief.keyMessages}
            onChange={(e) => onFieldChange('keyMessages', e.target.value)}
            placeholder="Optional talking points or proof points (one per line)..."
            className={getInputClass(false)}
          />
        </div>

        {/* Tone */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor="tone-group"
              className="block text-xs font-semibold tracking-wide text-slate-700 dark:text-slate-300"
            >
              Tone<span className="ml-0.5 text-rose-500">*</span>
            </label>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              Select one or more
            </span>
          </div>
          <div
            id="tone-group"
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Tone"
          >
            {TONES.map((toneOption) => {
              const selected = normalizeTones(brief.tone).includes(toneOption)
              return (
                <button
                  key={toneOption}
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => onToggleTone(toneOption)}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all',
                    selected
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800',
                  ].join(' ')}
                >
                  {selected && <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />}
                  <span>{toneOption}</span>
                </button>
              )
            })}
          </div>
          <FieldError message={errors.tone} />
        </div>

        {/* Channels */}
        <div>
          <FieldLabel htmlFor="channels-group" label="Channels" required />
          <div
            id="channels-group"
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
            role="group"
            aria-label="Channels"
          >
            {CHANNELS.map((channel) => {
              const checked = brief.channels.includes(channel)
              return (
                <button
                  key={channel}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggleChannel(channel)}
                  className={[
                    'flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium transition-all',
                    checked
                      ? 'border-indigo-500 bg-gradient-to-r from-indigo-50 to-violet-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:from-indigo-500/15 dark:to-violet-500/15 dark:text-indigo-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-slate-950/40 dark:text-slate-300 dark:hover:bg-slate-800/70',
                  ].join(' ')}
                >
                  <span className="truncate">{channel}</span>
                  <span
                    className={[
                      'ml-2 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-md border transition-colors',
                      checked
                        ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500'
                        : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-800',
                    ].join(' ')}
                  >
                    {checked && <Check className="h-3 w-3" strokeWidth={3} />}
                  </span>
                </button>
              )
            })}
          </div>
          <FieldError message={errors.channels} />
        </div>

        {/* Assigned Approver & Additional Instructions */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <FieldLabel htmlFor="assignedApproverId" label="Assigned Approver" />
            <select
              id="assignedApproverId"
              value={brief.assignedApproverId || ''}
              onChange={(e) => onFieldChange('assignedApproverId', e.target.value)}
              className={getInputClass(false)}
            >
              <option value="">Any Approver (Shared Queue)</option>
              {approvers.map((ap) => (
                <option key={ap.user_id} value={ap.user_id}>
                  {ap.name}
                  {ap.jobTitle ? ` (${ap.jobTitle})` : ''}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              Defaults to your Creator default approver; submissions for this campaign route here.
            </p>
          </div>

          <div>
            <FieldLabel htmlFor="additionalInstructions" label="Additional Instructions" />
            <textarea
              id="additionalInstructions"
              rows={2}
              value={brief.additionalInstructions}
              onChange={(e) => onFieldChange('additionalInstructions', e.target.value)}
              placeholder="Optional constraints, hashtags, links, or call-to-action notes..."
              className={getInputClass(false)}
            />
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-white/[0.07]">
          {!canGenerate && (
            <div
              className={[
                'flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
                needsResubmit
                  ? 'border-amber-200/80 bg-amber-50/80 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                  : 'border-indigo-200/70 bg-indigo-50/70 text-indigo-800 dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-200',
              ].join(' ')}
            >
              <Lock
                className={[
                  'h-3.5 w-3.5 shrink-0',
                  needsResubmit
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-indigo-600 dark:text-indigo-400',
                ].join(' ')}
              />
              <span>
                {needsResubmit ? (
                  <>
                    Campaign details were modified — click{' '}
                    <strong>Re-submit Campaign Details</strong> to sync your changes and unlock{' '}
                    <strong>Generate Content</strong>.
                  </>
                ) : (
                  <>
                    Submit campaign details first to unlock <strong>Generate Content</strong>.
                  </>
                )}
              </span>
            </div>
          )}

          {canGenerate && hasEditableDrafts && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900/60">
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Existing drafts found on this campaign
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {generationMode === 'append'
                    ? 'Follow-up posts will be added (#2, #3) without overwriting submitted or published posts.'
                    : 'Unsubmitted Draft items on selected channels will be replaced; Approved/Scheduled/Published posts stay untouched.'}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => onGenerationModeChange?.('append')}
                  className={[
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    generationMode === 'append'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  ].join(' ')}
                >
                  Add Follow-up Post
                </button>
                <button
                  type="button"
                  onClick={() => onGenerationModeChange?.('replace_draft')}
                  className={[
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    generationMode === 'replace_draft'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  ].join(' ')}
                >
                  Replace Drafts
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={onSaveAsDraft}
              disabled={isBusy}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Save className="h-4 w-4" />
              Save as Draft
            </button>

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={onSubmitCampaign}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <CloudUpload className="h-4 w-4" />
                    {brief.sheetSynced ? 'Re-submit Campaign Details' : 'Submit Campaign Details'}
                  </>
                )}
              </button>

              <button
                type="submit"
                disabled={!canGenerate || isBusy}
                title={
                  needsResubmit
                    ? 'Click Re-submit Campaign Details to sync your changes before generating'
                    : !canGenerate
                      ? 'Submit campaign details first to enable content generation'
                      : undefined
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all hover:from-indigo-500 hover:to-violet-500 focus:ring-2 focus:ring-indigo-500/30 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Generating...
                  </>
                ) : !canGenerate ? (
                  <>
                    <Lock className="h-4 w-4" />
                    Generate Content
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Generate Content
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </section>
  )
}
