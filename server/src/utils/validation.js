// Input validation for registration and login. Returns { errors, data }.

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PUBLIC_ROLES = ['customer', 'driver', 'agency_staff']; // admin accounts are never self-registered

/** Normalise a Bangladeshi mobile number to +8801XXXXXXXXX, or return null if invalid. */
function normalizePhone(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const digits = String(raw).replace(/[\s()-]/g, '');
  const m = digits.match(/^(?:\+?880|0)?(1[3-9]\d{8})$/);
  return m ? `+880${m[1]}` : undefined; // undefined = provided but invalid
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 72) return 'Password must be at most 72 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'Password must contain letters and numbers.';
  return null;
}

function validateRegister(body = {}) {
  const errors = {};
  const fullName = clean(body.fullName);
  const email = clean(body.email).toLowerCase();
  const role = clean(body.role) || 'customer';
  const phone = normalizePhone(body.phone);

  if (fullName.length < 2 || fullName.length > 100) errors.fullName = 'Enter your full name (2-100 characters).';
  if (!EMAIL_RE.test(email) || email.length > 255) errors.email = 'Enter a valid email address.';
  if (phone === undefined) errors.phone = 'Enter a valid Bangladeshi mobile number, e.g. 017XXXXXXXX.';
  const pwError = validatePassword(body.password);
  if (pwError) errors.password = pwError;
  if (!PUBLIC_ROLES.includes(role)) errors.role = 'Role must be customer, driver or agency_staff.';

  const data = { fullName, email, phone, password: body.password, role };

  if (role === 'driver') {
    data.licenseNo = clean(body.licenseNo).toUpperCase();
    if (data.licenseNo.length < 5 || data.licenseNo.length > 40) errors.licenseNo = 'Enter your driving licence number.';
  }
  if (role === 'agency_staff') {
    data.agencyName = clean(body.agencyName);
    if (data.agencyName.length < 2 || data.agencyName.length > 120) errors.agencyName = 'Enter your agency name.';
    // Optional at sign-up (can be set later in Profile): where the trucks start from.
    if (body.baseArea) {
      // eslint-disable-next-line global-require
      const { areaById } = require('../data/catalog');
      if (!areaById.get(String(body.baseArea))) errors.baseArea = 'Choose an area from the list.';
      else data.baseArea = String(body.baseArea);
    }
  }

  return { errors, data };
}

function validateLogin(body = {}) {
  const errors = {};
  const identifier = clean(body.identifier || body.email || body.phone);
  if (!identifier) errors.identifier = 'Enter your email or phone number.';
  if (typeof body.password !== 'string' || body.password.length === 0) errors.password = 'Enter your password.';

  let lookup = null;
  if (identifier.includes('@')) {
    lookup = { field: 'email', value: identifier.toLowerCase() };
  } else if (identifier) {
    const phone = normalizePhone(identifier);
    if (phone) lookup = { field: 'phone', value: phone };
    else errors.identifier = 'Enter a valid email or phone number.';
  }
  return { errors, data: { lookup, password: body.password } };
}

/** Email + 6-digit code (verify-email), or email only (resend-code: withCode = false). */
function validateEmailCode(body = {}, { withCode = true } = {}) {
  const errors = {};
  const email = clean(body.email).toLowerCase();
  const code = clean(String(body.code ?? '')).replace(/\s/g, '');
  if (!EMAIL_RE.test(email) || email.length > 255) errors.email = 'Enter a valid email address.';
  if (withCode && !/^\d{6}$/.test(code)) errors.code = 'Enter the 6-digit code from the email.';
  return { errors, data: { email, code } };
}

/** My profile (release 1.3): only name and phone can change; the email is fixed. */
function validateProfile(body = {}) {
  const errors = {};
  const fullName = clean(body.fullName);
  const phone = normalizePhone(body.phone);
  if (fullName.length < 2 || fullName.length > 100) errors.fullName = 'Enter your full name (2-100 characters).';
  if (phone === undefined) errors.phone = 'Enter a valid Bangladeshi mobile number, e.g. 017XXXXXXXX.';
  if (body.email !== undefined || body.role !== undefined) errors.email = 'Only your name and phone number can be changed.';
  return { errors, data: { fullName, phone } };
}

/** Forgot password (release 1.3): email + 6-digit code + new password. */
function validateResetPassword(body = {}) {
  const { errors, data } = validateEmailCode(body);
  const pwError = validatePassword(body.password);
  if (pwError) errors.password = pwError;
  return { errors, data: { ...data, password: body.password } };
}

const hasErrors = (errors) => Object.keys(errors).length > 0;

module.exports = { validateRegister, validateLogin, validateEmailCode, validateProfile, validateResetPassword, validatePassword, normalizePhone, hasErrors, PUBLIC_ROLES };
