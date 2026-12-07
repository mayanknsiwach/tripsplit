import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Loader2,
  MapPin,
  PieChart,
  Receipt,
  Route as RouteIcon,
  Users,
} from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import ExpensesTab from '../components/ExpensesTab';
import MembersTab from '../components/MembersTab';
import Navbar from '../components/Navbar';
import RouteTab from '../components/RouteTab';
import SettlementTab from '../components/SettlementTab';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { CURRENCY_SYMBOLS, formatDateRange } from '../utils/tripUtils';

const TABS = [
  { id: 'route', label: 'Route', mobileLabel: 'Route', icon: RouteIcon },
  { id: 'expenses', label: 'Expenses', mobileLabel: 'Expenses', icon: Receipt },
  { id: 'members', label: 'Members', mobileLabel: 'Members', icon: Users },
  { id: 'settlement', label: 'Settlement', mobileLabel: 'Settle', icon: PieChart },
];

export default function TripWorkspace() {
  const { tripId } = useParams();
  const { currentUser } = useAuth();

  const [trip, setTrip] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('route');

  useEffect(() => {
    if (!tripId) return;

    setLoading(true);
    setError('');

    const tripRef = doc(db, 'trips', tripId);
    const unsubscribe = onSnapshot(
      tripRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          setTrip(null);
          setError('This trip could not be found or may have been deleted.');
          setLoading(false);
          return;
        }

        const data = { id: docSnap.id, ...docSnap.data() };
        const isMember =
          Array.isArray(data.memberIds) && data.memberIds.includes(currentUser?.uid);

        if (!isMember) {
          setTrip(null);
          setError('You do not have access to this trip.');
          setLoading(false);
          return;
        }

        setTrip(data);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to subscribe to trip:', err);
        setError('Unable to load trip workspace. Please check your permissions and connection.');
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [tripId, currentUser?.uid]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] text-[#1C1917]">
        <Navbar />
        <div className="flex flex-col items-center justify-center px-4 py-24">
          <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
          <p className="mt-3 text-sm font-medium text-[#6B655E]">Loading trip workspace...</p>
        </div>
      </div>
    );
  }

  if (error || !trip) {
    return (
      <div className="min-h-screen bg-[#F7F5F0] text-[#1C1917]">
        <Navbar />
        <div className="mx-auto max-w-md px-4 py-16">
          <div className="rounded-2xl border border-[#E8E2D9] bg-white p-8 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FDF2F0] text-[#B83A2D]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h1 className="font-display text-xl font-bold text-[#1C1917]">Trip Unavailable</h1>
            <p className="mt-2 text-sm text-[#6B655E]">
              {error || 'We could not load this trip.'}
            </p>
            <Link
              to="/"
              className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#D95D39] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C24B29]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const isActive = trip.status !== 'closed';
  const currencySymbol = CURRENCY_SYMBOLS[trip.currency] || '';

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#1C1917]">
      <Navbar />

      <main className="mx-auto max-w-2xl px-4 py-5 pb-20 md:max-w-4xl md:py-6 md:pb-10">
        {/* Compact Header Card */}
        <section className="mb-5 rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6B655E] transition-colors hover:text-[#D95D39]"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>All Trips</span>
            </Link>

            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-[#E8E2D9] bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-semibold text-[#1C1917]">
                {trip.currency || 'INR'} {currencySymbol}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                  isActive
                    ? 'bg-[#F3E8D8] text-[#8C5A2B]'
                    : 'bg-[#EFECE6] text-[#6B655E]'
                }`}
              >
                {trip.status || 'active'}
              </span>
            </div>
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917]">
            {trip.name}
          </h1>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#6B655E]">
            <span className="inline-flex items-center gap-1.5 font-medium text-[#1C1917]">
              <MapPin className="h-4 w-4 text-[#D95D39]" />
              <span>{trip.origin}</span>
              <span className="text-[#D95D39]">→</span>
              <span>{trip.destination}</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[#8C5A2B]" />
              <span>{formatDateRange(trip.startDate, trip.endDate)}</span>
            </span>
          </div>

          {/* Desktop Horizontal Underline Tab Bar */}
          <nav
            aria-label="Trip sections"
            className="mt-5 hidden border-t border-[#E8E2D9] pt-1 md:flex md:gap-6"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 border-b-2 py-3 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-[#D95D39] text-[#D95D39]'
                      : 'border-transparent text-[#6B655E] hover:text-[#1C1917]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </section>

        {/* Active Tab Content */}
        {activeTab === 'route' && (
          <RouteTab trip={trip} currentUser={currentUser} />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab trip={trip} currentUser={currentUser} />
        )}

        {activeTab === 'members' && (
          <MembersTab trip={trip} currentUser={currentUser} />
        )}

        {activeTab === 'settlement' && (
          <SettlementTab trip={trip} currentUser={currentUser} />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile trip navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-16 grid-cols-4 border-t border-[#E8E2D9] bg-white md:hidden"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ${
                selected ? 'text-[#D95D39]' : 'text-[#78716C]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

function PlaceholderCard({ icon: Icon, title, description }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC2] bg-white px-6 py-14 text-center shadow-sm">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E8D8] text-[#8C5A2B]">
        <Icon className="h-6 w-6" />
      </div>
      <h2 className="font-display text-lg font-bold text-[#1C1917]">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm text-[#6B655E]">{description}</p>
    </div>
  );
}
