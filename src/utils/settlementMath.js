import {
  calculateLiveBalances,
  fromCents,
  toCents,
} from './expenseMath.js';

export const CATEGORY_ANALYTICS_META = {
  stay: { label: 'Stay', color: '#D95D39' },
  food: { label: 'Food', color: '#E09F3E' },
  transport: { label: 'Transport', color: '#3D5A80' },
  activities: { label: 'Activities', color: '#2E7D5B' },
  shopping: { label: 'Shopping', color: '#9E5A63' },
  other: { label: 'Other', color: '#8C7A6B' },
};

const CATEGORY_ORDER = ['stay', 'food', 'transport', 'activities', 'shopping', 'other'];

/**
 * Simplifies net member balances into the minimum set of transfers using
 * a two-pointer greedy algorithm in integer cents/paise.
 */
export function simplifyDebts(balances) {
  const list = Array.isArray(balances) ? balances : [];

  const creditors = [];
  const debtors = [];

  for (const b of list) {
    const cents = Math.round(Number(b?.netBalance || 0) * 100);
    if (cents > 0) {
      creditors.push({
        uid: b.uid,
        name: b.name || 'Traveler',
        cents,
      });
    } else if (cents < 0) {
      debtors.push({
        uid: b.uid,
        name: b.name || 'Traveler',
        cents: Math.abs(cents),
      });
    }
  }

  creditors.sort((a, b) => b.cents - a.cents);
  debtors.sort((a, b) => b.cents - a.cents);

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const transferCents = Math.min(debtors[i].cents, creditors[j].cents);

    if (transferCents > 0) {
      transfers.push({
        id: `${debtors[i].uid}_${creditors[j].uid}_${transferCents}`,
        fromUid: debtors[i].uid,
        fromName: debtors[i].name,
        toUid: creditors[j].uid,
        toName: creditors[j].name,
        amount: fromCents(transferCents),
      });
    }

    debtors[i].cents -= transferCents;
    creditors[j].cents -= transferCents;

    if (debtors[i].cents === 0) i += 1;
    if (creditors[j].cents === 0) j += 1;
  }

  return transfers;
}

function formatShortDateLabel(dateStr) {
  if (!dateStr) return 'TBD';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Computes end-of-trip analytics (totals, category breakdown, daily trend,
 * and per-member paid vs consumed figures) using integer cents internally.
 */
export function computeTripAnalytics(members, expenses) {
  const memberList = Array.isArray(members) ? members : [];
  const expenseList = Array.isArray(expenses) ? expenses : [];

  let totalSpendCents = 0;
  const categoryCentsMap = new Map();
  const dayMap = new Map();

  for (const exp of expenseList) {
    const cents = toCents(exp.amount);
    totalSpendCents += cents;

    const catKey = CATEGORY_ANALYTICS_META[exp.category] ? exp.category : 'other';
    categoryCentsMap.set(catKey, (categoryCentsMap.get(catKey) || 0) + cents);

    const dateKey = exp.date || 'Unknown';
    const existingDay = dayMap.get(dateKey) || { cents: 0, count: 0 };
    existingDay.cents += cents;
    existingDay.count += 1;
    dayMap.set(dateKey, existingDay);
  }

  const totalSpend = fromCents(totalSpendCents);
  const avgPerPerson =
    memberList.length > 0
      ? fromCents(Math.round(totalSpendCents / memberList.length))
      : 0;

  const categoryBreakdown = CATEGORY_ORDER.map((catKey) => {
    const cents = categoryCentsMap.get(catKey) || 0;
    if (cents <= 0) return null;
    const meta = CATEGORY_ANALYTICS_META[catKey];
    const percentage =
      totalSpendCents > 0
        ? Math.round((cents / totalSpendCents) * 1000) / 10
        : 0;
    return {
      category: catKey,
      label: meta.label,
      amount: fromCents(cents),
      percentage,
      color: meta.color,
    };
  })
    .filter(Boolean)
    .sort((a, b) => b.amount - a.amount);

  const dayWiseTrend = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, info]) => ({
      date,
      shortDate: formatShortDateLabel(date),
      amount: fromCents(info.cents),
      count: info.count,
    }));

  const balances = calculateLiveBalances(memberList, expenseList);
  const paidVsConsumed = balances.map((b) => ({
    uid: b.uid,
    name: b.name,
    status: b.status,
    paid: b.totalPaid,
    consumed: b.totalConsumed,
    net: b.netBalance,
  }));

  return {
    totalSpend,
    avgPerPerson,
    categoryBreakdown,
    dayWiseTrend,
    paidVsConsumed,
  };
}
