/**
 * Creates the MoveMate database (if missing), applies db/schema.sql and loads demo data.
 *   npm run db:setup         -> create / update tables and add demo accounts
 *   npm run db:reset         -> DELETE everything, then rebuild and add demo accounts
 */
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const config = require('../src/config');

const reset = process.argv.includes('--reset');
const sslOption = config.databaseSsl ? { rejectUnauthorized: false } : false;

// Fixed ids keep the seed idempotent (running it twice does not duplicate rows).
const ID = {
  admin: '00000000-0000-4000-8000-000000000001',
  customer: '00000000-0000-4000-8000-000000000002',
  agencyUser: '00000000-0000-4000-8000-000000000003',
  driverUser: '00000000-0000-4000-8000-000000000004',
  agency: '00000000-0000-4000-8000-000000000101',
  vehicle1: '00000000-0000-4000-8000-000000000201',
  vehicle2: '00000000-0000-4000-8000-000000000202',
  vehicle3: '00000000-0000-4000-8000-000000000203',
};

const DEMO_USERS = [
  { id: ID.admin, name: 'Super Admin', email: 'admin@movemate.com', phone: '+8801700000001', role: 'admin', password: 'Admin@1234' },
  { id: ID.customer, name: 'Rahim Uddin', email: 'customer@movemate.com', phone: '+8801700000002', role: 'customer', password: 'Customer@1234' },
  { id: ID.agencyUser, name: 'Nusrat Jahan', email: 'agency@movemate.com', phone: '+8801700000003', role: 'agency_staff', password: 'Agency@1234' },
  { id: ID.driverUser, name: 'Karim Hossain', email: 'driver@movemate.com', phone: '+8801700000004', role: 'driver', password: 'Driver@1234' },
];

async function ensureDatabaseExists() {
  const probe = new Client({ connectionString: config.databaseUrl, ssl: sslOption });
  try {
    await probe.connect();
    await probe.end();
  } catch (err) {
    if (err.code !== '3D000') throw err; // 3D000 = database does not exist
    const url = new URL(config.databaseUrl);
    const dbName = decodeURIComponent(url.pathname.slice(1));
    url.pathname = '/postgres';
    const admin = new Client({ connectionString: url.toString(), ssl: sslOption });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, '""')}"`);
    await admin.end();
    console.log(`Created database "${dbName}".`);
  }
}

async function seed(client) {
  for (const u of DEMO_USERS) {
    const hash = await bcrypt.hash(u.password, 12);
    await client.query(
      `INSERT INTO users (id, full_name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [u.id, u.name, u.email, u.phone, hash, u.role],
    );
  }

  await client.query(
    `INSERT INTO agencies (id, name, phone, address, service_areas, verification_status, rating, rating_count)
     VALUES ($1, 'Shifty Movers Ltd.', '+8801700000003', 'House 7, Road 2, Dhanmondi, Dhaka',
             ARRAY['Dhaka North', 'Dhaka South'], 'verified', 4.8, 126)
     ON CONFLICT DO NOTHING`,
    [ID.agency],
  );
  await client.query(
    `INSERT INTO agency_staff (user_id, agency_id, designation) VALUES ($1, $2, 'Operations Manager')
     ON CONFLICT DO NOTHING`,
    [ID.agencyUser, ID.agency],
  );
  await client.query(
    `INSERT INTO drivers (user_id, agency_id, license_no, verification_status, is_available)
     VALUES ($1, $2, 'DHA-DL-2026-0042', 'verified', true) ON CONFLICT DO NOTHING`,
    [ID.driverUser, ID.agency],
  );
  await client.query(
    `INSERT INTO vehicles (id, agency_id, plate_no, type, capacity_m3, status) VALUES
       ($1, $4, 'DHA-METRO-T 11-2345', 'mini_truck', 12, 'available'),
       ($2, $4, 'DHA-METRO-T 14-0912', 'mini_truck', 12, 'on_job'),
       ($3, $4, 'DHA-METRO-T 20-7781', 'large_truck', 28, 'maintenance')
     ON CONFLICT DO NOTHING`,
    [ID.vehicle1, ID.vehicle2, ID.vehicle3, ID.agency],
  );
}

async function main() {
  await ensureDatabaseExists();
  const client = new Client({ connectionString: config.databaseUrl, ssl: sslOption });
  await client.connect();
  try {
    if (reset) {
      await client.query(fs.readFileSync(path.join(__dirname, '../db/reset.sql'), 'utf8'));
      console.log('Dropped all MoveMate tables.');
    }
    await client.query(fs.readFileSync(path.join(__dirname, '../db/schema.sql'), 'utf8'));
    console.log('Schema is up to date.');
    await seed(client);
    console.log('Demo data loaded.\n');
    console.log('Demo accounts (email / password):');
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(13)} ${u.email.padEnd(24)} ${u.password}`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('\nDatabase setup failed:', err.message);
  if (err.code === 'ECONNREFUSED') {
    console.error('-> Is PostgreSQL running? Check DATABASE_URL in server/.env');
  } else if (err.code === '28P01') {
    console.error('-> Wrong database username or password in DATABASE_URL (server/.env).');
  }
  process.exit(1);
});
