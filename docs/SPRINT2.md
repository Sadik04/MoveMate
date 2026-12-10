# Sprint 2 (Week 2): Instant Estimate & Matching

**Scrum Master:** Ahmed As Sadik
**Product Owner:** Intisar Tahmid Naheen
**Committed:** 21 story points

| Item | Story | Points |
|---|---|---|
| PB-02 | Guest instant estimate & pricing | 8 |
| PB-03 | Vehicle & crew recommendation | 5 |
| PB-04 | Smart agency recommendation | 8 |

## Acceptance criteria and where they are met

| Item | Acceptance criterion | Where | Test |
|---|---|---|---|
| PB-02 | A guest enters pickup, drop-off, home size, floor/lift and heavy items, with no account | Screen C4: `web/src/components/estimate/MoveDetails.jsx`, `mobile/src/screens/MoveDetailsScreen.js` | "a guest gets an estimate without logging in…" |
| PB-02 | Price = base fare + distance + load + crew + heavy items + floor surcharge, shown as a min–max range with a breakdown | `server/src/services/pricing.js`, screen C5 | "breakdown adds up to the subtotal…" |
| PB-02 | The result appears within 5 seconds, and login is asked only when booking | `computedInMs` in the API response; `selectAgency()` in both `App` files | "…within 5 seconds" |
| PB-03 | Vehicle type is chosen from the load using capacity rules | `recommendVehicle()` | "the smallest vehicle that fits is chosen" |
| PB-03 | Crew size depends on home size, heavy items and stairs | `recommendCrew()` | "crew grows with heavy items and stairs…" |
| PB-03 | A short reason is shown | "Why this recommendation?" box (C5) | "a guest gets an estimate…" (checks the reason) |
| PB-04 | Only verified agencies with a suitable free vehicle on that date are listed | `server/src/services/matching.js` | "lists only verified agencies…", "a vehicle already booked…" |
| PB-04 | Ranking uses distance, rating and cost | `WEIGHTS` in `matching.js` | "exactly one Best Match…" |
| PB-04 | The top result is tagged "Best Match" and the list can be re-sorted | Screen C6 sort chips | "the list can be re-sorted…" |

## Pricing rules (BDT)

| Part | Rule |
|---|---|
| Load | Home size base load + volume of each heavy item. Base loads: Studio 6 m³, 1 BHK 10, 2 BHK 15, 3 BHK+ 24, Office 20. |
| Vehicle | Smallest that fits the load: Pickup 7 m³, Mini Truck 12, Medium Truck 20, Large Truck 28. Above 28 m³, several large trucks. |
| Base fare | Pickup ৳1,500, Mini ৳2,500, Medium ৳3,500, Large ৳5,000 (per vehicle) |
| Distance | Pickup ৳40/km, Mini ৳55, Medium ৳70, Large ৳90 (per vehicle) |
| Load handling | ৳120 per m³ |
| Crew | ৳600 per packer. Size = home size (2–4), +1 for every 3 heavy items, +1 for a 3rd floor or higher without a lift. Maximum 6. |
| Heavy items | ৳250–500 each, piano ৳1,500 |
| Floors | ৳300 per floor by stairs, ৳50 per floor with a lift (pickup and drop-off) |
| Range | Minimum = subtotal × 0.92, maximum = subtotal × 1.12, rounded to ৳100 |

**Distance:** with `GOOGLE_MAPS_API_KEY` set, the Google Routes API gives the driving distance with live traffic. Without a key, the distance is estimated as the straight line between the areas × 1.35, at 18 km/h in city traffic. The app always works without a key.

## Agency matching rules

1. Only **verified** agencies are considered.
2. The agency needs enough vehicles that:
   - are **big enough** (capacity ≥ load ÷ number of vehicles),
   - are **not in maintenance**, and
   - are **not booked** on that date.
3. The agency's base must be within **25 km** of the pickup point.
4. Each agency's **price** = the middle of the estimate range × the agency's price factor (0.88–1.18).
5. The **score** is calculated as follows:
   - Rating counts 40%, distance to the pickup 35% and price 25%.
   - Each factor is scaled 0–1 against the other candidates.
   - The highest score gets **Best Match**.
6. The list can be sorted by **best match**, **price**, **rating** or **distance**.

### Demo data (from `npm run db:setup`)

| Agency | Base | Rating | Trucks | Shown? |
|---|---|---|---|---|
| Shifty Movers Ltd. | Dhanmondi | 4.8 | 2 mini, 1 large (maintenance) | Only for loads up to 12 m³ |
| Dhaka Packers & Movers | Mirpur | 4.6 | mini, medium | Yes |
| QuickShift BD | Uttara | 4.4 | pickup, mini | Loads up to 12 m³ |
| Gulshan Premium Movers | Gulshan | 4.9 | medium, large | Yes |
| Old Town Shifting | Lalbagh | 4.1 | pickup, mini | Loads up to 12 m³ |
| Bashundhara Relocation | Bashundhara | 4.5 | 2 large, medium | Yes (the only one with two large trucks) |
| Fast Move Co. | Motijheel | not verified | mini, medium | **Never** (not verified) |
| Savar Cargo Movers | Savar | 4.3 | 1 mini (maintenance) | **Never** (no free vehicle) |

## Sprint Review demo script

1. Go to http://localhost:5173, click **Get an instant estimate**, and choose **Dhanmondi → Gulshan**:
   - **1 BHK**
   - **pickup floor 3, no lift**
   - **1 fridge, 1 double bed**
2. Click **Calculate estimate**. The result shows a price range, a Mini Truck, 3 packers and the reasons. Open **View price breakdown**.
3. Click **Find movers**:
   - Shifty Movers is **Best Match**.
   - Fast Move Co. and Savar Cargo are left out ("Not shown: 1 unverified, 1 without a suitable free truck").
4. Sort by **Price**, then by **Rating**.
5. Click **Select** on the Best Match. The app asks you to log in, because login is only required at booking. Log in as **Customer** and you return to the saved estimate and selection.
6. Go back and change the home size to **3 BHK+**. The truck changes to Large and the list of agencies changes.
7. In a terminal, run `npm test` in `server/`: 32 tests pass.
