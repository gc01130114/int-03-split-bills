# INT-03 — Split Bills

**Assessment ID:** `INT-03`  
**Role:** Full Stack Developer (Intern)  
**Stack:** TypeScript · Node.js + Express · MongoDB (Mongoose) · React + Vite

A full-stack expense-sharing application where friends on a trip can create groups, log expenses in **integer paise** (displayed in rupees, e.g., `90000` paise → `₹900.00`), view exact member balances, get simplified "who pays whom" suggestions, and record settlements.

---

## Database Choice

- **MongoDB** (via Mongoose), supporting both a local `mongod` instance (`mongodb://127.0.0.1:27017/split_bills_int03`) and MongoDB Atlas via `MONGODB_URI`.
- All monetary values (`amount`, `shares[].amount`, `settlement.amount`) are stored strictly as **integer paise** with schema-level integer validators (`Number.isSafeInteger`).

---

## Seeded Demo Users

Running the seed command creates/updates 3 demo users (password for all three: `password123`):

| Name | Email | Password |
| :--- | :--- | :--- |
| Amit Sharma | `amit@example.com` | `password123` |
| Riya Verma | `riya@example.com` | `password123` |
| Kabir Patel | `kabir@example.com` | `password123` |

---

## Quick Start (Run in a Few Minutes)

### Prerequisites
- Node.js `v20+` (tested on `v22.16.0`)
- MongoDB running locally on `127.0.0.1:27017` (or a MongoDB Atlas connection string)

### 1. Backend Setup
```bash
cd backend
cp .env.example .env
npm install
npm run seed
npm run dev
```
The API server starts on `http://localhost:4000`.

### 2. Frontend Setup
Open a second terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run Tests & Typechecks
```bash
# Backend unit + API integration tests
cd backend
npm test
npm run typecheck
npm run build

# Frontend typecheck + production build
cd ../frontend
npm run typecheck
npm run build
```

---

## API Overview

All monetary amounts in requests and responses are **integers in paise**. Protected endpoints require `Authorization: Bearer <token>`.

| Method & Path | Purpose | Rules & Status Codes |
| :--- | :--- | :--- |
| `POST /auth/login` | Login with email & password | Returns `{ token, user }`; `400` missing fields, `401` invalid credentials |
| `GET /users` | List seeded users for group creation | Returns `{ users }`; `401` if unauthenticated |
| `POST /groups` | Create a group (`{ name, memberIds }`) | Creator is always included; minimum 2 distinct members (`400` otherwise) |
| `GET /groups` | List groups the logged-in user belongs to | Includes member list, total spent, and current user's net balance |
| `GET /groups/:id` | Group details, balances, expenses, suggestions | Expenses & settlements newest first; `403` for non-members |
| `POST /groups/:id/expenses` | Add expense (`{ description, amount, paidBy }`) | Amount integer `100..10000000` paise; `paidBy` must be a member (`400`); `403` for non-members |
| `POST /groups/:id/settlements` | Record payment (`{ fromUserId, toUserId, amount, note }`) | Both users must be members and distinct (`400`); `403` for non-members |

---

## Bonus Features Implemented

1. **Settle Up (`POST /groups/:id/settlements`):** Record payments between members and update balances immediately.
2. **"Who Pays Whom" Suggestions:** Greedy debt-simplification algorithm matching largest debtor with largest creditor, with one-click prefill into the Settle Up form.
3. **Unit & API Integration Tests:** Vitest + Supertest suite covering exact paise splits, zero-sum invariants, debt simplification, `400` validation errors, and `403` non-member access checks.
4. **Mobile-Responsive UI:** Responsive two-column layout collapsing cleanly on mobile viewports, with loading indicators, disabled buttons while requests are in flight, and dismissible success/error banners.

---

## Assumptions Made

- **Member discovery for "Create Group":** Added `GET /users` (authenticated) so the frontend can display the seeded users when picking group members.
- **Remainder assignment order:** Remainder paise are assigned in the group's stored `memberIds` order (creator first, then added members in selection order) and persisted in each expense's `shares` array so historical splits never shift even if logic changes later.
- **Rupee input parsing on the client:** User input in rupees (e.g., `"100.50"`) is parsed via string arithmetic into integer paise (`10050`) before calling the API, avoiding IEEE-754 floating-point errors (`19.99 * 100`).

---

## Questions & Answers

### 1. How do you split an amount that doesn't divide equally, and why must the shares add up exactly?
We compute integer division `base = Math.floor(totalPaise / memberCount)` and `remainder = totalPaise % memberCount`. The first `remainder` members receive `base + 1` paise and the remaining members receive `base` paise (e.g., ₹100.00 = `10000` paise among 3 members becomes `3334 + 3333 + 3333` paise).  
The shares must sum exactly to the expense total so the ledger stays **zero-sum**: every paise paid by the payer is accounted for across members' debts, preventing money from silently appearing or vanishing due to rounding drift across many transactions.

### 2. Do you store balances or calculate them from expenses each time? What is the trade-off?
We **calculate balances dynamically** from the group's immutable expense shares and settlement records on read (`calculateMemberBalances`).  
- **Pros:** Single source of truth—balances can never go out of sync with expenses/settlements due to partial failures, race conditions, or future edits, and the logic is trivial to test and audit.  
- **Cons (Trade-off):** Read latency grows linearly $O(E + S)$ with the number of expenses and settlements in a group. For trip-sized groups this is sub-millisecond; at high scale, we would maintain a materialized balance snapshot (or periodic ledger checkpoints) updated inside database transactions.

---

## What Was Skipped or Would Be Improved With More Time

- **Unequal / Custom Splits:** Supporting percentage, exact-amount, or share-weight splits in addition to equal splits.
- **Pagination & Soft Deletes:** Paginating `GET /groups/:id` expenses for very active groups and allowing expense edits/voids via compensating ledger entries.
- **Multi-Currency & Idempotency Keys:** Adding an `Idempotency-Key` header on `POST` endpoints to guarantee duplicate network retries never double-charge or double-record expenses.
