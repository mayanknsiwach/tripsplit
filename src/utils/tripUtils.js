import {
  collection,
  getDocs,
  limit,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';

export const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'INR (₹)' },
  { code: 'USD', symbol: '$', label: 'USD ($)' },
  { code: 'EUR', symbol: '€', label: 'EUR (€)' },
];

export const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

const JOIN_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Returns today's local date formatted as YYYY-MM-DD.
 */
export function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats a YYYY-MM-DD string into a readable short date.
 */
export function formatDate(dateStr) {
  if (!dateStr) return '—';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * Formats a start/end YYYY-MM-DD pair cleanly.
 */
export function formatDateRange(startDate, endDate) {
  if (!startDate && !endDate) return 'Dates TBD';
  if (startDate && !endDate) return formatDate(startDate);
  if (!startDate && endDate) return formatDate(endDate);
  if (startDate === endDate) return formatDate(startDate);
  return `${formatDate(startDate)} – ${formatDate(endDate)}`;
}

/**
 * Generates a 6-character uppercase alphanumeric join code.
 */
export function generateJoinCode() {
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.random() * JOIN_CODE_CHARS.length);
    code += JOIN_CODE_CHARS[idx];
  }
  return code;
}

/**
 * Generates a join code verified to be unique in the trips collection.
 */
export async function generateUniqueJoinCode(db) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateJoinCode();
    const q = query(
      collection(db, 'trips'),
      where('joinCode', '==', candidate),
      limit(1)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return candidate;
    }
  }
  throw new Error('Could not generate a unique join code. Please try again.');
}

/**
 * Looks up a trip by its 6-character joinCode and adds the user if not already a member.
 * Returns { tripId, alreadyMember }.
 */
export async function joinTripByCode(db, rawCode, currentUser) {
  const code = (rawCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error('Please enter a valid 6-character alphanumeric join code.');
  }

  const q = query(collection(db, 'trips'), where('joinCode', '==', code), limit(1));
  const snapshot = await getDocs(q);

  if (snapshot.empty) {
    throw new Error(`No trip found with join code "${code}". Check the code and try again.`);
  }

  const tripDoc = snapshot.docs[0];

  const outcome = await runTransaction(db, async (transaction) => {
    const freshSnap = await transaction.get(tripDoc.ref);
    if (!freshSnap.exists()) {
      throw new Error('This trip is no longer available.');
    }

    const tripData = freshSnap.data();
    const existingMemberIds = Array.isArray(tripData.memberIds) ? tripData.memberIds : [];
    const existingMembers = Array.isArray(tripData.members) ? tripData.members : [];

    const isAlreadyInMembers = existingMembers.some((m) => m.uid === currentUser.uid);
    const isAlreadyInIds = existingMemberIds.includes(currentUser.uid);

    if (isAlreadyInMembers || isAlreadyInIds) {
      if (!isAlreadyInIds) {
        transaction.update(tripDoc.ref, {
          memberIds: [...existingMemberIds, currentUser.uid],
        });
      }
      return { tripId: tripDoc.id, alreadyMember: true };
    }

    const displayName =
      currentUser.displayName ||
      (currentUser.email ? currentUser.email.split('@')[0] : 'Traveler');

    const newMember = {
      uid: currentUser.uid,
      name: displayName,
      email: currentUser.email || '',
      role: 'member',
      status: 'active',
      joinedAt: getTodayDateString(),
      leftAt: null,
    };

    transaction.update(tripDoc.ref, {
      memberIds: [...existingMemberIds, currentUser.uid],
      members: [...existingMembers, newMember],
    });

    return { tripId: tripDoc.id, alreadyMember: false };
  });

  return outcome;
}

/**
 * Generates a lightweight unique ID for stops.
 */
export function createStopId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
