// Layout for password reset pages
import { Check } from 'lucide-react'
import { AuthPhotoPage } from './AuthPhotoPage'

const steps = ['We email you a link', 'Choose a new password', 'Sign in again']

export function PasswordResetPage({ step, ...page }) {
  return (
    <AuthPhotoPage
      {...page}
      photo="/assets/parentsos-family-3.png"
      asideLabel="How it works"
      aside={steps.map((label, index) => {
        const number = index + 1
        return (
          <li
            className={number < step ? 'is-done' : number === step ? 'is-current' : ''}
            aria-current={number === step ? 'step' : undefined}
            key={label}
          >
            <i aria-hidden="true">{number < step ? <Check size={20} /> : number}</i>
            {label}
          </li>
        )
      })}
    />
  )
}
