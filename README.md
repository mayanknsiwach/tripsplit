# TripSplit

**TripSplit** is a collaborative, real-time, mobile-first **multi-stop group trip planner and expense settlement** web application. Designed with a warm travel-journal and boarding-pass aesthetic, it keeps itineraries, group membership timelines, shared expenses, and end-of-trip settlements synchronized across all travelers.

---

## Live Demo & Screenshots

- **Live Deployment:** `https://your-tripsplit-app.vercel.app` *(Replace with your Vercel deployment URL)*
- **Demo Account / Quick Start:** Sign in and click **Try Demo Trip** on the dashboard to launch a pre-populated 5-stop *Rajasthan Road Trip* with 4 travelers (including a late joiner) and 5 realistic expenses.

### Screenshots
| Dashboard & Boarding Passes | Multi-Stop Route Planner |
| :---: | :---: |
| `![Dashboard Screenshot](./docs/screenshots/dashboard.png)` | `![Route Planner Screenshot](./docs/screenshots/route-planner.png)` |

| Smart Expenses & Live Balances | Settlement Plan & Analytics |
| :---: | :---: |
| `![Expenses Screenshot](./docs/screenshots/expenses.png)` | `![Settlement Screenshot](./docs/screenshots/settlement.png)` |

*(Add your screenshots under `docs/screenshots/` or replace the image paths above before submitting.)*

---

## Core Features

- **Authentication & Invite Flows:**
  - Email/Password sign-in & sign-up and Google OAuth via Firebase Authentication (`src/context/AuthContext.jsx`).
  - Automatic user profile upsert to `users/{uid}` and seamless redirect back to `/join/:joinCode` invite links after login.
  - Unique 6-character uppercase join codes (`joinTripByCode` via Firestore transactions) and copyable `/join/:joinCode` invite links.
- **Role-Based Member Management (`src/components/MembersTab.jsx`):**
  - Real-time member roster with **Admin** / **Member** roles and **Active** / **Left** status tracking.
  - Admin controls to promote/demote roles (with last-admin self-demotion protection), adjust `joinedAt` dates for late joiners, mark members as left with a `leftAt` date, or reactivate members.
- **Interactive Multi-Stop Route Planner (`src/components/RouteTab.jsx`):**
  - Vertical itinerary timeline (`Origin` → intermediate stops → `Destination`) with arrival/departure dates & times, stay durations, and notes.
  - Concurrency-safe updates using Firestore `runTransaction`: reorder stops up/down, insert stops directly between any two legs (`+ Add Stop Here`), edit or delete stops (minimum 2 stops enforced), and switch travel modes (`Car / Cab`, `Bus`, `Train`, `Flight`, `Bike / Two-wheeler`, `Walking`) directly on leg connectors.
- **Smart Expense Tracking & Live Balances (`src/components/ExpensesTab.jsx`):**
  - Real-time subcollection sync (`trips/{tripId}/expenses/{expenseId}`) so concurrent expense entries never overwrite each other.
  - Supports **Equal Split** and **Exact Amounts** modes, 6 expense categories (`Stay`, `Food`, `Transport`, `Activities`, `Shopping`, `Other`), an **Upfront / Fixed Cost** toggle, category filtering, expandable split breakdowns, and live per-member net balance summaries.
- **End-of-Trip Analytics & Settlement (`src/components/SettlementTab.jsx`):**
  - Responsive `Recharts` visualizations: **Category-Wise Spending** (Donut `PieChart`), **Day-Wise Spending Trend** (`AreaChart`), and **Paid vs. Consumed by Member** (grouped `BarChart` + summary table).
  - Trip Admin **Close Trip & Finalize** (locks expense mutations) and **Reopen Trip** controls.
  - Multi-currency support (`INR ₹`, `USD $`, `EUR €`) with aligned `tabular-nums` formatting.

---

## How the Financial & Membership Logic Works

All financial calculations live in pure, deterministic JavaScript modules (`src/utils/expenseMath.js` and `src/utils/settlementMath.js`) using **integer cents/paise arithmetic** (`toCents` / `fromCents`) to eliminate IEEE-754 floating-point drift.

### 1. Late-Joiner & Early-Leaver Rules (`getMemberEligibility`)
Every member stores a `joinedAt` date (`YYYY-MM-DD`), `status` (`"active"` | `"left"`), and `leftAt` date (`YYYY-MM-DD | null`):
- **Variable Day-to-Day Expenses (`isFixedCost: false`):**
  - If `expenseDate < member.joinedAt`, the member is flagged ineligible (`"Joined YYYY-MM-DD"`).
  - If `member.status === "left"` and `expenseDate > member.leftAt`, the member is flagged ineligible (`"Left YYYY-MM-DD"`).
  - When logging a new expense, changing the date automatically selects only eligible members. Regular members cannot select ineligible members, while Trip Admins see an explicit **Admin override** option when needed.
- **Upfront / Fixed Costs (`isFixedCost: true`):**
  - Costs booked in advance (e.g., hotels, cabs, tickets) bypass date-window filtering so they can be assigned to any chosen group members regardless of arrival/departure dates.

### 2. Exact Integer-Cents Rounding (`calculateEqualSplits` & `validateExactSplits`)
Splitting an amount like `₹100.00` equally across 3 people cannot be represented cleanly in decimals without losing or gaining a paisa:
1. Convert the total amount to integer cents/paise: `totalCents = Math.round(amount * 100)` (`10000`).
2. Compute the integer floor share: `base = Math.floor(totalCents / n)` (`3333`).
3. Distribute the leftover cents (`remainder = totalCents % n` = `1`) one cent at a time to the first `remainder` participants (`3334, 3333, 3333` → `₹33.34, ₹33.33, ₹33.33`).
4. **Guarantee:** `sum(splits.amount)` always equals `amount` down to the exact cent/paisa.
5. In **Exact Amounts** mode, `validateExactSplits` checks in integer cents that all entered shares are non-negative and sum strictly to `totalCents` (`remaining === 0`) before allowing save.

### 3. Live Net Balances & Greedy Debt Simplification (`calculateLiveBalances` & `simplifyDebts`)
1. **Net Balances:** For each member, `netCents = paidCents - consumedCents` (sum of expenses paid by the member minus sum of their split shares across all expenses). Positive `netBalance` means the member gets money back; negative means they owe.
2. **Greedy Two-Pointer Debt Simplification:**
   - Partition members into **creditors** (`netCents > 0`) and **debtors** (`netCents < 0`, stored as positive magnitudes), sorting both lists descending by amount.
   - Maintain two pointers (`i` for debtors, `j` for creditors). At each step, settle `transferCents = Math.min(debtors[i].cents, creditors[j].cents)`, emit a single transfer `{ fromUid, toUid, amount: fromCents(transferCents) }`, subtract `transferCents` from both, and advance whichever pointer hits `0`.
   - This collapses circular and multi-party debts (e.g., `A → B → C → A`) into a minimized set of direct payments with zero rounding loss.

---

## Extra Features Implemented

- **1-Click Rajasthan Demo Trip (`src/utils/demoTrip.js`):** Atomically seeds a 5-stop itinerary (`Delhi` → `Jaipur` → `Ajmer` → `Pushkar` → `Udaipur`), 4 members (with a late joiner on `2026-12-04`), and 5 expenses via Firestore `writeBatch`.
- **Real-Time Firestore Sync:** Live `onSnapshot` listeners across the Dashboard, Route timeline, Expense history, Member roster, and Settlement checklist.
- **Interactive Mark-as-Paid Settlement Checklist:** Check off transfers using Firestore `arrayUnion` / `arrayRemove` on `settledTransfers` so payment progress syncs live for everyone.
- **Copy for WhatsApp:** One-click plain-text settlement summary formatted cleanly for group chat sharing.
- **CSV Expense Export:** Downloads `{tripName}-expenses.csv` with properly escaped fields (`Date, Title, Category, Fixed Cost, Paid By, Amount, Splits`).
- **Mobile-First Bottom Navigation:** Thumb-friendly fixed bottom tab bar (`Route`, `Expenses`, `Members`, `Settle`) on mobile screens and horizontal underline tabs on desktop.

---

## Tech Stack

- **Frontend:** React 18, Vite 6, React Router DOM 7
- **Styling:** Tailwind CSS 3 (`Outfit` & `DM Sans` typography, warm alabaster/terracotta travel palette)
- **Charts & Icons:** Recharts, Lucide React, Framer Motion
- **Backend & Auth:** Firebase Authentication (Email/Password + Google) & Cloud Firestore
- **Deployment:** Vercel (with SPA rewrites in `vercel.json`)

---

## Local Setup & Environment Variables

### Prerequisites
- Node.js 18+ and npm
- A Firebase project with **Authentication** (Email/Password and Google providers) and **Cloud Firestore** enabled

### Steps
1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/<your-username>/tripsplit.git
   cd tripsplit
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your Firebase Web App configuration keys:
   ```bash
   cp .env.example .env
   ```
   Required keys in `.env` (see `.env.example`):
   ```env
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_STORAGE_BUCKET=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   ```
   *(Never commit `.env` to version control; it is excluded in `.gitignore`.)*

3. **Run the development server:**
   ```bash
   npm run dev
   ```

4. **Build for production:**
   ```bash
   npm run build
   ```

### Deploying to Vercel
1. Push your repository to GitHub (confirm `.env` is not tracked).
2. Import the repository in Vercel (`Framework Preset: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Add all six `VITE_FIREBASE_*` environment variables in Vercel Project Settings.
4. `vercel.json` is already configured with SPA rewrites so `/join/:joinCode` and `/trip/:tripId` resolve cleanly on direct navigation or page refresh.
5. Add your deployed Vercel domain to **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works in production.
