import { useEffect, useState } from 'react'
import { AlertTriangle, Calendar, Check, CheckCircle2, ChevronDown, ChevronUp, Copy, Download, Edit3, ExternalLink, FolderInput, Loader2, Mail, RotateCw, Send, X } from 'lucide-react'
import { formatToneDisplay, isAutoPublishChannel } from '../../data/briefOptions'
import { fetchContentEmailSends } from '../../services/apiClient'
import { PlatformBadge } from '../ui/PlatformBadge'
import { PostAuditTrail } from '../ui/PostAuditTrail'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Modal for viewing full content details and linked campaign brief metadata.
 */
export function ContentViewModal({
  content,
  campaign,
  retrying = false,
  sendingEmail = false,
  markingPublished = false,
  canManageLocked = true,
  onClose,
  onEdit,
  onMoveCampaign,
  onRetryPublish,
  onSendEmail,
  onMarkPublished,
}) {
  const [copied, setCopied] = useState(false)
  const [livePostUrl, setLivePostUrl] = useState('')
  const [emailLogOpen, setEmailLogOpen] = useState(false)
  const [emailLogLoading, setEmailLogLoading] = useState(false)
  const [emailLogError, setEmailLogError] = useState('')
  const [emailSends, setEmailSends] = useState([])
  useEffect(() => {
    setLivePostUrl('')
    setCopied(false)
    setEmailLogOpen(false)
    setEmailLogError('')
    setEmailSends([])
  }, [content?.content_id])
  if (!content) return null

  const hasEmailDeliveryData =
    content.platform === 'Email' &&
    ((content.emailSentCount || 0) > 0 || (content.emailFailedCount || 0) > 0)

  const handleToggleEmailLog = async () => {
    const nextOpen = !emailLogOpen
    setEmailLogOpen(nextOpen)
    if (!nextOpen || emailSends.length > 0 || emailLogLoading) return
    setEmailLogLoading(true)
    setEmailLogError('')
    try {
      const rows = await fetchContentEmailSends(content.content_id)
      setEmailSends(Array.isArray(rows) ? rows : [])
    } catch (err) {
      setEmailLogError(err?.message || 'Unable to load delivery log.')
    } finally {
      setEmailLogLoading(false)
    }
  }

  const isManualChannel = !isAutoPublishChannel(content.platform)
  const canMarkPublished =
    isManualChannel &&
    ['Approved', 'Scheduled', 'Ready to Publish', 'Failed'].includes(content.status) &&
    Boolean(onMarkPublished)

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(content.text || '')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="content-view-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={content.platform} />
              <StatusBadge status={content.status} />
            </div>
            <h3
              id="content-view-title"
              className="mt-2 truncate text-lg font-semibold text-slate-900 dark:text-white"
            >
              {content.title}
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Campaign: {content.campaignName}</span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {content.date}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {campaign && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3 dark:border-slate-800 dark:bg-slate-950/50">
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Product / Service
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {campaign.productName || '—'}
                </span>
              </div>
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Objective
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {campaign.objective || '—'}
                </span>
              </div>
              <div>
                <span className="block font-medium text-slate-400 dark:text-slate-500">
                  Tone
                </span>
                <span className="mt-0.5 block font-semibold text-slate-800 dark:text-slate-200">
                  {formatToneDisplay(campaign.tone)}
                </span>
              </div>
            </div>
          )}

          <div>
            {canMarkPublished && (
            <button
              type="button"
              disabled={markingPublished}
              onClick={() => onMarkPublished(content, { postUrl: livePostUrl })}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              {markingPublished ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {markingPublished ? 'Saving...' : 'Mark as Published'}
            </button>
          )}
          {content.platform === 'Email' && (
              <div className="mb-3 rounded-xl border border-indigo-200/70 bg-indigo-50/50 p-3 text-xs dark:border-indigo-500/25 dark:bg-indigo-500/10">
                <p className="text-slate-700 dark:text-slate-200">
                  <span className="font-semibold">Subject:</span>{' '}
                  {content.emailSubject || '(Auto-detected from copy / title)'}
                </p>
                <p className="mt-1 text-slate-600 dark:text-slate-300">
                  <span className="font-semibold">Target tags:</span>{' '}
                  {content.emailTargetTags?.length
                    ? content.emailTargetTags.join(', ')
                    : 'All subscribed contacts'}
                </p>
              </div>
            )}
            <div className="mb-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold tracking-wide uppercase">Content Copy</span>
              <div className="flex items-center gap-3">
                <span>{(content.text || '').length.toLocaleString()} characters</span>
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy Text
                    </>
                  )}
                </button>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
              {content.text}
            </div>
          </div>

          {content.imageUrl && (
            <div>
              <span className="mb-2 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Attached Visual
              </span>
              <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/60 dark:border-slate-800 dark:bg-slate-950/60">
                <img
                  src={content.imageUrl}
                  alt={`${content.platform} attached visual`}
                  className="max-h-72 w-full object-contain"
                />
                {content.imagePrompt && (
                  <p className="border-t border-slate-200/70 px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Prompt: {content.imagePrompt}
                  </p>
                )}
                <div className="flex justify-end border-t border-slate-200/70 px-3.5 py-2 dark:border-slate-800">
                  <a
                    href={content.imageUrl}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <Download className="h-3 w-3" />
                    Download Image
                  </a>
                </div>
              </div>
            </div>
          )}

          {content.platform === 'LinkedIn' && content.status === 'Published' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="font-medium">
                  Published on LinkedIn
                  {content.publishedAt ? ` (${new Date(content.publishedAt).toLocaleString()})` : ''}
                </span>
              </div>
              {content.linkedinPostUrl && (
                <a
                  href={content.linkedinPostUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                >
                  View on LinkedIn
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {content.platform === 'LinkedIn' && content.status === 'Failed' && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">LinkedIn publish failed</p>
                <p className="mt-0.5">{content.publishError || 'Please check your LinkedIn connection and retry.'}</p>
              </div>
            </div>
          )}

          {content.platform === 'Email' && content.status === 'Published' && (
            <div className="space-y-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 shrink-0" />
                  <span className="font-medium">
                    Email sent to {content.emailSentCount || 0} recipient
                    {content.emailSentCount === 1 ? '' : 's'}
                    {content.emailFailedCount > 0 ? ` (${content.emailFailedCount} failed)` : ''}
                    {content.publishedAt ? ` · ${new Date(content.publishedAt).toLocaleString()}` : ''}
                  </span>
                </div>
                {hasEmailDeliveryData && (
                  <button
                    type="button"
                    onClick={handleToggleEmailLog}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-white dark:bg-slate-900/60 dark:text-emerald-200 dark:hover:bg-slate-800"
                  >
                    Delivery Log
                    {emailLogOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
              {emailLogOpen && (
                <div className="overflow-hidden rounded-lg border border-emerald-200/70 bg-white text-slate-700 dark:border-emerald-500/20 dark:bg-slate-950/70 dark:text-slate-200">
                  {emailLogLoading ? (
                    <div className="flex items-center gap-2 px-3 py-3 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading recipients...
                    </div>
                  ) : emailLogError ? (
                    <p className="px-3 py-2.5 text-xs text-rose-600 dark:text-rose-400">{emailLogError}</p>
                  ) : emailSends.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-500">No recipient logs found.</p>
                  ) : (
                    <div className="max-h-52 overflow-y-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-slate-100 bg-slate-50 text-[10px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-900">
                          <tr>
                            <th className="px-3 py-1.5">Recipient</th>
                            <th className="px-3 py-1.5">Status</th>
                            <th className="px-3 py-1.5">Sent / Error</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {emailSends.map((row) => (
                            <tr key={row.send_id}>
                              <td className="px-3 py-1.5">
                                <span className="font-medium text-slate-800 dark:text-slate-100">
                                  {row.recipientEmail}
                                </span>
                                {row.recipientName && (
                                  <span className="ml-1.5 text-slate-400">({row.recipientName})</span>
                                )}
                              </td>
                              <td className="px-3 py-1.5 whitespace-nowrap">
                                <span
                                  className={
                                    row.status === 'sent'
                                      ? 'rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                                      : 'rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300'
                                  }
                                >
                                  {row.status}
                                </span>
                              </td>
                              <td className="max-w-[200px] truncate px-3 py-1.5 text-slate-500 dark:text-slate-400" title={row.error || ''}>
                                {row.error
                                  ? row.error
                                  : row.sentAt
                                    ? new Date(row.sentAt).toLocaleString()
                                    : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {content.platform === 'Email' && content.status === 'Failed' && (
            <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Email campaign send failed</p>
                    <p className="mt-0.5">{content.publishError || 'Check your Gmail connection and contacts list.'}</p>
                  </div>
                </div>
                {hasEmailDeliveryData && (
                  <button
                    type="button"
                    onClick={handleToggleEmailLog}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-white dark:bg-slate-900/60 dark:text-rose-200 dark:hover:bg-slate-800"
                  >
                    Delivery Log
                    {emailLogOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                  </button>
                )}
              </div>
              {emailLogOpen && (
                <div className="overflow-hidden rounded-lg border border-rose-200/70 bg-white text-slate-700 dark:border-rose-500/20 dark:bg-slate-950/70 dark:text-slate-200">
                  {emailLogLoading ? (
                    <div className="flex items-center gap-2 px-3 py-3 text-xs text-slate-500">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading recipients...
                    </div>
                  ) : emailLogError ? (
                    <p className="px-3 py-2.5 text-xs text-rose-600">{emailLogError}</p>
                  ) : emailSends.length === 0 ? (
                    <p className="px-3 py-2.5 text-xs text-slate-500">No recipient logs found.</p>
                  ) : (
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                      {emailSends.map((row) => (
                        <div key={row.send_id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px]">
                          <span className="truncate font-medium">{row.recipientEmail}</span>
                          <span className={row.status === 'sent' ? 'text-emerald-600' : 'truncate text-rose-600'}>
                            {row.error || row.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {content.status === 'Ready to Publish' && (
            <div className="space-y-2.5 rounded-xl border border-fuchsia-200/90 bg-fuchsia-50/75 p-3.5 text-xs text-fuchsia-900 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-200">
              <p className="font-semibold">
                Ready to publish manually on {content.platform}
              </p>
              <p className="text-[11px] opacity-90">
                Copy the text above{content.imageUrl ? ' and download the attached image' : ''},
                post it on {content.platform}, then click Mark as Published below.
              </p>
              {canMarkPublished && (
                <input
                  type="url"
                  value={livePostUrl}
                  onChange={(e) => setLivePostUrl(e.target.value)}
                  placeholder="Optional: paste live post URL (e.g. https://instagram.com/p/...)"
                  className="h-8 w-full rounded-lg border border-fuchsia-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-fuchsia-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
            </div>
          )}

          {isManualChannel && content.status === 'Published' && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="font-medium">
                Published on {content.platform}
                {content.publishedAt ? ` (${new Date(content.publishedAt).toLocaleString()})` : ''}
              </span>
            </div>
          )}

          <PostAuditTrail activityHistory={content.activityHistory} />
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 px-6 py-4 sm:flex-row sm:justify-end dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Close
          </button>
          {canMarkPublished && (
            <button
              type="button"
              disabled={markingPublished}
              onClick={() => onMarkPublished(content, { postUrl: livePostUrl })}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-500 disabled:opacity-60"
            >
              {markingPublished ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              {markingPublished ? 'Saving...' : 'Mark as Published'}
            </button>
          )}
          {content.platform === 'Email' &&
            ['Approved', 'Scheduled', 'Failed'].includes(content.status) &&
            onSendEmail && (
              <button
                type="button"
                disabled={sendingEmail}
                onClick={() => onSendEmail(content)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:opacity-60"
              >
                {sendingEmail ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {sendingEmail
                  ? 'Sending...'
                  : content.status === 'Failed'
                    ? 'Retry Email Send'
                    : 'Send Email Now'}
              </button>
            )}
          {content.platform === 'LinkedIn' && content.status === 'Failed' && onRetryPublish && (
            <button
              type="button"
              disabled={retrying}
              onClick={() => onRetryPublish(content)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-sky-500 disabled:opacity-60"
            >
              {retrying ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RotateCw className="h-4 w-4" />
              )}
              {retrying ? 'Retrying...' : 'Retry Publish'}
            </button>
          )}
          {onMoveCampaign &&
            (canManageLocked ||
              ![
                'Pending Approval',
                'Approved',
                'Scheduled',
                'Ready to Publish',
                'Publishing',
                'Published',
              ].includes(content.status)) && (
              <button
                type="button"
                onClick={() => onMoveCampaign(content)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FolderInput className="h-4 w-4" />
                Move Campaign
              </button>
            )}
          {content.status !== 'Published' &&
            (canManageLocked ||
              !['Pending Approval', 'Approved', 'Scheduled', 'Ready to Publish', 'Publishing'].includes(
                content.status
              )) && (
              <button
                type="button"
                onClick={() => onEdit(content)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
              >
                <Edit3 className="h-4 w-4" />
                Edit in Workspace
              </button>
            )}
        </div>
      </div>
    </div>
  )
}
