import { useCallback, useEffect, useState } from 'react'
import { Loader2, ShieldCheck, UserCheck, UserPlus, Users } from 'lucide-react'
import { useToast } from '../../context/ToastContext'
import { createTeamUser, fetchTeamUsers, updateTeamUser } from '../../services/apiClient'
import { SettingsSectionCard } from './SettingsSectionCard'

/**
 * Approver-only Team & Roles management section in Settings.
 */
export function TeamSection({ currentUser }) {
  const { showToast } = useToast()
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [updatingId, setUpdatingId] = useState(null)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState('creator')
  const [jobTitle, setJobTitle] = useState('')
  const [defaultApproverId, setDefaultApproverId] = useState('')

  const activeApprovers = users.filter((u) => u.role === 'approver' && u.isActive)

  const loadUsers = useCallback(async () => {
    setLoading(true)
    try {
      const list = await fetchTeamUsers()
      setUsers(Array.isArray(list) ? list : [])
    } catch (error) {
      showToast({
        title: 'Unable to load team',
        description: error?.message || 'Could not fetch team members.',
        type: 'error',
      })
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  const handleAddMember = async () => {
    if (!name.trim() || !email.trim() || password.length < 6) {
      showToast({
        title: 'Missing details',
        description: 'Name, valid email, and a password of at least 6 characters are required.',
        type: 'error',
      })
      return
    }
    setSubmitting(true)
    try {
      const created = await createTeamUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
        jobTitle: jobTitle.trim(),
        defaultApproverId: role === 'creator' ? defaultApproverId || null : null,
      })
      setUsers((prev) => [...prev, created])
      setName('')
      setEmail('')
      setPassword('')
      setJobTitle('')
      setDefaultApproverId('')
      setRole('creator')
      showToast({
        title: 'Team member added',
        description: `${created.name} added as ${created.role === 'approver' ? 'Approver' : 'Creator'}.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Could not add user',
        description: error?.message || 'Failed to create team member.',
        type: 'error',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleUpdateUser = async (userId, patch, successMsg) => {
    setUpdatingId(userId)
    try {
      const updated = await updateTeamUser(userId, patch)
      await loadUsers()
      showToast({
        title: 'Member updated',
        description: successMsg || `${updated.name} updated.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Update failed',
        description: error?.message || 'Unable to update team member.',
        type: 'error',
      })
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <SettingsSectionCard
      id="settings-team"
      icon={Users}
      title="Team & Roles"
      description="Manage Creator and Approver accounts for your marketing team."
    >
      <div className="space-y-5">
        {/* Add Teammate Form */}
        <div className="rounded-xl border border-slate-200/85 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/50">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
            <UserPlus className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            Add Team Member
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              aria-label="New member full name"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              aria-label="New member email"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Temp password (6+ chars)"
              aria-label="New member password"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-label="New member role"
              className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="creator">Creator</option>
              <option value="approver">Approver</option>
            </select>
            <button
              type="button"
              disabled={submitting}
              onClick={handleAddMember}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-indigo-500 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              Add User
            </button>
          </div>
          <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="Optional job title (e.g. Copywriter, Social Media Manager)"
              aria-label="New member job title"
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            {role === 'creator' && (
              <select
                value={defaultApproverId}
                onChange={(e) => setDefaultApproverId(e.target.value)}
                aria-label="Default approver for new creator"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="">Default Approver: Any Approver</option>
                {activeApprovers.map((ap) => (
                  <option key={ap.user_id} value={ap.user_id}>
                    Default Approver: {ap.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Users List */}
        {loading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading team members...</div>
        ) : (
          <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 dark:divide-slate-800 dark:border-slate-800">
            {users.map((member) => {
              const isSelf = currentUser?.user_id === member.user_id
              const isBusy = updatingId === member.user_id

              return (
                <div
                  key={member.user_id}
                  className="flex flex-col gap-3 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between dark:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {member.name}
                      </span>
                      {isSelf && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          You
                        </span>
                      )}
                      <span
                        className={[
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                          member.role === 'approver'
                            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                            : 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
                        ].join(' ')}
                      >
                        {member.role === 'approver' ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                        {member.role === 'approver' ? 'Approver' : 'Creator'}
                      </span>
                      {!member.isActive && (
                        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                          Deactivated
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {member.email}
                      {member.jobTitle ? ` · ${member.jobTitle}` : ''}
                      {member.role === 'creator'
                        ? ` · Default approver: ${member.defaultApproverName || 'Any Approver'}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center gap-2">
                    {member.role === 'creator' && (
                      <select
                        aria-label={`Default approver for ${member.name}`}
                        value={member.defaultApproverId || ''}
                        disabled={isBusy}
                        onChange={(e) => {
                          const nextId = e.target.value
                          const chosen = activeApprovers.find((a) => a.user_id === nextId)
                          handleUpdateUser(
                            member.user_id,
                            { defaultApproverId: nextId },
                            chosen
                              ? `${member.name}'s default approver set to ${chosen.name}.`
                              : `${member.name}'s default approver set to Any Approver.`
                          )
                        }}
                        className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      >
                        <option value="">Default: Any Approver</option>
                        {activeApprovers.map((ap) => (
                          <option key={ap.user_id} value={ap.user_id}>
                            Default: {ap.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      aria-label={`Role for ${member.name}`}
                      value={member.role}
                      disabled={isBusy}
                      onChange={(e) =>
                        handleUpdateUser(
                          member.user_id,
                          { role: e.target.value },
                          `${member.name} is now ${e.target.value === 'approver' ? 'an Approver' : 'a Creator'}.`
                        )
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <option value="creator">Creator</option>
                      <option value="approver">Approver</option>
                    </select>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleUpdateUser(
                          member.user_id,
                          { isActive: !member.isActive },
                          `${member.name} ${member.isActive ? 'deactivated' : 'reactivated'}.`
                        )
                      }
                      className={[
                        'h-8 rounded-lg border px-2.5 text-xs font-semibold transition-colors disabled:opacity-50',
                        member.isActive
                          ? 'border-slate-200 bg-white text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300',
                      ].join(' ')}
                    >
                      {member.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </SettingsSectionCard>
  )
}
