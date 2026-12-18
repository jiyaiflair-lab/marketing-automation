import { useRef, useState } from 'react'
import { Trash2, Upload, User } from 'lucide-react'
import { getInitials, MAX_AVATAR_BYTES } from '../../services/settingsStore'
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
 * Profile settings section with size-limited avatar upload and user metadata fields.
 */
export function ProfileSection({ profile, role, emailLocked = false, errors, onChange }) {
  const fileInputRef = useRef(null)
  const [avatarError, setAvatarError] = useState('')

  const handleFileChange = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setAvatarError('Please select a valid image file (PNG, JPG, WebP, or GIF).')
      return
    }

    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Avatar image must be 512 KB or smaller.')
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatarError('')
        onChange('avatar', reader.result)
      }
    }
    reader.onerror = () => {
      setAvatarError('Unable to read the selected image file.')
    }
    reader.readAsDataURL(file)
  }

  return (
    <SettingsSectionCard
      id="settings-profile"
      icon={User}
      title="Profile"
      description="Manage your personal details and top bar avatar."
    >
      <div className="space-y-5">
        {/* Avatar Row */}
        <div className="flex flex-wrap items-center gap-4">
          {profile.avatar ? (
            <img
              src={profile.avatar}
              alt={`${profile.name || 'User'} avatar`}
              className="h-16 w-16 rounded-2xl border border-slate-200 object-cover shadow-xs dark:border-slate-700"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-lg font-semibold text-white shadow-sm shadow-indigo-500/20">
              {getInitials(profile.name)}
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
                aria-label="Upload avatar image"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Avatar
              </button>
              {profile.avatar && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarError('')
                    onChange('avatar', '')
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              PNG, JPG, or WebP up to 512 KB.
            </p>
            {avatarError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {avatarError}
              </p>
            )}
          </div>
        </div>

        {/* Fields */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-profile-name"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Name <span className="text-rose-500">*</span>
            </label>
            <input
              id="settings-profile-name"
              type="text"
              value={profile.name}
              onChange={(e) => onChange('name', e.target.value)}
              placeholder="Your full name"
              className={getInputClass(Boolean(errors.profileName))}
            />
            {errors.profileName && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {errors.profileName}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-profile-email"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Email <span className="text-rose-500">*</span>
              {role && (
                <span className="ml-2 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 uppercase dark:bg-indigo-500/15 dark:text-indigo-300">
                  {role}
                </span>
              )}
            </label>
            <input
              id="settings-profile-email"
              type="email"
              value={profile.email}
              readOnly={emailLocked}
              onChange={(e) => onChange('email', e.target.value)}
              placeholder="name@company.com"
              className={[
                getInputClass(Boolean(errors.profileEmail)),
                emailLocked ? 'cursor-not-allowed bg-slate-50 opacity-80 dark:bg-slate-900' : '',
              ].join(' ')}
            />
            {errors.profileEmail && (
              <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                {errors.profileEmail}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="settings-profile-job-title"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Job Title
            </label>
            <input
              id="settings-profile-job-title"
              type="text"
              value={profile.jobTitle}
              onChange={(e) => onChange('jobTitle', e.target.value)}
              placeholder="e.g., Content Lead"
              className={getInputClass(false)}
            />
          </div>

          <div>
            <label
              htmlFor="settings-profile-department"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Department
            </label>
            <input
              id="settings-profile-department"
              type="text"
              value={profile.department}
              onChange={(e) => onChange('department', e.target.value)}
              placeholder="e.g., Marketing"
              className={getInputClass(false)}
            />
          </div>
        </div>
      </div>
    </SettingsSectionCard>
  )
}
