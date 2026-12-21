// Shared helpers for reading users safely (never expose password_hash).

const ROLE_HOME = {
  customer: 'customer-home',
  agency_staff: 'agency-dashboard',
  driver: 'driver-jobs',
  admin: 'admin-overview',
};

function toPublicUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    emailVerified: row.email_verified !== false,
    createdAt: row.created_at,
    home: ROLE_HOME[row.role],
  };
}

module.exports = { toPublicUser, ROLE_HOME };
