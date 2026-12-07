import { useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bike,
  Bus,
  Calendar,
  Car,
  Check,
  Clock,
  Footprints,
  Loader2,
  MapPin,
  Pencil,
  Plane,
  Plus,
  StickyNote,
  TrainFront,
  Trash2,
  X,
} from 'lucide-react';
import { doc, runTransaction } from 'firebase/firestore';
import { db } from '../firebase';
import { createStopId, formatDate } from '../utils/tripUtils';

const TRAVEL_MODES = [
  { id: 'car', label: 'Car / Cab', shortLabel: 'Car / Cab', icon: Car },
  { id: 'bus', label: 'Bus', shortLabel: 'Bus', icon: Bus },
  { id: 'train', label: 'Train', shortLabel: 'Train', icon: TrainFront },
  { id: 'flight', label: 'Flight', shortLabel: 'Flight', icon: Plane },
  { id: 'bike', label: 'Bike / Two-wheeler', shortLabel: 'Bike', icon: Bike },
  { id: 'walking', label: 'Walking', shortLabel: 'Walking', icon: Footprints },
];

const TRAVEL_MODE_MAP = Object.fromEntries(TRAVEL_MODES.map((m) => [m.id, m]));

function getTravelModeMeta(modeId) {
  return TRAVEL_MODE_MAP[modeId] || TRAVEL_MODE_MAP.car;
}

/**
 * Ensures last stop has travelModeToNext: null and every prior stop has a valid mode.
 */
function normalizeStops(stops) {
  return stops.map((stop, idx) => {
    const isLast = idx === stops.length - 1;
    const validMode = TRAVEL_MODE_MAP[stop.travelModeToNext]
      ? stop.travelModeToNext
      : 'car';
    return {
      ...stop,
      travelModeToNext: isLast ? null : validMode,
    };
  });
}

/**
 * Formats either YYYY-MM-DD or YYYY-MM-DDTHH:mm cleanly for timeline display.
 */
function formatStopDateTime(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDate(value);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Converts YYYY-MM-DD or YYYY-MM-DDTHH:mm to a valid <input type="datetime-local"> value.
 */
function toDateTimeLocalValue(value, defaultTime = '09:00') {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return `${value}T${defaultTime}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return value.slice(0, 16);
  }
  return '';
}

function getStopBadgeLabel(index, total) {
  if (index === 0) return 'Origin';
  if (index === total - 1) return 'Destination';
  return `Stop ${index + 1}`;
}

export default function RouteTab({ trip }) {
  const stops = Array.isArray(trip?.stops) ? trip.stops : [];

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [openConnectorId, setOpenConnectorId] = useState('');

  // Modal state for Add / Insert / Edit Stop
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('add'); // 'add' | 'insert' | 'edit'
  const [targetStopId, setTargetStopId] = useState(''); // stop being edited or stop to insert after
  const [stopName, setStopName] = useState('');
  const [arrivalDate, setArrivalDate] = useState('');
  const [departureDate, setDepartureDate] = useState('');
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  const [travelModeToNext, setTravelModeToNext] = useState('car');
  const [formError, setFormError] = useState('');

  async function mutateStops(updaterFn) {
    setError('');
    setSaving(true);
    try {
      const tripRef = doc(db, 'trips', trip.id);
      await runTransaction(db, async (transaction) => {
        const snap = await transaction.get(tripRef);
        if (!snap.exists()) {
          throw new Error('This trip no longer exists.');
        }
        const currentData = snap.data();
        const currentStops = Array.isArray(currentData.stops) ? [...currentData.stops] : [];
        const nextStops = updaterFn(currentStops);
        const normalized = normalizeStops(nextStops);
        transaction.update(tripRef, { stops: normalized });
      });
    } catch (err) {
      console.error('Failed to update route stops:', err);
      setError(err?.message || 'Could not save route changes. Please try again.');
      throw err;
    } finally {
      setSaving(false);
    }
  }

  function openAddStopModal() {
    setModalMode('add');
    setTargetStopId('');
    setStopName('');
    setArrivalDate('');
    setDepartureDate('');
    setDuration('');
    setNotes('');
    setTravelModeToNext('car');
    setFormError('');
    setModalOpen(true);
  }

  function openInsertAfterModal(afterStopId) {
    setModalMode('insert');
    setTargetStopId(afterStopId);
    setStopName('');
    setArrivalDate('');
    setDepartureDate('');
    setDuration('');
    setNotes('');
    setTravelModeToNext('car');
    setFormError('');
    setModalOpen(true);
  }

  function openEditStopModal(stop) {
    setModalMode('edit');
    setTargetStopId(stop.id);
    setStopName(stop.name || '');
    setArrivalDate(toDateTimeLocalValue(stop.arrivalDate, '09:00'));
    setDepartureDate(toDateTimeLocalValue(stop.departureDate, '18:00'));
    setDuration(stop.duration || '');
    setNotes(stop.notes || '');
    setTravelModeToNext(stop.travelModeToNext || 'car');
    setFormError('');
    setModalOpen(true);
  }

  async function handleSaveStop(e) {
    e.preventDefault();
    setFormError('');

    const trimmedName = stopName.trim();
    if (!trimmedName) {
      setFormError('Stop Name is required.');
      return;
    }

    if (arrivalDate && departureDate && departureDate < arrivalDate) {
      setFormError('Departure date/time cannot be earlier than arrival date/time.');
      return;
    }

    try {
      if (modalMode === 'edit') {
        await mutateStops((currentStops) =>
          currentStops.map((s) =>
            s.id === targetStopId
              ? {
                  ...s,
                  name: trimmedName,
                  arrivalDate,
                  departureDate,
                  duration: duration.trim(),
                  notes: notes.trim(),
                  travelModeToNext,
                }
              : s
          )
        );
      } else if (modalMode === 'insert') {
        const newStop = {
          id: createStopId(),
          name: trimmedName,
          arrivalDate,
          departureDate,
          duration: duration.trim(),
          notes: notes.trim(),
          travelModeToNext: travelModeToNext || 'car',
        };
        await mutateStops((currentStops) => {
          const idx = currentStops.findIndex((s) => s.id === targetStopId);
          if (idx === -1) {
            return [...currentStops, newStop];
          }
          const updated = [...currentStops];
          updated.splice(idx + 1, 0, newStop);
          return updated;
        });
      } else {
        const newStop = {
          id: createStopId(),
          name: trimmedName,
          arrivalDate,
          departureDate,
          duration: duration.trim(),
          notes: notes.trim(),
          travelModeToNext: travelModeToNext || 'car',
        };
        await mutateStops((currentStops) => [...currentStops, newStop]);
      }
      setModalOpen(false);
    } catch {
      // Error banner already updated in mutateStops
    }
  }

  async function handleMoveStop(stopId, direction) {
    await mutateStops((currentStops) => {
      const idx = currentStops.findIndex((s) => s.id === stopId);
      if (idx === -1) return currentStops;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= currentStops.length) return currentStops;

      const updated = [...currentStops];
      const [moved] = updated.splice(idx, 1);
      updated.splice(targetIdx, 0, moved);
      return updated;
    });
  }

  async function handleDeleteStop(stopId) {
    if (stops.length <= 2) return;
    await mutateStops((currentStops) => {
      if (currentStops.length <= 2) {
        throw new Error('A route must have at least an Origin and a Destination.');
      }
      return currentStops.filter((s) => s.id !== stopId);
    });
  }

  async function handleChangeTravelMode(stopId, nextMode) {
    setOpenConnectorId('');
    await mutateStops((currentStops) =>
      currentStops.map((s) =>
        s.id === stopId ? { ...s, travelModeToNext: nextMode } : s
      )
    );
  }

  const editingIndex =
    modalMode === 'edit' ? stops.findIndex((s) => s.id === targetStopId) : -1;
  const isEditingLastStop =
    modalMode === 'edit' && editingIndex !== -1 && editingIndex === stops.length - 1;
  const isAppendingLastStop = modalMode === 'add';

  return (
    <div className="space-y-5">
      {/* Top Route Controls Bar */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8E2D9] bg-white px-4 py-3.5 shadow-sm sm:px-5">
        <div className="flex items-center gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#1C1917] sm:text-lg">
              Itinerary Route ({stops.length} {stops.length === 1 ? 'stop' : 'stops'})
            </h2>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6B655E]">
              {saving ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin text-[#D95D39]" />
                  <span className="font-medium text-[#D95D39]">Saving changes...</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-[#D95D39]" />
                  <span>Synced live</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddStopModal}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Plus className="h-4 w-4" />
          <span>Add Stop</span>
        </button>
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-4 text-sm text-[#9E2A1C]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
          <span>{error}</span>
        </div>
      )}

      {/* Vertical Travel Timeline */}
      {stops.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC2] bg-white px-6 py-14 text-center shadow-sm">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E8D8] text-[#8C5A2B]">
            <MapPin className="h-6 w-6" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#1C1917]">No stops yet</h3>
          <p className="mt-1 max-w-xs text-sm text-[#6B655E]">
            Add your first stop to start mapping out your trip timeline.
          </p>
          <button
            type="button"
            onClick={openAddStopModal}
            className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#C24B29]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Stop</span>
          </button>
        </div>
      ) : (
        <div className="relative">
          {stops.map((stop, index) => {
            const isFirst = index === 0;
            const isLast = index === stops.length - 1;
            const canDelete = stops.length > 2;
            const badgeLabel = getStopBadgeLabel(index, stops.length);
            const arrivalFormatted = formatStopDateTime(stop.arrivalDate);
            const departureFormatted = formatStopDateTime(stop.departureDate);
            const modeMeta = getTravelModeMeta(stop.travelModeToNext);
            const ModeIcon = modeMeta.icon;
            const isSelectorOpen = openConnectorId === stop.id;

            return (
              <div key={stop.id}>
                {/* Stop Card Row */}
                <div className="relative flex gap-3 sm:gap-4">
                  {/* Left Timeline Rail & Pin */}
                  <div className="flex flex-col items-center">
                    <div className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#D95D39] font-display text-xs font-bold text-white shadow-sm">
                      {index + 1}
                    </div>
                    {!isLast && (
                      <div className="w-0.5 flex-1 border-l-2 border-dashed border-[#D6CEC2]" />
                    )}
                  </div>

                  {/* Stop Card */}
                  <div className="mb-1 flex-1 rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                              isFirst || isLast
                                ? 'bg-[#FDF1ED] text-[#D95D39]'
                                : 'bg-[#F3E8D8] text-[#8C5A2B]'
                            }`}
                          >
                            {badgeLabel}
                          </span>
                          {stop.duration && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#F3E8D8] px-2.5 py-0.5 text-[11px] font-semibold text-[#8C5A2B]">
                              <Clock className="h-3 w-3" />
                              {stop.duration}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1.5 font-display text-lg font-bold text-[#1C1917]">
                          {stop.name}
                        </h3>
                      </div>

                      {/* Stop Action Buttons */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveStop(stop.id, 'up')}
                          disabled={isFirst || saving}
                          title="Move stop up"
                          aria-label={`Move ${stop.name} up`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] transition-colors hover:bg-[#F3E8D8] hover:text-[#1C1917] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveStop(stop.id, 'down')}
                          disabled={isLast || saving}
                          title="Move stop down"
                          aria-label={`Move ${stop.name} down`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] transition-colors hover:bg-[#F3E8D8] hover:text-[#1C1917] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditStopModal(stop)}
                          disabled={saving}
                          title="Edit stop"
                          aria-label={`Edit ${stop.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] transition-colors hover:border-[#D95D39]/40 hover:bg-[#FDF1ED] hover:text-[#D95D39] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStop(stop.id)}
                          disabled={!canDelete || saving}
                          title={
                            canDelete
                              ? 'Delete stop'
                              : 'Minimum 2 stops (Origin & Destination) required'
                          }
                          aria-label={`Delete ${stop.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] transition-colors hover:border-[#F2C9C2] hover:bg-[#FDF2F0] hover:text-[#B83A2D] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Dates & Notes */}
                    {(arrivalFormatted || departureFormatted) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6B655E]">
                        <Calendar className="h-3.5 w-3.5 shrink-0 text-[#8C5A2B]" />
                        <span>{arrivalFormatted || 'Arrival TBD'}</span>
                        <span className="text-[#D95D39]">→</span>
                        <span>{departureFormatted || 'Departure TBD'}</span>
                      </div>
                    )}

                    {stop.notes && (
                      <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] px-3 py-2 text-xs text-[#6B655E]">
                        <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#8C5A2B]" />
                        <p className="leading-relaxed text-[#1C1917]">{stop.notes}</p>
                      </div>
                    )}

                    {!canDelete && (
                      <p className="mt-2.5 text-[11px] text-[#6B655E]">
                        At least 2 stops are required on a route.
                      </p>
                    )}
                  </div>
                </div>

                {/* Interactive Connector Between Stop i and Stop i + 1 */}
                {!isLast && (
                  <div className="relative flex gap-3 sm:gap-4">
                    {/* Continuous Vertical Dashed Line */}
                    <div className="flex w-9 shrink-0 justify-center">
                      <div className="h-full min-h-[4.25rem] border-l-2 border-dashed border-[#D6CEC2]" />
                    </div>

                    {/* Connector Controls */}
                    <div className="flex flex-1 flex-col justify-center py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Travel Mode Selector Pill */}
                        <button
                          type="button"
                          onClick={() =>
                            setOpenConnectorId(isSelectorOpen ? '' : stop.id)
                          }
                          disabled={saving}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold shadow-sm transition-colors ${
                            isSelectorOpen
                              ? 'border-[#D95D39] bg-[#FDF1ED] text-[#D95D39]'
                              : 'border-[#E8E2D9] bg-white text-[#1C1917] hover:border-[#D6CEC2] hover:bg-[#FAF8F5]'
                          }`}
                        >
                          <ModeIcon className="h-3.5 w-3.5 text-[#D95D39]" />
                          <span>{modeMeta.label}</span>
                        </button>

                        {/* "+ Add Stop Here" Button */}
                        <button
                          type="button"
                          onClick={() => openInsertAfterModal(stop.id)}
                          disabled={saving}
                          className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#D6CEC2] bg-[#FAF8F5] px-3 py-1.5 text-xs font-semibold text-[#6B655E] transition-colors hover:border-[#D95D39] hover:bg-[#FDF1ED] hover:text-[#D95D39] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add Stop Here</span>
                        </button>
                      </div>

                      {/* Quick-Select Travel Mode Popover Pill Bar */}
                      {isSelectorOpen && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5 rounded-2xl border border-[#E8E2D9] bg-white p-2.5 shadow-sm">
                          {TRAVEL_MODES.map((mode) => {
                            const Icon = mode.icon;
                            const isCurrent =
                              (stop.travelModeToNext || 'car') === mode.id;
                            return (
                              <button
                                key={mode.id}
                                type="button"
                                onClick={() => handleChangeTravelMode(stop.id, mode.id)}
                                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  isCurrent
                                    ? 'bg-[#D95D39] text-white'
                                    : 'bg-[#FAF8F5] text-[#6B655E] hover:bg-[#F3E8D8] hover:text-[#8C5A2B]'
                                }`}
                              >
                                <Icon className="h-3.5 w-3.5" />
                                <span>{mode.label}</span>
                                {isCurrent && <Check className="h-3 w-3" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Bottom "+ Add Stop" Action */}
          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={openAddStopModal}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl border border-dashed border-[#D95D39]/50 bg-white px-5 py-2.5 text-sm font-semibold text-[#D95D39] shadow-sm transition-colors hover:bg-[#FDF1ED] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Add Stop to Route</span>
            </button>
          </div>
        </div>
      )}

      {/* Add / Edit Stop Mobile Bottom-Sheet Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="stop-modal-title"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-[#E8E2D9] bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2DBD0] sm:hidden" />

            <div className="mb-5 flex items-center justify-between">
              <div>
                <h2 id="stop-modal-title" className="font-display text-xl font-bold text-[#1C1917]">
                  {modalMode === 'edit'
                    ? 'Edit Stop'
                    : modalMode === 'insert'
                      ? 'Insert Stop'
                      : 'Add Stop'}
                </h2>
                <p className="text-xs text-[#6B655E]">
                  {modalMode === 'insert'
                    ? 'Insert a stop directly between these two route legs.'
                    : 'Update stop details, schedule, and notes.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#6B655E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[#F2C9C2] bg-[#FDF2F0] p-3 text-sm text-[#9E2A1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleSaveStop} className="space-y-4">
              <div>
                <label
                  htmlFor="stop-name"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Stop Name
                </label>
                <input
                  id="stop-name"
                  type="text"
                  required
                  value={stopName}
                  onChange={(e) => setStopName(e.target.value)}
                  placeholder="Ajmer"
                  className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="stop-arrival"
                    className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                  >
                    Arrival Date &amp; Time
                  </label>
                  <input
                    id="stop-arrival"
                    type="datetime-local"
                    value={arrivalDate}
                    onChange={(e) => setArrivalDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  />
                </div>

                <div>
                  <label
                    htmlFor="stop-departure"
                    className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                  >
                    Departure Date &amp; Time
                  </label>
                  <input
                    id="stop-departure"
                    type="datetime-local"
                    value={departureDate}
                    min={arrivalDate || undefined}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3 py-2.5 text-sm text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="stop-duration"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Duration of Stay
                </label>
                <input
                  id="stop-duration"
                  type="text"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  placeholder="e.g. 1 Night or 5 hours"
                  className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="stop-notes"
                  className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                >
                  Notes
                </label>
                <textarea
                  id="stop-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Check-in at Zostel, visit Hawa Mahal..."
                  className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                />
              </div>

              {!isEditingLastStop && !isAppendingLastStop && (
                <div>
                  <span className="mb-2 block text-sm font-medium text-[#1C1917]">
                    Travel Mode to Next Stop
                  </span>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {TRAVEL_MODES.map((mode) => {
                      const Icon = mode.icon;
                      const selected = travelModeToNext === mode.id;
                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => setTravelModeToNext(mode.id)}
                          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-[#D95D39] bg-[#FDF1ED] text-[#D95D39]'
                              : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] hover:text-[#1C1917]'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{mode.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="rounded-xl border border-[#E8E2D9] bg-white px-4 py-2.5 text-sm font-semibold text-[#6B655E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#D95D39] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {modalMode === 'edit' ? 'Save Changes' : 'Save Stop'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
