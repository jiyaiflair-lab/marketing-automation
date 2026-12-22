import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Loader2,
  Mail,
  Plus,
  Search,
  Trash2,
  Upload,
  UserMinus,
  Users,
  X,
} from 'lucide-react'
import { useToast } from '../context/ToastContext'
import {
  createEmailContact,
  deleteEmailContact,
  fetchEmailContacts,
  importEmailContactsCsv,
  updateEmailContact,
} from '../services/apiClient'

function parseTagsInput(raw) {
  return raw
    .split(/[,;]+/)
    .map((t) => t.trim())
    .filter(Boolean)
}

/**
 * Contacts directory for managing Gmail marketing/sales email recipients, tags, and CSV imports.
 */
export function ContactsPage() {
  const { showToast } = useToast()

  const [contacts, setContacts] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [tagFilter, setTagFilter] = useState('')

  const [addOpen, setAddOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  const [form, setForm] = useState({ email: '', name: '', company: '', tags: '' })
  const [csvText, setCsvText] = useState('')
  const [importTags, setImportTags] = useState('')

  const loadContacts = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchEmailContacts()
      setContacts(Array.isArray(data) ? data : [])
    } catch (error) {
      showToast({
        title: 'Could not load contacts',
        description: error?.message || 'Unable to fetch contacts from backend.',
        type: 'error',
      })
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    loadContacts()
  }, [loadContacts])

  const allTags = useMemo(() => {
    const set = new Set()
    contacts.forEach((c) => (c.tags || []).forEach((t) => set.add(t)))
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  }, [contacts])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    const tag = tagFilter.trim().toLowerCase()
    return contacts.filter((c) => {
      if (tag && !(c.tags || []).some((t) => t.toLowerCase() === tag)) return false
      if (!q) return true
      const hay = `${c.email} ${c.name} ${c.company} ${(c.tags || []).join(' ')}`.toLowerCase()
      return hay.includes(q)
    })
  }, [contacts, search, tagFilter])

  const subscribedCount = useMemo(
    () => contacts.filter((c) => c.subscribed).length,
    [contacts]
  )

  const handleAddContact = async (e) => {
    e.preventDefault()
    if (!form.email.trim()) return
    setSaving(true)
    try {
      await createEmailContact({
        email: form.email.trim(),
        name: form.name.trim(),
        company: form.company.trim(),
        tags: parseTagsInput(form.tags),
        subscribed: true,
      })
      showToast({
        title: 'Contact added',
        description: `${form.email.trim()} added to your email list.`,
        type: 'success',
      })
      setForm({ email: '', name: '', company: '', tags: '' })
      setAddOpen(false)
      await loadContacts()
    } catch (error) {
      showToast({
        title: 'Could not add contact',
        description: error?.message || 'Check the email address and try again.',
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleCsvFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setCsvText(String(reader.result || ''))
    reader.readAsText(file)
  }

  const handleImportCsv = async (e) => {
    e.preventDefault()
    if (!csvText.trim()) return
    setSaving(true)
    try {
      const result = await importEmailContactsCsv({
        csvText,
        defaultTags: parseTagsInput(importTags),
      })
      showToast({
        title: 'CSV import complete',
        description: `Added ${result.added}, updated ${result.updated}, skipped ${result.skipped}.`,
        type: result.errors?.length ? 'info' : 'success',
      })
      setCsvText('')
      setImportTags('')
      setImportOpen(false)
      await loadContacts()
    } catch (error) {
      showToast({
        title: 'Import failed',
        description: error?.message || 'Unable to import contacts CSV.',
        type: 'error',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleToggleSubscribed = async (contact) => {
    try {
      const updated = await updateEmailContact(contact.contact_id, {
        subscribed: !contact.subscribed,
      })
      setContacts((prev) =>
        prev.map((c) => (c.contact_id === updated.contact_id ? updated : c))
      )
      showToast({
        title: updated.subscribed ? 'Resubscribed' : 'Unsubscribed',
        description: `${updated.email} updated.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Update failed',
        description: error?.message || 'Unable to update subscription status.',
        type: 'error',
      })
    }
  }

  const handleDelete = async (contact) => {
    try {
      await deleteEmailContact(contact.contact_id)
      setContacts((prev) => prev.filter((c) => c.contact_id !== contact.contact_id))
      showToast({
        title: 'Contact removed',
        description: `${contact.email} deleted.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Delete failed',
        description: error?.message || 'Unable to delete contact.',
        type: 'error',
      })
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage marketing &amp; sales email recipients. Filter campaigns by tags like{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs dark:bg-slate-800">
              leads
            </code>{' '}
            or{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs dark:bg-slate-800">
              customers
            </code>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-all hover:from-indigo-500 hover:to-violet-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Contact
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Total Contacts
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {contacts.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Subscribed
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {subscribedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <UserMinus className="h-4 w-4 text-slate-400" />
            Unsubscribed
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
            {contacts.length - subscribedCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, name, company, or tag..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={tagFilter}
          onChange={(e) => setTagFilter(e.target.value)}
          className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <option value="">All tags</option>
          {allTags.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            Loading contacts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <Mail className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
            <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
              No contacts found
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a contact manually or import a CSV with an <code className="font-mono">email</code>{' '}
              column.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Tags</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((c) => (
                  <tr key={c.contact_id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {c.name || '—'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{c.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      {c.company || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {(c.tags || []).length > 0 ? (
                          c.tags.map((t) => (
                            <span
                              key={t}
                              className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                            >
                              {t}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleToggleSubscribed(c)}
                        className={[
                          'rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
                          c.subscribed
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30'
                            : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700',
                        ].join(' ')}
                      >
                        {c.subscribed ? 'Subscribed' : 'Unsubscribed'}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(c)}
                        aria-label={`Delete ${c.email}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Contact Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleAddContact}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Add Contact
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="alex@company.com"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Name
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Alex Rivera"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Company
                </label>
                <input
                  type="text"
                  value={form.company}
                  onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                  placeholder="Acme Inc."
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Tags (comma-separated)
                </label>
                <input
                  type="text"
                  value={form.tags}
                  onChange={(e) => setForm((p) => ({ ...p, tags: e.target.value }))}
                  placeholder="leads, q4-launch"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Contact
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Import CSV Modal */}
      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleImportCsv}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Import Contacts from CSV
              </h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Required header: <code className="font-mono">email</code>. Optional:{' '}
              <code className="font-mono">name</code>, <code className="font-mono">company</code>,{' '}
              <code className="font-mono">tags</code>.
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvFile}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100 dark:text-slate-300"
            />
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={'email,name,company,tags\nalex@acme.com,Alex,Acme,"leads, vip"'}
              className="w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
            />
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Default tags for all imported rows (optional)
              </label>
              <input
                type="text"
                value={importTags}
                onChange={(e) => setImportTags(e.target.value)}
                placeholder="newsletter, december-2026"
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !csvText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Import Contacts
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
