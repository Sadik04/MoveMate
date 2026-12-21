-- =====================================================================
-- MoveMate database schema
-- PostgreSQL 14+ (works on a local install, Docker or Supabase)
-- Safe to run more than once: types and tables are only created if missing.
-- Mirrors the UML class diagram: User roles, Agency, Vehicle, Booking,
-- MoveDetails, Estimate, Payment, Invoice, TrackingSession, Review,
-- Notification.
-- =====================================================================

-- ---------- Enumerations ----------
DO $$ BEGIN CREATE TYPE user_role AS ENUM ('customer', 'agency_staff', 'driver', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE verification_status AS ENUM ('pending', 'verified', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE vehicle_type AS ENUM ('pickup', 'mini_truck', 'medium_truck', 'large_truck');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE vehicle_status AS ENUM ('available', 'on_job', 'maintenance');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE home_type AS ENUM ('studio', 'one_bhk', 'two_bhk', 'three_bhk_plus', 'office');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE booking_status AS ENUM
  ('pending', 'confirmed', 'dispatched', 'arrived_at_pickup', 'in_transit', 'completed', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE payment_method AS ENUM ('bkash', 'nagad', 'card', 'cash_on_delivery');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'failed', 'refunded');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------- Shared trigger: keep updated_at current ----------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ---------- Users (abstract User + role) ----------
CREATE TABLE IF NOT EXISTS users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name      varchar(100) NOT NULL,
  email          varchar(255) NOT NULL UNIQUE CHECK (email = lower(email)),
  phone          varchar(20)  UNIQUE,
  password_hash  text         NOT NULL,
  role           user_role    NOT NULL DEFAULT 'customer',
  is_active      boolean      NOT NULL DEFAULT true,
  last_login_at  timestamptz,
  created_at     timestamptz  NOT NULL DEFAULT now(),
  updated_at     timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

-- ---------- Agencies ----------
CREATE TABLE IF NOT EXISTS agencies (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                varchar(120) NOT NULL,
  phone               varchar(20),
  address             text,
  service_areas       text[]       NOT NULL DEFAULT '{}',
  trade_licence_url   text,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  rating              numeric(2,1) NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  rating_count        integer      NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
  base_area           varchar(40),                       -- where the agency's trucks start (Sprint 2)
  base_lat            numeric(9,6),
  base_lng            numeric(9,6),
  price_factor        numeric(3,2) NOT NULL DEFAULT 1.00 CHECK (price_factor BETWEEN 0.5 AND 2),
  created_at          timestamptz  NOT NULL DEFAULT now(),
  updated_at          timestamptz  NOT NULL DEFAULT now()
);

-- Agency staff accounts (User subclass AgencyStaff)
CREATE TABLE IF NOT EXISTS agency_staff (
  user_id     uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  agency_id   uuid NOT NULL REFERENCES agencies (id) ON DELETE CASCADE,
  designation varchar(60) NOT NULL DEFAULT 'Manager'
);
CREATE INDEX IF NOT EXISTS idx_agency_staff_agency ON agency_staff (agency_id);

-- Drivers (User subclass Driver). agency_id is optional: independent drivers allowed.
CREATE TABLE IF NOT EXISTS drivers (
  user_id             uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  agency_id           uuid REFERENCES agencies (id) ON DELETE SET NULL,
  license_no          varchar(40) NOT NULL UNIQUE,
  verification_status verification_status NOT NULL DEFAULT 'pending',
  is_available        boolean NOT NULL DEFAULT false,
  current_lat         numeric(9,6),
  current_lng         numeric(9,6),
  location_updated_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_drivers_agency ON drivers (agency_id);

-- ---------- Fleet ----------
CREATE TABLE IF NOT EXISTS vehicles (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id   uuid NOT NULL REFERENCES agencies (id) ON DELETE CASCADE,
  plate_no    varchar(30)  NOT NULL UNIQUE,
  type        vehicle_type NOT NULL,
  capacity_m3 numeric(5,1) NOT NULL CHECK (capacity_m3 > 0),
  status      vehicle_status NOT NULL DEFAULT 'available',
  created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_vehicles_agency_status ON vehicles (agency_id, status);

-- ---------- Estimates (guest or logged-in, Sprint 2) ----------
CREATE TABLE IF NOT EXISTS estimates (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id       uuid REFERENCES users (id) ON DELETE SET NULL,   -- NULL = guest
  pickup_area       varchar(40),
  pickup_address    text NOT NULL,
  dropoff_area      varchar(40),
  dropoff_address   text NOT NULL,
  distance_km       numeric(6,2),
  duration_min      integer,
  distance_source   varchar(20),                                     -- 'google' or 'estimated'
  home_type         home_type NOT NULL,
  pickup_floor      smallint NOT NULL DEFAULT 0,
  pickup_has_lift   boolean  NOT NULL DEFAULT false,
  dropoff_floor     smallint NOT NULL DEFAULT 0,
  dropoff_has_lift  boolean  NOT NULL DEFAULT false,
  heavy_items       text[]   NOT NULL DEFAULT '{}',                  -- item ids, repeated per quantity
  load_m3           numeric(5,1),
  vehicle_type      vehicle_type,
  vehicle_count     smallint NOT NULL DEFAULT 1,
  crew_size         smallint CHECK (crew_size > 0),
  price_min         numeric(10,2),
  price_max         numeric(10,2),
  breakdown         jsonb    NOT NULL DEFAULT '[]',
  reason            text[]   NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (price_min IS NULL OR price_max IS NULL OR price_min <= price_max)
);

-- ---------- Bookings (centre of the domain) ----------
CREATE TABLE IF NOT EXISTS bookings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  agency_id        uuid NOT NULL REFERENCES agencies (id) ON DELETE RESTRICT,
  estimate_id      uuid REFERENCES estimates (id) ON DELETE SET NULL,
  vehicle_id       uuid REFERENCES vehicles (id) ON DELETE SET NULL,
  driver_id        uuid REFERENCES drivers (user_id) ON DELETE SET NULL,
  pickup_address   text NOT NULL,
  pickup_lat       numeric(9,6),
  pickup_lng       numeric(9,6),
  dropoff_address  text NOT NULL,
  dropoff_lat      numeric(9,6),
  dropoff_lng      numeric(9,6),
  move_date        timestamptz NOT NULL,
  contact_phone    varchar(20) NOT NULL,
  status           booking_status NOT NULL DEFAULT 'pending',
  total_price      numeric(10,2) CHECK (total_price >= 0),
  cancel_reason    text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_agency_status ON bookings (agency_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_driver ON bookings (driver_id);

-- Move details: composition of Booking (deleted with it)
CREATE TABLE IF NOT EXISTS move_details (
  booking_id        uuid PRIMARY KEY REFERENCES bookings (id) ON DELETE CASCADE,
  home_type         home_type NOT NULL,
  floor             smallint  NOT NULL DEFAULT 0,
  has_lift          boolean   NOT NULL DEFAULT false,
  heavy_items       text[]    NOT NULL DEFAULT '{}',
  estimated_load_m3 numeric(5,1)
);

-- ---------- Payments, invoices ----------
CREATE TABLE IF NOT EXISTS payments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  amount         numeric(10,2) NOT NULL CHECK (amount > 0),
  method         payment_method NOT NULL,
  status         payment_status NOT NULL DEFAULT 'pending',
  transaction_id varchar(100),
  paid_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments (booking_id);

CREATE TABLE IF NOT EXISTS invoices (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL UNIQUE REFERENCES bookings (id) ON DELETE CASCADE,
  invoice_no  varchar(30) NOT NULL UNIQUE,
  line_items  jsonb NOT NULL DEFAULT '[]',
  total       numeric(10,2) NOT NULL CHECK (total >= 0),
  issued_at   timestamptz NOT NULL DEFAULT now()
);

-- ---------- Live tracking ----------
CREATE TABLE IF NOT EXISTS tracking_sessions (
  booking_id  uuid PRIMARY KEY REFERENCES bookings (id) ON DELETE CASCADE,
  last_lat    numeric(9,6),
  last_lng    numeric(9,6),
  eta         timestamptz,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------- Reviews & notifications ----------
CREATE TABLE IF NOT EXISTS reviews (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL UNIQUE REFERENCES bookings (id) ON DELETE CASCADE,  -- one review per booking
  customer_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  agency_id   uuid NOT NULL REFERENCES agencies (id) ON DELETE CASCADE,
  rating      smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title       varchar(120) NOT NULL,
  message     text NOT NULL,
  channel     varchar(20) NOT NULL DEFAULT 'push',
  is_read     boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications (user_id, is_read);

-- ---------- updated_at triggers ----------
DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_agencies_updated ON agencies;
CREATE TRIGGER trg_agencies_updated BEFORE UPDATE ON agencies FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_bookings_updated ON bookings;
CREATE TRIGGER trg_bookings_updated BEFORE UPDATE ON bookings FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =====================================================================
-- Sprint 2 upgrade: brings a database created in Sprint 1 up to date.
-- (On a new database these columns already exist, so nothing happens.)
-- =====================================================================
ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS base_area    varchar(40),
  ADD COLUMN IF NOT EXISTS base_lat     numeric(9,6),
  ADD COLUMN IF NOT EXISTS base_lng     numeric(9,6),
  ADD COLUMN IF NOT EXISTS price_factor numeric(3,2) NOT NULL DEFAULT 1.00;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = current_schema() AND table_name = 'estimates' AND column_name = 'floor') THEN
    ALTER TABLE estimates RENAME COLUMN floor TO pickup_floor;
    ALTER TABLE estimates RENAME COLUMN has_lift TO pickup_has_lift;
  END IF;
END $$;

ALTER TABLE estimates
  ADD COLUMN IF NOT EXISTS pickup_area      varchar(40),
  ADD COLUMN IF NOT EXISTS dropoff_area     varchar(40),
  ADD COLUMN IF NOT EXISTS duration_min     integer,
  ADD COLUMN IF NOT EXISTS distance_source  varchar(20),
  ADD COLUMN IF NOT EXISTS dropoff_floor    smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS dropoff_has_lift boolean  NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS load_m3          numeric(5,1),
  ADD COLUMN IF NOT EXISTS vehicle_count    smallint NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS breakdown        jsonb    NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS reason           text[]   NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_agencies_verified ON agencies (verification_status);
CREATE INDEX IF NOT EXISTS idx_bookings_vehicle_date ON bookings (vehicle_id, move_date);

-- =====================================================================
-- Sprint 3 upgrade: bookings, payments and agency responses.
-- Safe on new and existing databases.
-- =====================================================================
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS booking_no      integer GENERATED BY DEFAULT AS IDENTITY (START WITH 1001),
  ADD COLUMN IF NOT EXISTS agency_response varchar(10) NOT NULL DEFAULT 'awaiting'
                                           CHECK (agency_response IN ('awaiting', 'accepted', 'rejected')),
  ADD COLUMN IF NOT EXISTS responded_at    timestamptz,
  ADD COLUMN IF NOT EXISTS advance_amount  numeric(10,2) CHECK (advance_amount >= 0),
  ADD COLUMN IF NOT EXISTS payment_option  varchar(20) CHECK (payment_option IN ('online', 'cash_on_delivery')),
  ADD COLUMN IF NOT EXISTS notes           text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_booking_no ON bookings (booking_no);
CREATE INDEX IF NOT EXISTS idx_bookings_agency_response ON bookings (agency_id, agency_response);

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS card_last4     varchar(4),
  ADD COLUMN IF NOT EXISTS failure_reason text;

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS booking_id uuid REFERENCES bookings (id) ON DELETE CASCADE;

-- =====================================================================
-- Sprint 4 upgrade: agency profile & documents, fleet GPS, vehicle assignment.
-- Safe on new and existing databases.
-- =====================================================================
ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS crew_available smallint NOT NULL DEFAULT 6 CHECK (crew_available BETWEEN 0 AND 200);

ALTER TABLE vehicles
  ADD COLUMN IF NOT EXISTS current_lat         numeric(9,6),
  ADD COLUMN IF NOT EXISTS current_lng         numeric(9,6),
  ADD COLUMN IF NOT EXISTS location_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at          timestamptz NOT NULL DEFAULT now();

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz;

-- Trade licence and other verification documents (stored in the database so
-- the app works the same on a laptop, Docker or Supabase).
CREATE TABLE IF NOT EXISTS agency_documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id    uuid NOT NULL REFERENCES agencies (id) ON DELETE CASCADE,
  doc_type     varchar(30) NOT NULL DEFAULT 'trade_licence',
  file_name    varchar(200) NOT NULL,
  mime_type    varchar(60)  NOT NULL,
  size_bytes   integer      NOT NULL CHECK (size_bytes > 0),
  data         bytea        NOT NULL,
  uploaded_by  uuid REFERENCES users (id) ON DELETE SET NULL,
  uploaded_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agency_documents_agency ON agency_documents (agency_id, uploaded_at DESC);

DROP TRIGGER IF EXISTS trg_vehicles_updated ON vehicles;
CREATE TRIGGER trg_vehicles_updated BEFORE UPDATE ON vehicles FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- =====================================================================
-- Sprint 5 upgrade: driver dispatch & transit status, live GPS tracking,
-- real-time / push notifications and automatic invoice creation.
-- Safe on new and existing databases.
-- =====================================================================
ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS driver_response      varchar(10) CHECK (driver_response IN ('awaiting', 'accepted', 'rejected')),
  ADD COLUMN IF NOT EXISTS driver_responded_at  timestamptz,
  ADD COLUMN IF NOT EXISTS driver_reject_reason text,
  ADD COLUMN IF NOT EXISTS status_updated_at    timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at         timestamptz;

-- One row per booking while the truck is on the way (created when the driver accepts).
ALTER TABLE tracking_sessions
  ADD COLUMN IF NOT EXISTS vehicle_id   uuid REFERENCES vehicles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS target       varchar(10) NOT NULL DEFAULT 'pickup' CHECK (target IN ('pickup', 'dropoff')),
  ADD COLUMN IF NOT EXISTS eta_min      integer,
  ADD COLUMN IF NOT EXISTS distance_km  numeric(6,1),
  ADD COLUMN IF NOT EXISTS eta_source   varchar(20),
  ADD COLUMN IF NOT EXISTS eta_calc_at  timestamptz,
  ADD COLUMN IF NOT EXISTS started_at   timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS ended_at     timestamptz,
  ADD COLUMN IF NOT EXISTS is_active    boolean NOT NULL DEFAULT true;

-- Created automatically when the driver taps "Completed" (shown in full in Sprint 6).
ALTER TABLE invoices
  ADD COLUMN IF NOT EXISTS advance_paid numeric(10,2) NOT NULL DEFAULT 0 CHECK (advance_paid >= 0),
  ADD COLUMN IF NOT EXISTS balance_due  numeric(10,2) NOT NULL DEFAULT 0 CHECK (balance_due >= 0);

-- Firebase Cloud Messaging device tokens (web browsers, phones).
CREATE TABLE IF NOT EXISTS push_tokens (
  token        varchar(512) PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform     varchar(10) NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'android', 'ios')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_push_tokens_user ON push_tokens (user_id);

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS push_status varchar(12);  -- sent | no_device | off | failed

CREATE INDEX IF NOT EXISTS idx_bookings_driver_status ON bookings (driver_id, status);

-- Sprint 5 (live GPS with Google Maps): road route of the current leg and GPS details.
ALTER TABLE tracking_sessions
  ADD COLUMN IF NOT EXISTS route_polyline text,           -- Google encoded polyline, truck → next stop
  ADD COLUMN IF NOT EXISTS heading        smallint CHECK (heading BETWEEN 0 AND 359),
  ADD COLUMN IF NOT EXISTS speed_kmh      numeric(5,1) CHECK (speed_kmh >= 0),
  ADD COLUMN IF NOT EXISTS accuracy_m     integer CHECK (accuracy_m >= 0),
  ADD COLUMN IF NOT EXISTS gps_source     varchar(10);    -- device | demo

-- =====================================================================
-- Sprint 6 upgrade: invoices & reviews, admin verification, users & reports.
-- Safe on new and existing databases.
-- =====================================================================
-- Two decimals so one new review visibly moves the average (4.80 → 4.81).
ALTER TABLE agencies ALTER COLUMN rating TYPE numeric(3,2);
ALTER TABLE agencies
  ADD COLUMN IF NOT EXISTS verification_note text,          -- reason shown when rejected
  ADD COLUMN IF NOT EXISTS verified_at       timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by       uuid REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE drivers
  ADD COLUMN IF NOT EXISTS verification_note text,
  ADD COLUMN IF NOT EXISTS verified_at       timestamptz,
  ADD COLUMN IF NOT EXISTS verified_by       uuid REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS suspended_reason text,
  ADD COLUMN IF NOT EXISTS suspended_at     timestamptz;

CREATE INDEX IF NOT EXISTS idx_reviews_agency ON reviews (agency_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_created ON bookings (created_at);

-- Every admin decision is recorded (who, what, why, when).
CREATE TABLE IF NOT EXISTS admin_actions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    uuid REFERENCES users (id) ON DELETE SET NULL,
  action      varchar(30) NOT NULL,   -- approve_agency, reject_agency, approve_driver, reject_driver, suspend_user, reactivate_user
  target_type varchar(10) NOT NULL CHECK (target_type IN ('agency', 'driver', 'user')),
  target_id   uuid NOT NULL,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_admin_actions_target ON admin_actions (target_type, target_id);

-- =====================================================================
-- Release 1.1 upgrade: email verification at sign-up.
-- Safe on new and existing databases. Accounts that already exist (demo accounts,
-- earlier sign-ups, drivers added by an agency) count as verified; only a new
-- self sign-up starts unverified and must enter the 6-digit code sent by email.
-- =====================================================================
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT true;

-- One active code per user. Only a keyed hash of the code is stored, never the code itself.
CREATE TABLE IF NOT EXISTS email_codes (
  user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash  text        NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   smallint    NOT NULL DEFAULT 0,   -- wrong guesses; the code stops working after 5
  sent_at    timestamptz NOT NULL DEFAULT now()
);

-- =====================================================================
-- Release 1.3 upgrade: forgot password + profile editing. Safe to run again.
-- =====================================================================
-- When the password last changed; logins (tokens) issued before it stop working.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_changed_at timestamptz;

-- One active password-reset code per user (same rules as email_codes: 10 minutes, 5 tries, hash only).
CREATE TABLE IF NOT EXISTS password_reset_codes (
  user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  code_hash  text        NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts   smallint    NOT NULL DEFAULT 0,
  sent_at    timestamptz NOT NULL DEFAULT now()
);
