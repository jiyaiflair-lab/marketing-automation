import { useState } from 'react'
import { CheckCircle2, Loader2, ShieldCheck, Sparkles, UserCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

/**
 * Sign-in and first-time Approver setup screen shown before accessing the workspace.
 */
export function LoginPage() {
  const { needsSetup, login, bootstrapAdmin } = useAuth()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [jobTitle, setJobTitle] = useState('Marketing Lead')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (needsSetup && !name.trim()) {
      setError('Please enter your full name.')
      return
    }
    if (!email.trim() || !password) {
      setError('Please enter both email and password.')
      return
    }
    if (needsSetup && password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }

    setSubmitting(true)
    try {
      if (needsSetup) {
        await bootstrapAdmin({
          name: name.trim(),
          email: email.trim(),
          password,
          jobTitle: jobTitle.trim(),
        })
      } else {
        await login({ email: email.trim(), password })
      }
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please check your credentials.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 dark:bg-[#080C16]">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/25">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            MarketFlow AI
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {needsSetup
              ? 'Create your first workspace Approver account to get started.'
              : 'Sign in with your Creator or Approver account.'}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/85 bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-[#0F1625]">
          {needsSetup && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-indigo-50/80 p-3 text-xs text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <p className="font-semibold">First-time Workspace Setup</p>
                <p className="mt-0.5 opacity-90">
                  This account will have full <strong>Approver</strong> permissions and can add
                  Creators and other Approvers in Settings.
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsSetup && (
              <>
                <div>
                  <label
                    htmlFor="auth-name"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Maya Lin"
                    required
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label
                    htmlFor="auth-title"
                    className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
                  >
                    Job Title
                  </label>
                  <input
                    id="auth-title"
                    type="text"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="Marketing Lead"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                required
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'At least 6 characters' : 'Enter your password'}
                required
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {needsSetup ? 'Create Approver Account & Enter' : 'Sign In'}
            </button>
          </form>

          {!needsSetup && (
            <div className="mt-5 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 text-[11px] text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-white/[0.03]">
                <p className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                  <UserCheck className="h-3.5 w-3.5 text-sky-500" />
                  Creator
                </p>
                <p className="mt-0.5">Briefs, draft generation, edits & approval submission.</p>
              </div>
              <div className="rounded-xl bg-slate-50 p-2.5 dark:bg-white/[0.03]">
                <p className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200">
                  <CheckCircle2 className="h-3.5 w-3.5 text-indigo-500" />
                  Approver
                </p>
                <p className="mt-0.5">Reviews, approvals, social connections & scheduling.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
