# MoveMate database

PostgreSQL schema: [`server/db/schema.sql`](../server/db/schema.sql). It follows the UML class diagram.

- **13 tables**
- **8 enum types** (`user_role`, `booking_status`, `vehicle_type`, `vehicle_status`, `home_type`, `verification_status`, `payment_method`, `payment_status`)
- Primary keys are UUIDs (`gen_random_uuid()`), so ids are hard to guess.
- `updated_at` columns are kept current by a trigger.

## Entity–relationship diagram

GitHub draws this diagram automatically. In VS Code, use a Mermaid preview extension.

```mermaid
erDiagram
  users ||--o| agency_staff : "is (role agency_staff)"
  users ||--o| drivers : "is (role driver)"
  agencies ||--|{ agency_staff : employs
  agencies |o--o{ drivers : employs
  agencies ||--o{ vehicles : owns
  users ||--o{ estimates : requests
  users ||--o{ bookings : places
  agencies ||--o{ bookings : handles
  vehicles |o--o{ bookings : "assigned to"
  drivers |o--o{ bookings : drives
  estimates |o--o{ bookings : "based on"
  bookings ||--|| move_details : contains
  bookings ||--o{ payments : "paid by"
  bookings ||--o| invoices : generates
  bookings ||--o| tracking_sessions : "tracked by"
  bookings ||--o| reviews : "rated in"
  users ||--o{ notifications : receives

  users {
    uuid id PK
    varchar full_name
    varchar email UK
    varchar phone UK
    text password_hash "bcrypt, 12 rounds"
    user_role role
    boolean is_active
  }
  agencies {
    uuid id PK
    varchar name
    text_array service_areas
    verification_status verification_status
    numeric rating
    varchar base_area "Sprint 2"
    numeric base_lat
    numeric base_lng
    numeric price_factor "Sprint 2"
  }
  agency_staff {
    uuid user_id PK,FK
    uuid agency_id FK
    varchar designation
  }
  drivers {
    uuid user_id PK,FK
    uuid agency_id FK
    varchar license_no UK
    boolean is_available
    numeric current_lat
    numeric current_lng
  }
  vehicles {
    uuid id PK
    uuid agency_id FK
    varchar plate_no UK
    vehicle_type type
    numeric capacity_m3
    vehicle_status status
  }
  estimates {
    uuid id PK
    uuid customer_id FK "NULL for guests"
    varchar pickup_area
    varchar dropoff_area
    numeric distance_km
    home_type home_type
    smallint pickup_floor
    smallint dropoff_floor
    text_array heavy_items
    numeric load_m3
    vehicle_type vehicle_type
    smallint vehicle_count
    smallint crew_size
    numeric price_min
    numeric price_max
    jsonb breakdown
  }
  bookings {
    uuid id PK
    uuid customer_id FK
    uuid agency_id FK
    uuid vehicle_id FK
    uuid driver_id FK
    timestamptz move_date
    booking_status status
    numeric total_price
  }
  move_details {
    uuid booking_id PK,FK
    home_type home_type
    smallint floor
    boolean has_lift
    text_array heavy_items
  }
  payments {
    uuid id PK
    uuid booking_id FK
    numeric amount
    payment_method method
    payment_status status
  }
  invoices {
    uuid id PK
    uuid booking_id FK,UK
    varchar invoice_no UK
    jsonb line_items
  }
  tracking_sessions {
    uuid booking_id PK,FK
    numeric last_lat
    numeric last_lng
    timestamptz eta
  }
  reviews {
    uuid id PK
    uuid booking_id FK,UK
    smallint rating "1-5"
    text comment
  }
  notifications {
    uuid id PK
    uuid user_id FK
    varchar title
    boolean is_read
  }
```

## How the tables map to the class diagram

| Class diagram | Table(s) | Notes |
|---|---|---|
| User (abstract) + Customer / Admin | `users` | `role` column decides the subclass |
| AgencyStaff | `users` + `agency_staff` | links the account to its agency |
| Driver | `users` + `drivers` | licence, availability, live location |
| Agency ◇— Vehicle | `agencies`, `vehicles` | aggregation: vehicles belong to an agency |
| Booking ◆— MoveDetails | `bookings`, `move_details` | composition: `ON DELETE CASCADE` |
| Estimate | `estimates` | Guests allowed (`customer_id` NULL). Stores the inputs, route, load, vehicle, crew, price range and breakdown (Sprint 2). |
| Payment, Invoice | `payments`, `invoices` | one invoice per booking |
| TrackingSession | `tracking_sessions` | one per booking |
| Review | `reviews` | one review per booking (`UNIQUE booking_id`) |
| Notification | `notifications` | indexed by user + unread |
| BookingStatus, VehicleType, HomeType | PostgreSQL `ENUM` types | |

## Sprint 2 changes

`npm run db:setup` upgrades a Sprint 1 database in place. No data is lost.

- **`agencies`:** new columns `base_area`, `base_lat`, `base_lng` (where the trucks start) and `price_factor` (how expensive the agency is compared with the estimate).
- **`estimates`:** `floor` / `has_lift` are renamed to `pickup_floor` / `pickup_has_lift`. New columns hold the drop-off floor and lift, the areas, the route, the load, the vehicle count, the breakdown and the reason.
- **New indexes:** verified agencies, and bookings by vehicle and date (used to check whether a truck is free).

## Sprint 3 changes

- **`bookings`:** new columns:
  - `booking_no`: shown as MM-1001, MM-1002…
  - `agency_response`: awaiting, accepted or rejected
  - `responded_at`
  - `advance_amount`
  - `payment_option`: online or cash on delivery
  - `notes`
- **`payments`:** `card_last4` and `failure_reason`. Each payment attempt is one row, so failed attempts are kept.
- **`notifications`:** `booking_id` links each update to its booking.

## Sprint 4 changes

- **`agencies`:** `crew_available` (packers on hand, 0–200). `trade_licence_url` now points to the uploaded document.
- **`agency_documents`** (new table): uploaded trade licences (`file_name`, `mime_type`, `size_bytes`, `data` bytea, `uploaded_by`, `uploaded_at`). PDF/JPG/PNG up to 5 MB. Uploading does not change the verification status; the admin verifies in Sprint 6.
- **`vehicles`:** `current_lat`, `current_lng`, `location_updated_at` (last known truck position, used for nearest-vehicle ranking; drivers send live GPS in Sprint 5) and `updated_at`.
- **`bookings`:** `assigned_at`. `vehicle_id` and `driver_id` are now filled in when the agency assigns a truck.
- The database now has **14 tables**.

## Sprint 5 changes

- **`bookings`:** `driver_response` (awaiting / accepted / rejected), `driver_responded_at`, `driver_reject_reason`, `status_updated_at`, `completed_at`. The status now moves through `dispatched → arrived_at_pickup → in_transit → completed` (the values were already in `booking_status`).
- **`tracking_sessions`** (one row per trip, created when the driver accepts): last truck position, `target` (pickup or drop-off), `eta_min`, `distance_km`, `eta_source` (google / estimated), `eta`, `eta_calc_at`, `started_at`, `ended_at`, `is_active`.
- **`invoices`:** `advance_paid` and `balance_due`. Created automatically on "Completed".
- **`tracking_sessions`** also keeps `route_polyline` (Google road route of the current leg), `heading`, `speed_kmh`, `accuracy_m` and `gps_source` (device / demo) from the driver's phone.
- **`push_tokens`** (new table): Firebase Cloud Messaging device tokens per user (`token`, `user_id`, `platform`).
- **`notifications`:** `push_status` (sent / no_device / failed).
- The database now has **15 tables**.

## Sprint 6 changes

- **`agencies.rating`** now has two decimals (`numeric(3,2)`), so one new review visibly moves the average. A re-run of `db:setup` keeps ratings and the admin's verification decisions.
- **`agencies`** and **`drivers`:** `verification_note` (reason when rejected), `verified_at`, `verified_by`.
- **`users`:** `suspended_reason`, `suspended_at`.
- **`reviews`** (from Sprint 1) is now used: one per booking, only after Completed.
- **`admin_actions`** (new table): every approve / reject / suspend / reactivate with the admin, reason and time.
- The database now has **16 tables**.

## Commands

| Command (run in `server/`) | What it does |
|---|---|
| `npm run db:setup` | Creates the database if needed, creates or updates the tables, and adds the demo accounts. Safe to run again. |
| `npm run db:reset` | **Deletes all data**, then rebuilds the tables and demo data. |

On Supabase, you can also paste `server/db/schema.sql` into the SQL Editor. You still need `npm run db:setup` for the demo accounts, because their passwords are hashed in Node.
