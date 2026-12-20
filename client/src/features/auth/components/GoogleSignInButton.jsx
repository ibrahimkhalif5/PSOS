import { useEffect, useRef, useState } from 'react'

let googleScriptPromise
let initializedClientId
let activeGoogleHandlerOwner
let activeCredentialHandler
let activeErrorHandler

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) return Promise.resolve()
  if (googleScriptPromise) return googleScriptPromise

  googleScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-google-identity]')
    if (existing) {
      if (existing.dataset.loaded === 'true') {
        resolve()
        return
      }
      existing.addEventListener('load', () => {
        existing.dataset.loaded = 'true'
        resolve()
      }, { once: true })
      existing.addEventListener('error', reject, { once: true })
      return
    }
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.dataset.googleIdentity = 'true'
    script.onload = () => {
      script.dataset.loaded = 'true'
      resolve()
    }
    script.onerror = reject
    document.head.appendChild(script)
  }).catch((error) => {
    googleScriptPromise = undefined
    throw error
  })

  return googleScriptPromise
}

export function GoogleSignInButton({ onCredential, disabled = false, onError }) {
  const containerRef = useRef(null)
  const credentialHandler = useRef(onCredential)
  const errorHandler = useRef(onError)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

  useEffect(() => { credentialHandler.current = onCredential }, [onCredential])
  useEffect(() => { errorHandler.current = onError }, [onError])

  useEffect(() => {
    let active = true
    const owner = Symbol('google-identity-button')
    if (!clientId) {
      return () => { active = false }
    }

    loadGoogleIdentityScript().then(() => {
      if (!active || !containerRef.current) return
      activeGoogleHandlerOwner = owner
      activeCredentialHandler = credentialHandler
      activeErrorHandler = errorHandler
      if (initializedClientId !== clientId) {
        window.google.accounts.id.initialize({
          client_id: clientId,
          auto_select: false,
          callback: (response) => {
            if (!response?.credential) {
              activeErrorHandler?.current?.('Google did not return a sign-in credential. Please try again.')
              return
            }
            activeCredentialHandler?.current?.(response.credential)
          },
        })
        initializedClientId = clientId
      }
      window.google.accounts.id.renderButton(containerRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: Math.min(containerRef.current.clientWidth || 400, 400),
      })
      setReady(true)
    }).catch(() => {
      if (active) {
        setLoadFailed(true)
        errorHandler.current?.('Google sign-in could not load. Check your connection and retry.')
      }
    })

    return () => {
      active = false
      if (activeGoogleHandlerOwner === owner) {
        activeGoogleHandlerOwner = undefined
        activeCredentialHandler = undefined
        activeErrorHandler = undefined
      }
    }
  }, [clientId, loadAttempt])

  const useGoogleWidget = Boolean(clientId && ready && !loadFailed)
  return <div className={`google-sign-in-wrap ${disabled ? 'is-disabled' : ''}`}>
    <div ref={containerRef} aria-label="Continue with Google" aria-hidden={!useGoogleWidget} className={`google-sign-in-widget ${useGoogleWidget ? 'is-ready' : ''}`} />
    {!useGoogleWidget && clientId && loadFailed
      ? <button
          className="parent-social-button parent-social-google google-sign-in-retry"
          type="button"
          onClick={() => {
            setReady(false)
            setLoadFailed(false)
            setLoadAttempt((attempt) => attempt + 1)
          }}
          disabled={disabled}
        ><GoogleLogo /><span>Retry Google sign-in</span></button>
      : !useGoogleWidget && <button
      className="parent-social-button parent-social-google google-sign-in-fallback"
      type="button"
      disabled
      title="Google sign-in is currently unavailable."
      aria-label="Google sign-in is currently unavailable"
      ><GoogleLogo /><span>Continue with Google</span></button>}
  </div>
}

function GoogleLogo() {
  return <svg className="parent-social-google-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 5-4.3 6.5v5.4h7c4.1-3.8 6.4-9.3 6.4-15.9z" />
    <path fill="#34A853" d="M24 44c5.9 0 10.9-2 14.5-5.5l-7-5.4c-2 1.3-4.5 2.1-7.5 2.1-5.8 0-10.7-3.9-12.5-9.1H4.3v5.6C7.9 39 15.3 44 24 44z" />
    <path fill="#FBBC05" d="M11.5 26.1c-.4-1.3-.7-2.7-.7-4.1s.3-2.8.7-4.1v-5.6H4.3C2.8 15.2 2 18.5 2 22s.8 6.8 2.3 9.7l7.2-5.6z" />
    <path fill="#EA4335" d="M24 9.5c3.2 0 6.1 1.1 8.3 3.3l6.2-6.2C34.9 2.8 29.9 1 24 1 15.3 1 7.9 6 4.3 13.7l7.2 5.6c1.8-5.3 6.7-9.2 12.5-9.2z" />
  </svg>
}
