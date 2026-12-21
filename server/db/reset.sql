-- Removes every MoveMate table and type so schema.sql can rebuild from scratch.
-- Used by: npm run db:reset   (WARNING: deletes all data)
DROP TABLE IF EXISTS password_reset_codes, email_codes, admin_actions, notifications, reviews, tracking_sessions, invoices, payments,
  move_details, bookings, estimates, vehicles, drivers, agency_staff, agencies, users CASCADE;
DROP TYPE IF EXISTS payment_status, payment_method, booking_status, home_type,
  vehicle_status, vehicle_type, verification_status, user_role CASCADE;
DROP FUNCTION IF EXISTS set_updated_at() CASCADE;
