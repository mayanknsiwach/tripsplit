import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Loader2,
  Pencil,
  Plus,
  Receipt,
  ShoppingBag,
  Tag,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  calculateEqualSplits,
  calculateLiveBalances,
  formatMoney,
  fromCents,
  getMemberEligibility,
  toCents,
  validateExactSplits,
} from '../utils/expenseMath';
import { CURRENCY_SYMBOLS, formatDate, getTodayDateString } from '../utils/tripUtils';

const CATEGORIES = [
  { id: 'stay', label: 'Stay', icon: BedDouble },
  { id: 'food', label: 'Food', icon: Utensils },
  { id: 'transport', label: 'Transport', icon: Car },
  { id: 'activities', label: 'Activities', icon: Compass },
  { id: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { id: 'other', label: 'Other', icon: Tag },
];

const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

function getCategoryMeta(id) {
  return CATEGORY_MAP[id] || CATEGORY_MAP.other;
}

function getInitials(name, email) {
  const source = (name || email || 'T').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function ExpensesTab({ trip, currentUser }) {
  const members = useMemo(
    () => (Array.isArray(trip?.members) ? trip.members : []),
    [trip?.members]
  );
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.uid, m])),
    [members]
  );
  const currentMember = memberMap.get(currentUser?.uid);
  const isAdmin = currentMember?.role === 'admin';
  const isTripClosed = trip?.status === 'closed';
  const currency = trip?.currency || 'INR';
  const currencySymbol = CURRENCY_SYMBOLS[currency] || '';

  // Expenses real-time state
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Filter & UI state
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [expandedExpenseId, setExpandedExpenseId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [actionError, setActionError] = useState('');

  // Modal state (Add / Edit)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState('');
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayDateString());
  const [isFixedCost, setIsFixedCost] = useState(false);
  const [category, setCategory] = useState('food');
  const [paidBy, setPaidBy] = useState(currentUser?.uid || '');
  const [splitType, setSplitType] = useState('equal'); // 'equal' | 'exact'
  const [selectedUids, setSelectedUids] = useState([]);
  const [exactSplitsMap, setExactSplitsMap] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (!trip?.id) return;

    setLoading(true);
    setLoadError('');

    const expensesRef = collection(db, 'trips', trip.id, 'expenses');
    const unsubscribe = onSnapshot(
      expensesRef,
      (snapshot) => {
        const list = snapshot.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));

        list.sort((a, b) => {
          const dateCompare = (b.date || '').localeCompare(a.date || '');
          if (dateCompare !== 0) return dateCompare;
          const aTime = a.createdAt?.toMillis ? a.createdAt.toMillis() : Date.now();
          const bTime = b.createdAt?.toMillis ? b.createdAt.toMillis() : Date.now();
          return bTime - aTime;
        });

        setExpenses(list);
        setLoading(false);
      },
      (err) => {
        console.error('Error subscribing to expenses:', err);
        setLoadError('Unable to load expenses. Please check your permissions and connection.');
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [trip?.id]);

  // Derived totals & balances
  const totalTripSpend = useMemo(() => {
    const totalCents = expenses.reduce((sum, exp) => sum + toCents(exp.amount), 0);
    return fromCents(totalCents);
  }, [expenses]);

  const liveBalances = useMemo(
    () => calculateLiveBalances(members, expenses),
    [members, expenses]
  );

  const filteredExpenses = useMemo(() => {
    if (categoryFilter === 'all') return expenses;
    return expenses.filter((exp) => exp.category === categoryFilter);
  }, [expenses, categoryFilter]);

  function getEligibleUidsFor(dateVal, fixedVal) {
    return members
      .filter((m) => getMemberEligibility(m, dateVal, fixedVal).eligible)
      .map((m) => m.uid);
  }

  function openAddModal() {
    if (isTripClosed) return;
    const today = getTodayDateString();
    const defaultPaidBy = memberMap.has(currentUser?.uid)
      ? currentUser.uid
      : members[0]?.uid || currentUser?.uid || '';

    setEditingExpenseId('');
    setTitle('');
    setAmountInput('');
    setExpenseDate(today);
    setIsFixedCost(false);
    setCategory('food');
    setPaidBy(defaultPaidBy);
    setSplitType('equal');
    setSelectedUids(getEligibleUidsFor(today, false));
    setExactSplitsMap({});
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(expense) {
    if (isTripClosed) return;
    const savedSplits = Array.isArray(expense.splits) ? expense.splits : [];
    const savedUids = savedSplits.map((s) => s.uid);
    const savedExactMap = {};
    for (const s of savedSplits) {
      savedExactMap[s.uid] = String(s.amount ?? '');
    }

    setEditingExpenseId(expense.id);
    setTitle(expense.title || '');
    setAmountInput(String(expense.amount ?? ''));
    setExpenseDate(expense.date || getTodayDateString());
    setIsFixedCost(Boolean(expense.isFixedCost));
    setCategory(expense.category || 'other');
    setPaidBy(expense.paidBy || members[0]?.uid || '');
    setSplitType(expense.splitType === 'exact' ? 'exact' : 'equal');
    setSelectedUids(savedUids);
    setExactSplitsMap(savedExactMap);
    setFormError('');
    setModalOpen(true);
  }

  // Only auto-update eligible selections when creating a NEW expense
  function handleModalDateChange(nextDate) {
    setExpenseDate(nextDate);
    if (!editingExpenseId) {
      setSelectedUids(getEligibleUidsFor(nextDate, isFixedCost));
    }
  }

  function handleFixedCostToggle() {
    const nextFixed = !isFixedCost;
    setIsFixedCost(nextFixed);
    if (!editingExpenseId) {
      setSelectedUids(getEligibleUidsFor(expenseDate, nextFixed));
    }
  }

  function handleToggleMember(uid, eligible) {
    if (!eligible && !isAdmin) return;
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  }

  function handleSelectEligible() {
    setSelectedUids(getEligibleUidsFor(expenseDate, isFixedCost));
  }

  function handleClearSelection() {
    setSelectedUids([]);
  }

  const parsedAmount = fromCents(toCents(amountInput));
  const equalPreviewSplits = useMemo(
    () => calculateEqualSplits(parsedAmount, selectedUids),
    [parsedAmount, selectedUids]
  );
  const equalPreviewMap = useMemo(
    () => new Map(equalPreviewSplits.map((s) => [s.uid, s.amount])),
    [equalPreviewSplits]
  );

  const exactValidation = useMemo(
    () => validateExactSplits(parsedAmount, exactSplitsMap, selectedUids),
    [parsedAmount, exactSplitsMap, selectedUids]
  );

  const canSubmit =
    title.trim().length > 0 &&
    toCents(parsedAmount) > 0 &&
    Boolean(expenseDate) &&
    Boolean(paidBy) &&
    selectedUids.length > 0 &&
    (splitType === 'equal' || exactValidation.isValid);

  async function handleSaveExpense(e) {
    e.preventDefault();
    setFormError('');

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Please enter an expense title.');
      return;
    }

    const totalCents = toCents(amountInput);
    if (totalCents <= 0) {
      setFormError('Amount must be greater than zero.');
      return;
    }

    if (!expenseDate) {
      setFormError('Please select an expense date.');
      return;
    }

    if (!paidBy) {
      setFormError('Please select who paid for this expense.');
      return;
    }

    if (selectedUids.length === 0) {
      setFormError('Select at least one member to split this expense.');
      return;
    }

    // Order splits consistently according to trip.members order
    const orderedSelectedUids = members
      .map((m) => m.uid)
      .filter((uid) => selectedUids.includes(uid));

    let finalSplits = [];
    if (splitType === 'equal') {
      finalSplits = calculateEqualSplits(fromCents(totalCents), orderedSelectedUids);
    } else {
      const check = validateExactSplits(
        fromCents(totalCents),
        exactSplitsMap,
        orderedSelectedUids
      );
      if (!check.isValid) {
        setFormError('Exact split amounts must sum to the total expense amount.');
        return;
      }
      finalSplits = orderedSelectedUids.map((uid) => ({
        uid,
        amount: fromCents(toCents(exactSplitsMap[uid])),
      }));
    }

    setSaving(true);
    try {
      const payload = {
        title: trimmedTitle,
        amount: fromCents(totalCents),
        category,
        date: expenseDate,
        isFixedCost: Boolean(isFixedCost),
        paidBy,
        splitType,
        splits: finalSplits,
      };

      if (editingExpenseId) {
        await updateDoc(
          doc(db, 'trips', trip.id, 'expenses', editingExpenseId),
          payload
        );
      } else {
        await addDoc(collection(db, 'trips', trip.id, 'expenses'), {
          ...payload,
          createdBy: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      }

      setModalOpen(false);
    } catch (err) {
      console.error('Failed to save expense:', err);
      setFormError(err?.message || 'Could not save expense. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteExpense(expenseId) {
    setActionError('');
    setDeletingId(expenseId);
    try {
      await deleteDoc(doc(db, 'trips', trip.id, 'expenses', expenseId));
      setConfirmDeleteId('');
      if (expandedExpenseId === expenseId) {
        setExpandedExpenseId('');
      }
    } catch (err) {
      console.error('Failed to delete expense:', err);
      setActionError(err?.message || 'Could not delete expense. Please try again.');
    } finally {
      setDeletingId('');
    }
  }

  return (
    <div className="space-y-5">
      {/* A. Live Balances Summary Card */}
      <section className="rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8E2D9] pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6B655E]">
              Total Trip Spend
            </p>
            <div className="mt-1 flex items-baseline gap-2.5">
              <span className="font-display text-3xl font-bold tabular-nums tracking-tight text-[#1C1917]">
                {formatMoney(totalTripSpend, currency)}
              </span>
              <span className="rounded-full bg-[#F3E8D8] px-2.5 py-0.5 text-xs font-semibold text-[#8C5A2B]">
                {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-end gap-1">
            <button
              type="button"
              onClick={openAddModal}
              disabled={isTripClosed}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:bg-[#D6CEC2] disabled:text-[#6B655E]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Expense</span>
            </button>
            {isTripClosed && (
              <span className="text-xs font-medium text-[#6B655E]">Trip is closed</span>
            )}
          </div>
        </div>

        {/* Member Balance List */}
        <div className="mt-4 space-y-2.5">
          {liveBalances.map((item) => {
            const member = memberMap.get(item.uid);
            const isPositive = toCents(item.netBalance) > 0;
            const isNegative = toCents(item.netBalance) < 0;

            return (
              <div
                key={item.uid}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F3E8D8] text-xs font-bold text-[#8C5A2B]">
                    {getInitials(item.name, member?.email)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-[#1C1917]">
                        {item.name}
                      </span>
                      {item.status === 'left' && (
                        <span className="rounded-full bg-[#EFECE6] px-2 py-0.5 text-[10px] font-semibold text-[#6B655E]">
                          Left
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] tabular-nums text-[#6B655E]">
                      Paid {formatMoney(item.totalPaid, currency)} • Share{' '}
                      {formatMoney(item.totalConsumed, currency)}
                    </p>
                  </div>
                </div>

                {isPositive ? (
                  <span className="shrink-0 rounded-full bg-[#ECFDF5] px-3 py-1 text-xs font-semibold tabular-nums text-[#2E7D5B]">
                    Gets back {formatMoney(item.netBalance, currency)}
                  </span>
                ) : isNegative ? (
                  <span className="shrink-0 rounded-full bg-[#FFF7ED] px-3 py-1 text-xs font-semibold tabular-nums text-[#C2410C]">
                    Owes {formatMoney(Math.abs(item.netBalance), currency)}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-[#EFECE6] px-3 py-1 text-xs font-semibold text-[#6B655E]">
                    Settled
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {(loadError || actionError) && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-4 text-sm text-[#9E2A1C]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
          <span>{loadError || actionError}</span>
        </div>
      )}

      {/* C. Filterable Expense History List */}
      <section className="space-y-3">
        {/* Horizontal Scrollable Category Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`inline-flex shrink-0 items-center rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              categoryFilter === 'all'
                ? 'border-[#D95D39] bg-[#D95D39] text-white'
                : 'border-[#E8E2D9] bg-white text-[#6B655E] hover:text-[#1C1917]'
            }`}
          >
            All ({expenses.length})
          </button>

          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            const selected = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  selected
                    ? 'border-[#D95D39] bg-[#D95D39] text-white'
                    : 'border-[#E8E2D9] bg-white text-[#6B655E] hover:text-[#1C1917]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{cat.label}</span>
              </button>
            );
          })}
        </div>

        {/* Loading / Empty / Expense Cards */}
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E8E2D9] bg-white py-14 shadow-sm">
            <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
            <p className="mt-3 text-sm font-medium text-[#6B655E]">Loading expenses...</p>
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC2] bg-white px-6 py-14 text-center shadow-sm">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E8D8] text-[#8C5A2B]">
              <Receipt className="h-6 w-6" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#1C1917]">
              {expenses.length === 0 ? 'No expenses logged yet' : 'No matching expenses'}
            </h3>
            <p className="mt-1 max-w-xs text-sm text-[#6B655E]">
              {expenses.length === 0
                ? 'Log your first hotel booking, meal, or ride to track who owes what.'
                : 'Try another category filter or add a new expense.'}
            </p>
            {expenses.length === 0 && !isTripClosed && (
              <button
                type="button"
                onClick={openAddModal}
                className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#C24B29]"
              >
                <Plus className="h-4 w-4" />
                <span>Add Expense</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredExpenses.map((exp) => {
              const catMeta = getCategoryMeta(exp.category);
              const CatIcon = catMeta.icon;
              const payer = memberMap.get(exp.paidBy);
              const payerName = payer?.name || payer?.email || 'Traveler';
              const splits = Array.isArray(exp.splits) ? exp.splits : [];
              const isExpanded = expandedExpenseId === exp.id;
              const canModify =
                !isTripClosed &&
                (exp.createdBy === currentUser?.uid || isAdmin);
              const isConfirmingDelete = confirmDeleteId === exp.id;
              const isDeleting = deletingId === exp.id;

              return (
                <div
                  key={exp.id}
                  className="overflow-hidden rounded-2xl border border-[#E8E2D9] bg-white shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedExpenseId(isExpanded ? '' : exp.id)
                    }
                    className="flex w-full items-start justify-between gap-3 p-4 text-left transition-colors hover:bg-[#FCFBF9] sm:p-5"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3E8D8] text-[#8C5A2B]">
                        <CatIcon className="h-5 w-5" />
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate font-display text-base font-bold text-[#1C1917]">
                            {exp.title}
                          </h3>
                          {exp.isFixedCost && (
                            <span className="rounded-full bg-[#F3E8D8] px-2 py-0.5 text-[10px] font-semibold text-[#8C5A2B]">
                              Fixed Cost
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 text-xs text-[#6B655E]">
                          {formatDate(exp.date)} • {catMeta.label}
                        </p>

                        <p className="mt-1 text-xs font-medium text-[#6B655E]">
                          Paid by{' '}
                          <span className="text-[#1C1917]">{payerName}</span> • Split among{' '}
                          {splits.length}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <span className="font-display text-base font-bold tabular-nums text-[#1C1917] sm:text-lg">
                        {formatMoney(exp.amount, currency)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B655E]">
                        <span>{isExpanded ? 'Hide split' : 'Details'}</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                    </div>
                  </button>

                  {/* Expanded Breakdown & Actions */}
                  {isExpanded && (
                    <div className="border-t border-dashed border-[#E2DBD0] bg-[#FAF8F5] px-4 py-3.5 sm:px-5">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#6B655E]">
                        Split Breakdown ({exp.splitType === 'exact' ? 'Exact Amounts' : 'Equal Split'})
                      </p>

                      <div className="flex flex-wrap gap-2">
                        {splits.map((s) => {
                          const m = memberMap.get(s.uid);
                          const mName = m?.name || m?.email || 'Traveler';
                          return (
                            <span
                              key={s.uid}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E2D9] bg-white px-2.5 py-1 text-xs text-[#1C1917]"
                            >
                              <span className="font-medium">{mName}:</span>
                              <span className="font-semibold tabular-nums">
                                {formatMoney(s.amount, currency)}
                              </span>
                            </span>
                          );
                        })}
                      </div>

                      {canModify && (
                        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2 border-t border-[#E8E2D9] pt-3">
                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-[#9E2A1C]">
                                Delete this expense?
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteExpense(exp.id)}
                                disabled={isDeleting}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#B83A2D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#9E2A1C] disabled:opacity-60"
                              >
                                {isDeleting && <Loader2 className="h-3 w-3 animate-spin" />}
                                <span>Confirm Delete</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId('')}
                                disabled={isDeleting}
                                className="rounded-lg border border-[#E8E2D9] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#6B655E] hover:text-[#1C1917]"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(exp)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E8E2D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#1C1917] transition-colors hover:border-[#D95D39]/40 hover:text-[#D95D39]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(exp.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F2C9C2] bg-[#FDF2F0] px-3 py-1.5 text-xs font-semibold text-[#9E2A1C] transition-colors hover:bg-[#F9E3DF]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* B. Quick Add / Edit Expense Bottom-Sheet Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#E8E2D9] bg-white shadow-xl sm:rounded-2xl">
            {/* Sticky Modal Header */}
            <div className="border-b border-[#E8E2D9] px-5 pb-4 pt-4 sm:px-6">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2DBD0] sm:hidden" />
              <div className="flex items-center justify-between">
                <div>
                  <h2
                    id="expense-modal-title"
                    className="font-display text-xl font-bold text-[#1C1917]"
                  >
                    {editingExpenseId ? 'Edit Expense' : 'Add Expense'}
                  </h2>
                  <p className="text-xs text-[#6B655E]">
                    Log who paid and split fairly across trip members.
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
            </div>

            {/* Scrollable Form Body */}
            <form onSubmit={handleSaveExpense} className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {formError && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#F2C9C2] bg-[#FDF2F0] p-3 text-sm text-[#9E2A1C]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
                    <span>{formError}</span>
                  </div>
                )}

                {/* 1. Title */}
                <div>
                  <label
                    htmlFor="exp-title"
                    className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                  >
                    Title
                  </label>
                  <input
                    id="exp-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Jaipur Hotel Booking or Dinner"
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  />
                </div>

                {/* 2. Amount & 3. Date */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="exp-amount"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      Amount
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-display text-base font-bold text-[#6B655E]">
                        {currencySymbol}
                      </span>
                      <input
                        id="exp-amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        placeholder="0.00"
                        className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] py-2.5 pl-9 pr-3.5 font-display text-lg font-bold tabular-nums text-[#1C1917] placeholder:text-[#9A9288] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="exp-date"
                      className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                    >
                      Date
                    </label>
                    <input
                      id="exp-date"
                      type="date"
                      required
                      value={expenseDate}
                      onChange={(e) => handleModalDateChange(e.target.value)}
                      className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                    />
                  </div>
                </div>

                {/* 4. Upfront / Fixed Cost Toggle */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] p-3.5">
                  <div>
                    <p className="text-sm font-semibold text-[#1C1917]">
                      Upfront / Fixed Cost
                    </p>
                    <p className="text-xs text-[#6B655E]">
                      Hotel bookings, cabs, or tickets known in advance
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isFixedCost}
                    onClick={handleFixedCostToggle}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      isFixedCost ? 'bg-[#D95D39]' : 'bg-[#D6CEC2]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                        isFixedCost ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                {/* 5. Category */}
                <div>
                  <span className="mb-2 block text-sm font-medium text-[#1C1917]">
                    Category
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {CATEGORIES.map((cat) => {
                      const Icon = cat.icon;
                      const selected = category === cat.id;
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-colors ${
                            selected
                              ? 'border-[#D95D39] bg-[#FDF1ED] text-[#D95D39]'
                              : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#6B655E] hover:text-[#1C1917]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{cat.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 6. Paid By */}
                <div>
                  <label
                    htmlFor="exp-paid-by"
                    className="mb-1.5 block text-sm font-medium text-[#1C1917]"
                  >
                    Paid By
                  </label>
                  <select
                    id="exp-paid-by"
                    value={paidBy}
                    onChange={(e) => setPaidBy(e.target.value)}
                    className="w-full rounded-xl border border-[#E2DBD0] bg-[#FAF8F5] px-3.5 py-2.5 text-sm font-medium text-[#1C1917] focus:border-[#D95D39] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#D95D39]/15"
                  >
                    {members.map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.name || m.email || 'Traveler'}
                        {m.uid === currentUser?.uid ? ' (You)' : ''}
                        {m.status === 'left' ? ' — Left' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 7. Split Type Segmented Toggle */}
                <div>
                  <span className="mb-2 block text-sm font-medium text-[#1C1917]">
                    Split Type
                  </span>
                  <div className="grid grid-cols-2 rounded-xl border border-[#E8E2D9] bg-[#FAF8F5] p-1">
                    {[
                      { id: 'equal', label: 'Equal Split' },
                      { id: 'exact', label: 'Exact Amounts' },
                    ].map((opt) => {
                      const active = splitType === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSplitType(opt.id)}
                          className={`rounded-lg py-2 text-xs font-semibold transition-colors ${
                            active
                              ? 'bg-[#D95D39] text-white shadow-sm'
                              : 'text-[#6B655E] hover:text-[#1C1917]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 8. Split Among (Late-Joiner / Early-Leaver Smart Selection) */}
                <div>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#1C1917]">
                      Split Among ({selectedUids.length} selected)
                    </span>
                    <div className="flex items-center gap-3 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={handleSelectEligible}
                        className="text-[#D95D39] hover:underline"
                      >
                        Select Eligible
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className="text-[#6B655E] hover:text-[#1C1917] hover:underline"
                      >
                        Clear
                      </button>
                    </div>
                  </div>

                  {/* Exact Amounts Live Validation Bar */}
                  {splitType === 'exact' && (
                    <div
                      className={`mb-2.5 flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-semibold tabular-nums ${
                        exactValidation.isValid
                          ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#2E7D5B]'
                          : 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]'
                      }`}
                    >
                      <span>
                        {exactValidation.isValid
                          ? `Remaining: ${formatMoney(0, currency)}`
                          : exactValidation.remaining > 0
                            ? `${formatMoney(exactValidation.remaining, currency)} remaining`
                            : `Over by ${formatMoney(Math.abs(exactValidation.remaining), currency)}`}
                      </span>
                      {exactValidation.isValid && <Check className="h-4 w-4" />}
                    </div>
                  )}

                  <div className="space-y-2">
                    {members.map((member) => {
                      const eligibility = getMemberEligibility(
                        member,
                        expenseDate,
                        isFixedCost
                      );
                      const isChecked = selectedUids.includes(member.uid);
                      const disabled = !eligibility.eligible && !isAdmin;
                      const equalShare = equalPreviewMap.get(member.uid) ?? 0;

                      return (
                        <div
                          key={member.uid}
                          className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors ${
                            isChecked
                              ? 'border-[#D95D39]/40 bg-[#FDF1ED]/40'
                              : 'border-[#E8E2D9] bg-[#FAF8F5]'
                          } ${disabled ? 'opacity-65' : ''}`}
                        >
                          <label
                            className={`flex min-w-0 flex-1 items-center gap-2.5 ${
                              disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={disabled}
                              onChange={() =>
                                handleToggleMember(member.uid, eligibility.eligible)
                              }
                              className="h-4 w-4 rounded border-[#D6CEC2] text-[#D95D39] accent-[#D95D39] focus:ring-[#D95D39]"
                            />

                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm font-medium text-[#1C1917]">
                                  {member.name || member.email || 'Traveler'}
                                </span>
                                {!eligibility.eligible && eligibility.reason && (
                                  <span className="rounded-full bg-[#F3E8D8] px-2 py-0.5 text-[10px] font-semibold text-[#8C5A2B]">
                                    {eligibility.reason}
                                  </span>
                                )}
                                {!eligibility.eligible && isAdmin && (
                                  <span className="rounded-full border border-[#D95D39]/30 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#D95D39]">
                                    Admin override
                                  </span>
                                )}
                              </div>
                            </div>
                          </label>

                          {/* Live Share Preview or Exact Input */}
                          {isChecked && splitType === 'equal' && (
                            <span className="shrink-0 text-xs font-bold tabular-nums text-[#1C1917]">
                              {formatMoney(equalShare, currency)}
                            </span>
                          )}

                          {isChecked && splitType === 'exact' && (
                            <div className="relative w-28 shrink-0">
                              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#6B655E]">
                                {currencySymbol}
                              </span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={exactSplitsMap[member.uid] ?? ''}
                                onChange={(e) =>
                                  setExactSplitsMap((prev) => ({
                                    ...prev,
                                    [member.uid]: e.target.value,
                                  }))
                                }
                                placeholder="0.00"
                                aria-label={`Exact amount for ${member.name || 'member'}`}
                                className="w-full rounded-lg border border-[#E2DBD0] bg-white py-1.5 pl-6 pr-2 text-right text-xs font-bold tabular-nums text-[#1C1917] focus:border-[#D95D39] focus:outline-none"
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Sticky Save Footer */}
              <div className="flex items-center justify-end gap-2.5 border-t border-[#E8E2D9] bg-white px-5 py-3.5 sm:px-6">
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
                  disabled={!canSubmit || saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#D95D39] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:cursor-not-allowed disabled:bg-[#D6CEC2] disabled:text-[#6B655E]"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>{editingExpenseId ? 'Save Changes' : 'Save Expense'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
