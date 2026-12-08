import { lazy, Suspense, useEffect, useState } from 'react'
import SiteShell from './components/SiteShell'
import Help from './pages/Help'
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
  return <Suspense fallback={<p role="status">Loading editor…</p>}><Room key={roomId} theme={theme} /></Suspense>
}

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth()
  if (loading) return (
    <div className="min-h-screen bg-dark-900 flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-2 border-accent-primary border-t-transparent rounded-full animate-spin" />
        <span className="text-slate-400 font-mono text-sm">Loading CodeCollab...</span>
      </div>
    </div>
  )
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

        <SiteShell theme={theme} setTheme={setTheme}><Routes>
          <Route path="/help" element={<Help />} />
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/reset-password" element={<PublicRoute><ResetPassword /></PublicRoute>} />
          <Route path="/setup-username" element={<SetupUsername />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/auth/google/success" element={<GoogleSuccess />} />
          <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/my-rooms" element={<PrivateRoute><MyRooms /></PrivateRoute>} />
          <Route path="/room/:roomId" element={<PrivateRoute><Workspace theme={theme} /></PrivateRoute>} />
          <Route path="*" element={<NotFound />} />
        </Routes></SiteShell>

    </AuthProvider>
  )
}

export default App
