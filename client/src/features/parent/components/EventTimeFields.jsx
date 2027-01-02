// Event date and time
import { useState } from 'react'
import {
  getEndOptions,
  getStartOptions,
  moveStart,
  needsEndDate,
} from '../services/eventTimes'

export function EventTimeFields({ values, errors, disabled, onChange }) {
  const { start, end } = values
  const [endDateOpen, setEndDateOpen] = useState(false)
  const hasEndDate = endDateOpen || needsEndDate(start, end)

  function toggleEndDate() {
    if (hasEndDate && needsEndDate(start, end))
      onChange(moveStart({ ...values, end: start }, start))
    setEndDateOpen(!hasEndDate)
  }

  return (
    <div className="event-times">
      <div className={`event-times-row ${hasEndDate ? 'has-end-date' : ''}`}>
        <label className="event-times-date">
          Date
          <input
            type="date"
            value={start.slice(0, 10)}
            onChange={(event) => {
              if (event.target.value)
                onChange(
                  moveStart(
                    values,
                    `${event.target.value}T${start.slice(11) || '09:00'}`,
                  ),
                )
            }}
            disabled={disabled}
            required
            aria-invalid={Boolean(errors.start)}
          />
        </label>
        <label>
          Starts
          <select
            value={start}
            onChange={(event) => onChange(moveStart(values, event.target.value))}
            disabled={disabled}
            aria-invalid={Boolean(errors.start)}
          >
            {getStartOptions(start).map(({ value, label }) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {hasEndDate && (
          <label className="event-times-date">
            End date
            <input
              type="date"
              value={end.slice(0, 10)}
              min={start.slice(0, 10)}
              onChange={(event) => {
                if (event.target.value)
                  onChange({
                    ...values,
                    end: `${event.target.value}T${end.slice(11) || '10:00'}`,
                  })
              }}
              disabled={disabled}
              required
              aria-invalid={Boolean(errors.end)}
            />
          </label>
        )}
        <label>
          Ends
          <select
            value={end}
            onChange={(event) => onChange({ ...values, end: event.target.value })}
            disabled={disabled}
            aria-invalid={Boolean(errors.end)}
          >
            {getEndOptions(start, end, hasEndDate).map(({ value, label }) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button
        className="event-times-toggle"
        type="button"
        onClick={toggleEndDate}
        disabled={disabled}
      >
        {hasEndDate ? 'Remove end date' : 'Ends on another day?'}
      </button>
      {errors.start && <small className="calendar-field-error">{errors.start}</small>}
      {errors.end && <small className="calendar-field-error">{errors.end}</small>}
    </div>
  )
}
