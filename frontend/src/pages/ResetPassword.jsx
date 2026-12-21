import { FiArrowRight } from 'react-icons/fi'
import AuthLayout from '../components/AuthLayout'
import PasswordInput from '../components/PasswordInput'
import { useState, useEffect } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import usePageMeta from '../hooks/usePageMeta';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token] = useState(() => params.get('token'));

  useEffect(() => {
    if (params.get('token')) {
      window.history.replaceState(null, '', '/reset-password');
    }
  }, [params]);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [statusMessage, setStatusMessage] = useState({ type: '', text: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  usePageMeta({
    title: 'Reset Password',
    description: 'Set a new password for your CodeCollab account.',
    path: '/reset-password',
    noindex: true
  });

  const complete = statusMessage.type === 'success'
  useEffect(() => {
    if (!complete) return
    const timer = setTimeout(() => navigate('/login'), 2000)
    return () => clearTimeout(timer)
  }, [complete, navigate])

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatusMessage({ type: '', text: '' });

    if (!token) {
      setStatusMessage({ type: 'error', text: 'Invalid or missing reset token.' });
      return;
    }

    if (password !== confirmPassword) {
      setStatusMessage({ type: 'error', text: 'Passwords do not match.' });
      return;
    }

    if (password.length < 6) {
      setStatusMessage({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`${API}/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword: password })
      });
      const data = await res.json();

      if (res.ok) {
        setStatusMessage({ type: 'success', text: 'Password updated. Taking you back to sign in…' });
      } else {
        setStatusMessage({ type: 'error', text: data.error || 'Failed to reset password.' });
      }
    } catch {
      setStatusMessage({ type: 'error', text: 'Network error. Please try again later.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestLink = (
    <Link className="auth-link" to="/login" state={{ requestReset: true }}>Request a new reset link</Link>
  )

  return (
    <AuthLayout title={<>Reset your <span className="auth-brand">password</span></>}>
      {statusMessage.text && (
        <p className={`auth-feedback ${statusMessage.type}`} role={complete ? 'status' : 'alert'}>
          {statusMessage.text}
        </p>
      )}
      {!complete && (!token && !import.meta.env.SSR ? (
        <div className="auth-reset-request">
          <p>Open the reset link in your email to choose a new password.</p>
          {requestLink}
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          <div>
            <label htmlFor="reset-new-password">New password</label>
            <PasswordInput
              id="reset-new-password"
              name="newPassword"
              autoComplete="new-password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="••••••••"
              aria-describedby="reset-hint"
              required
              minLength={6}
            />
            <p id="reset-hint">Use at least 6 characters.</p>
          </div>
          <div>
            <label htmlFor="reset-confirm-password">Confirm new password</label>
            <PasswordInput
              id="reset-confirm-password"
              name="confirmPassword"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
            />
          </div>
          <button type="submit" className="entry-start" disabled={isSubmitting}>
            {isSubmitting ? 'Updating…' : 'Update password'} <FiArrowRight aria-hidden="true" />
          </button>
        </form>
      ))}
      <div className="auth-switch">
        {token && statusMessage.type === 'error' && requestLink}
        <Link className="auth-link" to="/login">Back to sign in</Link>
      </div>
    </AuthLayout>
  )
}
