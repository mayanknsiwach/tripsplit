import { Link, useNavigate } from 'react-router-dom';
import { LogOut, Luggage } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();

  const displayName =
    currentUser?.displayName ||
    (currentUser?.email ? currentUser.email.split('@')[0] : 'Traveler');

  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  async function handleLogout() {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      console.error('Failed to log out:', err);
    }
  }

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-[#E8E2D9] bg-white">
      <div className="mx-auto flex h-full max-w-2xl items-center justify-between px-4">
        <Link
          to="/"
          className="flex items-center gap-2 text-[#1C1917] transition-opacity hover:opacity-85"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#D95D39] text-white">
            <Luggage className="h-4 w-4" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight text-[#1C1917]">
            TripSplit
          </span>
        </Link>

        {currentUser && (
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2">
              {currentUser.photoURL ? (
                <img
                  src={currentUser.photoURL}
                  alt={displayName}
                  className="h-8 w-8 rounded-full border border-[#E8E2D9] object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F3E8D8] text-xs font-bold text-[#8C5A2B]">
                  {initials || 'T'}
                </div>
              )}
              <span className="hidden text-sm font-medium text-[#1C1917] sm:inline">
                {displayName}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              aria-label="Sign out"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E2D9] bg-white text-[#6B655E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
