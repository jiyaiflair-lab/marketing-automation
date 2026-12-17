import { Bell } from 'lucide-react'
import { ToggleSwitch } from '../ui/ToggleSwitch'
import { SettingsSectionCard } from './SettingsSectionCard'

const NOTIFICATION_ITEMS = [
  {
    key: 'submitted',
    label: 'Submitted for Approval',
    description: 'Notify when a creator submits or resubmits content for review.',
  },
  {
    key: 'approved',
    label: 'Content Approved',
    description: 'Notify when a pending item is approved and ready to schedule.',
  },
  {
    key: 'rejected',
    label: 'Content Rejected',
    description: 'Notify when an approval decision rejects a submitted draft.',
  },
  {
    key: 'changesRequested',
    label: 'Changes Requested',
    description: 'Notify when a reviewer leaves feedback requesting revisions.',
  },
  {
    key: 'upcoming',
    label: 'Upcoming Scheduled Posts',
    description: 'Reminder ahead of scheduled publication windows.',
  },
  {
    key: 'published',
    label: 'Content Published',
    description: 'Confirm when scheduled content transitions to published.',
  },
  {
    key: 'failed',
    label: 'Failed Delivery',
    description: 'Alert when a scheduled post fails to publish or validate.',
  },
]

/**
 * Notification preferences section with per-event toggle switches.
 */
export function NotificationsSection({ notifications, onToggle }) {
  return (
    <SettingsSectionCard
      id="settings-notifications"
      icon={Bell}
      title="Notifications"
      description="Control which workflow events trigger notifications."
    >
      <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
        {NOTIFICATION_ITEMS.map((item) => (
          <ToggleSwitch
            key={item.key}
            id={`notif-toggle-${item.key}`}
            label={item.label}
            description={item.description}
            checked={Boolean(notifications[item.key])}
            onChange={(nextVal) => onToggle(item.key, nextVal)}
          />
        ))}
      </div>
    </SettingsSectionCard>
  )
}
