const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

/**
 * Converts a decimal currency amount into integer cents/paise.
 */
export function toCents(amount) {
  const num = Number(amount || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Converts integer cents/paise back into a 2-decimal number.
 */
export function fromCents(cents) {
  return Math.round(Number(cents || 0)) / 100;
}

/**
 * Formats a numeric amount with the trip's currency symbol and 2 decimal places.
 */
export function formatMoney(amount, currency = 'INR') {
  const symbol = CURRENCY_SYMBOLS[currency] || '';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  const value = fromCents(toCents(amount));
  const formatted = Math.abs(value).toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${value < 0 ? '-' : ''}${symbol}${formatted}`;
}

/**
 * Determines whether a trip member is eligible for an expense on a given date.
 * Upfront fixed costs (e.g. hotel bookings, cabs, tickets) allow selecting any member.
 */
export function getMemberEligibility(member, expenseDate, isFixedCost) {
  if (isFixedCost === true) {
    return { eligible: true, reason: null };
  }

  if (member?.joinedAt && expenseDate && expenseDate < member.joinedAt) {
    return { eligible: false, reason: `Joined ${member.joinedAt}` };
  }

  if (
    member?.status === 'left' &&
    member?.leftAt &&
    expenseDate &&
    expenseDate > member.leftAt
  ) {
    return { eligible: false, reason: `Left ${member.leftAt}` };
  }

  return { eligible: true, reason: null };
}

/**
 * Splits totalAmount equally among selectedUids using integer cents/paise.
 * Guarantees sum(splits.amount) === fromCents(toCents(totalAmount)) ALWAYS.
 */
export function calculateEqualSplits(totalAmount, selectedUids) {
  if (!Array.isArray(selectedUids) || selectedUids.length === 0) {
    return [];
  }

  const totalCents = toCents(totalAmount);
  const n = selectedUids.length;
  const base = Math.floor(totalCents / n);
  const remainder = totalCents % n;

  return selectedUids.map((uid, idx) => ({
    uid,
    amount: fromCents(base + (idx < remainder ? 1 : 0)),
  }));
}

/**
 * Validates exact split allocations against totalAmount in integer cents.
 */
export function validateExactSplits(totalAmount, exactSplitsMap, selectedUids) {
  const totalCents = toCents(totalAmount);
  const uids = Array.isArray(selectedUids) ? selectedUids : [];

  let allocatedCents = 0;
  let hasNegative = false;

  for (const uid of uids) {
    const raw = exactSplitsMap?.[uid];
    const cents = toCents(raw);
    if (cents < 0) {
      hasNegative = true;
    }
    allocatedCents += cents;
  }

  return {
    isValid: !hasNegative && uids.length > 0 && totalCents > 0 && allocatedCents === totalCents,
    remaining: fromCents(totalCents - allocatedCents),
  };
}

/**
 * Computes net balance (totalPaid - totalConsumed) for every trip member in integer cents.
 */
export function calculateLiveBalances(members, expenses) {
  const memberList = Array.isArray(members) ? members : [];
  const expenseList = Array.isArray(expenses) ? expenses : [];

  const paidMap = new Map();
  const consumedMap = new Map();

  for (const m of memberList) {
    paidMap.set(m.uid, 0);
    consumedMap.set(m.uid, 0);
  }

  for (const exp of expenseList) {
    const expCents = toCents(exp.amount);
    if (exp.paidBy) {
      paidMap.set(exp.paidBy, (paidMap.get(exp.paidBy) || 0) + expCents);
    }

    const splits = Array.isArray(exp.splits) ? exp.splits : [];
    for (const split of splits) {
      if (split?.uid) {
        consumedMap.set(split.uid, (consumedMap.get(split.uid) || 0) + toCents(split.amount));
      }
    }
  }

  return memberList.map((member) => {
    const paidCents = paidMap.get(member.uid) || 0;
    const consumedCents = consumedMap.get(member.uid) || 0;
    const netCents = paidCents - consumedCents;

    return {
      uid: member.uid,
      name: member.name || member.email || 'Traveler',
      status: member.status || 'active',
      totalPaid: fromCents(paidCents),
      totalConsumed: fromCents(consumedCents),
      netBalance: fromCents(netCents),
    };
  });
}
