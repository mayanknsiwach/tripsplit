import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Compass, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { joinTripByCode } from '../utils/tripUtils';

export default function JoinTrip() {
  const { joinCode } = useParams();
  const { currentUser, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [error, setError] = useState('');
  const attemptedKeyRef = useRef('');

  useEffect(() => {
    if (authLoading || !currentUser || !joinCode) return;

    const attemptKey = `${currentUser.uid}:${joinCode.toUpperCase()}`;
    if (attemptedKeyRef.current === attemptKey) return;
    attemptedKeyRef.current = attemptKey;

    let cancelled = false;

    async function processJoin() {
      try {
        const { tripId } = await joinTripByCode(db, joinCode, currentUser);
        if (!cancelled) {
          navigate(`/trip/${tripId}`, { replace: true });
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || 'Invalid or expired invite link.');
        }
      }
    }

    processJoin();

    return () => {
      cancelled = true;
    };
  }, [authLoading, currentUser, joinCode, navigate]);

  if (!authLoading && !currentUser) {
    const redirectPath = `/join/${joinCode || ''}`;
    sessionStorage.setItem('pendingRedirect', redirectPath);
    return <Navigate to="/login" state={{ from: redirectPath }} replace />;
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5F0] px-4">
        <div className="w-full max-w-md rounded-2xl border border-[#E8E2D9] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF2F0] text-[#B83A2D]">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#1C1917]">Unable to Join Trip</h1>
          <p className="mt-2 text-sm text-[#6B655E]">{error}</p>
          <Link
            to="/"
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D95D39] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C24B29]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5F0] px-4">
      <div className="w-full max-w-sm rounded-2xl border border-[#E8E2D9] bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#D95D39] text-white">
          <Compass className="h-5 w-5" />
        </div>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#D95D39]" />
        <h1 className="mt-4 font-display text-lg font-bold text-[#1C1917]">Joining Trip...</h1>
        <p className="mt-1.5 text-sm text-[#6B655E]">
          Checking invite code{' '}
          <span className="rounded-md bg-[#F3E8D8] px-2 py-0.5 font-mono font-semibold text-[#8C5A2B]">
            {(joinCode || '').toUpperCase()}
          </span>
        </p>
      </div>
    </div>
  );
}
