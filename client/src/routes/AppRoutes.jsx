// All page addresses
import { useEffect } from 'react'
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom'
import PublicLayout from '../components/layouts/PublicLayout'
import AdminLayout from '../components/layouts/AdminLayout'
import Home from '../features/public/pages/Home'
import About from '../features/public/pages/About'
import Questions from '../features/public/pages/Questions'
import ParentStartPage from '../features/public/pages/ParentStartPage'
import ParentLogin from '../features/auth/pages/ParentLogin'
import ParentRegister from '../features/auth/pages/ParentRegister'
import ForgotPassword from '../features/auth/pages/ForgotPassword'
import ResetPassword from '../features/auth/pages/ResetPassword'
import VerifyEmail from '../features/auth/pages/VerifyEmail'
import AuthCallback from '../features/auth/pages/AuthCallback'
import ParentDashboard from '../features/parent/pages/ParentDashboard'
import AcceptInvitationPage from '../features/parent/pages/AcceptInvitationPage'
import FamilyPage from '../features/parent/pages/FamilyPage'
import CalendarPage from '../features/parent/pages/CalendarPage'
import ConnectedAccountsPage from '../features/parent/pages/ConnectedAccountsPage'
import PreferencesPage from '../features/parent/pages/PreferencesPage'
import AccountSettingsPage from '../features/parent/pages/AccountSettingsPage'
import ActionCentrePage from '../features/parent/pages/ActionCentrePage'
import SourcesPage from '../features/parent/pages/SourcesPage'
import AIAnalysisPage from '../features/parent/pages/AIAnalysisPage'
import ParentLayout from '../components/layouts/ParentLayout'
import ParentProtectedRoute from './ParentProtectedRoute'
import { LegalInformationPage } from '../features/public/pages/LegalInformationPage'
import { Toaster } from 'sonner'
import { clearErrors } from '../components/ui/notifications/toastService'
import Login from '../features/auth/pages/Login'
import Dashboard from '../features/admin/pages/Dashboard'
import ProtectedRoute from './ProtectedRoute'
import { OAuthCallbackResultHandler } from './OAuthCallbackResultHandler'
import OAuthPopupCompletionBridge from './OAuthPopupCompletionBridge'

// Page not found
function NotFound() {
  return (
    <section className="legal-page">
      <div className="container legal-copy">
        <p className="eyebrow">Page not found</p>
        <h1>That page does not exist.</h1>
        <p>Return to the ParentsOS homepage to continue.</p>
      </div>
    </section>
  )
}

// Send to sign in when the session ends
function SessionExpiryHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    function handleSessionExpired() {
      if (!location.pathname.startsWith('/parent')) return
      navigate('/login', {
        replace: true,
        state: { from: location, sessionExpired: true },
      })
    }
    window.addEventListener('parentsos:session-expired', handleSessionExpired)
    return () =>
      window.removeEventListener('parentsos:session-expired', handleSessionExpired)
  }, [location, navigate])

  return null
}

// Close old errors when the page changes
function ClearOldErrors() {
  const { pathname } = useLocation()

  useEffect(() => {
    clearErrors()
  }, [pathname])

  return null
}

export default function AppRoutes() {
  return (
    <BrowserRouter>
      <ClearOldErrors />
      <SessionExpiryHandler />
      <OAuthCallbackResultHandler />
      <Toaster
        position="top-right"
        theme="light"
        expand={false}
        visibleToasts={4}
        gap={10}
        offset={{ top: 18, right: 18 }}
        mobileOffset={{ top: 10, right: 10 }}
        closeButton={false}
      />
      <Routes>
        {/* ===== PUBLIC ROUTES: anyone can open these ===== */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/questions" element={<Questions />} />
          <Route
            path="/privacy-policy"
            element={<LegalInformationPage type="privacy" />}
          />
          <Route
            path="/terms-of-service"
            element={<LegalInformationPage type="terms" />}
          />

          {/* Admin sign-in page. It is here because it uses the public menu and footer. */}
          <Route path="/admin/login" element={<Login />} />

          {/* Any address that does not exist */}
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="/not-found" element={<Navigate to="/" replace />} />

        {/* ===== SIGN-IN ROUTES: sign in, register and passwords ===== */}
        <Route path="/login" element={<ParentLogin />} />
        <Route path="/get-started" element={<ParentStartPage />} />
        <Route path="/register" element={<ParentRegister />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/reset-password/:token" element={<ResetPassword />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/accept-invitation" element={<AcceptInvitationPage />} />

        {/* Google sends people back to these after they sign in or connect an account */}
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/oauth/popup-complete" element={<OAuthPopupCompletionBridge />} />

        {/* ===== PARENT ROUTES */}
        <Route element={<ParentProtectedRoute />}>
          <Route path="/parent" element={<ParentLayout />}>
            <Route index element={<Navigate to="/parent/dashboard" replace />} />
            <Route path="dashboard" element={<ParentDashboard />} />
            <Route path="family" element={<FamilyPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="actions" element={<ActionCentrePage />} />
            <Route path="sources" element={<SourcesPage />} />
            <Route path="documents" element={<Navigate to="/parent/sources" replace />} />
            <Route path="ai-analysis" element={<AIAnalysisPage />} />
            <Route path="accounts" element={<ConnectedAccountsPage />} />
            <Route path="preferences" element={<PreferencesPage />} />
            <Route path="settings" element={<AccountSettingsPage />} />
            <Route path="*" element={<Navigate to="/parent/dashboard" replace />} />
          </Route>
        </Route>

        {/* ===== ADMIN ROUTES*/}
        <Route element={<ProtectedRoute />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin/dashboard" element={<Dashboard />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
