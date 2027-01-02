const providers = [
  ['gmail', 'Gmail', 'We can’t check for new emails until you reconnect.'],
  ['calendar', 'Google Calendar', 'We can’t show its events until you reconnect.'],
]

// The Google connections that ParentsOS can no longer use, in words for the dashboard.
export function getAccessLostNotices(dashboard) {
  return providers.flatMap(([id, name, effect]) => {
    const lost = dashboard?.[id]?.reconnectRequiredCount ?? 0
    if (!lost) return []
    const total = lost + (dashboard[id].connectedAccountCount ?? 0)
    const account =
      total === 1
        ? `your ${name}`
        : lost === total
          ? `your ${name} accounts`
          : `${lost} of your ${total} ${name} accounts`
    return [
      {
        id,
        name,
        title: `We’ve lost access to ${account}`,
        effect: total === 1 ? effect : effect.replace('its events', 'their events'),
      },
    ]
  })
}

export function getRequestedConnection(state) {
  return providers.some(([id]) => id === state?.connect) ? state.connect : ''
}
