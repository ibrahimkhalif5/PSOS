// Parents agree once, so adding an email keeps checking on
import { haveSameChoices } from './connectionSetup'
import { hasAllowedSelection } from './gmailMonitoringPresentation'
import { enableGmailMonitoring, getGmailMonitoring } from './gmailService'

// The server turns checking off when someone new is added
export async function keepCheckingOn(connectionId, saved, wasOn, onFailed) {
  const monitoring = await getGmailMonitoring(connectionId)
  if (!wasOn || monitoring.enabled || !hasAllowedSelection(saved)) return monitoring

  // Only for the exact choices the parent just saved
  if (!haveSameChoices(monitoring.scope, saved)) return monitoring
  return enableGmailMonitoring(connectionId, monitoring).catch((failure) => {
    onFailed?.(failure)
    return monitoring
  })
}
