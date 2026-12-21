import { API_URL } from './config';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || `Request failed (${status})`);
    this.status = status;
    this.fields = body?.fields || {};
    this.body = body;
  }
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, {
      message: `Cannot reach the MoveMate server at ${API_URL}. Check that it is running and that your phone is on the same Wi-Fi as your computer.`,
    });
  } finally {
    clearTimeout(timer);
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
// Release 1.1: email verification at sign-up
export const verifyEmail = (email, code) => api('/api/auth/verify-email', { method: 'POST', body: { email, code } });
export const resendCode = (email) => api('/api/auth/resend-code', { method: 'POST', body: { email } });
// Release 1.3: forgot password and My profile
export const forgotPassword = (email) => api('/api/auth/forgot-password', { method: 'POST', body: { email } });
export const resetPassword = (email, code, password) => api('/api/auth/reset-password', { method: 'POST', body: { email, code, password } });
export const updateProfile = (body, token) => api('/api/auth/me', { method: 'PATCH', body, token });
// Release 1.4: MoveMate Assistant (same chat as the website)
export const getChatQuestions = () => api('/api/chat/questions');
export const sendChat = (payload) => api('/api/chat', { method: 'POST', body: payload });
export const getMe = (token) => api('/api/auth/me', { token });

// ---- Sprint 2: estimate & matching ----
export const getCatalog = () => api('/api/catalog');
export const createEstimate = (details, token) => api('/api/estimates', { method: 'POST', body: details, token });
export const getAgencies = (estimateId, date, sort = 'best') =>
  api(`/api/estimates/${estimateId}/agencies?date=${encodeURIComponent(date)}&sort=${sort}`);

// ---- Sprint 3: bookings, payments, notifications ----
export const getTimeSlots = () => api('/api/bookings/time-slots');
export const createBooking = (body, token) => api('/api/bookings', { method: 'POST', body, token });
export const getMyBookings = (token) => api('/api/bookings', { token });
export const payBooking = (id, body, token) => api(`/api/bookings/${id}/pay`, { method: 'POST', body, token });
export const getNotifications = (token) => api('/api/notifications', { token });
export const readAllNotifications = (token) => api('/api/notifications/read-all', { method: 'POST', token });

// ---- Sprint 5: driver jobs & transit, live tracking, notifications ----
export const getDriverJobs = (token) => api('/api/driver/jobs', { token });
export const getDriverJob = (id, token) => api(`/api/driver/jobs/${id}`, { token });
export const acceptJob = (id, token) => api(`/api/driver/jobs/${id}/accept`, { method: 'POST', token });
export const rejectJob = (id, reason, token) => api(`/api/driver/jobs/${id}/reject`, { method: 'POST', body: { reason }, token });
export const setJobStatus = (id, status, token) => api(`/api/driver/jobs/${id}/status`, { method: 'POST', body: { status }, token });
export const sendLocation = (id, position, token) => api(`/api/driver/jobs/${id}/location`, { method: 'POST', body: position, token });
export const getTracking = (id, token) => api(`/api/bookings/${id}/tracking`, { token });
export const readNotification = (id, token) => api(`/api/notifications/${id}/read`, { method: 'POST', token });
export const getCustomerHome = (token) => api('/api/customer/home', { token });

// ---- Sprint 6: invoice & review ----
export const getInvoice = (id, token) => api(`/api/bookings/${id}/invoice`, { token });
export const getInvoiceLink = (id, token) => api(`/api/bookings/${id}/invoice/link`, { method: 'POST', token });
export const postReview = (id, body, token) => api(`/api/bookings/${id}/review`, { method: 'POST', body, token });
