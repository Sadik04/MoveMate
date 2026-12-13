# Sprint 5 — Live Tracking & Alerts (Week 5)

**Scrum Master:** Ahmed As Sadik · **Product Owner:** Intisar Tahmid Naheen · **Dev team:** Maisha, Ahmed, Syed
**Sprint goal:** drivers accept jobs and report progress, customers watch their truck live with an ETA, and everyone gets real-time notifications.
**Committed:** PB-10 (5 pts) + PB-11 (8 pts) + PB-12 (5 pts) = **18 points**.

## Acceptance criteria → where they are met

### PB-10 Driver jobs & transit status
| Acceptance criterion | Where | Test (`server/tests/transit.test.js`) |
|---|---|---|
| Job list shows date, pickup, drop-off and load; driver can accept or reject a dispatch | Web **My jobs (D1)**, mobile driver home; `GET /api/driver/jobs`, `POST /api/driver/jobs/:id/accept`, `POST …/reject` (reason required; the agency is told to assign another driver) | "a new dispatch shows…", "rejecting needs a reason…", "accepting sets Dispatched…" |
| Statuses Dispatched → Arrived at Pickup → In Transit → Completed, visible to agency and customer within 3 s | Big ordered buttons on **Active job (D4)**; `POST /api/driver/jobs/:id/status` only allows the next step. Each change is pushed to the customer (C3, My bookings, C9) and the agency (A1 Live jobs) through the live event stream — measured ≈1 s | "statuses go in order…", "status changes reach the customer and agency live, within 3 seconds" |
| "Completed" triggers invoice generation | On Completed the server creates the invoice (line items, advance paid, balance due), frees the truck and ends tracking. Shown in My bookings; the invoice screen & PDF are PB-13 (Sprint 6) | "Completed creates the invoice…" |

### PB-11 Live GPS tracking & ETA
| Acceptance criterion | Where | Test |
|---|---|---|
| Driver's live GPS location is shown on an integrated map (refresh 5–10 s) | Driver app sends its position every **5 s** (`POST /api/driver/jobs/:id/location`). Customer **Track (C9)** shows an OpenStreetMap map with the truck, pickup and drop-off; the truck moves on each live event, and the screen also refreshes every 8 s | "a new GPS position moves the truck…" |
| ETA is recalculated from live traffic data | Every position recalculates distance & ETA to the next stop. With `GOOGLE_MAPS_API_KEY` it uses the Google Routes API with `TRAFFIC_AWARE` routing (at most every 20 s per trip to keep costs low); without a key it estimates and says so on screen | "…recalculates the ETA", "in transit, the ETA is to the drop-off" |
| Tracking is available only while the booking is active | `GET /api/bookings/:id/tracking` returns 409 before the driver accepts and after Completed; positions are refused outside the trip; only the customer, the agency, the assigned driver and admin can see it | "tracking is not available before…", "only the customer…", "tracking ends when…" |

### PB-12 Real-time notifications
| Acceptance criterion | Where | Test |
|---|---|---|
| Push via Firebase Cloud Messaging on request, accept/reject, assignment, status and payment | Every notification is also sent through **FCM HTTP v1** to the user's registered browsers/phones (`server/src/services/push.js`, signed with the service-account key; no Firebase package). Web: Notifications → *Turn on* registers the browser (service worker `web/public/firebase-messaging-sw.js`). Optional — see "Firebase setup" | "with Firebase settings, events are pushed through FCM (signed request)" |
| In-app notification list with read / unread state | Web **Notifications (C11)** and bell with unread count; mobile Notifications screen. Tap one to mark it read, or *Mark all as read* | "notifications have read / unread state…" |
| Notifications are delivered within 5 seconds | Live event stream `GET /api/events` (Server-Sent Events): a pop-up appears on web and mobile ≈1 s after the event | "status changes reach … within 3 seconds" |

## How it works
- **Dispatch:** when the agency assigns a truck & driver (A3), the driver gets a *New job* notification and Accept / Reject buttons. Accept → status **Dispatched**, the truck is set to *On job*, tracking starts. Reject (with reason) → the job goes back to the agency's **Assign** list with the reason shown.
- **Live updates:** each logged-in app keeps one open `GET /api/events` connection. The server sends `notification`, `booking` (status change), `tracking` (new truck position) and `read` events. If the connection drops, the apps reconnect by themselves and fall back to a refresh every 5 s.
- **Map:** OpenStreetMap tiles drawn by our own component (web: `web/src/components/map/`, mobile: `mobile/src/components/TileMap.js`) — no map package or API key needed.
- **Driver position:** **Live GPS** (the phone's or browser's real location, with heading, speed and accuracy) or **Demo drive** (moves the truck towards the next stop every 5 s, for classroom demos). See "Live GPS on Google Maps".
- **Invoice:** `INV-<booking no>`; line items are the estimate breakdown plus the agency's rate adjustment, so they add up to the agreed price; advance paid = successful online payment; balance = total − advance.

## Live GPS on Google Maps
The customer sees the driver's **real phone GPS** on a **Google map**: the truck glides to each new position (sent every 5 s), turns with the driving direction, shows speed and a GPS-accuracy circle, follows the **real road route** to the next stop, and the map has a **live traffic** layer and a *Follow truck* button.

| Part | Web (laptop browser) | Mobile app (Expo Go) |
|---|---|---|
| Driver's GPS | Browser location (*Live GPS* on the Active job page) | Phone GPS with `expo-location` (*Live GPS* on the job screen) |
| Customer's map | Google Maps JavaScript API (with `GOOGLE_MAPS_BROWSER_KEY`), otherwise OpenStreetMap | `react-native-maps`: Google Maps on Android, Apple Maps on iPhone (Google Maps on iPhone needs a custom build) |
| Road route & ETA | Google Routes API, traffic-aware (with `GOOGLE_MAPS_API_KEY`), otherwise estimated | same |

Notes:
- GPS is shared while the driver keeps MoveMate open (foreground). Sharing with the screen off needs a custom app build (background location), planned for release.
- If no position arrives for 30 s, the customer sees "No GPS from the driver for … — showing the last known position".
- *Demo drive* is still there for classroom demos where the phone does not move.

### Google Maps setup (≈15 minutes, needs a billing account; class use stays inside Google's free monthly usage)
1. https://console.cloud.google.com → create a project **MoveMate** → **Billing**: link a billing account (a card is required; new accounts also get a free trial).
2. **APIs & Services → Library**: enable **Maps JavaScript API** and **Routes API**.
3. **APIs & Services → Credentials → Create credentials → API key** — make **two** keys:
   - **Server key** → *Edit* → API restrictions: **Routes API** only. Put it in `server/.env` as `GOOGLE_MAPS_API_KEY=...`
   - **Browser key** → Application restrictions: **Websites** → add `http://localhost:5173/*` → API restrictions: **Maps JavaScript API** only. Put it in `server/.env` as `GOOGLE_MAPS_BROWSER_KEY=...`
4. Restart the server (`Ctrl + C`, then `npm run dev`) and reload the web page. The Track page now shows the Google map. If the key is wrong or restricted, the page says so and falls back to OpenStreetMap.
5. Never share these keys or put them on GitHub (`.env` is already ignored by git).

## Firebase setup (optional, ≈10 minutes)
Without these settings everything works, and push is reported as "off" (in-app and desktop pop-ups still arrive in real time).
1. https://console.firebase.google.com → **Add project** → name it *MoveMate*.
2. **Project settings → Service accounts → Generate new private key.** Save the file as `server/firebase-service-account.json` (it is in `.gitignore` — never commit it, never share it).
3. **Project settings → General → Your apps → Web (`</>`)** → register "MoveMate web" → copy the `firebaseConfig` values.
4. **Project settings → Cloud Messaging → Web Push certificates → Generate key pair** → copy the key.
5. In `server/.env`:
   ```
   FIREBASE_SERVICE_ACCOUNT_FILE=firebase-service-account.json
   FIREBASE_WEB_CONFIG={"apiKey":"...","authDomain":"...","projectId":"...","messagingSenderId":"...","appId":"..."}
   FIREBASE_VAPID_KEY=...
   ```
6. Restart the server. In the web app: **Notifications → Turn on** → allow. It should say *Firebase push notifications reach this browser even when MoveMate is closed.*

## Demo script (≈6 minutes)
1. Customer (**customer@movemate.com / Customer@1234**): book Shifty Movers, pay with bKash (PIN `12345`).
2. Agency (**agency@movemate.com / Agency@1234**): Requests → Accept → Assign → nearest truck → driver **Karim Hossain** → *Assign & notify driver*.
3. Driver (**driver@movemate.com / Driver@1234**, phone or web): *New dispatch* → **Accept job**. The customer sees a pop-up and the home card turns "On the road now" within ~1 s; the agency dashboard shows it under **Live jobs**.
4. Driver: **Live GPS** on the phone (walk or ride a little) or **Demo drive**. Customer: **Track** → the truck moves on the map every 5 s, turns with the heading, and the ETA updates.
5. Driver taps **Arrived at pickup → In transit → Completed**. The customer's stepper and the agency's Live jobs update each time.
6. Customer: **My bookings** shows the invoice (total, paid, balance). **Notifications** lists every step with unread dots.
7. Optional: driver 2 (**driver2@movemate.com**) rejects a job with a reason → the agency sees it on **Assign**.

## Known limitations
- A multi-truck move tracks its lead truck (as in Sprint 4).
- Without a Google Maps key, the ETA uses the estimated city speed, not live traffic (the screen says "estimated").
- GPS is shared only while the driver app is open (no background location in Expo Go).
- On iPhone in Expo Go the customer map is Apple Maps; Android shows Google Maps.
- Push to the *mobile* app needs a development build with `expo-notifications`; Expo Go shows the in-app banner instead.

## Sprint review checklist
- [ ] `npm test` → 81 pass
- [ ] Demo script runs end to end (web + phone)
- [ ] Burndown updated in Notion (18 pts)
- [ ] PR `sprint-5` → `main` reviewed and merged
- [ ] Retro: what went well / what to improve / actions for Sprint 6
