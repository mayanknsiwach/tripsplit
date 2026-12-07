import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  MessageSquareShare,
  PieChart as PieChartIcon,
  RotateCcw,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import {
  calculateLiveBalances,
  formatMoney,
  toCents,
} from '../utils/expenseMath';
import {
  CATEGORY_ANALYTICS_META,
  computeTripAnalytics,
  simplifyDebts,
} from '../utils/settlementMath';

function escapeCsvCell(value) {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function CustomCurrencyTooltip({ active, payload, label, currency }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-[#E8E2D9] bg-white px-3 py-2 text-xs shadow-sm">
      {label && <p className="mb-1 font-semibold text-[#1C1917]">{label}</p>}
      <div className="space-y-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-[#6B655E]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || '#D95D39' }}
              />
              {entry.name || entry.dataKey}:
            </span>
            <span className="font-semibold tabular-nums text-[#1C1917]">
              {formatMoney(entry.value, currency)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SettlementTab({ trip, currentUser }) {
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
  const isClosed = trip?.status === 'closed';
  const currency = trip?.currency || 'INR';
  const settledTransfers = useMemo(
    () => (Array.isArray(trip?.settledTransfers) ? trip.settledTransfers : []),
    [trip?.settledTransfers]
  );

  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Status & action UI state
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [togglingTransferId, setTogglingTransferId] = useState('');
  const [whatsappCopied, setWhatsappCopied] = useState(false);

  useEffect(() => {
    if (!trip?.id) return;

    setLoading(true);
    setError('');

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
        console.error('Error subscribing to expenses in settlement tab:', err);
        setError('Unable to load settlement analytics. Please check your permissions.');
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [trip?.id]);

  const balances = useMemo(
    () => calculateLiveBalances(members, expenses),
    [members, expenses]
  );

  const transfers = useMemo(() => simplifyDebts(balances), [balances]);

  const analytics = useMemo(
    () => computeTripAnalytics(members, expenses),
    [members, expenses]
  );

  const memberChartData = useMemo(
    () =>
      analytics.paidVsConsumed.map((m) => ({
        ...m,
        shortName: (m.name || 'Traveler').split(' ')[0],
      })),
    [analytics.paidVsConsumed]
  );

  async function handleCloseTrip() {
    if (!isAdmin) return;
    setError('');
    setUpdatingStatus(true);
    try {
      await updateDoc(doc(db, 'trips', trip.id), {
        status: 'closed',
        closedAt: serverTimestamp(),
      });
      setConfirmCloseOpen(false);
    } catch (err) {
      console.error('Failed to close trip:', err);
      setError(err?.message || 'Could not close the trip. Please try again.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleReopenTrip() {
    if (!isAdmin) return;
    setError('');
    setUpdatingStatus(true);
    try {
      await updateDoc(doc(db, 'trips', trip.id), {
        status: 'active',
      });
    } catch (err) {
      console.error('Failed to reopen trip:', err);
      setError(err?.message || 'Could not reopen the trip. Please try again.');
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleToggleSettled(transferId) {
    setError('');
    setTogglingTransferId(transferId);
    try {
      const tripRef = doc(db, 'trips', trip.id);
      const isAlreadySettled = settledTransfers.includes(transferId);
      await updateDoc(tripRef, {
        settledTransfers: isAlreadySettled
          ? arrayRemove(transferId)
          : arrayUnion(transferId),
      });
    } catch (err) {
      console.error('Failed to toggle settlement state:', err);
      setError(err?.message || 'Could not update payment status.');
    } finally {
      setTogglingTransferId('');
    }
  }

  async function handleCopyForWhatsApp() {
    const lines = [
      `*${trip.name}* — Settlement Summary`,
      `Route: ${trip.origin} → ${trip.destination}`,
      `Total Trip Spend: ${formatMoney(analytics.totalSpend, currency)}`,
      '',
    ];

    if (transfers.length === 0) {
      lines.push('All settled up! Nobody owes anything.');
    } else {
      lines.push('Transfers Needed:');
      for (const t of transfers) {
        const paidTag = settledTransfers.includes(t.id) ? ' [Paid]' : '';
        lines.push(
          `• ${t.fromName} pays ${t.toName}: ${formatMoney(t.amount, currency)}${paidTag}`
        );
      }
    }

    const message = lines.join('\n');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(message);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = message;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setWhatsappCopied(true);
      setTimeout(() => setWhatsappCopied(false), 2200);
    } catch {
      setError('Could not copy settlement summary to clipboard.');
    }
  }

  function handleExportCsv() {
    const header = [
      'Date',
      'Title',
      'Category',
      'Fixed Cost',
      'Paid By',
      'Amount',
      'Splits',
    ].map(escapeCsvCell);

    const rows = expenses.map((exp) => {
      const payer = memberMap.get(exp.paidBy);
      const payerName = payer?.name || payer?.email || exp.paidBy || 'Unknown';
      const catLabel =
        CATEGORY_ANALYTICS_META[exp.category]?.label || exp.category || 'Other';
      const splitsSummary = (Array.isArray(exp.splits) ? exp.splits : [])
        .map((s) => {
          const m = memberMap.get(s.uid);
          const mName = m?.name || m?.email || s.uid;
          return `${mName}: ${formatMoney(s.amount, currency)}`;
        })
        .join('; ');

      return [
        exp.date || '',
        exp.title || '',
        catLabel,
        exp.isFixedCost ? 'Yes' : 'No',
        payerName,
        Number(exp.amount || 0).toFixed(2),
        splitsSummary,
      ]
        .map(escapeCsvCell)
        .join(',');
    });

    const csvContent = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const safeTripName =
      (trip?.name || 'trip')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'trip';

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${safeTripName}-expenses.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* 1. Trip Status Banner & Close/Reopen Control */}
      <section
        className={`flex flex-col gap-3 rounded-2xl border p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
          isClosed
            ? 'border-[#A7F3D0] bg-[#ECFDF5]'
            : 'border-[#E6C99E] bg-[#FDF6EB]'
        }`}
      >
        <div className="flex items-start gap-3 sm:items-center">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isClosed
                ? 'bg-white text-[#2E7D5B]'
                : 'bg-[#F3E8D8] text-[#8C5A2B]'
            }`}
          >
            {isClosed ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <TrendingUp className="h-5 w-5" />
            )}
          </div>
          <div>
            <p
              className={`font-display text-sm font-bold ${
                isClosed ? 'text-[#2E7D5B]' : 'text-[#8C5A2B]'
              }`}
            >
              {isClosed
                ? 'Trip Closed • Final Settlement Report'
                : 'Trip is active — live preview of analytics & settlement.'}
            </p>
            <p className="text-xs text-[#6B655E]">
              {isClosed
                ? 'Expenses are locked. Members can still mark settlement transfers as paid.'
                : 'Add or edit expenses anytime; figures update automatically.'}
            </p>
          </div>
        </div>

        {isAdmin && (
          <div className="shrink-0">
            {isClosed ? (
              <button
                type="button"
                onClick={handleReopenTrip}
                disabled={updatingStatus}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E2D9] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C1917] shadow-sm transition-colors hover:bg-[#FAF8F5] disabled:opacity-60"
              >
                {updatingStatus ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="h-3.5 w-3.5" />
                )}
                <span>Reopen Trip</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmCloseOpen(true)}
                disabled={updatingStatus}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D95D39] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#C24B29] disabled:opacity-60"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Close Trip &amp; Finalize</span>
              </button>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#F2C9C2] bg-[#FDF2F0] p-4 text-sm text-[#9E2A1C]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B83A2D]" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E8E2D9] bg-white py-16 shadow-sm">
          <Loader2 className="h-7 w-7 animate-spin text-[#D95D39]" />
          <p className="mt-3 text-sm font-medium text-[#6B655E]">
            Calculating trip settlement &amp; charts...
          </p>
        </div>
      ) : expenses.length === 0 ? (
        /* 2. Empty State */
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6CEC2] bg-white px-6 py-16 text-center shadow-sm">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F3E8D8] text-[#8C5A2B]">
            <PieChartIcon className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-[#1C1917]">
            No expenses recorded yet
          </h2>
          <p className="mt-1 max-w-sm text-sm text-[#6B655E]">
            No expenses recorded yet. Add expenses to see analytics and settlement plans.
          </p>
        </div>
      ) : (
        <>
          {/* 3. Top KPI Summary Grid */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[#6B655E]">Total Trip Cost</p>
              <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#1C1917] sm:text-2xl">
                {formatMoney(analytics.totalSpend, currency)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[#6B655E]">Avg. Spend / Person</p>
              <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#1C1917] sm:text-2xl">
                {formatMoney(analytics.avgPerPerson, currency)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[#6B655E]">Expenses Logged</p>
              <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#1C1917] sm:text-2xl">
                {expenses.length}
              </p>
            </div>

            <div className="rounded-2xl border border-[#E8E2D9] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[#6B655E]">Transfers Needed</p>
              <p className="mt-1.5 font-display text-xl font-bold tabular-nums text-[#D95D39] sm:text-2xl">
                {transfers.length}{' '}
                <span className="text-sm font-semibold text-[#6B655E]">
                  {transfers.length === 1 ? 'payment' : 'payments'}
                </span>
              </p>
            </div>
          </section>

          {/* 4. Minimised Settlement Plan Card (Hero Card) */}
          <section className="rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 border-b border-[#E8E2D9] pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1C1917]">
                  Minimised Settlement Plan
                </h2>
                <p className="text-xs text-[#6B655E]">
                  Simplified into the fewest transfers. Check off payments as they are settled.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyForWhatsApp}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                    whatsappCopied
                      ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#2E7D5B]'
                      : 'border-[#E8E2D9] bg-[#FAF8F5] text-[#1C1917] hover:bg-[#F3E8D8]'
                  }`}
                >
                  {whatsappCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <MessageSquareShare className="h-3.5 w-3.5 text-[#D95D39]" />
                      <span>Copy for WhatsApp</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8E2D9] bg-white px-3 py-2 text-xs font-semibold text-[#1C1917] transition-colors hover:bg-[#FAF8F5]"
                >
                  <Download className="h-3.5 w-3.5 text-[#8C5A2B]" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {transfers.length === 0 ? (
              <div className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-6 text-sm font-semibold text-[#2E7D5B]">
                <CheckCircle2 className="h-5 w-5" />
                <span>All settled up! Nobody owes anything.</span>
              </div>
            ) : (
              <ul className="mt-4 space-y-2.5">
                {transfers.map((transfer) => {
                  const isPaid = settledTransfers.includes(transfer.id);
                  const isToggling = togglingTransferId === transfer.id;

                  return (
                    <li
                      key={transfer.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        isPaid
                          ? 'border-[#A7F3D0] bg-[#ECFDF5]/60'
                          : 'border-[#E8E2D9] bg-[#FAF8F5]'
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isPaid}
                          disabled={isToggling}
                          onChange={() => handleToggleSettled(transfer.id)}
                          aria-label={`Mark payment from ${transfer.fromName} to ${transfer.toName} as paid`}
                          className="h-4 w-4 shrink-0 rounded border-[#D6CEC2] accent-[#2E7D5B]"
                        />

                        <div
                          className={`flex min-w-0 flex-wrap items-center gap-1.5 text-sm ${
                            isPaid ? 'text-[#6B655E] line-through' : 'text-[#1C1917]'
                          }`}
                        >
                          <span className="font-semibold">{transfer.fromName}</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#D95D39]" />
                          <span className="font-semibold">{transfer.toName}</span>
                        </div>
                      </label>

                      <div className="flex shrink-0 items-center gap-2.5">
                        {isPaid && (
                          <span className="rounded-full bg-[#ECFDF5] px-2.5 py-0.5 text-[11px] font-semibold text-[#2E7D5B]">
                            Paid
                          </span>
                        )}
                        <span
                          className={`font-display text-base font-bold tabular-nums ${
                            isPaid ? 'text-[#6B655E] line-through' : 'text-[#D95D39]'
                          }`}
                        >
                          {formatMoney(transfer.amount, currency)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 5. Visual Analytics Charts */}
          <div className="grid gap-5 md:grid-cols-2">
            {/* Chart 1: Category-Wise Spending */}
            <section className="rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <PieChartIcon className="h-4 w-4 text-[#D95D39]" />
                <h2 className="font-display text-base font-bold text-[#1C1917]">
                  Category-Wise Spending
                </h2>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie
                      data={analytics.categoryBreakdown}
                      dataKey="amount"
                      nameKey="label"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={85}
                      paddingAngle={2}
                    >
                      {analytics.categoryBreakdown.map((entry) => (
                        <Cell key={entry.category} fill={entry.color} stroke="#FFFFFF" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip
                      content={<CustomCurrencyTooltip currency={currency} />}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-2 space-y-2 border-t border-[#E8E2D9] pt-3">
                {analytics.categoryBreakdown.map((cat) => (
                  <div
                    key={cat.category}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium text-[#1C1917]">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      {cat.label}
                    </span>
                    <span className="tabular-nums text-[#6B655E]">
                      <strong className="font-semibold text-[#1C1917]">
                        {formatMoney(cat.amount, currency)}
                      </strong>{' '}
                      ({cat.percentage}%)
                    </span>
                  </div>
                ))}
              </div>
            </section>

            {/* Chart 2: Day-Wise Spending Trend */}
            <section className="rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#D95D39]" />
                <h2 className="font-display text-base font-bold text-[#1C1917]">
                  Day-Wise Spending Trend
                </h2>
              </div>

              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart
                    data={analytics.dayWiseTrend}
                    margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="terracottaArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#D95D39" stopOpacity={0.32} />
                        <stop offset="95%" stopColor="#D95D39" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D9" vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fill: '#6B655E', fontSize: 11 }}
                      axisLine={{ stroke: '#E8E2D9' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: '#6B655E', fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                    />
                    <Tooltip
                      content={<CustomCurrencyTooltip currency={currency} />}
                    />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      name="Daily Spend"
                      stroke="#D95D39"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#terracottaArea)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Chart 3: Paid vs. Consumed by Member + Summary Table */}
          <section className="rounded-2xl border border-[#E8E2D9] bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#D95D39]" />
              <h2 className="font-display text-base font-bold text-[#1C1917]">
                Paid vs. Consumed by Member
              </h2>
            </div>

            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart
                  data={memberChartData}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8E2D9" vertical={false} />
                  <XAxis
                    dataKey="shortName"
                    tick={{ fill: '#6B655E', fontSize: 11 }}
                    axisLine={{ stroke: '#E8E2D9' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#6B655E', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    content={<CustomCurrencyTooltip currency={currency} />}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
                  />
                  <Bar
                    dataKey="paid"
                    name="Paid"
                    fill="#2E7D5B"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="consumed"
                    name="Consumed"
                    fill="#D95D39"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Member Summary Table */}
            <div className="mt-5 overflow-x-auto border-t border-[#E8E2D9] pt-4">
              <table className="w-full min-w-[420px] text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#E8E2D9] text-[11px] font-semibold uppercase tracking-wider text-[#6B655E]">
                    <th className="pb-2.5">Member</th>
                    <th className="pb-2.5 text-right">Total Paid</th>
                    <th className="pb-2.5 text-right">Actual Spend</th>
                    <th className="pb-2.5 text-right">Net Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E2D9]">
                  {analytics.paidVsConsumed.map((row) => {
                    const netCents = toCents(row.net);
                    return (
                      <tr key={row.uid}>
                        <td className="py-3 font-medium text-[#1C1917]">
                          <div className="flex items-center gap-1.5">
                            <span>{row.name}</span>
                            {row.status === 'left' && (
                              <span className="rounded-full bg-[#EFECE6] px-2 py-0.5 text-[10px] font-semibold text-[#6B655E]">
                                Left
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 text-right font-medium tabular-nums text-[#2E7D5B]">
                          {formatMoney(row.paid, currency)}
                        </td>
                        <td className="py-3 text-right font-medium tabular-nums text-[#1C1917]">
                          {formatMoney(row.consumed, currency)}
                        </td>
                        <td
                          className={`py-3 text-right font-bold tabular-nums ${
                            netCents > 0
                              ? 'text-[#2E7D5B]'
                              : netCents < 0
                                ? 'text-[#C2410C]'
                                : 'text-[#6B655E]'
                          }`}
                        >
                          {netCents > 0
                            ? `+${formatMoney(row.net, currency)}`
                            : formatMoney(row.net, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Close Trip Confirmation Modal */}
      {confirmCloseOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1C1917]/40 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="close-trip-title"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-[#E8E2D9] bg-white p-6 shadow-xl sm:rounded-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E2DBD0] sm:hidden" />
            <div className="mb-4 flex items-center justify-between">
              <h2 id="close-trip-title" className="font-display text-lg font-bold text-[#1C1917]">
                Close Trip &amp; Finalize?
              </h2>
              <button
                type="button"
                onClick={() => setConfirmCloseOpen(false)}
                className="rounded-lg p-1 text-[#6B655E] hover:bg-[#FAF8F5]"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-[#6B655E]">
              Closing <strong className="text-[#1C1917]">{trip.name}</strong> locks adding, editing, or deleting expenses so everyone can settle the final balances. Admins can reopen the trip later if needed.
            </p>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmCloseOpen(false)}
                disabled={updatingStatus}
                className="rounded-xl border border-[#E8E2D9] bg-white px-4 py-2 text-sm font-semibold text-[#6B655E] hover:bg-[#FAF8F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCloseTrip}
                disabled={updatingStatus}
                className="inline-flex items-center gap-2 rounded-xl bg-[#D95D39] px-4 py-2 text-sm font-semibold text-white hover:bg-[#C24B29] disabled:opacity-60"
              >
                {updatingStatus && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Close &amp; Finalize</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
