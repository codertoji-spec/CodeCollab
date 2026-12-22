import { lazy, Suspense, useEffect, useState } from 'react'
import SiteShell from './components/SiteShell'
import WorkspaceLoader from './components/WorkspaceLoader'
import Help from './pages/Help'
import HowItWorks from './pages/HowItWorks'
import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import { AuthProvider, useAuth } from './context/AuthContext'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Dashboard from './pages/Dashboard'
import MyRooms from './pages/MyRooms'
import GoogleSuccess from './pages/GoogleSuccess'
import Landing from './pages/Landing'
import SetupUsername from './pages/SetupUsername'
import PrivacyPolicy from './pages/PrivacyPolicy'
import NotFound from './pages/NotFound'

const Room = lazy(() => import('./pages/Room'))
function Workspace({ theme }) {
  const { roomId } = useParams()
  return <Suspense fallback={<WorkspaceLoader />}><Room key={roomId} theme={theme} /></Suspense>
}

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth()
  if (loading) return <WorkspaceLoader />
  return user ? children : <Navigate to="/login" replace />
}

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth()
  if (loading && !import.meta.env.SSR) return null
  return user ? <Navigate to="/dashboard" replace /> : children
}

function App() {
  const [theme, setTheme] = useState(() => typeof window !== 'undefined' && localStorage.getItem('cc_theme') === 'light' ? 'light' : 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('cc_theme', theme)
  }, [theme])
  return (
    <AuthProvider>

        <SiteShell>{openCookiePreferences => <Routes>
          <Route path="/help" element={<Help />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/reset-password" element={<PublicRoute><ResetPassword /></PublicRoute>} />
          <Route path="/setup-username" element={<SetupUsername />} />
          <Route path="/privacy" element={<PrivacyPolicy openCookiePreferences={openCookiePreferences} />} />
          <Route path="/auth/google/success" element={<GoogleSuccess />} />
          <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/my-rooms" element={<PrivateRoute><MyRooms /></PrivateRoute>} />
          <Route path="/room/:roomId" element={<PrivateRoute><Workspace theme={theme} /></PrivateRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes>}</SiteShell>

    </AuthProvider>
  )
}

export default App
