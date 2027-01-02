export function getBrowserTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

function getZonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  return Object.fromEntries(
    parts
      .filter((part) => part.type !== 'literal')
      .map(({ type, value }) => [type, Number(value)]),
  )
}

export function isValidTimeZone(value) {
  if (typeof value !== 'string' || value.trim() !== value || !value || value.length > 100)
    return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
}

export function formatDateTimeLocal(value, timeZone = getBrowserTimeZone()) {
  if (!value || !Number.isFinite(Date.parse(value)) || !isValidTimeZone(timeZone))
    return ''
  const parts = getZonedParts(new Date(value), timeZone)
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}T${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
}

function sameWallTime(parts, expected) {
  return (
    parts.year === expected.year &&
    parts.month === expected.month &&
    parts.day === expected.day &&
    parts.hour === expected.hour &&
    parts.minute === expected.minute
  )
}

export function toRfc3339DateTime(value, timeZone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value || '')
  if (!match || !isValidTimeZone(timeZone)) return ''
  const [, yearText, monthText, dayText, hourText, minuteText] = match
  const expected = {
    year: Number(yearText),
    month: Number(monthText),
    day: Number(dayText),
    hour: Number(hourText),
    minute: Number(minuteText),
  }
  const wallTime = Date.UTC(
    expected.year,
    expected.month - 1,
    expected.day,
    expected.hour,
    expected.minute,
  )
  const normalized = new Date(wallTime)
  if (
    expected.year < 1 ||
    expected.month < 1 ||
    expected.month > 12 ||
    normalized.getUTCFullYear() !== expected.year ||
    normalized.getUTCMonth() + 1 !== expected.month ||
    normalized.getUTCDate() !== expected.day ||
    expected.hour > 23 ||
    expected.minute > 59
  )
    return ''

  let timestamp = wallTime
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const zoned = getZonedParts(new Date(timestamp), timeZone)
    const representedAsUtc = Date.UTC(
      zoned.year,
      zoned.month - 1,
      zoned.day,
      zoned.hour,
      zoned.minute,
      zoned.second,
    )
    const offsetMinutes = Math.round((representedAsUtc - timestamp) / 60_000)
    timestamp = wallTime - offsetMinutes * 60_000
  }

  const resolved = getZonedParts(new Date(timestamp), timeZone)
  if (!sameWallTime(resolved, expected)) return ''
  const offsetMinutes = Math.round(
    (Date.UTC(
      resolved.year,
      resolved.month - 1,
      resolved.day,
      resolved.hour,
      resolved.minute,
      resolved.second,
    ) -
      timestamp) /
      60_000,
  )
  const sign = offsetMinutes < 0 ? '-' : '+'
  const absoluteOffset = Math.abs(offsetMinutes)
  return `${yearText}-${monthText}-${dayText}T${hourText}:${minuteText}:00${sign}${String(Math.floor(absoluteOffset / 60)).padStart(2, '0')}:${String(absoluteOffset % 60).padStart(2, '0')}`
}

export function createCalendarEventFormValues({
  calendarId = '',
  timeZone = getBrowserTimeZone(),
  event,
  startAt,
} = {}) {
  if (event) {
    const eventTimeZone = event.start?.timeZone || event.end?.timeZone || timeZone
    return {
      calendarId: event.calendarId || calendarId,
      title: event.summary || '',
      start: formatDateTimeLocal(event.start?.dateTime, eventTimeZone),
      end: formatDateTimeLocal(event.end?.dateTime, eventTimeZone),
      timeZone: eventTimeZone,
      description: '',
      location: '',
      updateDescription: false,
      updateLocation: false,
    }
  }

  const roundedNow = startAt?.date ? new Date(startAt.date) : new Date()
  if (startAt?.date) {
    const minute = Math.max(
      0,
      Math.min(23 * 60 + 45, Math.round((startAt.minute ?? 9 * 60) / 15) * 15),
    )
    roundedNow.setHours(Math.floor(minute / 60), minute % 60, 0, 0)
  } else {
    roundedNow.setMinutes(roundedNow.getMinutes() - (roundedNow.getMinutes() % 15), 0, 0)
    roundedNow.setTime(roundedNow.getTime() + 60 * 60 * 1000)
  }
  const start = formatDateTimeLocal(roundedNow.toISOString(), timeZone)
  const end = formatDateTimeLocal(
    new Date(roundedNow.getTime() + 60 * 60 * 1000).toISOString(),
    timeZone,
  )
  return {
    calendarId,
    title: '',
    start,
    end,
    timeZone,
    description: '',
    location: '',
    updateDescription: false,
    updateLocation: false,
  }
}

function validateText(value, field, maxLength, errors) {
  const invalidControl =
    typeof value === 'string' &&
    Array.from(value).some((character) => {
      const code = character.charCodeAt(0)
      return (
        code <= 8 ||
        code === 11 ||
        code === 12 ||
        (code >= 14 && code <= 31) ||
        code === 127
      )
    })
  if (typeof value !== 'string' || value.length > maxLength || invalidControl) {
    errors[field] = `Must be no longer than ${maxLength} characters.`
    return false
  }
  return true
}

export function validateCalendarEventForm(
  values,
  { mode = 'create', initialValues = values } = {},
) {
  const errors = {}
  const isCreate = mode === 'create'
  const title = typeof values.title === 'string' ? values.title.trim() : ''
  if (isCreate || title !== (initialValues.title || '')) {
    if (!title || title.length > 200) errors.title = 'Enter a title of 1–200 characters.'
  }
  const invalidCalendarId =
    typeof values.calendarId === 'string' &&
    Array.from(values.calendarId).some((character) => {
      const code = character.charCodeAt(0)
      return code <= 31 || code === 127
    })
  if (!values.calendarId || values.calendarId.length > 255 || invalidCalendarId) {
    errors.calendarId = 'Choose a selected calendar.'
  }
  if (!isValidTimeZone(values.timeZone)) errors.timeZone = 'Enter a valid IANA time zone.'

  const timeChanged =
    isCreate ||
    values.start !== initialValues.start ||
    values.end !== initialValues.end ||
    values.timeZone !== initialValues.timeZone
  let start
  let end
  if (timeChanged) {
    start = toRfc3339DateTime(values.start, values.timeZone)
    end = toRfc3339DateTime(values.end, values.timeZone)
    if (!start) errors.start = 'Enter a valid start date and time.'
    if (!end) errors.end = 'Enter a valid end date and time.'
    if (start && end && Date.parse(start) >= Date.parse(end))
      errors.end = 'End must be later than start.'
  }

  const includeDescription = isCreate
    ? Boolean(values.description)
    : Boolean(values.updateDescription)
  const includeLocation = isCreate
    ? Boolean(values.location)
    : Boolean(values.updateLocation)
  if (includeDescription) validateText(values.description, 'description', 8192, errors)
  if (includeLocation) validateText(values.location, 'location', 500, errors)

  const payload = { calendarId: values.calendarId }
  if (isCreate) {
    if (title) payload.title = title
    if (start) payload.start = start
    if (end) payload.end = end
    payload.timeZone = values.timeZone
    if (includeDescription && !errors.description)
      payload.description = values.description
    if (includeLocation && !errors.location) payload.location = values.location
  } else {
    if (title && title !== (initialValues.title || '')) payload.title = title
    if (timeChanged && start && end) {
      payload.start = start
      payload.end = end
      payload.timeZone = values.timeZone
    }
    if (includeDescription && !errors.description)
      payload.description = values.description
    if (includeLocation && !errors.location) payload.location = values.location
    if (Object.keys(payload).length === 1)
      errors.form = 'Change at least one event field.'
  }

  return { errors, payload, valid: Object.keys(errors).length === 0 }
}

export function getCalendarPageState(connections = []) {
  if (connections.length === 0) return 'not-connected'
  const readyConnections = connections.filter(
    (connection) => connection.status === 'connected',
  )
  if (readyConnections.length === 0) return 'reconnect-required'
  if (!readyConnections.some((connection) => connection.selectedCalendarIds?.length > 0))
    return 'no-calendars'
  return 'events'
}

export function getCalendarWritePermissionState(connection) {
  if (!connection) return 'unavailable'
  if (connection.status === 'reconnect_required') return 'reconnect-required'
  if (connection.status !== 'connected') return 'unavailable'
  return connection.canWriteEvents === true ? 'authorized' : 'needs-authorization'
}

export function getCalendarApiErrorMessage(error) {
  const messages = {
    CALENDAR_WRITE_AUTHORIZATION_REQUIRED:
      'Allow ParentsOS to update your calendar first, then save again.',
    CALENDAR_NOT_SELECTED:
      'Select this calendar in Connected Accounts before changing events.',
    CALENDAR_NOT_AVAILABLE:
      'This calendar is no longer available. Refresh your calendar selection.',
    CALENDAR_NOT_EDITABLE:
      'This Google account does not have permission to change this calendar.',
    CALENDAR_EVENT_NOT_FOUND:
      'This event no longer exists. Refresh the calendar and try again.',
    CALENDAR_EVENT_TIME_INVALID: 'The new start and end times must form a valid range.',
    CALENDAR_EVENT_INVALID: 'Review the highlighted event details and try again.',
    CALENDAR_RECONNECT_REQUIRED: 'Reconnect this Google Calendar account to continue.',
    CALENDAR_INTEGRATION_NOT_CONFIGURED:
      'Google Calendar changes are temporarily unavailable.',
  }
  if (error?.status === 401)
    return 'Your ParentsOS session expired. Sign in again to continue.'
  return (
    messages[error?.code] ||
    error?.message ||
    'The calendar request could not be completed.'
  )
}
