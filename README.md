# CampusConnect — Global Academy of Technology, Bengaluru
### Campus Event Operations & Student Ticketing Platform

> "Everything from event discovery to verified attendance, in one place."

CampusConnect is an official event operations and student ticketing platform configured for **Global Academy of Technology, Bengaluru**, engineered for club permissions, database-enforced registration limits, cryptographic QR passes, gate check-in scanning, and real-time attendance analytics.

---

## 1. Core Architecture & Tech Stack

- **Framework**: Next.js 16 (App Router) with React 19 & TypeScript (Strict Type Checking)
- **Styling**: Tailwind CSS with an editorial design system (warm off-white `#F7F6F2`, deep ink `#191B20`, restrained royal blue `#3457D5`)
- **Backend & Database**: Supabase PostgreSQL with Row Level Security (RLS) & Atomic PL/pgSQL RPC Functions
- **Authentication**: Supabase Auth with server-side cookie sessions (`@supabase/ssr`)
- **QR Pass Generation & Scanning**: `qrcode` library on student passes and `jsQR` with HTML5 camera stream & manual fallback on gate scanner
- **Validation**: Zod schema validation on both client and server actions
- **Testing**: Vitest automated unit test suite

---

## 2. Key Features Implemented

1. **Editorial Public Event Discovery**:
   - Dynamic homepage fetching published events from PostgreSQL with designed fallbacks and capacity indicators.
   - Event Directory (`/events`) with search by title and real-time category filtering.
   - Event Details (`/events/[slug]`) displaying schedule, venue, host organization, remaining capacity, and instant registration CTA.

2. **Atomic Registration & Capacity Concurrency Protection**:
   - `register_for_event` PL/pgSQL function: utilizes `SELECT ... FOR UPDATE` row-level locks on the target event to serialize concurrent requests and guarantee that capacity cannot be exceeded.
   - Prevents duplicate registrations through database unique constraint `(event_id, user_id)`.
   - Reactivates previously cancelled registrations if seats remain open.

3. **Cryptographically Secure QR Ticketing**:
   - Student passes (`/tickets/[registrationId]`) generated with high-entropy cryptographic tokens (`cc_tk_...`).
   - Only the SHA-256 hash is stored in the database (`ticket_token_hash`). Plaintext secrets are never stored.

4. **Gate QR Scanner & Check-In Operations**:
   - Live check-in gate interface (`/check-in/[eventId]`) utilizing device camera stream via `jsQR`.
   - Automatic permission-denied detection and advice.
   - Camera stream cleanup on component unmount.
   - Manual token entry fallback for low-light or unsupported browser environments.
   - Atomic check-in verification via `validate_and_checkin_ticket` PL/pgSQL function: guarantees that attendance is recorded **exactly once** per student pass. Duplicate check-ins and cancelled tickets are strictly rejected.

5. **Organizer Workspace & Role Isolation**:
   - Workspace overview (`/dashboard`) with live calculated metrics (active registrations, check-in count, turnout rate).
   - Event Manager (`/dashboard/events/[eventId]`) displaying participant rosters, check-in timestamps, and gate names.
   - Event Creation (`/dashboard/events/new`) with start/end date validation, category selection, and capacity definitions.
   - Organization management (`/dashboard/organizations`) with club owner/admin role verification.
   - Permission-checked CSV export endpoint (`/api/events/[eventId]/export`).

6. **Attendance Analytics**:
   - Real-time telemetry (`/dashboard/analytics`) computing active registrations, cancellations, verified attendance counts, and turnout percentages per event.

7. **Enhanced Event Operations**:
   - **Automated Waitlists & Auto-Promotion**: Full-capacity events switch seamlessly to waitlist mode. When an active participant cancels their pass, the operations engine automatically promotes the top waitlisted student to "registered", generates their cryptographic ticket, and dispatches an instant notification.
   - **Automated Email Communications**: Integrated Nodemailer/SendGrid engine delivering confirmation emails upon registration, waitlist promotion alerts, and automated 24-hour reminder emails (`/api/cron/reminders`) with direct links to mobile QR passes.
   - **Gate-Verified Participation Certificates**: Dynamically generates official PDF participation credentials (with embedded verification QR codes), strictly restricted to students possessing verified `event_checkins` gate records. Anyone can verify credentials at `/verify/[code]`.
   - **Custom Registration Forms & Question Builders**: Event creation and edit wizards allow organizers to define custom questions (T-shirt size, dietary preferences, GitHub URL, roll number) with presets, collected via an accessible participant dialog and exported to attendee CSV rosters.

---

## 3. Three-Role Authentication Portals & Architecture

CampusConnect features role-segregated portals with route protection enforced by Next.js middleware and Supabase RLS:

| Role | Landing / Login Route | Dashboard Route | Permitted Capabilities |
| :--- | :--- | :--- | :--- |
| **Participant** | `/login/participant` | `/participant/dashboard` | Browse public events, register for events, view tickets (`/tickets/[id]`), attendance records, download verified certificates, and manage passes |
| **Club Operator** | `/login/club` | `/club/dashboard` | Manage club events, run gate check-in camera scanner (`/check-in/[eventId]`), dispatch 24h reminders, download attendee CSV rosters with custom form responses |
| **Administrator** | `/login/admin` | `/admin/dashboard` | View platform-wide statistics, create clubs with auto-generated secure credentials (`/admin/clubs/new`), suspend/reactivate clubs, soft-delete clubs |

- **Central Portal Selector**: `/login` (interactive routing based on selected role)
- **Gatekeeper & Security Proxy**: [`src/proxy.ts`](src/proxy.ts) & [`src/lib/supabase/middleware.ts`](src/lib/supabase/middleware.ts) intercept protected routes:
  - Enforce first-login password changes where required.
  - Redirect users attempting to cross role boundaries to their dedicated dashboards.
  - Keep service-role administration strictly server-side (`src/lib/supabase/admin.ts`).

---

## 4. Database Setup Instructions

### Execute Database Migrations in Supabase
In your [Supabase Dashboard](https://supabase.com/dashboard) -> **SQL Editor**:
1. Run `supabase/migrations/001_initial_schema.sql` (Creates base tables, RLS policies, atomic registration & check-in stored procedures).
2. Run `supabase/migrations/002_three_role_auth_and_clubs.sql` (Adds `role` column, `organizations.status`, admin audit logs, and security policies).
3. Run `supabase/migrations/003_club_profiles_and_about_us.sql` (Adds `profile_photo_url`, `short_description`, and `about_us` bio to organizations).
4. Run `supabase/migrations/004_enhanced_event_operations.sql` (Adds waitlists, custom form responses, verified certificates, and auto-promotion).
5. Run `supabase/migrations/005_payment_integration.sql` and `supabase/migrations/006_cancellations_refunds_settlements.sql`.

Provision clubs and club operators directly via the Administrator Console (`/admin/clubs/new`).

---

## 6. Local Development

### Prerequisites
- Node.js >= 20
- npm >= 10

### Setup Environment
1. Copy the example environment file:
   ```bash
   cp .env.example .env.local
   ```
2. Populate `.env.local` with your Supabase credentials:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

### Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 7. Razorpay Payment Gateway & Refunds

CampusConnect uses **Razorpay Payment Gateway** for paid event registrations and policy-based refunds:

1. **Checkout & Backend Verification**:
   - Paid event registration collects attendee form details, creates a Razorpay order on the server, and opens Razorpay Checkout (supporting UPI apps, cards, netbanking, and wallets).
   - Registrations remain unconfirmed until the backend verifies the HMAC SHA-256 signature and payment details via Razorpay APIs before issuing a cryptographic QR ticket pass.

2. **Club Payment & Refund Consoles (`/club/payments`, `/club/refunds`)**:
   - Club organizers can view club-scoped Razorpay transactions, track policy-calculated cancellations, and issue/retry Razorpay refunds.
   - Administrators do not have access to financial, payment, or refund records (enforced at both UI and server action levels).

---

## 8. Financial & Attendance Analytics (`/dashboard/analytics`)

- Club-scoped analytics tracking registrations, cancellations, net event revenue, refund totals, and gate attendance turnout with CSV exports.
- Administrator Dashboard (`/admin/dashboard`) focuses exclusively on non-financial platform governance (user management, club management, and event moderation).

---

## 9. Automated Tests & Quality Verification

Run unit tests:
```bash
npx vitest run
```

Run TypeScript compilation check:
```bash
npx tsc --noEmit
```

Run Next.js production build:
```bash
npm run build
```