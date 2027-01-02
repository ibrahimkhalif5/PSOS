// Small pop-up message
import { useCallback, useEffect, useRef, useState } from 'react'
import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert, X } from 'lucide-react'
import { toast } from 'sonner'

// Time for the fade out (same as toast.css)
const FADE_OUT_MS = 350

// Icon for each type
const statusIcons = {
  success: CircleCheck,
  error: CircleX,
  warning: TriangleAlert,
  info: Info,
  loading: LoaderCircle,
}

export function ParentSOSToast({ toastId, type, title, description, duration = 3500 }) {
  const [isExiting, setIsExiting] = useState(false)
  const remainingMs = useRef(duration)
  const startedAt = useRef(0)
  const timer = useRef(null)
  const dismissTimer = useRef(null)
  const paused = useRef(false)
  const exiting = useRef(false)

  const Icon = statusIcons[type] || Info
  const isLoading = type === 'loading'
  // Loading messages have no timer
  const hasTimer = !isLoading && Number.isFinite(duration)

  // Close the message
  const dismiss = useCallback(() => {
    if (exiting.current) return
    exiting.current = true
    setIsExiting(true)
    dismissTimer.current = window.setTimeout(() => toast.dismiss(toastId), FADE_OUT_MS)
  }, [toastId])

  // Start the timer
  const startCountdown = useCallback(() => {
    if (!hasTimer || exiting.current) return
    window.clearTimeout(timer.current)
    startedAt.current = Date.now()
    timer.current = window.setTimeout(dismiss, remainingMs.current)
  }, [dismiss, hasTimer])

  useEffect(() => {
    remainingMs.current = duration
    paused.current = false
    exiting.current = false
    startCountdown()

    return () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(dismissTimer.current)
    }
  }, [duration, startCountdown, title, description])

  // Pause while the mouse or keyboard is on the message
  function pauseCountdown() {
    if (!hasTimer || paused.current || exiting.current) return
    window.clearTimeout(timer.current)
    remainingMs.current = Math.max(
      0,
      remainingMs.current - (Date.now() - startedAt.current),
    )
    paused.current = true
  }

  function resumeCountdown() {
    if (!hasTimer || !paused.current || exiting.current) return
    paused.current = false
    startCountdown()
  }

  return (
    <article
      className={`ps-toast ps-toast--${type}${isExiting ? ' is-exiting' : ''}`}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={pauseCountdown}
      onMouseLeave={resumeCountdown}
      onFocusCapture={pauseCountdown}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) resumeCountdown()
      }}
    >
      {/* Icon */}
      <span className="ps-toast__icon" aria-hidden="true">
        <Icon className={isLoading ? 'ps-toast__spinner' : ''} size={22} />
      </span>

      {/* Message */}
      <div className="ps-toast__copy">
        <p className="ps-toast__title">{title}</p>
        {description && <p className="ps-toast__description">{description}</p>}
      </div>

      {/* Close button */}
      {!isLoading && (
        <button
          className="ps-toast__close"
          type="button"
          aria-label="Dismiss notification"
          onClick={dismiss}
        >
          <X size={18} />
        </button>
      )}
    </article>
  )
}
