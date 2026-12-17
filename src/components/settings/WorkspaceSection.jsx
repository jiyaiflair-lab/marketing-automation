import { Building2 } from 'lucide-react'
import {
  DATE_FORMAT_OPTIONS,
  LANGUAGE_OPTIONS,
  TIMEZONE_OPTIONS,
} from '../../services/settingsStore'
import { SettingsSectionCard } from './SettingsSectionCard'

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

/**
 * Workspace settings section for team identity and regional preferences.
 */
export function WorkspaceSection({ workspace, errors, onChange }) {
  return (
    <SettingsSectionCard
      id="settings-workspace"
      icon={Building2}
      title="Workspace"
      description="Configure workspace identity, regional language, time zone, and date format."
    >
      <div className="space-y-4">
        <div>
          <label
            htmlFor="settings-workspace-name"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Workspace Name <span className="text-rose-500">*</span>
          </label>
          <input
            id="settings-workspace-name"
            type="text"
            value={workspace.name}
            onChange={(e) => onChange('name', e.target.value)}
            placeholder="e.g., MarketFlow Studio"
            className={getInputClass(Boolean(errors.workspaceName))}
          />
          {errors.workspaceName && (
            <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
              {errors.workspaceName}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="settings-workspace-description"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Description
          </label>
          <textarea
            id="settings-workspace-description"
            rows={2}
            value={workspace.description}
            onChange={(e) => onChange('description', e.target.value)}
            placeholder="Describe what this workspace manages..."
            className={getInputClass(false)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="settings-workspace-language"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Language
            </label>
            <select
              id="settings-workspace-language"
              value={workspace.language}
              onChange={(e) => onChange('language', e.target.value)}
              className={getInputClass(false)}
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-workspace-timezone"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Time Zone
            </label>
            <select
              id="settings-workspace-timezone"
              value={workspace.timeZone}
              onChange={(e) => onChange('timeZone', e.target.value)}
              className={getInputClass(false)}
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-workspace-date-format"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Date Format
            </label>
            <select
              id="settings-workspace-date-format"
              value={workspace.dateFormat}
              onChange={(e) => onChange('dateFormat', e.target.value)}
              className={getInputClass(false)}
            >
              {DATE_FORMAT_OPTIONS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </SettingsSectionCard>
  )
}
