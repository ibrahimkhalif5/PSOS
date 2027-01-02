// Form times are plain wall-clock text such as 2026-12-31T18:00, so the sums here use UTC to stay clear of clock changes.
const STEP = 15
const DAY = 24 * 60

const toMinutes = (value) => Date.parse(`${value}:00Z`) / 60_000

export function addMinutes(value, minutes) {
  return new Date((toMinutes(value) + minutes) * 60_000).toISOString().slice(0, 16)
}

export function getDuration(start, end) {
  const minutes = toMinutes(end) - toMinutes(start)
  return Number.isFinite(minutes) ? minutes : 0
}

// Moving the start keeps the event the same length, so the end never falls before it.
export function moveStart(values, start) {
  if (!Number.isFinite(toMinutes(start))) return values
  const duration = getDuration(values.start, values.end)
  return { ...values, start, end: addMinutes(start, duration > 0 ? duration : 60) }
}

export function formatClock(value) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${value}:00Z`))
}

export function describeDuration(minutes) {
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return `${hours} hr${rest ? ` ${rest} min` : ''}`
}

function withCurrent(times, current) {
  if (!Number.isFinite(toMinutes(current)) || times.includes(current)) return times
  return [...times, current].sort()
}

export function getStartOptions(start) {
  const midnight = `${start.slice(0, 10)}T00:00`
  if (!Number.isFinite(toMinutes(midnight))) return []
  const times = Array.from({ length: DAY / STEP }, (_, index) =>
    addMinutes(midnight, index * STEP),
  )
  return withCurrent(times, start).map((value) => ({ value, label: formatClock(value) }))
}

// Without an end date, offer the next 24 hours after the start. With one, offer the times on that day.
export function getEndOptions(start, end, hasEndDate = false) {
  if (!Number.isFinite(toMinutes(start))) return []
  if (hasEndDate)
    return getStartOptions(end).filter(({ value }) => value > start || value === end)
  const times = Array.from({ length: DAY / STEP - 1 }, (_, index) =>
    addMinutes(start, (index + 1) * STEP),
  )
  return withCurrent(times, end).map((value) => {
    const nextDay = value.slice(0, 10) > start.slice(0, 10) ? ', next day' : ''
    return {
      value,
      label: `${formatClock(value)} (${describeDuration(getDuration(start, value))}${nextDay})`,
    }
  })
}

export function needsEndDate(start, end) {
  return getDuration(start, end) >= DAY
}
