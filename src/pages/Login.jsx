import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Compass, Loader2, Lock, Mail, MapPin, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isFirebaseConfigured } from '../firebase';

const SCENIC_TRAVEL_PHOTO =
  'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1000&q=80';

function getAuthErrorMessage(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/user-not-found':
      return 'No account found with this email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before completing sign-in.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Check your internet connection and try again.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

export default function Login() {
  const { currentUser, loading: authLoading, signInWithGoogle, signInWithEmail, signUpWithEmail } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('signin'); // 'signin' | 'signup'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fromState = location.state?.from;
  const pendingFromSession = sessionStorage.getItem('pendingRedirect');
  const redirectTarget =
    (typeof fromState === 'string' && fromState.startsWith('/join/') ? fromState : null) ||
    (pendingFromSession && pendingFromSession.startsWith('/join/') ? pendingFromSession : null) ||
    (typeof fromState === 'string' && fromState !== '/login' ? fromState : '/');

  useEffect(() => {
    if (!authLoading && currentUser) {
      sessionStorage.removeItem('pendingRedirect');
      navigate(redirectTarget, { replace: true });
    }
  }, [authLoading, currentUser, navigate, redirectTarget]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
  }

  async function handleEmailSubmit(e) {
    e.preventDefault();
    setError('');

    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
      } else {
        await signInWithEmail(email, password);
      }
      sessionStorage.removeItem('pendingRedirect');
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
      sessionStorage.removeItem('pendingRedirect');
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F5F0]">
        <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0] px-4 py-8 text-[#1C1917] sm:py-12">
      <div className="mx-auto w-full max-w-md">
        {/* Editorial Travel Header */}
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#D95D39] text-white shadow-sm">
              <Compass className="h-5 w-5" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight text-[#1C1917]">
              TripSplit
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F3E8D8] px-3 py-1 text-xs font-medium text-[#8C5A2B]">
            <MapPin className="h-3 w-3" />
            Travel Journal
          </span>
        </div>

        {/* Scenic Photo Banner */}
        <div className="relative mb-5 overflow-hidden rounded-2xl border border-[#E8E2D9] bg-gradient-to-br from-[#EADAC5] via-[#DFBF9F] to-[#CE8B63] shadow-sm">
          <div className="relative h-40 w-full sm:h-44">
            <img
              src={SCENIC_TRAVEL_PHOTO}
              alt="Open mountain road trip"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/75 via-[#1C1917]/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-white">
              <p className="font-display text-lg font-semibold leading-snug sm:text-xl">
                Plan the route. Split the bills. Enjoy the trip.
              </p>
            </div>
          </div>
        </div>

        {!isFirebaseConfigured && (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#E6C99E] bg-[#FDF6EB] p-3.5 text-sm text-[#8C5A2B]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B7752D]" />
            <span>
              Firebase environment variables are empty. Add your keys in{' '}
              <code className="rounded bg-[#F3E8D8] px-1.5 py-0.5 text-xs">.env</code> to enable sign-in and trip sync.
            </span>
          </div>
        )}

        {redirectTarget.startsWith('/join/') && (
          <div className="mb-4 rounded-2xl border border-[#E6C99E] bg-[#F3E8D8] px-4 py-3 text-center text-sm font-medium text-[#8C5A2B]">
            Sign in or create an account to join your invited trip.
          </div>
        )}

        {/* Auth Card */}
        <div className="rounded-2xl border border-[#E8E2D9] bg-white p-6 shadow-sm sm:p-7">
          {/* Underline Mode Toggle */}
          <div className="mb-6 grid grid-cols-2 border-b border-[#E8E2D9]">
            <button
              type="button"
              onClick={() => switchMode('signin')}
              className={`border-b-2 pb-3 text-sm font-semibold transition-colors ${
                mode === 'signin'
                  ? 'border-[#D95D39] text-[#1C1917]'
                  : 'border-transparent text-[#6B655E] hover:text-[#1C1917]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`border-b-2 pb-3 text-sm font-semibold transition-colors ${
                mode === 'signup'
                  ? 'border-[#D95D39] text-[#1C1917]'
                  : 'border-transparent text-[#6B655E] hover:text-[#1C1917]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-[#F2C9C2] bg-[#FDF2F0] p-3.5 text-sm text-[#9E2A1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
              <span>{error}</span>
            </div>
          )}

          {/* Google Sign In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-[#E8E2D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C1917] transition-colors hover:bg-[#FAF8F5] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                fill="#4285F4"
              />
              <path
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                fill="#34A853"
              />
              <path
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                fill="#FBBC05"
              />
              <path
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                fill="#EA4335"
              />
            </svg>
            Continue with Google
          </button>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E8E2D9]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-[#6B655E]">or use email</span>
            </div>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="name"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B655E]" />
                  <input
                    id="name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] py-2.5 pl-10 pr-3.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  />
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block text-sm font-medium text-[#1C1917]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B655E]" />
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] py-2.5 pl-10 pr-3.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-1.5 block text-sm font-medium text-[#1C1917]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B655E]" />
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
                  className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] py-2.5 pl-10 pr-3.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] focus:outline-none focus:ring-2 focus:ring-[#D95D39] focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{mode === 'signin' ? 'Sign In' : 'Create Account'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
