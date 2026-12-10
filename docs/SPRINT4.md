# Sprint 4 — Agency Fleet & Dispatch (Week 4)

**Scrum Master:** Maisha Zafri · **Product Owner:** Intisar Tahmid Naheen · **Dev team:** Maisha, Ahmed, Syed
**Sprint goal:** agencies keep their profile and fleet up to date, and send the nearest suitable truck and a driver to each confirmed booking.
**Committed:** PB-08 (8 pts) + PB-09 (8 pts) = **16 points**.

## Acceptance criteria → where they are met

### PB-08 Agency profile & fleet availability
| Acceptance criterion | Where | Test |
|---|---|---|
| Name, service areas, contact and trade licence can be edited / uploaded | Web **Profile (A5)**; `PATCH /api/agency/profile`, `POST /api/agency/documents` | `fleet.test.js` › profile edit, validation, licence upload/download |
| Status shows Pending / Verified | A5 header badge (from `agencies.verification_status`) | profile test |
| Vehicles can be added with type, plate and capacity | Web **Fleet & Crew (A4)** → Add a vehicle; `POST /api/agency/vehicles` | add vehicle, duplicate plate 409, bad values 400 |
| Status toggles Available / On Job / Maintenance | A4 status dropdown (saves instantly); `PATCH /api/agency/vehicles/:id` | maintenance toggle test |
| Availability changes are reflected in matching within 1 minute | Matching reads `vehicles.status` live on every search — no cache, so the change is **immediate** | "maintenance removes Shifty from matching and restores it" |

### PB-09 Nearest vehicle allocation
| Acceptance criterion | Where | Test |
|---|---|---|
| Suggestions ranked by GPS distance and live-traffic ETA (Google Maps) | Web **Assign (A3)**; `GET /api/agency/requests/:id/allocation`. Uses Google Routes API (traffic-aware) when `GOOGLE_MAPS_API_KEY` is set, otherwise an estimate (road distance ≈ straight line × 1.35 at 18 km/h). Each row says *live traffic* or *estimated*. | allocation ranking test |
| Only vehicles with capacity ≥ estimated load are shown | `neededCapacity = load ÷ number of trucks`; smaller trucks are hidden and counted ("Not shown: 1 too small") | capacity filter test |
| Assigning a job notifies the driver | "Assign & notify driver" → `POST /assign`; notification to the driver (and to the customer; and to the old driver if reassigned). Driver sees it on web D1 and in the mobile app within 5 s. | assign/notify test, reassign test |

## Allocation rules
1. Only bookings this agency **accepted** and that are **confirmed** (paid or cash on delivery) can be assigned.
2. Trucks hidden: too small, in maintenance, or already assigned to another active booking that day.
3. Distance/ETA measured from the truck's last GPS position (or the agency base if unknown) to the pickup area. Sorted by ETA, then distance; the first is marked **Nearest**.
4. Drivers already assigned to another booking that day are shown but disabled.
5. A truck or driver can't be double-booked on the same day (server returns 409).

**Known limitation:** a move that needs several large trucks gets one lead truck and driver assigned in the app; the other trucks are arranged by the agency. Multi-truck dispatch is in the backlog for after Sprint 6.

## Demo script (≈5 minutes)
1. Log in as **agency@movemate.com / Agency@1234** → **Profile**: tick *Savar*, Save; upload a PDF as the trade licence; click **View**. Badge shows *Verified*.
2. **Fleet & Crew**: add `DHA-METRO-T 15-9090` (Pickup, 7 m³). Set `DHA-METRO-T 11-2345` to *Maintenance*.
3. In a private window, as a guest, get an estimate Dhanmondi → Gulshan (1 BHK) → Shifty Movers has fewer/no free trucks. Set the truck back to *Available* → Shifty shows again straight away.
4. Log in as **customer@movemate.com / Customer@1234** → book Shifty, pay with bKash (PIN `12345`).
5. Agency → **Requests** → Accept → **Assign** → *Find nearest truck* → nearest is marked → choose driver **Karim Hossain** → **Assign & notify driver**.
6. Log in as **driver@movemate.com / Driver@1234** (web or phone) → the new job and the "New job" update appear.
7. Customer → **My bookings** shows "Truck DHA-METRO-T 11-2345 · Driver Karim Hossain".

## Sprint review checklist
- [ ] `npm test` → 60 pass
- [ ] Demo script runs end to end
- [ ] Burndown updated in Notion (16 pts)
- [ ] PR `sprint-4` → `main` reviewed and merged
- [ ] Retro: what went well / what to improve / actions for Sprint 5
