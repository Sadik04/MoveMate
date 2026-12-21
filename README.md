# MoveMate — Seamless Relocation

CSE327.4 Software Engineering project.

This repo holds the **complete project, release 1.3**: all six sprints, up to **Sprint 6 (Week 6): Admin, QA & Release**, plus **email verification at sign-up** (release 1.1, see [`docs/EMAIL_VERIFICATION.md`](docs/EMAIL_VERIFICATION.md)) the **MoveMate Assistant** chat on the website (release 1.2, see [`docs/CHATBOT.md`](docs/CHATBOT.md)), and **My profile + Forgot password** (release 1.3, see [`docs/ACCOUNT.md`](docs/ACCOUNT.md)).

| Sprint | Week | Scrum Master | What it added |
|---|---|---|---|
| 1 | Week 1 | Maisha Zafri | PostgreSQL database, secure login, role-based access, web + mobile login |
| 2 | Week 2 | Ahmed As Sadik | Guest instant estimate & pricing (PB-02), vehicle & crew recommendation (PB-03), smart agency matching with "Best Match" (PB-04). Details: [`docs/SPRINT2.md`](docs/SPRINT2.md) |
| 3 | Week 3 | Syed Mohammad Zubaer Abdullah | Booking form & My Bookings (PB-05), sandbox advance payment with bKash / Nagad / card / cash on delivery (PB-06), agency incoming requests with live refresh, accept / reject (PB-07). Details: [`docs/SPRINT3.md`](docs/SPRINT3.md) |
| 4 | Week 4 | Maisha Zafri | Agency profile, trade-licence upload & fleet availability (PB-08), nearest-vehicle allocation by distance/ETA with driver notification (PB-09). Details: [`docs/SPRINT4.md`](docs/SPRINT4.md) |
| 5 | Week 5 | Ahmed As Sadik | Driver jobs: accept / reject and transit status (PB-10), live GPS tracking & ETA on a map (PB-11), real-time notifications with Firebase push (PB-12). Details: [`docs/SPRINT5.md`](docs/SPRINT5.md) |
| 6 | Week 6 | Syed Mohammad Zubaer Abdullah | Digital invoice with PDF (PB-13), rate & review the agency (PB-14), Super Admin verification, users & reports with CSV (PB-15), tests, load test, hardening and deployment (EN-03). Details: [`docs/SPRINT6.md`](docs/SPRINT6.md), [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |

**Already ran an earlier sprint?** See [section 0](#0-upgrading-from-an-earlier-sprint).

| Folder | What it is | Tech |
|---|---|---|
| `server/` | REST API: login, role-based access, instant estimate, agency matching, plus the PostgreSQL schema | Node.js, Express, PostgreSQL, bcrypt, JWT |
| `web/` | Web app: estimate, booking, payment, live tracking (C9) and notifications (C11) for customers; dashboard with live jobs, requests, assign, fleet and profile for agencies; driver jobs, map and status buttons (D1–D4) | React + Vite |
| `mobile/` | Mobile app (Customer & Driver): estimate, booking, payment, live tracking, notifications; driver jobs with accept / reject, map and status buttons | React Native (Expo) |
| `docs/` | Database ERD, Sprint 2 rules and demo script, plus the Figma-ready UI / use case / UML class diagrams | Mermaid, SVG |

---

## 0. Upgrading from an earlier sprint

Your `.env` files stay as they are. Sprint 6 adds **no new packages**. (Sprint 5 added two mobile packages; step 4 makes sure they are listed with the right versions.)

1. Unzip `MoveMate_Sprint6.zip` in **Downloads**. Windows creates `MoveMate_Sprint6` with the project inside it in `movemate-sprint6`; on a Mac, `unzip` creates `movemate-sprint6`.
2. Copy the new files over the project folder you already use (this keeps `.env`, `node_modules` and git history).

   **Windows (PowerShell)** — change `movemate-sprint2` to the name of your project folder:
   ```powershell
   robocopy "$HOME\Downloads\MoveMate_Sprint6\movemate-sprint6" "$HOME\Downloads\movemate-sprint2" /E /XD node_modules .git /XF .env
   ```
   **macOS:**
   ```bash
   rsync -av --exclude node_modules --exclude .env --exclude .git ~/Downloads/movemate-sprint6/ ~/Downloads/movemate/
   ```
3. Upgrade the database. This adds the review, verification and admin-log columns and keeps your users and data:
   ```bash
   cd server
   npm run db:setup
   npm test            # 105 tests should pass
   ```
4. Pin the two mobile packages to the versions for your Expo SDK (quick if they are already installed):
   ```bash
   cd ../mobile
   npx expo install expo-location react-native-maps
   ```
5. Start everything as before: `npm run dev` in `server/` and `web/`, and `npx expo start` in `mobile/`.
6. Deployment (Render website + Android APK): [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). Load test: `npm run loadtest` in `server/`.

---

## 1. What you need to install first

1. **Node.js 22 LTS** (version 22.13 or newer): https://nodejs.org. Check it with `node -v`.
2. **PostgreSQL 16**. Choose one of:
   - **Install it:** https://www.postgresql.org/download/. On Windows, use the EDB installer. Remember the password you give the `postgres` user.
   - **Docker Desktop:** no PostgreSQL install needed, see step 2B.
   - **Supabase:** free cloud PostgreSQL, see step 2C.
3. **Expo Go** app on your phone, from the Play Store or App Store. This is only for the mobile app.
4. Optional: **VS Code** and **Git**.

---

## 2. Set up the database

### 2A. Local PostgreSQL (recommended)

You don't need to create anything by hand. The setup script in step 3 creates the `movemate` database for you.

If your `postgres` password is **not** `postgres`, put your password in `server/.env` in step 3:

```
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/movemate
```

### 2B. Docker

In the project root, run:

```bash
docker compose up -d
```

The default `.env` values already match this.

### 2C. Supabase

1. Go to Project Settings → Database → **Connection string (URI)**.
2. Paste it into `DATABASE_URL` in `server/.env`.
3. Set `DATABASE_SSL=true` in the same file.

---

## 3. Run the API server

```bash
cd server
copy .env.example .env      # Windows (use: cp .env.example .env on macOS/Linux)
npm install
npm run db:setup            # creates database + 13 tables + demo accounts + 8 demo agencies
npm run dev                 # starts http://localhost:5000
```

Open http://localhost:5000/api/health. You should see `{"status":"ok","database":"connected"}`.

To run the automated tests (105 tests), open a **second** terminal:

```bash
cd server
npm test
```

### Demo accounts (created by `npm run db:setup`)

| Role | Email | Password | Where to log in |
|---|---|---|---|
| Super Admin | admin@movemate.com | Admin@1234 | Web |
| Agency Staff | agency@movemate.com | Agency@1234 | Web |
| Customer | customer@movemate.com | Customer@1234 | Mobile or web |
| Driver | driver@movemate.com | Driver@1234 | Mobile or web |
| Driver 2 (Jamal Uddin, Shifty Movers) | driver2@movemate.com | Driver@1234 | Mobile or web |

**Every other demo agency has its own staff login and one driver** (password `Agency@1234` / `Driver@1234`), so any mover a customer books can accept, assign and complete the move:

| Agency | Staff login | Driver login |
|---|---|---|
| Dhaka Packers & Movers (Mirpur) | dhakapackers@movemate.com | driver.dhakapackers@movemate.com |
| QuickShift BD (Uttara) | quickshift@movemate.com | driver.quickshift@movemate.com |
| Gulshan Premium Movers | gulshan@movemate.com | driver.gulshan@movemate.com |
| Old Town Shifting (Lalbagh) | oldtown@movemate.com | driver.oldtown@movemate.com |
| Bashundhara Relocation | bashundhara@movemate.com | driver.bashundhara@movemate.com |
| Fast Move Co. (pending verification) | fastmove@movemate.com | driver.fastmove@movemate.com |
| Savar Cargo Movers | savar@movemate.com | driver.savar@movemate.com |

**When does an agency appear to customers?** It must be (1) verified by the admin, (2) have a base area (sign-up or Profile), (3) a truck that is not in maintenance and big enough for the move, free on that date, within 25 km of the pickup, and (4) at least one verified driver. A new agency's dashboard shows a checklist of what is missing, the admin's Verification page shows it too, and the customer's mover list says how many agencies were left out and why.

The demo data also includes **8 moving agencies** with trucks around Dhaka. Two of them are there on purpose to show the matching rules: one is not verified, and one only has a truck in maintenance. See [`docs/SPRINT2.md`](docs/SPRINT2.md).

---

## 4. Run the web dashboard

Keep the server running. In a new terminal:

```bash
cd web
npm install
npm run dev
```

Then:

1. Open http://localhost:5173.
2. **Guest estimate (Sprint 2):**
   1. Click **Get an instant estimate**. No login is needed.
   2. Fill in the move, then click **Calculate estimate** and **Find movers**.
   3. Pressing **Select** asks you to log in. After login you come back to your saved choice.
3. Type one of the demo accounts from the table above (the login page no longer shows demo buttons, release 1.2).
4. Press **Log in**. Each role opens its own home page.
5. Press **Run check**. Your own role shows **200 Allowed** and every other role shows **403 Forbidden**.

---

## 5. Run the mobile app

Keep the server running. In a new terminal:

```bash
cd mobile
npm install
npx expo install --fix      # makes every package match your Expo SDK
npx expo start
```

**On your phone:**

1. Connect the phone to the **same Wi-Fi** as your computer.
2. Scan the QR code. On Android, scan it inside Expo Go. On iPhone, use the Camera app.
3. The app finds the API automatically through your computer's IP address, on port 5000.
4. On Windows, if a firewall pop-up asks about **Node.js**, click **Allow** (Private networks). Otherwise the phone cannot reach the server.

**Without a phone:** press `w` in the Expo terminal to open the app in your browser. You can also press `a` for an Android emulator or `i` for an iOS simulator on a Mac.

---

## 6. API reference

Base URL: `http://localhost:5000`. Protected routes need the header `Authorization: Bearer <token>`.

| Method | Path | Who | What it does |
|---|---|---|---|
| GET | `/api/health` | anyone | Checks the server and the database connection |
| POST | `/api/auth/register` | anyone | Creates an account and emails a 6-digit code; returns `{ needsVerification, email, retryAfter }` (no token yet). Body: `fullName, email, phone?, password, role?` (`customer`, `driver` + `licenseNo`, or `agency_staff` + `agencyName`). When email verification is off it returns `{ token, user }` as before |
| GET | `/api/chat/questions` | anyone | Quick questions for the MoveMate Assistant, and `mode` (`faq` or `ai`) |
| POST | `/api/chat` | anyone | Body: `{ questionId }` or `{ message, history? }`. Returns `{ answer, source, action?, suggestions }`. 20 messages a minute per visitor |
| POST | `/api/auth/forgot-password` | anyone | Body: `email`. Emails a 6-digit reset code (one a minute; same answer whether or not the account exists) |
| POST | `/api/auth/reset-password` | anyone | Body: `email, code, password`. Saves the new password, signs out older logins, returns `{ token, user }` |
| PATCH | `/api/auth/me` | logged in | My profile. Body: `fullName, phone` (empty phone removes it). The email can't be changed |
| POST | `/api/auth/verify-email` | anyone | Body: `email, code`. A right code verifies the email and returns `{ token, user }`. Wrong code → 400 with `attemptsLeft`; 5 wrong tries → 429; expired → 400 `CODE_EXPIRED` |
| POST | `/api/auth/resend-code` | anyone | Body: `email`. Sends a new code (at most one a minute; 429 with `retryAfter` if too soon) |
| POST | `/api/auth/login` | anyone | Logs in and returns `{ token, user }`. Body: `identifier` (email or phone), `password`. An account whose email is not verified gets 403 `EMAIL_NOT_VERIFIED` and a new code |
| GET | `/api/auth/me` | logged in | Returns the current user and role details |
| GET | `/api/customer/home` | customer | Home screen data (C3) |
| GET | `/api/agency/dashboard` | agency_staff | Dashboard counts (A1) |
| GET | `/api/admin/overview` | admin | KPIs (bookings today, trucks on the road, pending verifications, availability), 7-day chart, users by role (S1) |
| GET | `/api/admin/verifications?type=agency\|driver&status=pending\|verified\|rejected\|all` | admin | Verification lists with documents (S2) |
| POST | `/api/admin/agencies/:id/verify`, `/api/admin/drivers/:id/verify` | admin | Body: `decision` = `approve` or `reject`, `reason` (required to reject) |
| GET | `/api/admin/users?q=&role=&status=` | admin | Search users by name / email / phone (S3) |
| PATCH | `/api/admin/users/:id` | admin | Body: `active` (true/false), `reason` (required to suspend) |
| GET | `/api/admin/reports?from=&to=` | admin | Bookings per day, completion rate, revenue, top agencies (S4) |
| GET | `/api/admin/reports.csv?from=&to=` | admin | CSV export, one row per booking |
| GET | `/api/bookings/:id/invoice` | customer, that agency, driver, admin | Invoice (C10): line items, total, advance paid, balance |
| GET | `/api/bookings/:id/invoice.pdf` | same, or `?dl=<link token>` | Invoice as PDF |
| POST | `/api/bookings/:id/invoice/link` | same | A 5-minute PDF link (for phones) |
| POST | `/api/bookings/:id/review` | customer | Body: `rating` 1–5, `comment` (optional, ≤ 500). Only after Completed, once |
| GET | `/api/agencies/:id/reviews` | public | Average rating and the latest reviews |
| GET | `/api/catalog` | anyone | Areas, home sizes and heavy items for the form |
| POST | `/api/estimates` | anyone (guest or logged in) | Instant estimate. Body: `pickupArea, pickupAddress?, pickupFloor, pickupHasLift, dropoffArea, dropoffAddress?, dropoffFloor, dropoffHasLift, homeType, heavyItems: { fridge: 1 }`. Returns the price range, breakdown, vehicle, crew and reason. |
| GET | `/api/estimates/:id` | anyone | A saved estimate |
| GET | `/api/estimates/:id/agencies?date=YYYY-MM-DD&sort=best` | anyone | Verified agencies with a free truck that day, ranked. `sort` can be `best`, `price`, `rating` or `distance`. |
| POST | `/api/bookings` | customer | Book a move. Body: `estimateId, agencyId, moveDate, moveTime, pickupAddress, dropoffAddress, contactPhone, notes?`. The price is set by the server. |
| GET | `/api/bookings` | customer | My Bookings |
| GET | `/api/bookings/:id` | the customer, that agency's staff, or admin | One booking |
| POST | `/api/bookings/:id/pay` | customer | Pay the advance. Body: `method` (`bkash`, `nagad`, `card` or `cash_on_delivery`) plus `walletNumber, pin` or `cardNumber, expiry, cvc`. Sandbox only. |
| GET | `/api/agency/requests?view=new` | agency_staff | Incoming requests. `view` can be `new`, `accepted`, `declined` or `all`. |
| POST | `/api/agency/requests/:id/accept` | agency_staff | Accept a request |
| POST | `/api/agency/requests/:id/reject` | agency_staff | Reject a request. Body: `reason` (required). |
| GET | `/api/agency/requests?view=to_assign` | agency_staff | Accepted, confirmed bookings that still need a truck |
| GET | `/api/agency/profile` | agency_staff | Profile, verification status, documents, service-zone and area options (A5) |
| PATCH | `/api/agency/profile` | agency_staff | Edit `name, phone, address, serviceAreas[], baseArea` |
| POST | `/api/agency/documents` | agency_staff | Upload the trade licence. Body: `fileName, mimeType` (PDF/JPG/PNG), `dataBase64` (max 5 MB) |
| GET | `/api/agency/documents/:id/file` | that agency's staff, admin | Download an uploaded document |
| GET | `/api/agency/fleet` | agency_staff | Vehicles (with next job), drivers, crew count (A4) |
| POST | `/api/agency/vehicles` | agency_staff | Add a vehicle. Body: `plateNo, type, capacityM3` |
| PATCH | `/api/agency/vehicles/:id` | agency_staff | Body: `status` = `available`, `on_job` or `maintenance`. Matching uses it at once. |
| PATCH | `/api/agency/crew` | agency_staff | Body: `crewAvailable` |
| POST | `/api/agency/drivers` | agency_staff | Add a driver: `fullName, email, phone, licenseNo, password` (new login, pending verification), or just `email` of a driver who signed up alone |
| GET | `/api/agency/requests/:id/allocation` | agency_staff | Suitable trucks ranked by ETA/distance, plus drivers (A3) |
| POST | `/api/agency/requests/:id/assign` | agency_staff | Body: `vehicleId, driverId`. Notifies the driver and the customer. |
| GET | `/api/driver/jobs` | driver | Current jobs (with `needsResponse`, `nextStatus`) and the last 5 completed (D1) |
| GET | `/api/driver/jobs/:id` | driver | One job with map data and last truck position (D2/D3) |
| POST | `/api/driver/jobs/:id/accept` | driver | Accept a dispatch → status `dispatched`, tracking starts |
| POST | `/api/driver/jobs/:id/reject` | driver | Body: `reason` (5–300 chars). The agency assigns someone else. |
| POST | `/api/driver/jobs/:id/status` | driver | Body: `status` = the next step: `arrived_at_pickup`, `in_transit`, `completed` (creates the invoice) |
| POST | `/api/driver/jobs/:id/location` | driver | Body: `lat, lng`, optional `heading` (°), `speed` (m/s), `accuracy` (m), `source` (`device`/`demo`). Send every 5 s during the trip; recalculates the ETA and road route |
| GET | `/api/maps/config` | logged in | Which map to use: Google (browser key, map ID) or OpenStreetMap |
| GET | `/api/bookings/:id/tracking` | customer, that agency, assigned driver, admin | Live tracking (C9). `409` before dispatch and after completion |
| GET | `/api/notifications` | logged in | Latest 30 notifications + unread count |
| POST | `/api/notifications/:id/read` | logged in | Mark one as read |
| POST | `/api/notifications/read-all` | logged in | Mark all as read |
| GET | `/api/events` | logged in | Live updates (Server-Sent Events): `notification`, `booking`, `tracking`, `read` |
| GET | `/api/push/config` | logged in | Whether Firebase push is on, and the public web settings |
| POST / DELETE | `/api/push/tokens` | logged in | Register / remove this browser or phone for Firebase push. Body: `token, platform` |

### Error codes

| Code | Meaning |
|---|---|
| `400` | A field is wrong. The `fields` object says which one. |
| `401` | Not logged in, or the token is invalid or expired |
| `403` | Wrong role, or the account is suspended |
| `409` | Already registered (email, phone, licence, plate), or the truck/driver cannot take this job |
| `402` | Payment declined (the booking stays saved) |
| `404` | Estimate or booking not found |
| `413` | Uploaded file is larger than 5 MB |
| `429` | Too many login or estimate attempts |

---

## 7. Acceptance criteria and where they are met

Sprint 2 (PB-02, PB-03, PB-04): see [`docs/SPRINT2.md`](docs/SPRINT2.md).
Sprint 3 (PB-05, PB-06, PB-07): see [`docs/SPRINT3.md`](docs/SPRINT3.md).
Sprint 4 (PB-08, PB-09): see [`docs/SPRINT4.md`](docs/SPRINT4.md).
Sprint 5 (PB-10, PB-11, PB-12): see [`docs/SPRINT5.md`](docs/SPRINT5.md).
Sprint 6 (PB-13, PB-14, PB-15, EN-03): see [`docs/SPRINT6.md`](docs/SPRINT6.md) and [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### Sprint 1

| Backlog item | Acceptance criterion | Where |
|---|---|---|
| **EN-01** Project setup & database | Repo has `/mobile`, `/web`, `/server`, and each runs from this README | This repo |
| | Schema has users, agencies, vehicles, bookings, move details, payments and invoices, with foreign keys | `server/db/schema.sql`, `docs/DATABASE.md` |
| | `main` is protected and merges need one reviewed PR | `.github/pull_request_template.md`, plus GitHub settings (see section 8) |
| **EN-02** UI/UX wireframes | Done in Figma | `docs/design/` (UI, use case and UML class diagrams, editable in Figma) |
| **PB-01** Secure login & role-based access | Register with name, email/phone and password. Passwords are hashed with bcrypt and login returns a JWT. | `server/src/routes/auth.js` |
| | 4 roles. Wrong-role API calls return 403. | `server/src/middleware/auth.js`, `server/src/routes/roles.js`, tests in `server/tests/api.test.js` |
| | After login, the app opens the correct home screen for the role | `web/src/App.jsx`, `mobile/src/screens/HomeScreen.js` |

### Extra security in this build

- Forgot password (release 1.3): a 6-digit code by email (10 minutes, 5 tries) lets the user set a new password; logins made before the reset stop working.
- New accounts must confirm their email with a 6-digit code before they can log in (release 1.1). Codes work for 10 minutes and 5 tries, only a hash is stored, and a new code can be requested once a minute.
- Admin accounts cannot be created through sign-up. The only admin is the one `db:setup` creates.
- A wrong password and an unknown email give the same message and take the same time. This stops attackers from finding out which emails are registered.
- Login and sign-up are rate-limited.
- Suspended accounts are blocked immediately, even if they already hold a valid token.
- The mobile app keeps the token in the phone's secure storage (Keychain or Keystore).

---

## 8. Put it on GitHub

```bash
git init
git add .
git commit -m "Sprint 1: database, auth API, web & mobile login"
git branch -M main
git remote add origin https://github.com/<your-team>/movemate.git
git push -u origin main
```

Then protect `main`:

1. Open GitHub → **Settings → Branches → Add branch protection rule**.
2. Set the branch name pattern to `main`.
3. Tick **Require a pull request before merging** with **1 approval**.

`.env` files are in `.gitignore`, so passwords and secrets are never committed.

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `db:setup` says **ECONNREFUSED** | PostgreSQL is not running. Start it from Windows Services, with `docker compose up -d`, or check that the Supabase URL is correct. |
| `password authentication failed` | Put your real `postgres` password in `DATABASE_URL` in `server/.env`. |
| Web shows "Cannot reach the MoveMate server" | Start the server (`npm run dev` in `server/`) and keep that terminal open. |
| Phone shows "Cannot reach the MoveMate server at http://…:5000" | Put the phone on the same Wi-Fi as the computer and allow Node.js through the firewall. If it still fails, find your computer's IP (`ipconfig` on Windows) and put it in `mobile/.env`, e.g. `EXPO_PUBLIC_API_URL=http://192.168.0.105:5000`. Then restart `npx expo start`. |
| Expo Go says "Project is incompatible with this version of Expo Go" | The message names the SDK your Expo Go supports. Run `npx expo install expo@~<that SDK>.0.0`, then `npx expo install --fix`. |
| Expo cannot connect in "Tunnel" mode | Use the default LAN mode. In tunnel mode, set `EXPO_PUBLIC_API_URL` as shown above. |
| Port 5000 is already in use (common on macOS: AirPlay) | Set `PORT=5001` in `server/.env`. Then set `VITE_API_PROXY=http://localhost:5001` in `web/.env` and `EXPO_PUBLIC_API_URL=http://<your-ip>:5001` in `mobile/.env`. |
| `npm test` fails at login | Run `npm run db:setup` first so the demo accounts exist. |
| Track page says "Google Maps is not available" | The browser key is wrong, not allowed for `http://localhost:5173/*`, the Maps JavaScript API is not enabled, or billing is off. The page falls back to OpenStreetMap meanwhile. |
| Phone app: "Unable to resolve module expo-location" (or react-native-maps) | Run `npx expo install expo-location react-native-maps` in `mobile/`, then restart `npx expo start`. |
| Phone says location permission is off | iPhone: Settings → Expo Go → Location → *While Using the App*. Android: Settings → Apps → Expo Go → Permissions → Location. |
| Map shows a grey grid but no streets | The map tiles come from openstreetmap.org: check the internet connection. Trucks and pins still show. |
| The green "live" dot next to the bell is grey | The live connection is reconnecting (server restarted or Wi-Fi dropped). Screens still refresh every 5 s. |
| "Turn on" notifications says Blocked | Allow notifications for `localhost:5173` in the browser's site settings (padlock icon), then try again. |
| `tenant/user … not found` with Supabase | The free Supabase project is paused. Open the Supabase dashboard and click **Restore project**. |

---

## 10. Team & Scrum roles

- **Product Owner:** Intisar Tahmid Naheen
- **Scrum Master (rotating weekly):**
  - Sprints 1 & 4: Maisha Zafri
  - Sprints 2 & 5: Ahmed As Sadik
  - Sprints 3 & 6: Syed Mohammad Zubaer Abdullah
- **Development Team:**
  - Maisha Zafri (backend & database)
  - Ahmed As Sadik (backend + API)
  - Syed Mohammad Zubaer Abdullah (frontend & UI/UX)

**Project complete:** all 6 sprints and the 18 scheduled backlog items (113 story points) are done. Left out of release 1.0, as planned in the presentation: PB-16 moving insurance (Won't have this time). Ideas for later: background GPS and push in a custom app build, multi-truck dispatch, a paid hosting plan for 99.9 % uptime (NFR-02).
