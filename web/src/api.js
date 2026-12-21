// Small fetch wrapper for the MoveMate API.
// In development, Vite forwards /api/* to the Express server (see vite.config.js).

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Request failed (${status})`);
    this.status = status;
    this.fields = body?.fields || {};
    this.body = body;
  }
}

export async function api(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    });
  } catch (err) {
    if (err?.name === 'TimeoutError') throw new ApiError(0, { message: 'The server took too long to answer. Please try again.' });
    throw new ApiError(0, { message: 'Cannot reach the MoveMate server. Is it running on port 5000?' });
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const login = (identifier, password) =>
  api('/api/auth/login', { method: 'POST', body: { identifier, password } });

export const register = (form) => api('/api/auth/register', { method: 'POST', body: form });
/** Email verification at sign-up (Release 1.1). */
export const verifyEmail = (email, code) => api('/api/auth/verify-email', { method: 'POST', body: { email, code } });
export const resendCode = (email) => api('/api/auth/resend-code', { method: 'POST', body: { email } });
/** Release 1.3: forgot password and My profile. */
export const forgotPassword = (email) => api('/api/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (email, code, password) => api('/api/auth/reset-password', { method: 'POST', body: { email, code, password } });
export const updateProfile = (body, token) => api('/api/auth/me', { method: 'PATCH', body, token });
/** MoveMate Assistant (release 1.2): public chat for common questions. */
export const getChatQuestions = () => api('/api/chat/questions');
export const sendChat = (payload) => api('/api/chat', { method: 'POST', body: payload });

export const getMe = (token) => api('/api/auth/me', { token });

// ---- Sprint 2: estimate & matching ----
export const getCatalog = () => api('/api/catalog');
export const createEstimate = (details, token) => api('/api/estimates', { method: 'POST', body: details, token });
export const getAgencies = (estimateId, date, sort = 'best') =>
  api(`/api/estimates/${estimateId}/agencies?date=${encodeURIComponent(date)}&sort=${sort}`);

// ---- Sprint 3: bookings, payments, agency requests, notifications ----
export const getTimeSlots = () => api('/api/bookings/time-slots');
export const createBooking = (body, token) => api('/api/bookings', { method: 'POST', body, token });
export const getMyBookings = (token) => api('/api/bookings', { token });
export const payBooking = (id, body, token) => api(`/api/bookings/${id}/pay`, { method: 'POST', body, token });
export const getRequests = (view, token) => api(`/api/agency/requests?view=${view}`, { token });
export const acceptRequest = (id, token) => api(`/api/agency/requests/${id}/accept`, { method: 'POST', token });
export const rejectRequest = (id, reason, token) => api(`/api/agency/requests/${id}/reject`, { method: 'POST', body: { reason }, token });
export const getNotifications = (token) => api('/api/notifications', { token });
export const readAllNotifications = (token) => api('/api/notifications/read-all', { method: 'POST', token });

// ---- Sprint 4: agency profile, documents, fleet, allocation ----
export const getAgencyProfile = (token) => api('/api/agency/profile', { token });
export const updateAgencyProfile = (body, token) => api('/api/agency/profile', { method: 'PATCH', body, token });
export const uploadDocument = (body, token) => api('/api/agency/documents', { method: 'POST', body, token });
export const getFleet = (token) => api('/api/agency/fleet', { token });
export const addVehicle = (body, token) => api('/api/agency/vehicles', { method: 'POST', body, token });
export const setVehicleStatus = (id, status, token) => api(`/api/agency/vehicles/${id}`, { method: 'PATCH', body: { status }, token });
export const setCrew = (crewAvailable, token) => api('/api/agency/crew', { method: 'PATCH', body: { crewAvailable }, token });
export const getAllocation = (id, token) => api(`/api/agency/requests/${id}/allocation`, { token });
export const assignVehicle = (id, body, token) => api(`/api/agency/requests/${id}/assign`, { method: 'POST', body, token });

/** Opens an uploaded document in a new tab (the file needs the login token, so it is fetched first). */
export async function openDocument(id, token) {
  const win = window.open('', '_blank');
  const res = await fetch(`/api/agency/documents/${id}/file`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    if (win) win.close();
    throw new ApiError(res.status, { message: 'Could not open the document.' });
  }
  const url = URL.createObjectURL(await res.blob());
  if (win) win.location.href = url;
  else window.location.href = url;
}

// ---- Sprint 5: driver jobs & transit, live tracking, notifications ----
export const getDriverJobs = (token) => api('/api/driver/jobs', { token });
export const getDriverJob = (id, token) => api(`/api/driver/jobs/${id}`, { token });
export const acceptJob = (id, token) => api(`/api/driver/jobs/${id}/accept`, { method: 'POST', token });
export const rejectJob = (id, reason, token) => api(`/api/driver/jobs/${id}/reject`, { method: 'POST', body: { reason }, token });
export const setJobStatus = (id, status, token) => api(`/api/driver/jobs/${id}/status`, { method: 'POST', body: { status }, token });
export const sendLocation = (id, position, token) => api(`/api/driver/jobs/${id}/location`, { method: 'POST', body: position, token });
export const getTracking = (id, token) => api(`/api/bookings/${id}/tracking`, { token });
export const readNotification = (id, token) => api(`/api/notifications/${id}/read`, { method: 'POST', token });

// ---- Sprint 6: invoice & reviews, admin ----
export const getInvoice = (id, token) => api(`/api/bookings/${id}/invoice`, { token });
export const postReview = (id, body, token) => api(`/api/bookings/${id}/review`, { method: 'POST', body, token });
export const getAgencyReviews = (id) => api(`/api/agencies/${id}/reviews`);
export const getAdminOverview = (token) => api('/api/admin/overview', { token });
export const getVerifications = (type, status, token) => api(`/api/admin/verifications?type=${type}&status=${status}`, { token });
export const verify = (type, id, body, token) => api(`/api/admin/${type === 'driver' ? 'drivers' : 'agencies'}/${id}/verify`, { method: 'POST', body, token });
export const searchUsers = ({ q = '', role = '', status = '' }, token) => api(`/api/admin/users?q=${encodeURIComponent(q)}&role=${role}&status=${status}`, { token });
export const setUserActive = (id, active, reason, token) => api(`/api/admin/users/${id}`, { method: 'PATCH', body: { active, reason }, token });
export const getReports = (from, to, token) => api(`/api/admin/reports?from=${from}&to=${to}`, { token });

/** Downloads a file that needs the login token (invoice PDF, CSV report). */
export async function downloadFile(path, token, fileName, { open = false } = {}) {
  const win = open ? window.open('', '_blank') : null;
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    if (win) win.close();
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, { message: body.message || 'The download failed.' });
  }
  const url = URL.createObjectURL(await res.blob());
  if (win) { win.location.href = url; return; }
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export const addDriver = (body, token) => api('/api/agency/drivers', { method: 'POST', body, token });
