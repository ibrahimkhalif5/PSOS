// Summary preferences
import { useEffect, useMemo, useState } from 'react'
import { Bell, CalendarDays, Check, Clock3, Mail, ShieldCheck } from 'lucide-react'
import {
  getSummaryPreferences,
  saveSummaryPreferences,
} from '../services/summaryPreferencesService'
import { getDashboardData } from '../services/dashboardService'
import {
  showError,
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'

const weekdays = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]
const fallbackTimeZones = [
  'UTC',
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Edmonton',
  'America/Vancouver',
  'Europe/London',
]

// Time zones
function getTimeZones() {
  const supported =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : fallbackTimeZones
  return [...new Set(['UTC', ...supported])].sort()
}

function formatApiError(error) {
  const details = error.details ? Object.values(error.details).join(' ') : ''
  if (error.status === 401)
    return 'Your session has expired. Sign in again to save preferences.'
  if (error.status === 403)
    return 'You do not have permission to update these preferences.'
  if (error.status === 400)
    return details || 'Review your summary preferences and try again.'
  return 'Summary preferences could not load. Check your connection and try again.'
}

function formatPreview(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: 'full',
        timeStyle: 'short',
      }).format(date)
}

export default function PreferencesPage() {
  const [preferences, setPreferences] = useState(null)
  const [nextSummaryAt, setNextSummaryAt] = useState(null)
  const [deliverySchedulingActive, setDeliverySchedulingActive] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)
  const timeZones = useMemo(() => getTimeZones(), [])

  useEffect(() => {
    let active = true
    Promise.allSettled([getSummaryPreferences(), getDashboardData()])
      .then(([preferencesResult, dashboardResult]) => {
        if (!active) return
        if (preferencesResult.status === 'rejected') throw preferencesResult.reason
        const result = preferencesResult.value
        setPreferences(result.preferences)
        setNextSummaryAt(result.nextSummaryAt)
        setDeliverySchedulingActive(result.deliverySchedulingActive)
        setConfigured(
          dashboardResult.status === 'fulfilled'
            ? dashboardResult.value.summaryPreferences.configured
            : null,
        )
      })
      .catch((requestError) => {
        if (!active) return
        const message = formatApiError(requestError)
        setError(message)
        showError('Preferences Could Not Be Loaded', message, {
          id: 'summary-preferences-load-error',
        })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [attempt])

  // Update a field
  function updateField(event) {
    const { name, value, checked, type } = event.target
    setPreferences((current) => ({
      ...current,
      [name]: type === 'checkbox' ? checked : value,
    }))
    setNotice('')
  }

  // Daily or weekly
  function changeFrequency(frequency) {
    setPreferences((current) => ({
      ...current,
      frequency,
      weeklyDay: frequency === 'weekly' ? current.weeklyDay || 'monday' : null,
    }))
    setNotice('')
  }

  // Save preferences
  async function save(event) {
    event.preventDefault()
    if (!preferences || saving) return
    setError('')
    setNotice('')
    setSaving(true)
    const toastId = showLoading(
      'Saving preferences…',
      'Updating your saved summary preferences.',
    )
    const body = {
      ...preferences,
      weeklyDay: preferences.frequency === 'weekly' ? preferences.weeklyDay : null,
    }
    try {
      const result = await saveSummaryPreferences(body)
      setPreferences(result.preferences)
      setNextSummaryAt(result.nextSummaryAt)
      setDeliverySchedulingActive(result.deliverySchedulingActive)
      setConfigured(true)
      setNotice(
        'Your summary preferences were saved. Summary delivery is not active yet.',
      )
      updateToast(
        toastId,
        'success',
        'Preferences Saved',
        'These choices are saved, but summaries are not currently delivered.',
      )
    } catch (requestError) {
      const message = formatApiError(requestError)
      setError(message)
      updateToast(toastId, 'error', 'Preferences Could Not Be Saved', message)
    } finally {
      setSaving(false)
    }
  }

  if (loading && !preferences) {
    return (
      <div className="parent-subpage">
        <div className="parent-page-heading">
          <div>
            <h1>Summary preferences</h1>
          </div>
        </div>
        <p className="parent-inline-notice" role="status">
          Loading your saved preferences…
        </p>
      </div>
    )
  }

  if (!preferences) {
    return (
      <div className="parent-subpage">
        <div className="parent-page-heading">
          <div>
            <h1>Summary preferences</h1>
          </div>
        </div>
        <p className="parent-form-message is-error" role="alert">
          {error || 'Preferences are unavailable.'}
        </p>
        <button
          type="button"
          className="button small-parent-button"
          onClick={() => {
            setLoading(true)
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }

  const preview = formatPreview(nextSummaryAt)

  return (
    <div className="parent-subpage">
      <div className="parent-page-heading">
        <div>
          <h1>Summary preferences</h1>
          <p>When would you like your family summary?</p>
        </div>
        <span className="sample-pill">
          {configured === true
            ? 'SAVED PREFERENCES'
            : configured === false
              ? 'DEFAULT PREFERENCES'
              : 'CURRENT VALUES'}
        </span>
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="parent-inline-notice" role="status">
          {notice}
        </p>
      )}
      <form className="parent-preferences-form" onSubmit={save}>
        <section className="parent-panel preference-panel">
          <div className="preference-section-heading">
            <span className="preference-icon is-yellow">
              <Bell size={21} />
            </span>
            <div>
              <h2>Summary rhythm</h2>
              <p>Choose how often you would prefer to receive a summary.</p>
            </div>
          </div>
          <div className="frequency-options">
            {['daily', 'weekly'].map((frequency) => (
              <label
                className={preferences.frequency === frequency ? 'selected' : ''}
                key={frequency}
              >
                <input
                  type="radio"
                  name="frequency-choice"
                  value={frequency}
                  checked={preferences.frequency === frequency}
                  onChange={() => changeFrequency(frequency)}
                  disabled={saving}
                />
                <span>
                  <b>{frequency === 'daily' ? 'Daily' : 'Weekly'}</b>
                  <small>
                    {frequency === 'daily'
                      ? 'A quick look each morning'
                      : 'Plan the week ahead'}
                  </small>
                </span>
              </label>
            ))}
          </div>
          <label className="preference-field">
            <span>
              <Clock3 size={16} /> What time works best?
            </span>
            <input
              type="time"
              name="deliveryTime"
              value={preferences.deliveryTime}
              onChange={updateField}
              required
              disabled={saving}
            />
          </label>
          <label className="preference-field">
            <span>Time zone</span>
            <select
              name="timeZone"
              value={preferences.timeZone}
              onChange={updateField}
              required
              disabled={saving}
            >
              {!timeZones.includes(preferences.timeZone) && (
                <option value={preferences.timeZone}>{preferences.timeZone}</option>
              )}
              {timeZones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="parent-panel preference-panel">
          <div className="preference-section-heading">
            <span className="preference-icon is-olive">
              <CalendarDays size={21} />
            </span>
            <div>
              <h2>Which day?</h2>
              <p>For weekly summaries.</p>
            </div>
          </div>
          <label className="preference-field">
            <span>Weekday</span>
            <select
              name="weeklyDay"
              value={preferences.weeklyDay || ''}
              onChange={updateField}
              required={preferences.frequency === 'weekly'}
              disabled={preferences.frequency !== 'weekly' || saving}
            >
              {preferences.frequency !== 'weekly' && (
                <option value="">Not used for daily summaries</option>
              )}
              {weekdays.map((day) => (
                <option key={day} value={day}>
                  {day[0].toUpperCase() + day.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </section>

        <section className="parent-panel preference-panel">
          <div className="preference-section-heading">
            <span className="preference-icon is-terracotta">
              <Mail size={21} />
            </span>
            <div>
              <h2>Summary preference</h2>
              <p>Enable or disable your saved summary preference.</p>
            </div>
          </div>
          <div className="preference-toggle-row">
            <span>
              <b>Summary preference enabled</b>
              <small>This saves your preference only; it does not start delivery.</small>
            </span>
            <label className="toggle-control">
              <input
                type="checkbox"
                name="enabled"
                checked={preferences.enabled}
                onChange={updateField}
                disabled={saving}
              />
              <span />
            </label>
          </div>
          <div className="preference-privacy-note">
            <ShieldCheck size={16} />
            {deliverySchedulingActive
              ? preview
                ? ` Your next summary is scheduled for ${preview}.`
                : ' Summary delivery is active.'
              : preview
                ? ` Your next summary time (${preview}) is a preview only; delivery isn't scheduled yet.`
                : ' Summary delivery isn’t active yet.'}
          </div>
        </section>

        <div className="preferences-actions">
          <button className="button" type="submit" disabled={saving || loading}>
            <Check size={16} /> {saving ? 'Saving…' : 'Save preferences'}
          </button>
          {!deliverySchedulingActive && (
            <span className="demo-footnote">
              Saving preferences does not mean summaries are being sent.
            </span>
          )}
        </div>
      </form>
    </div>
  )
}
