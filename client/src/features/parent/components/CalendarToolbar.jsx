// Calendar top bar
import { AlertCircle, ChevronLeft, ChevronRight, Plus, RefreshCw } from 'lucide-react'
import { CALENDAR_VIEWS } from '../services/calendarView'

// Dates, views and add button
export function CalendarToolbar({
  heading,
  view,
  loading,
  onToday,
  onMove,
  onChangeView,
  onAddEvent,
  onRefresh,
}) {
  return (
    <div className="family-calendar-toolbar">
      <div className="family-calendar-toolbar-date">
        <button type="button" className="family-calendar-today" onClick={onToday}>
          Today
        </button>
        <div className="family-calendar-step-controls">
          <button
            type="button"
            className="family-calendar-icon-button"
            aria-label="Previous date range"
            onClick={() => onMove(-1)}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className="family-calendar-icon-button"
            aria-label="Next date range"
            onClick={() => onMove(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <h2>{heading}</h2>
      </div>
      <div className="family-calendar-toolbar-actions">
        {/* Day, week, month, year */}
        <div className="calendar-views" role="group" aria-label="Calendar view">
          {CALENDAR_VIEWS.map((option) => (
            <button
              type="button"
              key={option}
              aria-pressed={view === option}
              onClick={() => onChangeView(option)}
            >
              {option[0].toUpperCase() + option.slice(1)}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="family-calendar-icon-button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh calendar events"
          title="Refresh"
        >
          <RefreshCw size={17} className={loading ? 'is-spinning' : ''} />
        </button>
        <button type="button" className="small-parent-button" onClick={onAddEvent}>
          <Plus size={17} aria-hidden="true" /> Add event
        </button>
      </div>
    </div>
  )
}

// Show or hide calendars
export function CalendarFilters({ calendars, hiddenKeys, onToggle }) {
  if (calendars.length < 2) return null
  return (
    <div className="calendar-filters" role="group" aria-label="Calendars to show">
      {calendars.map((calendar) => (
        <button
          type="button"
          key={calendar.key}
          className={`calendar-filter color-${calendar.colorIndex}`}
          aria-pressed={!hiddenKeys.includes(calendar.key)}
          onClick={() => onToggle(calendar.key)}
        >
          <span className="calendar-filter-dot" aria-hidden="true" />
          {calendar.label}
        </button>
      ))}
    </div>
  )
}

// Same time message
export function CalendarOverlapNotice({ days }) {
  if (!days.length) return null
  const names = days.map((day) =>
    new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(day),
  )
  return (
    <p className="calendar-overlap" role="status">
      <AlertCircle size={17} aria-hidden="true" />
      Events at the same time on {new Intl.ListFormat().format(names)}
    </p>
  )
}
