// Google button
import { useEffect, useRef, useState } from 'react'
import { GoogleLogo } from './GoogleLogo'

let googleScriptPromise
let initializedClientId
let activeGoogleHandlerOwner
let activeCredentialHandler
let activeErrorHandler

// Load Google sign-in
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
      existing.addEventListener(
        'load',
        () => {
          existing.dataset.loaded = 'true'
          resolve()
        },
        { once: true },
      )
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

// The button
export function GoogleSignInButton({ onCredential, disabled = false, onError }) {
  const containerRef = useRef(null)
  const credentialHandler = useRef(onCredential)
  const errorHandler = useRef(onError)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [ready, setReady] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

  useEffect(() => {
    credentialHandler.current = onCredential
  }, [onCredential])
  useEffect(() => {
    errorHandler.current = onError
  }, [onError])

  useEffect(() => {
    let active = true
    const owner = Symbol('google-identity-button')
    if (!clientId) {
      return () => {
        active = false
      }
    }

    loadGoogleIdentityScript()
      .then(() => {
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
                activeErrorHandler?.current?.(
                  'Google did not return a sign-in credential. Please try again.',
                )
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
      })
      .catch(() => {
        if (active) {
          setLoadFailed(true)
          errorHandler.current?.(
            'Google sign-in could not load. Check your connection and retry.',
          )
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
  return (
    <div className={`google-sign-in-wrap ${disabled ? 'is-disabled' : ''}`}>
      <div
        ref={containerRef}
        aria-label="Continue with Google"
        aria-hidden={!useGoogleWidget}
        className={`google-sign-in-widget ${useGoogleWidget ? 'is-ready' : ''}`}
      />
      {!useGoogleWidget && clientId && loadFailed ? (
        <button
          className="parent-social-button parent-social-google google-sign-in-retry"
          type="button"
          onClick={() => {
            setReady(false)
            setLoadFailed(false)
            setLoadAttempt((attempt) => attempt + 1)
          }}
          disabled={disabled}
        >
          <GoogleLogo />
          <span>Retry Google sign-in</span>
        </button>
      ) : (
        !useGoogleWidget && (
          <button
            className="parent-social-button parent-social-google google-sign-in-fallback"
            type="button"
            disabled
            title="Google sign-in is currently unavailable."
            aria-label="Google sign-in is currently unavailable"
          >
            <GoogleLogo />
            <span>Continue with Google</span>
          </button>
        )
      )}
    </div>
  )
}
