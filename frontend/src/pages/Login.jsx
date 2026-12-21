import PasswordInput from '../components/PasswordInput'
import { useSearchParams, Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import EntryHeader from '../components/EntryHeader'
import './Login.css'
import usePageMeta from '../hooks/usePageMeta'
import { useState, useEffect } from 'react'
import { FiArrowRight } from 'react-icons/fi'

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

export default function Login() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { login } = useAuth()
  const [view, setView] = useState('login') // 'login', 'signup', 'forgot', 'otp'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [otp, setOtp] = useState('')
  const [resendTimer, setResendTimer] = useState(0)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' })

  usePageMeta({ title: view === 'login' ? undefined : view === 'signup' ? 'Create Account' : view === 'otp' ? 'Verify Email' : 'Reset Password' });

  useEffect(() => {
    let interval;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer(prev => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendTimer]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setStatusMessage({ type: '', text: '' });
    setIsSubmitting(true);

    try {
      if (view === 'login') {
        try {
          await login(email.trim(), password);
          navigate('/dashboard');
        } catch (err) {
          if (err.response?.data?.requireOtp) {
            setView('otp');
            setStatusMessage({ type: 'error', text: 'Please verify your email with the 6-digit code to continue.' });
          } else {
            setStatusMessage({ type: 'error', text: err.response?.data?.error || 'Invalid credentials or login failed' });
          }
        }
      } else if (view === 'signup') {
        if (!username.trim() || !email.trim() || !password) {
          setStatusMessage({ type: 'error', text: 'All fields are required.' });
          setIsSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setStatusMessage({ type: 'error', text: 'Password must be at least 6 characters.' });
          setIsSubmitting(false);
          return;
        }

        try {
          const res = await fetch(`${API}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: username.trim(), email: email.trim(), password })
          });
          const data = await res.json();

          if (data.requireOtp) {
            setView('otp');
            setStatusMessage({ type: res.ok ? 'success' : 'error', text: data.error || data.message || 'OTP sent to your email.' });
            setResendTimer(60);
          } else if (res.ok) {
            await login(email.trim(), password);
            navigate('/dashboard');
          } else {
            setStatusMessage({ type: 'error', text: data.error || 'Signup failed' });
          }
        } catch {
          setStatusMessage({ type: 'error', text: 'Network connectivity error. Please try again.' });
        }
      } else if (view === 'otp') {
        if (!otp.trim() || otp.trim().length !== 6) {
          setStatusMessage({ type: 'error', text: 'Please enter a valid 6-digit verification code.' });
          setIsSubmitting(false);
          return;
        }

        try {
          const res = await fetch(`${API}/auth/verify-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim(), otp: otp.trim() })
          });
          const data = await res.json();
          if (res.ok && data.token) {
            localStorage.setItem('cc_token', data.token);
            window.location.href = '/dashboard';
          } else {
            setStatusMessage({ type: 'error', text: data.error || 'Verification failed. Code may be incorrect or expired.' });
          }
        } catch {
          setStatusMessage({ type: 'error', text: 'Network error verifying OTP. Please try again.' });
        }
      } else if (view === 'forgot') {
        if (!email.trim()) {
          setStatusMessage({ type: 'error', text: 'Please enter your account email address.' });
          setIsSubmitting(false);
          return;
        }

        try {
          const res = await fetch(`${API}/auth/forgot-password`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim() })
          });
          const data = await res.json();
          if (res.ok) {
            setStatusMessage({ type: 'success', text: data.message || 'Reset link sent to your email if account exists.' });
          } else {
            setStatusMessage({ type: 'error', text: data.error || 'Failed to send reset link.' });
          }
        } catch {
          setStatusMessage({ type: 'error', text: 'Network connectivity error. Try again later.' });
        }
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const handleResendOtp = async () => {
    if (resendTimer > 0) return;
    setStatusMessage({ type: '', text: '' });
    try {
      const res = await fetch(`${API}/auth/resend-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      });
      const data = await res.json();
      if (res.ok) {
        setStatusMessage({ type: 'success', text: 'A new 6-digit OTP has been sent to your email.' });
        setResendTimer(60);
      } else {
        setStatusMessage({ type: 'error', text: data.error || 'Failed to resend verification code.' });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error requesting new OTP.' });
    }
  }

  const googleError = params.get('error') ? 'Google sign-in was canceled or failed. Please try again.' : '';

  const screens = {
    login: [<>Sign in to <span className="auth-brand">CodeCollab</span></>, 'Sign in', "Don’t have an account?", 'Sign up', 'signup'],
    signup: ['Create an account', 'Create account', 'Already have an account?', 'Sign in', 'login'],
    forgot: ['Reset password', 'Send reset link', 'Remembered your password?', 'Back to sign in', 'login'],
    otp: ['Verify email', 'Verify email', 'Incorrect email?', 'Back to sign up', 'signup'],
  }
  const [title, submit, prompt, action, next] = screens[view]
  const withPassword = view === 'login' || view === 'signup'

  function switchView(target) {
    setView(target)
    setStatusMessage({ type: '', text: '' })
  }

  return (
    <div className="entry">
      <EntryHeader showAccount={false}>
        <Link className="entry-guide" to="/">Home</Link>
        <Link className="entry-login" to="/help">Help</Link>
      </EntryHeader>
      <main className="auth-page" data-main-content tabIndex={-1}>
        <div className="auth-books" aria-hidden="true">
          {['javascript', 'python', 'cpp'].map(language => (
            <span key={language}><svg><use href={`/language-marks.svg#${language}`} /></svg></span>
          ))}
        </div>
        <h1>{title}</h1>
        <div className="auth-panel">
          {googleError && <p className="auth-feedback error" role="alert">{googleError}</p>}
          {statusMessage.text && (
            <p className={`auth-feedback ${statusMessage.type}`}
              role={statusMessage.type === 'error' ? 'alert' : 'status'} aria-live="polite">
              {statusMessage.text}
            </p>
          )}
          <form onSubmit={handleSubmit} noValidate>
            {view === 'signup' && (
              <div>
                <label htmlFor="login-username">Username</label>
                <input id="login-username" name="username" type="text" autoComplete="username"
                  required value={username} onChange={e => setUsername(e.target.value)} placeholder="coder_sam" />
              </div>
            )}
            {view === 'otp' ? (
              <div>
                <label htmlFor="login-otp">6-digit verification code</label>
                <input id="login-otp" name="otp" type="text" inputMode="numeric" pattern="[0-9]*"
                  autoComplete="one-time-code" required value={otp} maxLength={6}
                  onChange={e => setOtp(e.target.value)} placeholder="000000" />
                <button type="button" className="auth-link" onClick={handleResendOtp} disabled={resendTimer > 0}>
                  {resendTimer > 0 ? `Resend code in ${resendTimer}s` : 'Resend code'}
                </button>
              </div>
            ) : (
              <div>
                <label htmlFor="login-email">Email address</label>
                <input id="login-email" name="email" type="email" autoComplete="email"
                  required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" />
              </div>
            )}
            {withPassword && (
              <div>
                <div className="auth-password-label">
                  <label htmlFor="login-password">Password</label>
                  {view === 'login' && (
                    <button type="button" className="auth-link" onClick={() => switchView('forgot')}>
                      Forgot password?
                    </button>
                  )}
                </div>
                <PasswordInput id="login-password" name="password"
                  autoComplete={view === 'signup' ? 'new-password' : 'current-password'}
                  required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
              </div>
            )}
            <button type="submit" className="entry-start" disabled={isSubmitting}>
              {isSubmitting ? 'Processing…' : submit} <FiArrowRight aria-hidden="true" />
            </button>
          </form>

          {withPassword && (
            <>
              <div className="auth-divider">or</div>
              <a className="auth-google" href={`${API}/auth/google`}>
                <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
                Continue with Google
              </a>
            </>
          )}
          <p className="auth-switch">
            {prompt}{' '}
            <button className="auth-link" onClick={() => switchView(next)}>{action}</button>
          </p>
        </div>
      </main>
      <footer>
        <span>CodeCollab</span>
        <Link to="/">Back to Home</Link>
        <Link to="/privacy">Privacy Policy</Link>
      </footer>
    </div>
  )
}
