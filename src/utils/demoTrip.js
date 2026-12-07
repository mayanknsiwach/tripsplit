import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { calculateEqualSplits } from './expenseMath';
import { createStopId, generateUniqueJoinCode } from './tripUtils';

/**
 * Atomically creates a realistic pre-filled 5-stop Rajasthan Road Trip demo
 * with 4 members (including a late joiner) and 5 expenses.
 * Returns the newly created tripId.
 */
export async function createDemoTrip(db, currentUser) {
  const joinCode = await generateUniqueJoinCode(db);
  const tripRef = doc(collection(db, 'trips'));
  const userName =
    currentUser.displayName ||
    (currentUser.email ? currentUser.email.split('@')[0] : 'You');

  const members = [
    {
      uid: currentUser.uid,
      name: userName,
      email: currentUser.email || '',
      role: 'admin',
      status: 'active',
      joinedAt: '2026-12-01',
      leftAt: null,
    },
    {
      uid: 'demo-riya',
      name: 'Riya Verma',
      email: 'riya@demo.tripsplit',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-01',
      leftAt: null,
    },
    {
      uid: 'demo-karan',
      name: 'Karan Mehta',
      email: 'karan@demo.tripsplit',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-01',
      leftAt: null,
    },
    {
      uid: 'demo-neha',
      name: 'Neha Gupta',
      email: 'neha@demo.tripsplit',
      role: 'member',
      status: 'active',
      joinedAt: '2026-12-04',
      leftAt: null,
    },
  ];

  const stops = [
    {
      id: createStopId(),
      name: 'Delhi',
      arrivalDate: '2026-12-01',
      departureDate: '2026-12-01',
      duration: 'Origin',
      notes: 'Early morning train departure from New Delhi',
      travelModeToNext: 'train',
    },
    {
      id: createStopId(),
      name: 'Jaipur',
      arrivalDate: '2026-12-01',
      departureDate: '2026-12-03',
      duration: '2 Nights',
      notes: 'Hawa Mahal & Amber Fort',
      travelModeToNext: 'car',
    },
    {
      id: createStopId(),
      name: 'Ajmer',
      arrivalDate: '2026-12-03',
      departureDate: '2026-12-03',
      duration: '4 hrs',
      notes: 'Added mid-trip — Dargah & lunch',
      travelModeToNext: 'car',
    },
    {
      id: createStopId(),
      name: 'Pushkar',
      arrivalDate: '2026-12-03',
      departureDate: '2026-12-04',
      duration: '1 Night',
      notes: 'Camel safari & lake sunset',
      travelModeToNext: 'bus',
    },
    {
      id: createStopId(),
      name: 'Udaipur',
      arrivalDate: '2026-12-04',
      departureDate: '2026-12-06',
      duration: '2 Nights',
      notes: 'City Palace & Lake Pichola',
      travelModeToNext: null,
    },
  ];

  const batch = writeBatch(db);

  batch.set(tripRef, {
    id: tripRef.id,
    name: 'Rajasthan Road Trip (Demo)',
    origin: 'Delhi',
    destination: 'Udaipur',
    startDate: '2026-12-01',
    endDate: '2026-12-06',
    currency: 'INR',
    joinCode,
    status: 'active',
    createdBy: currentUser.uid,
    createdAt: serverTimestamp(),
    memberIds: [currentUser.uid],
    members,
    stops,
    settledTransfers: [],
  });

  const earlyGroup = [currentUser.uid, 'demo-riya', 'demo-karan'];
  const fullGroup = [currentUser.uid, 'demo-riya', 'demo-karan', 'demo-neha'];

  const demoExpenses = [
    {
      title: 'Jaipur Heritage Hotel',
      amount: 9000,
      category: 'stay',
      date: '2026-12-01',
      isFixedCost: true,
      paidBy: currentUser.uid,
      splitType: 'equal',
      splits: calculateEqualSplits(9000, earlyGroup),
    },
    {
      title: 'Dinner at Chokhi Dhani',
      amount: 2400,
      category: 'food',
      date: '2026-12-02',
      isFixedCost: false,
      paidBy: 'demo-riya',
      splitType: 'equal',
      splits: calculateEqualSplits(2400, earlyGroup),
    },
    {
      title: 'Jaipur to Pushkar Cab',
      amount: 3100,
      category: 'transport',
      date: '2026-12-03',
      isFixedCost: false,
      paidBy: 'demo-karan',
      splitType: 'equal',
      splits: calculateEqualSplits(3100, earlyGroup),
    },
    {
      title: 'Pushkar Scooter Rental',
      amount: 1200,
      category: 'activities',
      date: '2026-12-04',
      isFixedCost: false,
      paidBy: 'demo-karan',
      splitType: 'equal',
      splits: calculateEqualSplits(1200, fullGroup),
    },
    {
      title: 'Udaipur Boating & Cafe',
      amount: 1850,
      category: 'food',
      date: '2026-12-05',
      isFixedCost: false,
      paidBy: 'demo-neha',
      splitType: 'exact',
      splits: [
        { uid: currentUser.uid, amount: 500 },
        { uid: 'demo-riya', amount: 450 },
        { uid: 'demo-karan', amount: 450 },
        { uid: 'demo-neha', amount: 450 },
      ],
    },
  ];

  const expensesCol = collection(db, 'trips', tripRef.id, 'expenses');
  for (const exp of demoExpenses) {
    const expRef = doc(expensesCol);
    batch.set(expRef, {
      ...exp,
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return tripRef.id;
}
