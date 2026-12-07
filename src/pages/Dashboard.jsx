import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Calendar,
  Compass,
  Loader2,
  Plane,
  Plus,
  Ticket,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import Navbar from '../components/Navbar';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import {
  CURRENCY_OPTIONS,
  CURRENCY_SYMBOLS,
  createStopId,
  formatDateRange,
  generateUniqueJoinCode,
  getTodayDateString,
  joinTripByCode,
} from '../utils/tripUtils';
import { createDemoTrip } from '../utils/demoTrip';

function getInitials(name, email) {
  const source = (name || email || 'T').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Dashboard() {
  const { currentUser } = useAuth();
  const navigate = useNavigate();

  const [trips, setTrips] = useState([]);
  const [loadingTrips, setLoadingTrips] = useState(true);
  const [tripsError, setTripsError] = useState('');

  // Join Trip state
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  // Demo Trip state
  const [creatingDemo, setCreatingDemo] = useState(false);
  const [demoError, setDemoError] = useState('');

  // Create Trip modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [tripName, setTripName] = useState('');
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [endDate, setEndDate] = useState(getTodayDateString());
  const [currency, setCurrency] = useState('INR');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (!currentUser?.uid) return;

    setLoadingTrips(true);
    setTripsError('');

    const q = query(
      collection(db, 'trips'),
      where('memberIds', 'array-contains', currentUser.uid)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        list.sort((a, b) => {
          const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
          const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
          return bTime - aTime;
        });

        setTrips(list);
        setLoadingTrips(false);
      },
      (err) => {
        console.error('Error listening to trips:', err);
        setTripsError('Unable to load your trips. Please check your connection and permissions.');
        setLoadingTrips(false);
      }
    );

    return unsubscribe;
  }, [currentUser?.uid]);

  function openCreateModal() {
    const today = getTodayDateString();
    setTripName('');
    setOrigin('');
    setDestination('');
    setStartDate(today);
    setEndDate(today);
    setCurrency('INR');
    setCreateError('');
    setIsModalOpen(true);
  }

  async function handleCreateTrip(e) {
    e.preventDefault();
    setCreateError('');

    const trimmedName = tripName.trim();
    const trimmedOrigin = origin.trim();
    const trimmedDestination = destination.trim();

    if (!trimmedName || !trimmedOrigin || !trimmedDestination) {
      setCreateError('Please fill in Trip Name, Origin, and Destination.');
      return;
    }

    if (!startDate || !endDate) {
      setCreateError('Please select both a start date and an end date.');
      return;
    }

    if (endDate < startDate) {
      setCreateError('End date cannot be earlier than the start date.');
      return;
    }

    setCreating(true);
    try {
      const joinCode = await generateUniqueJoinCode(db);
      const tripRef = doc(collection(db, 'trips'));

      const creatorName =
        currentUser.displayName ||
        (currentUser.email ? currentUser.email.split('@')[0] : 'Traveler');

      const newTrip = {
        id: tripRef.id,
        name: trimmedName,
        origin: trimmedOrigin,
        destination: trimmedDestination,
        startDate,
        endDate,
        currency,
        joinCode,
        status: 'active',
        createdBy: currentUser.uid,
        createdAt: serverTimestamp(),
        memberIds: [currentUser.uid],
        members: [
          {
            uid: currentUser.uid,
            name: creatorName,
            email: currentUser.email || '',
            role: 'admin',
            status: 'active',
            joinedAt: startDate,
            leftAt: null,
          },
        ],
        stops: [
          {
            id: createStopId(),
            name: trimmedOrigin,
            arrivalDate: startDate,
            departureDate: startDate,
            duration: '',
            notes: '',
            travelModeToNext: 'train',
          },
          {
            id: createStopId(),
            name: trimmedDestination,
            arrivalDate: endDate,
            departureDate: endDate,
            duration: '',
            notes: '',
            travelModeToNext: null,
          },
        ],
      };

      await setDoc(tripRef, newTrip);
      setIsModalOpen(false);
    } catch (err) {
      console.error('Error creating trip:', err);
      setCreateError(err?.message || 'Failed to create trip. Please try again.');
    } finally {
      setCreating(false);
    }
  }

  async function handleJoinTrip(e) {
    e.preventDefault();
    setJoinError('');

    const code = joinCodeInput.trim().toUpperCase();
    if (!code) {
      setJoinError('Enter a 6-character join code.');
      return;
    }

    setJoining(true);
    try {
      const { tripId } = await joinTripByCode(db, code, currentUser);
      setJoinCodeInput('');
      navigate(`/trip/${tripId}`);
    } catch (err) {
      setJoinError(err?.message || 'Could not join trip. Please check the code.');
    } finally {
      setJoining(false);
    }
  }

  async function handleCreateDemoTrip() {
    setDemoError('');
    setCreatingDemo(true);
    try {
      const tripId = await createDemoTrip(db, currentUser);
      navigate(`/trip/${tripId}`);
    } catch (err) {
      console.error('Error creating demo trip:', err);
      setDemoError(err?.message || 'Could not create demo trip. Please try again.');
    } finally {
      setCreatingDemo(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0] text-[#1C1917]">
      <Navbar />

      <main className="mx-auto max-w-2xl px-4 py-6">
        {/* Header Row */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#1C1917] sm:text-3xl">
              Your Trips
            </h1>
            <p className="mt-0.5 text-sm text-[#6B655E]">
              Routes, travel mates, and shared expenses in one place.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCreateDemoTrip}
              disabled={creatingDemo}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E8E2D9] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1C1917] shadow-sm transition-colors hover:bg-[#FAF8F5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creatingDemo ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#D95D39]" />
              ) : (
                <Compass className="h-4 w-4 text-[#8C5A2B]" />
              )}
              <span>Try Demo Trip</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] focus:outline-none focus:ring-2 focus:ring-[#D95D39] focus:ring-offset-2 focus:ring-offset-[#F7F5F0]"
            >
              <Plus className="h-4 w-4" />
              <span>New Trip</span>
            </button>
          </div>
        </div>

        {demoError && (
          <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-3.5 text-sm text-[#9E2A1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
            <span>{demoError}</span>
          </div>
        )}

        {/* Join a Trip Boarding-Pass Stub */}
        <section className="mb-6 rounded-2xl border-2 border-dashed border-[#D6CEC2] bg-white p-4 shadow-sm">
          <form
            onSubmit={handleJoinTrip}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="flex items-center gap-2.5 sm:shrink-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3E8D8] text-[#8C5A2B]">
                <Ticket className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-semibold text-[#1C1917]">
                  Join a Trip
                </h2>
                <p className="text-xs text-[#6B655E]">Enter a 6-letter invite code</p>
              </div>
            </div>

            <div className="flex flex-1 gap-2 sm:ml-2">
              <input
                type="text"
                maxLength={6}
                value={joinCodeInput}
                onChange={(e) => {
                  setJoinCodeInput(e.target.value.toUpperCase());
                  if (joinError) setJoinError('');
                }}
                placeholder="AB12CD"
                aria-label="6-character Join Code"
                className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2 font-mono text-sm font-bold uppercase tracking-widest text-[#1C1917] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
              />
              <button
                type="submit"
                disabled={joining}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#1C1917] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#332E2A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {joining && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Join</span>
              </button>
            </div>
          </form>

          {joinError && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#F2C9C2] bg-[#FDF2F0] px-3 py-2 text-sm text-[#9E2A1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
              <span>{joinError}</span>
            </div>
          )}
        </section>

        {/* Trips Error Banner */}
        {tripsError && (
          <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-4 text-sm text-[#9E2A1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
            <span>{tripsError}</span>
          </div>
        )}

        {/* Loading State */}
        {loadingTrips ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E8E2D9] bg-white py-16 shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
            <p className="mt-3 text-sm font-medium text-[#6B655E]">Loading your trips...</p>
          </div>
        ) : trips.length === 0 ? (
          /* Empty State */
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC2] bg-white px-6 py-14 text-center shadow-sm">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E8D8] text-[#8C5A2B]">
              <Compass className="h-6 w-6" />
            </div>
            <h2 className="font-display text-lg font-semibold text-[#1C1917]">No trips yet</h2>
            <p className="mt-1 max-w-xs text-sm text-[#6B655E]">
              Create your first trip itinerary or paste a friend&apos;s code above to hop in.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29]"
            >
              <Plus className="h-4 w-4" />
              New Trip
            </button>
          </div>
        ) : (
          /* Boarding Pass Trip Cards */
          <div className="space-y-4">
            {trips.map((trip) => {
              const membersList = Array.isArray(trip.members) ? trip.members : [];
              const memberCount = membersList.length || (trip.memberIds?.length ?? 1);
              const visibleMembers = membersList.slice(0, 4);
              const overflowCount = Math.max(0, memberCount - visibleMembers.length);
              const currencySymbol = CURRENCY_SYMBOLS[trip.currency] || '';
              const isActive = trip.status !== 'closed';

              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => navigate(`/trip/${trip.id}`)}
                  className="group relative block w-full overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white text-left shadow-sm transition-all hover:border-[#D6CEC2] hover:shadow-md focus:outline-none focus:ring-2 focus:ring-[#D95D39]/25"
                >
                  {/* Top Route Section */}
                  <div className="p-5 pb-4">
                    <div className="mb-2 flex items-start justify-between gap-3">
                      <span className="text-xs font-medium uppercase tracking-wider text-[#6B655E]">
                        {trip.name}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          isActive
                            ? 'bg-[#F3E8D8] text-[#8C5A2B]'
                            : 'bg-[#EFECE6] text-[#6B655E]'
                        }`}
                      >
                        {trip.status || 'active'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 font-display text-lg font-bold text-[#1C1917] sm:text-xl">
                      <span className="truncate">{trip.origin}</span>
                      <span className="inline-flex items-center gap-1.5 text-[#D95D39]">
                        <span className="h-px w-4 bg-[#D6CEC2]" />
                        <Plane className="h-4 w-4 shrink-0" />
                        <span className="h-px w-4 bg-[#D6CEC2]" />
                      </span>
                      <span className="truncate">{trip.destination}</span>
                    </div>
                  </div>

                  {/* Boarding-Pass Dashed Tear Line */}
                  <div className="relative flex items-center">
                    <span className="-ml-2.5 h-5 w-5 rounded-full border border-[#E8E2D9] bg-[#F7F5F0]" />
                    <div className="w-full border-t border-dashed border-[#E2DBD0]" />
                    <span className="-mr-2.5 h-5 w-5 rounded-full border border-[#E8E2D9] bg-[#F7F5F0]" />
                  </div>

                  {/* Bottom Details Section */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FCFBF9] px-5 py-3.5">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B655E]">
                        <Calendar className="h-3.5 w-3.5 text-[#8C5A2B]" />
                        {formatDateRange(trip.startDate, trip.endDate)}
                      </span>
                      <span className="rounded-lg border border-[#E8E2D9] bg-white px-2 py-0.5 text-xs font-semibold text-[#1C1917]">
                        {trip.currency || 'INR'} {currencySymbol}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex -space-x-2">
                        {visibleMembers.length > 0 ? (
                          visibleMembers.map((m, idx) => (
                            <div
                              key={m.uid || idx}
                              title={m.name || m.email}
                              className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#F3E8D8] text-[10px] font-bold text-[#8C5A2B]"
                            >
                              {getInitials(m.name, m.email)}
                            </div>
                          ))
                        ) : (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#F3E8D8] text-[10px] font-bold text-[#8C5A2B]">
                            {memberCount}
                          </div>
                        )}
                        {overflowCount > 0 && (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#EFECE6] text-[10px] font-semibold text-[#6B655E]">
                            +{overflowCount}
                          </div>
                        )}
                      </div>
                      <span className="text-xs text-[#6B655E]">
                        {memberCount} {memberCount === 1 ? 'traveler' : 'travelers'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>

      {/* Create New Trip Modal (Mobile Bottom-Sheet -> Desktop Centered) */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/40 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-trip-title"
          >
            <motion.div
              initial={{ y: 48, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 48, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="w-full max-w-lg rounded-t-3xl border border-[#E8E2D9] bg-white p-6 shadow-xl sm:rounded-2xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2DBD0] sm:hidden" />

              <div className="mb-5 flex items-center justify-between">
                <div>
                  <h2 id="create-trip-title" className="font-display text-xl font-bold text-[#1C1917]">
                    New Trip
                  </h2>
                  <p className="text-xs text-[#6B655E]">
                    Add your route, dates, and preferred currency.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-lg p-1.5 text-[#6B655E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                  aria-label="Close modal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {createError && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#F2C9C2] bg-[#FDF2F0] p-3 text-sm text-[#9E2A1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
                  <span>{createError}</span>
                </div>
              )}

              <form onSubmit={handleCreateTrip} className="space-y-4">
                <div>
                  <label
                    htmlFor="trip-name"
                    className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                  >
                    Trip Name
                  </label>
                  <input
                    id="trip-name"
                    type="text"
                    required
                    value={tripName}
                    onChange={(e) => setTripName(e.target.value)}
                    placeholder="Goa Winter Escape"
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="trip-origin"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      Origin
                    </label>
                    <input
                      id="trip-origin"
                      type="text"
                      required
                      value={origin}
                      onChange={(e) => setOrigin(e.target.value)}
                      placeholder="Mumbai"
                      className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="trip-destination"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      Destination
                    </label>
                    <input
                      id="trip-destination"
                      type="text"
                      required
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="Goa"
                      className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="trip-start"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      Start Date
                    </label>
                    <input
                      id="trip-start"
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="trip-end"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      End Date
                    </label>
                    <input
                      id="trip-end"
                      type="date"
                      required
                      min={startDate}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                    />
                  </div>
                </div>

                {/* Currency Selector Pills */}
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-[#1C1917]">
                    Base Currency
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {CURRENCY_OPTIONS.map((opt) => {
                      const selected = currency === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => setCurrency(opt.code)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                            selected
                              ? 'border-[#D95D39] bg-[#FDF1ED] text-[#D95D39]'
                              : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] hover:text-[#1C1917]'
                          }`}
                        >
                          <span>{opt.code}</span>
                          <span>{opt.symbol}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    disabled={creating}
                    className="rounded-xl border border-[#E8E2D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#6B655E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#D95D39] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Create Trip</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
