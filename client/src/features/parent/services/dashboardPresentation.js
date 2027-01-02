function humanize(value) {
  if (!value) return 'Unknown'
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date)
}

export function getDashboardPresentation(dashboard, account, now = new Date()) {
  const household = dashboard.household
  const gmail = dashboard.gmail
  const calendar = dashboard.calendar
  const summary = dashboard.summaryPreferences
  const steps = dashboard.setup?.steps ?? []
  const completeSteps = steps.filter((step) => step.status === 'complete').length
  const requiredSteps = steps.filter((step) => step.required)
  const requiredCompleteSteps = requiredSteps.filter(
    (step) => step.status === 'complete',
  ).length
  const requiredTotalSteps = requiredSteps.length
  const requiredSetupComplete =
    requiredTotalSteps > 0 && requiredCompleteSteps === requiredTotalSteps
  const latestInvitation = household?.coParent?.latestInvitation
  const displayName =
    account?.firstName?.trim() || dashboard.account?.displayName?.split(' ')[0]
  const hour = now.getHours()
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const householdMembers = household?.id
    ? [
        {
          name: dashboard.account?.displayName || displayName || 'Your account',
          role: household.role ? humanize(household.role) : 'Member',
          status: 'Active',
          currentAccount: true,
        },
        {
          name: household.role === 'coparent' ? 'Household owner' : 'Co-parent',
          role: household.role === 'coparent' ? 'Owner' : 'Co-parent',
          status:
            household.role === 'coparent'
              ? 'Active'
              : household.coParent?.membershipStatus === 'accepted'
                ? 'Active'
                : humanize(
                    latestInvitation?.status ||
                      household.coParent?.membershipStatus ||
                      'not_joined',
                  ),
          currentAccount: false,
        },
      ]
    : []

  const activityItems = [
    ...(latestInvitation
      ? [
          {
            id: 'invitation',
            icon: 'mail',
            title: 'Co-parent invitation',
            detail: `Expires ${formatDate(latestInvitation.expiresAt) || 'date unavailable'}`,
            status: humanize(latestInvitation.status),
            tone:
              latestInvitation.status === 'pending'
                ? 'pending'
                : latestInvitation.status === 'accepted'
                  ? 'connected'
                  : 'neutral',
          },
        ]
      : []),
    {
      id: 'calendar',
      icon: 'calendar',
      title: 'Google Calendar',
      detail: `${calendar.connectedAccountCount} connected${calendar.reconnectRequiredCount ? ` · ${calendar.reconnectRequiredCount} need reconnecting` : ''} · ${calendar.selectedCalendarCount} calendars selected · setup ${humanize(calendar.setupStatus)}`,
      status: calendar.reconnectRequiredCount
        ? 'Reconnect'
        : calendar.connectedAccountCount
          ? 'Connected'
          : 'Not connected',
      tone: calendar.reconnectRequiredCount
        ? 'pending'
        : calendar.connectedAccountCount
          ? 'connected'
          : 'neutral',
    },
    {
      id: 'gmail',
      icon: 'mail',
      title: 'Gmail',
      detail: `${gmail.connectedAccountCount} connected${gmail.reconnectRequiredCount ? ` · ${gmail.reconnectRequiredCount} need reconnecting` : ''} · ${gmail.selectedSenderCount} senders · ${gmail.selectedLabelCount} labels · sources ${humanize(gmail.sourceSelectionStatus)}`,
      status: gmail.reconnectRequiredCount
        ? 'Reconnect'
        : gmail.connectedAccountCount
          ? 'Connected'
          : 'Not connected',
      tone: gmail.reconnectRequiredCount
        ? 'pending'
        : gmail.connectedAccountCount
          ? 'connected'
          : 'neutral',
    },
    {
      id: 'preferences',
      icon: 'preferences',
      title: 'Summary preferences',
      detail: `${summary.configured ? 'Saved' : 'Default'} · ${humanize(summary.frequency)} · ${summary.enabled ? `${summary.deliveryTime} ${summary.timeZone}` : 'delivery disabled'}${summary.frequency === 'weekly' && summary.weeklyDay ? ` · ${humanize(summary.weeklyDay)}` : ''} · ${summary.deliverySchedulingActive ? `next ${formatDate(summary.nextSummaryAt) || 'not available'}` : 'summaries not being sent yet'}`,
      status: summary.configured ? 'Saved' : 'Default',
      tone: summary.configured ? 'connected' : 'neutral',
    },
  ]

  return {
    greeting,
    displayName,
    householdMembers,
    householdName: household?.name || 'Your family space',
    familyMemberCount: household?.familyMemberCount ?? 0,
    connectedAccountCount: gmail.connectedAccountCount + calendar.connectedAccountCount,
    completeSteps,
    totalSteps: steps.length,
    setupPercent: steps.length ? Math.round((completeSteps / steps.length) * 100) : 0,
    requiredCompleteSteps,
    requiredTotalSteps,
    requiredSetupComplete,
    requiredSetupPercent: requiredTotalSteps
      ? Math.round((requiredCompleteSteps / requiredTotalSteps) * 100)
      : 0,
    activityItems,
    latestInvitation: latestInvitation
      ? { ...latestInvitation, statusLabel: humanize(latestInvitation.status) }
      : null,
    householdRole: household?.role || null,
  }
}

export function getMemberInitials(value = '') {
  return (
    value
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('') || '—'
  )
}
