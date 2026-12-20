import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import PublicLayout from '../components/layouts/PublicLayout'
import AdminLayout from '../components/layouts/AdminLayout'
import Home from '../features/public/pages/Home'
import About from '../features/public/pages/About'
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
import NavigationPlaceholderPage from '../features/parent/pages/NavigationPlaceholderPage'
import AIAnalysisPage from '../features/parent/pages/AIAnalysisPage'
import ParentLayout from '../components/layouts/ParentLayout'
import ParentProtectedRoute from './ParentProtectedRoute'
import { LegalInformationPage } from '../features/public/pages/LegalInformationPage'
import { Toaster } from 'sonner'
import Login from '../features/auth/pages/Login'
import Dashboard from '../features/admin/pages/Dashboard'
import ProtectedRoute from './ProtectedRoute'
import { ClipboardCheck, Files } from 'lucide-react'
import { OAuthCallbackResultHandler } from './OAuthCallbackResultHandler'
import OAuthPopupCompletionBridge from './OAuthPopupCompletionBridge'

function NotFound() {
  return <section className="legal-page"><div className="container legal-copy"><p className="eyebrow">Page not found</p><h1>That page does not exist.</h1><p>Return to the ParentSOS homepage to continue.</p></div></section>
}

function SessionExpiryHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    function handleSessionExpired() {
      if (!location.pathname.startsWith('/parent')) return
      navigate('/login', { replace: true, state: { from: location, sessionExpired: true } })
    }
    window.addEventListener('parentsos:session-expired', handleSessionExpired)
    return () => window.removeEventListener('parentsos:session-expired', handleSessionExpired)
  }, [location, navigate])

  return null
}

export default function AppRoutes() {
  return <BrowserRouter><SessionExpiryHandler /><OAuthCallbackResultHandler /><Toaster position="top-right" theme="light" expand={false} visibleToasts={4} gap={10} offset={{ top: 18, right: 18 }} mobileOffset={{ top: 10, right: 10 }} closeButton={false} /><Routes>
    <Route path="/oauth/popup-complete" element={<OAuthPopupCompletionBridge />} />
    <Route element={<PublicLayout />}>
      <Route path="/" element={<Home />} />
      <Route path="/about" element={<About />} />
      <Route path="/admin/login" element={<Login />} />
      <Route path="/privacy-policy" element={<LegalInformationPage type="privacy" />} />
      <Route path="/terms-of-service" element={<LegalInformationPage type="terms" />} />
      <Route path="*" element={<NotFound />} />
    </Route>
    <Route path="/login" element={<ParentLogin />} />
    <Route path="/get-started" element={<ParentStartPage />} />
    <Route path="/register" element={<ParentRegister />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/reset-password/:token" element={<ResetPassword />} />
    <Route path="/verify-email" element={<VerifyEmail />} />
    <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
    <Route path="/auth/callback" element={<AuthCallback />} />
    <Route element={<ProtectedRoute />}><Route element={<AdminLayout />}><Route path="/admin/dashboard" element={<Dashboard />} /></Route></Route>
    <Route element={<ParentProtectedRoute />}>
      <Route path="/parent" element={<ParentLayout />}>
        <Route index element={<Navigate to="/parent/dashboard" replace />} />
        <Route path="dashboard" element={<ParentDashboard />} />
        <Route path="family" element={<FamilyPage />} />
        <Route path="calendar" element={<CalendarPage />} />
        <Route path="actions" element={<NavigationPlaceholderPage icon={ClipboardCheck} title="Action Center" description="Find and review documents, forms, flyers, and other items shared with your household." unavailableMessage="This is where shared items will appear. Sharing and review actions are not available yet, so no items are shown." nextStep="You can manage family members and co-parent invitations in My Family." nextStepTo="/parent/family" nextStepLabel="Open My Family" />} />
        <Route path="documents" element={<NavigationPlaceholderPage icon={Files} title="Documents & Forms" description="View and manage your family’s documents and forms." unavailableMessage="Uploads, storage, text extraction, and AI review are not available in this version. No files or analysis results are shown." />} />
        <Route path="ai-analysis" element={<AIAnalysisPage />} />
        <Route path="accounts" element={<ConnectedAccountsPage />} />
        <Route path="preferences" element={<PreferencesPage />} />
        <Route path="settings" element={<AccountSettingsPage />} />
        <Route path="*" element={<Navigate to="/parent/dashboard" replace />} />
      </Route>
    </Route>
    <Route path="/not-found" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter>
}
