import { Bell, Loader2, Save } from 'lucide-react'
import { ToggleSwitch } from '../ui/ToggleSwitch'
import { SettingsSectionCard } from './SettingsSectionCard'

const NOTIFICATION_ITEMS = [
  {
    key: 'draftsGenerated',
    label: 'New Drafts Generated',
    description: 'Notify when AI content drafts finish generating for a campaign.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'submitted',
    label: 'Submitted for Approval',
    description: 'Notify approvers when a creator submits or resubmits content for review.',
    channelLabel: 'Approvers Only',
    channelTone: 'approvers',
  },
  {
    key: 'approved',
    label: 'Content Approved',
    description: 'Notify the team when a pending post is approved and ready to schedule.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'rejected',
    label: 'Content Rejected',
    description: 'Notify the team with the reviewer reason when a draft is rejected.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'changesRequested',
    label: 'Changes Requested',
    description: 'Notify the team when a reviewer leaves feedback requesting revisions.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'scheduled',
    label: 'Content Scheduled',
    description: 'Notify the team when an approved post is scheduled for publishing.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'published',
    label: 'Published on LinkedIn',
    description: 'Share the live LinkedIn link once a scheduled or manual post publishes.',
    channelLabel: 'Team Channel',
    channelTone: 'team',
  },
  {
    key: 'failed',
    label: 'LinkedIn Publish Failed',
    description: 'Alert both channels immediately when a LinkedIn post fails to publish.',
    channelLabel: 'Both Channels',
    channelTone: 'both',
  },
  {
    key: 'linkedinExpiry',
    label: 'LinkedIn Connection Expiring / Expired',
    description: 'Daily reminder for approvers when LinkedIn OAuth needs reconnection.',
    channelLabel: 'Approvers Only',
    channelTone: 'approvers',
  },
]

const BADGE_CLASSES = {
  team: 'bg-sky-50 text-sky-700 ring-sky-200/70 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30',
  approvers:
    'bg-violet-50 text-violet-700 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/30',
  both: 'bg-amber-50 text-amber-700 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
}

/**
 * Notification preferences and server-configured Slack-via-n8n status section.
 */
export function NotificationsSection({
  config,
  canManage = false,
  saving = false,
  onConfigChange,
  onEventToggle,
  onSaveConfig,
}) {
  const events = config?.events || {}
  const configured = Boolean(config?.configured)

  return (
    <SettingsSectionCard
      id="settings-notifications"
      icon={Bell}
      title="Notifications & Slack (n8n)"
      description="Route team updates and approver-only alerts to your two Slack channels through n8n."
    >
      <div className="space-y-6">
        {/* n8n Status Block */}
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                n8n Slack Webhook
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Webhook URL &amp; secret are configured on the server via{' '}
                <code className="font-mono">backend/.env</code> (
                <code className="font-mono">N8N_WEBHOOK_URL</code>).
              </p>
            </div>
            <span
              className={[
                'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
                configured && config?.enabled
                  ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                  : configured
                    ? 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700'
                    : 'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
              ].join(' ')}
            >
              {!configured
                ? 'Not Configured in .env'
                : config?.enabled
                  ? 'Connected & Enabled'
                  : 'Paused'}
            </span>
          </div>

          {canManage ? (
            <div className="mt-4 space-y-4 border-t border-slate-200/70 pt-4 dark:border-slate-800">
              <ToggleSwitch
                id="n8n-notifications-enabled"
                label="Enable Slack Notifications via n8n"
                description="Turn automated Slack delivery on or off without editing server configuration."
                checked={Boolean(config?.enabled)}
                onChange={(nextVal) => onConfigChange?.({ enabled: nextVal })}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-3.5 dark:border-slate-800">
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  n8n receives <code className="font-mono">notifyTeamChannel</code>,{' '}
                  <code className="font-mono">notifyApproversChannel</code>, and a ready{' '}
                  <code className="font-mono">message</code> field.
                </p>

                <button
                  type="button"
                  disabled={saving}
                  onClick={onSaveConfig}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {saving ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </div>
          ) : (
            <p className="mt-3 border-t border-slate-200/70 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
              Slack webhook settings are managed by Approvers and server environment configuration.
              Below is the active routing for workspace events.
            </p>
          )}
        </div>

        {/* Per-Event Routing Toggles */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {NOTIFICATION_ITEMS.map((item) => (
            <div key={item.key} className="py-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  {canManage ? (
                    <ToggleSwitch
                      id={`notif-toggle-${item.key}`}
                      label={
                        <span className="inline-flex flex-wrap items-center gap-2">
                          <span>{item.label}</span>
                          <span
                            className={[
                              'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset',
                              BADGE_CLASSES[item.channelTone],
                            ].join(' ')}
                          >
                            {item.channelLabel}
                          </span>
                        </span>
                      }
                      description={item.description}
                      checked={events[item.key] !== false}
                      onChange={(nextVal) => onEventToggle?.(item.key, nextVal)}
                    />
                  ) : (
                    <div className="flex items-center justify-between gap-3 py-2.5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {item.label}
                          </span>
                          <span
                            className={[
                              'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset',
                              BADGE_CLASSES[item.channelTone],
                            ].join(' ')}
                          >
                            {item.channelLabel}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          {item.description}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {events[item.key] !== false ? 'On' : 'Off'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SettingsSectionCard>
  )
}
