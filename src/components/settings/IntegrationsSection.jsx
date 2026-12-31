import { useState } from 'react'
import { AlertCircle, AlertTriangle, Calendar, CheckCircle2, Link2, Link2Off, Loader2, Mail, Send } from 'lucide-react'
import { PlatformIcon } from '../ui/PlatformIcon'
import { SettingsSectionCard } from './SettingsSectionCard'

function formatExpiryLabel(isoDate) {
  if (!isoDate) return null
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return null
  const diffDays = Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  const formatted = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  if (diffDays <= 0) return `Expired on ${formatted}`
  if (diffDays <= 7) return `Expires in ${diffDays} day${diffDays === 1 ? '' : 's'} (${formatted})`
  return `Valid until ${formatted}`
}

/**
 * Connected social accounts section in Settings (currently LinkedIn personal profile).
 */
export function IntegrationsSection({
  linkedinStatus,
  loading,
  gmailStatus,
  gmailLoading,
  gmailTestSending,
  gcalStatus,
  gcalCalendars = [],
  gcalLoading,
  canManage = true,
  onConnectLinkedIn,
  onDisconnectLinkedIn,
  onConnectGmail,
  onDisconnectGmail,
  onSendGmailTest,
  onConnectGoogle,
  onDisconnectGoogle,
  onSelectGoogleCalendar,
}) {
  const [testEmail, setTestEmail] = useState('')
  const isConnected = Boolean(linkedinStatus?.connected)
  const needsReconnect = Boolean(linkedinStatus?.needsReconnect)
  const expiringSoon = Boolean(isConnected && linkedinStatus?.expiringSoon)
  const isConfigured = linkedinStatus?.configured !== false
  const expiryLabel = formatExpiryLabel(linkedinStatus?.tokenExpiresAt)

  const gmailConnected = Boolean(gmailStatus?.connected)
  const gmailNeedsReconnect = Boolean(gmailStatus?.needsReconnect)
  const gmailConfigured = gmailStatus?.configured !== false

  const gcalConnected = Boolean(gcalStatus?.connected)
  const gcalNeedsReconnect = Boolean(gcalStatus?.needsReconnect)
  const gcalConfigured = gcalStatus?.configured !== false

  return (
    <SettingsSectionCard
      id="settings-integrations"
      icon={Link2}
      title="Connected Accounts"
      description="Manage LinkedIn, Gmail, and Google Calendar connections in one place."
    >
      <div className="space-y-4">
      <div className="rounded-xl border border-slate-200/85 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200/80 bg-white dark:border-sky-500/20 dark:bg-slate-900">
              {linkedinStatus?.profilePicture ? (
                <img
                  src={linkedinStatus.profilePicture}
                  alt={linkedinStatus.memberName || 'LinkedIn profile'}
                  className="h-10 w-10 rounded-xl object-cover"
                />
              ) : (
                <PlatformIcon platform="LinkedIn" className="h-5 w-5" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  LinkedIn Personal Profile
                </h3>
                {isConnected ? (
                  <>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                      <CheckCircle2 className="h-3 w-3" />
                      Connected
                    </span>
                    {expiringSoon && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                        <AlertTriangle className="h-3 w-3" />
                        Expiring soon
                      </span>
                    )}
                  </>
                ) : needsReconnect ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                    <AlertCircle className="h-3 w-3" />
                    Reconnect required
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Not connected
                  </span>
                )}
              </div>

              {isConnected ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Signed in as <span className="font-semibold">{linkedinStatus.memberName}</span>
                  {linkedinStatus.memberEmail ? ` (${linkedinStatus.memberEmail})` : ''}
                  {expiryLabel ? ` · ${expiryLabel}` : ''}
                </p>
              ) : needsReconnect ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  Your LinkedIn permission expired. Reconnect so scheduled posts keep publishing
                  automatically.
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  When connected, LinkedIn posts (text or text with an image) are automatically
                  published at their scheduled time.
                </p>
              )}

              {!isConfigured && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in backend/.env to enable
                  sign-in.
                </p>
              )}

              {expiringSoon && (
                <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-200/90 bg-amber-50/90 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Your LinkedIn permission expires in{' '}
                    <span className="font-semibold">
                      {linkedinStatus?.daysUntilExpiry ?? 1} day
                      {linkedinStatus?.daysUntilExpiry === 1 ? '' : 's'}
                    </span>
                    . Reconnect now so scheduled LinkedIn posts keep publishing automatically.
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!canManage ? (
              <span className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Managed by Approvers
              </span>
            ) : (
              <>
                {expiringSoon && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onConnectLinkedIn}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-amber-500 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <PlatformIcon platform="LinkedIn" className="h-3.5 w-3.5 brightness-0 invert" />
                    )}
                    Reconnect LinkedIn
                  </button>
                )}
                {isConnected ? (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onDisconnectLinkedIn}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2Off className="h-3.5 w-3.5" />
                    )}
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={onConnectLinkedIn}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sky-500 disabled:opacity-60"
                  >
                    {loading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <PlatformIcon platform="LinkedIn" className="h-3.5 w-3.5 brightness-0 invert" />
                    )}
                    {needsReconnect ? 'Reconnect LinkedIn' : 'Connect LinkedIn'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Gmail Marketing / Sales Email Sender */}
      <div className="rounded-xl border border-slate-200/85 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-200/80 bg-white dark:border-indigo-500/20 dark:bg-slate-900">
              {gmailStatus?.profilePicture ? (
                <img
                  src={gmailStatus.profilePicture}
                  alt={gmailStatus.senderName || 'Gmail account'}
                  className="h-10 w-10 rounded-xl object-cover"
                />
              ) : (
                <Mail className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Gmail (Email Campaigns)
                </h3>
                {gmailConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                    <CheckCircle2 className="h-3 w-3" />
                    Connected
                  </span>
                ) : gmailNeedsReconnect ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                    <AlertCircle className="h-3 w-3" />
                    Reconnect required
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Not connected
                  </span>
                )}
              </div>

              {gmailConnected ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Sending as{' '}
                  <span className="font-semibold">
                    {gmailStatus.senderName || gmailStatus.accountEmail}
                  </span>
                  {gmailStatus.accountEmail ? ` (${gmailStatus.accountEmail})` : ''}
                </p>
              ) : gmailNeedsReconnect ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  Your Gmail permission expired. Reconnect to send marketing and sales emails.
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Connect Gmail to send approved Email campaigns to your Contacts list with
                  personalization and unsubscribe links.
                </p>
              )}

              {!gmailConfigured && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (or GMAIL_CLIENT_ID /
                  GMAIL_CLIENT_SECRET) in backend/.env and enable the Gmail API in Google Cloud
                  Console.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!canManage ? (
              <span className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Managed by Approvers
              </span>
            ) : gmailConnected ? (
              <button
                type="button"
                disabled={gmailLoading}
                onClick={onDisconnectGmail}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                {gmailLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2Off className="h-3.5 w-3.5" />
                )}
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                disabled={gmailLoading}
                onClick={onConnectGmail}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:opacity-60"
              >
                {gmailLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Mail className="h-3.5 w-3.5" />
                )}
                {gmailNeedsReconnect ? 'Reconnect Gmail' : 'Connect Gmail'}
              </button>
            )}
          </div>
        </div>

        {canManage && gmailConnected && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
            <input
              type="email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder="Send a test email to (e.g. you@company.com)"
              className="h-9 min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              disabled={gmailTestSending || !testEmail.trim()}
              onClick={() => onSendGmailTest?.(testEmail.trim())}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              {gmailTestSending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {gmailTestSending ? 'Sending...' : 'Send Test Email'}
            </button>
          </div>
        )}
      </div>

      {/* Google Calendar Sync */}
      <div className="rounded-xl border border-slate-200/85 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-white dark:border-emerald-500/20 dark:bg-slate-900">
              <Calendar className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Google Calendar
                </h3>
                {gcalConnected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                    <CheckCircle2 className="h-3 w-3" />
                    Connected
                  </span>
                ) : gcalNeedsReconnect ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30">
                    <AlertCircle className="h-3 w-3" />
                    Reconnect required
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    Not connected
                  </span>
                )}
              </div>

              {gcalConnected ? (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Synced with{' '}
                  <span className="font-semibold">
                    {gcalStatus.accountEmail || 'your Google account'}
                  </span>
                  {gcalStatus.selectedCalendarName ? ` · ${gcalStatus.selectedCalendarName}` : ''}
                </p>
              ) : gcalNeedsReconnect ? (
                <p className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                  Your Google Calendar permission expired. Reconnect to keep scheduled posts synced.
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Sync scheduled MarketFlow AI posts directly into Google Calendar.
                </p>
              )}

              {!gcalConfigured && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env to enable Google
                  Calendar sync.
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!canManage ? (
              <span className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                Managed by Approvers
              </span>
            ) : gcalConnected ? (
              <button
                type="button"
                disabled={gcalLoading}
                onClick={onDisconnectGoogle}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                {gcalLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Link2Off className="h-3.5 w-3.5" />
                )}
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                disabled={gcalLoading}
                onClick={onConnectGoogle}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-500 disabled:opacity-60"
              >
                {gcalLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Calendar className="h-3.5 w-3.5" />
                )}
                {gcalNeedsReconnect ? 'Reconnect Calendar' : 'Connect Calendar'}
              </button>
            )}
          </div>
        </div>

        {canManage && gcalConnected && gcalCalendars.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
            <label
              htmlFor="settings-gcal-select"
              className="text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Target calendar:
            </label>
            <select
              id="settings-gcal-select"
              value={gcalStatus.selectedCalendarId || 'primary'}
              onChange={(e) => {
                const chosen = gcalCalendars.find((c) => c.id === e.target.value)
                onSelectGoogleCalendar?.(e.target.value, chosen?.summary || e.target.value)
              }}
              className="h-9 max-w-[260px] rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {gcalCalendars.map((cal) => (
                <option key={cal.id} value={cal.id}>
                  {cal.primary ? `${cal.summary} (Primary)` : cal.summary}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      </div>
    </SettingsSectionCard>
  )
}
