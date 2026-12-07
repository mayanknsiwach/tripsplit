import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children }) {
  const { currentUser, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F5F0] px-4 text-[#1C1917]">
        <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
        <p className="mt-3 text-sm font-medium text-[#6B655E]">Loading your trips...</p>
      </div>
    );
  }

  if (!currentUser) {
    const redirectPath = `${location.pathname}${location.search}`;
    if (redirectPath.startsWith('/join/')) {
      sessionStorage.setItem('pendingRedirect', redirectPath);
    }
    return <Navigate to="/login" state={{ from: redirectPath }} replace />;
  }

  return children;
}
