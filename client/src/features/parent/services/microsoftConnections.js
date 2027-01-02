import { showInfo } from '../../../components/ui/notifications/toastService'

// Outlook buttons are shown for design review. The connection itself still needs its server part.
export function showMicrosoftComingSoon(name) {
  showInfo(`${name} is coming soon`, 'For now, you can connect your Google account.', {
    id: 'microsoft-connection',
  })
}
