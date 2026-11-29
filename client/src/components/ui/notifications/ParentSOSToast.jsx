import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Info, LoaderCircle, TriangleAlert, X, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Logo } from '../../common/Logo'

const statusIcons = {
  success: CheckCircle2,
  error: XCircle,
  warning: TriangleAlert,
  info: Info,
  loading: LoaderCircle,
}

export function ParentSOSToast({ toastId, type, title, description, duration = 3500 }) {
  const [isExiting, setIsExiting] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [progressState, setProgressState] = useState({ key: '', remaining: null, cycle: 0 })
  const remainingMs = useRef(duration)
  const startedAt = useRef(0)
  const timer = useRef(null)
  const dismissTimer = useRef(null)
  const exiting = useRef(false)
  const Icon = statusIcons[type] || Info
  const isLoading = type === 'loading'
  const progressKey = `${toastId}:${type}:${title}:${description || ''}:${duration}`
  const progressDuration = progressState.key === progressKey && progressState.remaining !== null
    ? progressState.remaining
    : duration

  const dismiss = useCallback(() => {
    if (exiting.current) return
    exiting.current = true
    setIsExiting(true)
    dismissTimer.current = window.setTimeout(() => toast.dismiss(toastId), 200)
  }, [toastId])

  const startCountdown = useCallback(() => {
    if (isLoading || exiting.current) return
    startedAt.current = Date.now()
    timer.current = window.setTimeout(dismiss, remainingMs.current)
  }, [dismiss, isLoading])

  useEffect(() => {
    if (!isLoading) {
      remainingMs.current = duration
      exiting.current = false
      startCountdown()
    }
    return () => {
      window.clearTimeout(timer.current)
      window.clearTimeout(dismissTimer.current)
    }
  }, [duration, isLoading, startCountdown, toastId, title, description])

  function pauseCountdown() {
    if (isLoading || isPaused || exiting.current) return
    window.clearTimeout(timer.current)
    remainingMs.current = Math.max(0, remainingMs.current - (Date.now() - startedAt.current))
    setIsPaused(true)
  }

  function resumeCountdown() {
    if (isLoading || !isPaused || exiting.current) return
    setIsPaused(false)
    setProgressState((current) => ({
      key: progressKey,
      remaining: remainingMs.current,
      cycle: current.cycle + 1,
    }))
    startCountdown()
  }

  return <article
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
    <div className="ps-toast__brand"><Logo /></div>
    <span className="ps-toast__divider" aria-hidden="true" />
    <span className="ps-toast__icon" aria-hidden="true"><Icon className={isLoading ? 'ps-toast__spinner' : ''} strokeWidth={type === 'info' ? 2.1 : 2.4} /></span>
    <div className="ps-toast__copy">
      <p className="ps-toast__title">{title}</p>
      {description && <p className="ps-toast__description">{description}</p>}
    </div>
    <button className="ps-toast__close" type="button" aria-label="Dismiss notification" onClick={dismiss}><X size={19} /></button>
    {!isLoading && <span className="ps-toast__progress" aria-hidden="true"><span key={`${progressKey}:${progressState.cycle}`} style={{ animationDuration: `${progressDuration}ms`, animationPlayState: isPaused ? 'paused' : 'running' }} /></span>}
  </article>
}
