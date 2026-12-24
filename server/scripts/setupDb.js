/**
 * Creates the MoveMate database (if missing), applies db/schema.sql and loads demo data.
 *   npm run db:setup         -> create / update tables and add demo accounts
 *   npm run db:reset         -> DELETE everything, then rebuild and add demo accounts
 */
const fs = require('fs');
const { repairPrices } = require('./repairPrices');
const path = require('path');
const { Client } = require('pg');
const bcrypt = require('bcryptjs');
const config = require('../src/config');
const { areaById } = require('../src/data/catalog');

const reset = process.argv.includes('--reset');
const sslOption = config.databaseSsl ? { rejectUnauthorized: false } : false;

// Fixed ids keep the seed idempotent (running it twice does not duplicate rows).
const ID = {
  admin: '00000000-0000-4000-8000-000000000001',
  customer: '00000000-0000-4000-8000-000000000002',
  agencyUser: '00000000-0000-4000-8000-000000000003',
  driverUser: '00000000-0000-4000-8000-000000000004',
  driver2User: '00000000-0000-4000-8000-000000000005',
  agency: '00000000-0000-4000-8000-000000000101',
};

const vid = (n) => `00000000-0000-4000-8000-000000000${n}`;

// Demo agencies for matching (PB-04). Each vehicle: [id, plate, type, capacity m3, status].
// Fast Move Co. (not verified) and Savar Cargo (only truck in maintenance) are
// included on purpose: the matching rules must leave them out.
const DEMO_AGENCIES = [
  { id: ID.agency, name: 'Shifty Movers Ltd.', area: 'dhanmondi', status: 'verified', rating: 4.8, ratingCount: 126, priceFactor: 1.05,
    phone: '+8801700000003', serviceAreas: ['Dhaka North', 'Dhaka South'],
    vehicles: [[vid(201), 'DHA-METRO-T 11-2345', 'mini_truck', 12, 'available'], [vid(202), 'DHA-METRO-T 14-0912', 'mini_truck', 12, 'on_job'],
      [vid(203), 'DHA-METRO-T 20-7781', 'large_truck', 28, 'maintenance']] },
  { id: vid(102), name: 'Dhaka Packers & Movers', area: 'mirpur', status: 'verified', rating: 4.6, ratingCount: 88, priceFactor: 0.97,
    phone: '+8801711100102', serviceAreas: ['Dhaka North'],
    vehicles: [[vid(211), 'DHA-METRO-T 12-1102', 'mini_truck', 12, 'available'], [vid(212), 'DHA-METRO-T 18-2210', 'medium_truck', 20, 'available']] },
  { id: vid(103), name: 'QuickShift BD', area: 'uttara', status: 'verified', rating: 4.4, ratingCount: 51, priceFactor: 0.92,
    phone: '+8801711100103', serviceAreas: ['Dhaka North'],
    vehicles: [[vid(221), 'DHA-METRO-T 11-3301', 'pickup', 7, 'available'], [vid(222), 'DHA-METRO-T 13-3302', 'mini_truck', 12, 'available']] },
  { id: vid(104), name: 'Gulshan Premium Movers', area: 'gulshan', status: 'verified', rating: 4.9, ratingCount: 203, priceFactor: 1.18,
    phone: '+8801711100104', serviceAreas: ['Dhaka North'],
    vehicles: [[vid(231), 'DHA-METRO-T 19-4401', 'medium_truck', 20, 'available'], [vid(232), 'DHA-METRO-T 24-4402', 'large_truck', 28, 'available']] },
  { id: vid(105), name: 'Old Town Shifting', area: 'lalbagh', status: 'verified', rating: 4.1, ratingCount: 34, priceFactor: 0.88,
    phone: '+8801711100105', serviceAreas: ['Dhaka South'],
    vehicles: [[vid(241), 'DHA-METRO-T 11-5501', 'pickup', 7, 'available'], [vid(242), 'DHA-METRO-T 12-5502', 'mini_truck', 12, 'available']] },
  { id: vid(106), name: 'Bashundhara Relocation', area: 'bashundhara', status: 'verified', rating: 4.5, ratingCount: 67, priceFactor: 1.0,
    phone: '+8801711100106', serviceAreas: ['Dhaka North'],
    vehicles: [[vid(251), 'DHA-METRO-T 24-6601', 'large_truck', 28, 'available'], [vid(252), 'DHA-METRO-T 24-6602', 'large_truck', 28, 'available'],
      [vid(253), 'DHA-METRO-T 18-6603', 'medium_truck', 20, 'available']] },
  { id: vid(107), name: 'Fast Move Co.', area: 'motijheel', status: 'pending', rating: 0, ratingCount: 0, priceFactor: 0.85,
    phone: '+8801711100107', serviceAreas: ['Dhaka South'],
    vehicles: [[vid(261), 'DHA-METRO-T 12-7701', 'mini_truck', 12, 'available'], [vid(262), 'DHA-METRO-T 18-7702', 'medium_truck', 20, 'available']] },
  { id: vid(108), name: 'Savar Cargo Movers', area: 'savar', status: 'verified', rating: 4.3, ratingCount: 22, priceFactor: 0.9,
    phone: '+8801711100108', serviceAreas: ['Savar', 'Dhaka North'],
    vehicles: [[vid(271), 'DHA-METRO-T 12-8801', 'mini_truck', 12, 'maintenance']] },
];

// Every demo agency gets a staff login and one driver, so any agency a customer books can
// accept, assign and complete the move. Shifty Movers keeps agency@ / driver@ / driver2@.
const AGENCY_LOGINS = [
  // [agency, slug, staff name, driver name]
  [vid(102), 'dhakapackers', 'Farhana Akter', 'Rubel Mia'],
  [vid(103), 'quickshift', 'Tanvir Ahmed', 'Sohel Rana'],
  [vid(104), 'gulshan', 'Sabrina Haque', 'Mizanur Rahman'],
  [vid(105), 'oldtown', 'Abdul Kader', 'Jahid Hasan'],
  [vid(106), 'bashundhara', 'Nafisa Islam', 'Habib Ullah'],
  [vid(107), 'fastmove', 'Arif Chowdhury', 'Shakil Ahmed'],
  [vid(108), 'savar', 'Moushumi Sultana', 'Alamgir Kabir'],
].map(([agencyId, slug, staffName, driverName], i) => ({
  agencyId,
  staff: { id: vid(302 + i), name: staffName, email: `${slug}@movemate.com`, phone: `+88017000003${String(i + 2).padStart(2, '0')}`, role: 'agency_staff', password: 'Agency@1234' },
  driver: { id: vid(402 + i), name: driverName, email: `driver.${slug}@movemate.com`, phone: `+88017000004${String(i + 2).padStart(2, '0')}`, role: 'driver', password: 'Driver@1234', licenseNo: `DHA-DL-2026-1${String(i + 2).padStart(2, '0')}` },
}));

const DEMO_USERS = [
  { id: ID.admin, name: 'Super Admin', email: 'admin@movemate.com', phone: '+8801700000001', role: 'admin', password: 'Admin@1234' },
  { id: ID.customer, name: 'Rahim Uddin', email: 'customer@movemate.com', phone: '+8801700000002', role: 'customer', password: 'Customer@1234' },
  { id: ID.agencyUser, name: 'Nusrat Jahan', email: 'agency@movemate.com', phone: '+8801700000003', role: 'agency_staff', password: 'Agency@1234' },
  { id: ID.driverUser, name: 'Karim Hossain', email: 'driver@movemate.com', phone: '+8801700000004', role: 'driver', password: 'Driver@1234' },
  { id: ID.driver2User, name: 'Jamal Uddin', email: 'driver2@movemate.com', phone: '+8801700000005', role: 'driver', password: 'Driver@1234' },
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
  const positions = [];
  const allUsers = [...DEMO_USERS, ...AGENCY_LOGINS.flatMap((a) => [a.staff, a.driver])];
  for (const u of allUsers) {
    const hash = await bcrypt.hash(u.password, 12);
    await client.query(
      `INSERT INTO users (id, full_name, email, phone, password_hash, role)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [u.id, u.name, u.email, u.phone, hash, u.role],
    );
  }

  for (const ag of DEMO_AGENCIES) {
    const area = areaById.get(ag.area);
    // Upsert so an older database also gets the location and price data (ratings & verification are kept).
    await client.query(
      `INSERT INTO agencies (id, name, phone, address, service_areas, verification_status, rating, rating_count,
                             base_area, base_lat, base_lng, price_factor)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (id) DO UPDATE SET
         -- Sprint 6: ratings and the admin's verification decision are real data now, so a re-run keeps them.
         name = EXCLUDED.name,
         base_area = EXCLUDED.base_area, base_lat = EXCLUDED.base_lat, base_lng = EXCLUDED.base_lng,
         price_factor = EXCLUDED.price_factor`,
      [ag.id, ag.name, ag.phone, `${area.name}, Dhaka`, ag.serviceAreas, ag.status, ag.rating, ag.ratingCount,
        area.id, area.lat, area.lng, ag.priceFactor],
    );
    for (const [vid, plate, type, capacity, status] of ag.vehicles) {
      await client.query(
        `INSERT INTO vehicles (id, agency_id, plate_no, type, capacity_m3, status)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [vid, ag.id, plate, type, capacity, status],
      );
    }
  }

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
    `INSERT INTO drivers (user_id, agency_id, license_no, verification_status, is_available)
     VALUES ($1, $2, 'DHA-DL-2026-0057', 'verified', true) ON CONFLICT DO NOTHING`,
    [ID.driver2User, ID.agency],
  );

  for (const a of AGENCY_LOGINS) {
    await client.query(
      `INSERT INTO agency_staff (user_id, agency_id, designation) VALUES ($1, $2, 'Operations Manager') ON CONFLICT DO NOTHING`,
      [a.staff.id, a.agencyId],
    );
    await client.query(
      `INSERT INTO drivers (user_id, agency_id, license_no, verification_status, is_available)
       VALUES ($1, $2, $3, 'verified', true) ON CONFLICT DO NOTHING`,
      [a.driver.id, a.agencyId, a.driver.licenseNo],
    );
  }

  // Sprint 4: give every demo truck a GPS position near its agency's base (only if it has none yet).
  // Small, fixed offsets (about 0.5-2.5 km) so the "nearest vehicle" ranking has something to rank.
  const OFFSETS = [[0.004, 0.006], [-0.012, 0.009], [0.018, -0.011], [-0.007, -0.015], [0.022, 0.014]];
  for (const ag of DEMO_AGENCIES) {
    const area = areaById.get(ag.area);
    ag.vehicles.forEach(([vehicleId], i) => {
      const [dLat, dLng] = OFFSETS[i % OFFSETS.length];
      positions.push([vehicleId, area.lat + dLat, area.lng + dLng]);
    });
  }
  for (const [vehicleId, lat, lng] of positions) {
    await client.query(
      `UPDATE vehicles SET current_lat = $2, current_lng = $3, location_updated_at = now()
        WHERE id = $1 AND current_lat IS NULL`,
      [vehicleId, lat.toFixed(6), lng.toFixed(6)],
    );
  }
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
    await repairPrices(client); // fixes bookings saved with a NaN price before the distance fix
    console.log(`Demo data loaded (${DEMO_AGENCIES.length} agencies).\n`);
    console.log('Demo accounts (email / password):');
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(13)} ${u.email.padEnd(24)} ${u.password}`);
    console.log('\nOther agencies (staff / driver, passwords Agency@1234 / Driver@1234):');
    for (const a of AGENCY_LOGINS) {
      const agency = DEMO_AGENCIES.find((x) => x.id === a.agencyId);
      console.log(`  ${agency.name.padEnd(24)} ${a.staff.email.padEnd(26)} ${a.driver.email}`);
    }
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  // Node can wrap connection errors in an AggregateError with an empty message.
  const detail = err.message
    || (Array.isArray(err.errors) && err.errors.map((e) => e.message).join('; '))
    || err.code
    || String(err);
  console.error('\nDatabase setup failed:', detail);
  if (err.code === 'ECONNREFUSED') {
    console.error('-> PostgreSQL is not running (nothing is listening at the address in DATABASE_URL).');
    console.error('   macOS Homebrew:  brew services start postgresql@16');
    console.error('   Postgres.app:    open the app and click Start');
    console.error('   Windows:         start the "postgresql" service in Services');
  } else if (err.code === '28000' || /role .* does not exist/.test(detail)) {
    console.error('-> The database user in DATABASE_URL does not exist. On macOS (Homebrew / Postgres.app)');
    console.error('   use your Mac username, e.g. postgresql://yourname@localhost:5432/movemate');
  } else if (err.code === '28P01') {
    console.error('-> Wrong database username or password in DATABASE_URL (server/.env).');
  }
  process.exit(1);
});
