import { Check, SlidersHorizontal } from 'lucide-react'
import { CHANNELS, normalizeTones, TONES } from '../../data/briefOptions'
import { LANGUAGE_OPTIONS } from '../../services/settingsStore'
import { SettingsSectionCard } from './SettingsSectionCard'

const INPUT_CLASS =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400'

/**
 * Content Defaults section for prefilling new campaign briefs.
 */
export function ContentDefaultsSection({
  defaults,
  onChange,
  onToggleTone,
  onToggleChannel,
}) {
  const selectedTones = normalizeTones(defaults.tone)

  return (
    <SettingsSectionCard
      id="settings-content-defaults"
      icon={SlidersHorizontal}
      title="Content Defaults"
      description="Defaults automatically prefill newly created campaign briefs without changing existing ones."
    >
      <div className="space-y-5">
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Default Tones
          </span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Default tones">
            {TONES.map((tone) => {
              const checked = selectedTones.includes(tone)
              return (
                <button
                  key={tone}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => onToggleTone(tone)}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-all',
                    checked
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/30 dark:border-indigo-400 dark:bg-indigo-500/20 dark:text-indigo-200'
                      : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-800',
                  ].join(' ')}
                >
                  {checked && <Check className="h-3 w-3 shrink-0" strokeWidth={2.5} />}
                  <span>{tone}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <label
            htmlFor="settings-default-language"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Default Language
          </label>
          <select
            id="settings-default-language"
            value={defaults.language}
            onChange={(e) => onChange('language', e.target.value)}
            className={INPUT_CLASS}
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
        </div>

        {/* Default Channels */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Default Channels
          </span>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Default channels">
            {CHANNELS.map((channel) => {
              const checked = defaults.channels.includes(channel)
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
        </div>

        {/* Hashtags */}
        <div>
          <label
            htmlFor="settings-default-hashtags"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Default Hashtags
          </label>
          <input
            id="settings-default-hashtags"
            type="text"
            value={defaults.hashtags}
            onChange={(e) => onChange('hashtags', e.target.value)}
            placeholder="e.g., #MarketFlow #MarketingOps"
            className={INPUT_CLASS}
          />
        </div>

        {/* Call to Action */}
        <div>
          <label
            htmlFor="settings-default-cta"
            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Default Call-to-Action
          </label>
          <textarea
            id="settings-default-cta"
            rows={2}
            value={defaults.callToAction}
            onChange={(e) => onChange('callToAction', e.target.value)}
            placeholder="e.g., Book a demo or explore our latest guide..."
            className={INPUT_CLASS}
          />
        </div>
      </div>
    </SettingsSectionCard>
  )
}
