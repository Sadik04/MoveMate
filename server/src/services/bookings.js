// Shared booking helpers: reading a booking with its details, and notifications.
const db = require('../db');
const { areaById, homeById, VEHICLES } = require('../data/catalog');

const VEHICLE_LABELS = Object.fromEntries(VEHICLES.map((v) => [v.type, v.label]));
const ADVANCE_RATE = 0.2; // customers pay 20% online to confirm, the rest on moving day

const BOOKING_SELECT = `
  SELECT b.*, a.name AS agency_name, a.phone AS agency_phone,
         u.full_name AS customer_name,
         e.pickup_area, e.dropoff_area, e.home_type, e.load_m3, e.vehicle_type, e.vehicle_count, e.crew_size,
         p.id AS payment_id, p.status AS payment_status, p.method AS payment_method, p.amount AS payment_amount,
         p.transaction_id AS payment_txn, p.card_last4, p.failure_reason, p.paid_at,
         av.plate_no AS assigned_plate, av.type AS assigned_type, av.capacity_m3 AS assigned_capacity,
         du.full_name AS driver_name, du.phone AS driver_phone
    FROM bookings b
    JOIN agencies a ON a.id = b.agency_id
    JOIN users u ON u.id = b.customer_id
    LEFT JOIN estimates e ON e.id = b.estimate_id
    LEFT JOIN LATERAL (
      SELECT * FROM payments WHERE booking_id = b.id ORDER BY created_at DESC LIMIT 1
    ) p ON true
    LEFT JOIN vehicles av ON av.id = b.vehicle_id
    LEFT JOIN users du ON du.id = b.driver_id`;

/** One word the apps use to show where the booking is. */
function stageOf(row) {
  if (row.agency_response === 'rejected') return 'declined';
  if (row.status === 'cancelled') return 'cancelled';
  if (row.status === 'pending') return 'awaiting_payment';
  if (row.status === 'confirmed') return row.agency_response === 'accepted' ? 'accepted' : 'awaiting_agency';
  return row.status; // dispatched, in_transit, completed ... (Sprint 5)
}

function toBooking(row) {
  const moveDate = new Date(row.move_date);
  return {
    id: row.id,
    bookingNo: `MM-${row.booking_no}`,
    stage: stageOf(row),
    status: row.status,
    agencyResponse: row.agency_response,
    rejectReason: row.agency_response === 'rejected' ? row.cancel_reason : null,
    agency: { id: row.agency_id, name: row.agency_name, phone: row.agency_phone },
    customer: { id: row.customer_id, name: row.customer_name, phone: row.contact_phone },
    moveDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(moveDate),
    moveTime: new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).format(moveDate),
    pickup: { area: row.pickup_area, areaName: areaById.get(row.pickup_area)?.name, address: row.pickup_address },
    dropoff: { area: row.dropoff_area, areaName: areaById.get(row.dropoff_area)?.name, address: row.dropoff_address },
    homeType: row.home_type ? homeById.get(row.home_type)?.label : null,
    loadM3: row.load_m3 === null || row.load_m3 === undefined ? null : Number(row.load_m3),
    vehicle: row.vehicle_type ? { type: row.vehicle_type, label: VEHICLE_LABELS[row.vehicle_type], count: row.vehicle_count } : null,
    crewSize: row.crew_size,
    totalPrice: Number(row.total_price),
    advanceAmount: Number(row.advance_amount),
    paymentOption: row.payment_option,
    payment: row.payment_id ? {
      id: row.payment_id, status: row.payment_status, method: row.payment_method, amount: Number(row.payment_amount),
      transactionId: row.payment_txn, cardLast4: row.card_last4, failureReason: row.failure_reason, paidAt: row.paid_at,
    } : null,
    notes: row.notes,
    // Sprint 4: truck and driver assigned by the agency (screen A3)
    assignment: row.vehicle_id ? {
      vehicle: { id: row.vehicle_id, plateNo: row.assigned_plate, type: row.assigned_type, label: VEHICLE_LABELS[row.assigned_type], capacityM3: Number(row.assigned_capacity) },
      driver: row.driver_id ? { id: row.driver_id, name: row.driver_name, phone: row.driver_phone } : null,
      assignedAt: row.assigned_at,
    } : null,
    createdAt: row.created_at,
    respondedAt: row.responded_at,
  };
}

async function findBooking(where, params, client = db) {
  const { rows } = await client.query(`${BOOKING_SELECT} WHERE ${where}`, params);
  return rows[0] ? toBooking(rows[0]) : null;
}

async function notify(client, userIds, title, message, bookingId) {
  for (const userId of userIds) {
    await client.query(
      'INSERT INTO notifications (user_id, title, message, booking_id) VALUES ($1, $2, $3, $4)',
      [userId, title, message, bookingId],
    );
  }
}

async function agencyStaffIds(client, agencyId) {
  const { rows } = await client.query('SELECT user_id FROM agency_staff WHERE agency_id = $1', [agencyId]);
  return rows.map((r) => r.user_id);
}

const taka = (n) => `৳${Number(n).toLocaleString('en-US')}`;

module.exports = { BOOKING_SELECT, toBooking, findBooking, notify, agencyStaffIds, stageOf, taka, ADVANCE_RATE };
