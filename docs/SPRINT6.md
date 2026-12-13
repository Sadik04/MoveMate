# Sprint 6 — Admin, QA & Release (Week 6)

**Scrum Master:** Syed Mohammad Zubaer Abdullah · **Product Owner:** Intisar Tahmid Naheen · **Dev team:** Maisha, Ahmed, Syed
**Sprint goal:** finish the product: invoices and reviews for customers, the Super Admin panel, testing, hardening and deployment.
**Committed:** PB-13 (3) + PB-14 (3) + PB-15 (8) + EN-03 (5) = **19 points**.

## Acceptance criteria → where they are met

### PB-13 Digital invoice
| Acceptance criterion | Where | Test |
|---|---|---|
| Invoice is generated automatically when status becomes Completed | Created in the same transaction as "Completed" (Sprint 5, `services/invoice.js`) | `transit.test.js`, `sprint6.test.js` |
| Shows itemised charges, advance paid and balance | **C10 Invoice & rating** (web + mobile): line items, total, advance (with method / card ····4242), balance due | "the invoice shows itemised charges…" |
| Invoice can be downloaded as PDF | **Download PDF** → `GET /api/bookings/:id/invoice.pdf`, drawn by our own PDF writer (`services/pdf.js`, no package). Phones get a 5-minute link (`POST …/invoice/link`) because the phone browser can't send the login | "downloads as a valid PDF", "5-minute download link…" |

### PB-14 Rate & review agency
| Acceptance criterion | Where | Test |
|---|---|---|
| 1–5 stars plus optional comment, only after Completed | C10 star picker + comment (≤ 500 chars); `POST /api/bookings/:id/review` refuses earlier | "reviews are only allowed after Completed…" |
| One review per booking | Unique `reviews.booking_id` + check → 409 | "only one review per booking" |
| Agency average rating updates instantly | Same transaction: `rating = (rating × count + stars) ÷ (count + 1)`, two decimals. Shown in matching, agency profile reviews and admin reports; the agency gets a notification | "the agency average rating updates instantly" |

### PB-15 Admin verification, users & reports
| Acceptance criterion | Where | Test |
|---|---|---|
| Pending list shows documents; approve / reject with reason | **S2 Verification**: tabs Agencies / Drivers, filters, trade-licence documents open in a new tab, Approve, Reject (reason required, shown to the agency) | "S2: pending agencies show their documents…" |
| Unverified agencies never appear in matching | Matching reads `verification_status = 'verified'` on every search; unverified **drivers** can't be assigned either | "…approving puts them in matching", "a driver who is not verified cannot be assigned" |
| Admin can suspend or reactivate any user | **S3 Users**: search name / email / phone, role & status filters, Suspend (reason) / Reactivate. Suspension logs the user out everywhere at once; you can't suspend yourself | "S3: search users; suspend…" |
| Dashboard shows bookings per day, completion rate and top agencies, with CSV export | **S1 Overview** (bookings today, trucks on the road, pending verifications, API availability, 7-day chart) and **S4 Reports** (date filter, bookings-per-day chart with table view, completion-rate gauge, top agencies, **Export CSV**) | "S1…", "S4…", "S4: the report exports as CSV" |

Every admin decision is stored in `admin_actions` (who, what, why, when).

**Agency onboarding (added after review):** every demo agency has its own staff and driver login; agencies choose their base area at sign-up, add drivers in Fleet & Crew (the admin verifies them), and see a "Get listed for customers" checklist. Matching lists an agency only when it is verified, has a base area, a suitable free truck within 25 km and a verified driver, and tells the customer why others were left out (`tests/onboarding.test.js`).
Completion rate = completed ÷ (completed + cancelled) for bookings created in the period; open bookings are shown separately.

### EN-03 Testing, hardening & deployment
| Acceptance criterion | Where |
|---|---|
| API tests cover estimate, booking, dispatch and tracking flows | **105 automated tests** in `server/tests/` (one per acceptance criterion) + `e2e.test.js`: one move through every role, asserting each request answers in < 2 s |
| NFR-01 (< 2 s response) verified by a load test | `npm run loadtest` — 50 virtual users × 30 s (configurable) on the busiest requests; prints p50/p95/p99 and PASS/FAIL |
| Web dashboard and API deployed; Android APK built | `render.yaml` (Render, one service for API + web), `mobile/eas.json` (APK profile). Step by step: [`DEPLOYMENT.md`](DEPLOYMENT.md) |

**Hardening added this sprint:** security headers on every response (no-sniff, no framing, referrer policy, HSTS in production), API-wide rate limit per IP, trusted proxy in production, graceful shutdown, download tokens that can't be used as logins, CSV formula-injection protection, unverified drivers blocked from jobs, and a re-run of `db:setup` no longer resets ratings or the admin's verification decisions.

## Demo script (≈6 minutes)
1. Customer: **My bookings** → a completed move → **Invoice & rate the mover** → **Download PDF** → 4 stars + comment → *Thank you! … now has ★ 4.79*.
2. Agency: **Profile** → *Customer reviews* shows the new review.
3. Admin (**admin@movemate.com / Admin@1234**): **Overview** (KPIs + 7-day chart) → **Verification**: *Fast Move Co.* → **Approve** → as a guest, an estimate from Motijheel now lists Fast Move Co. → back to admin, **Reject…** with a reason → it disappears again.
4. **Users**: search "rahim" → Suspend… with a reason → that customer's open app is logged out → **Reactivate**.
5. **Reports**: last 30 days → completion-rate gauge, chart, top agencies → **Export CSV** → open in Excel.
6. Show the load test result (`npm run loadtest`) and the deployed site / APK.

## Sprint review checklist
- [ ] `npm test` → 105 pass
- [ ] `npm run loadtest` → PASS (screenshot for the report)
- [ ] Site deployed on Render; APK installed on an Android phone
- [ ] Burndown updated in Notion (19 pts) — project total 113 points delivered
- [ ] PR `sprint-6` → `main` reviewed and merged
- [ ] Final retro
