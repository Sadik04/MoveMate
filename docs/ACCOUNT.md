# My profile and Forgot password (release 1.3)

## My profile
Every user (customer, driver, agency staff, admin) has **My profile**: in the website menu, and as a button on the mobile home screen.
- Shows **name, phone, email**, account type and member-since date.
- **Name** and **phone** can be changed. The phone must be a valid Bangladeshi mobile number not used by another account; leave it empty to remove it.
- **Email can't be changed.** It is the login and where codes are sent.
- API: `PATCH /api/auth/me` with `{ fullName, phone }`.

## Forgot password
1. On the login page, tap **Forgot password?** and enter your email.
2. MoveMate emails a **6-digit code**. The answer is the same whether or not an account exists, so nobody can test which emails are registered.
3. Enter the code and a new password (twice). The password is saved and you are logged in.

Rules (same as sign-up codes):
- A code works for **10 minutes** and **5 tries**; one new code a minute.
- Only a hash of the code is stored (table `password_reset_codes`).
- After a reset, **logins made before it stop working** (for example on a lost phone): `users.password_changed_at`.
- Entering the code also proves the email address, so an unverified account becomes verified.
- Needs the email settings (`BREVO_API_KEY`, `EMAIL_FROM`). On a laptop without them, the code is shown on screen in an orange "Test mode" box. On a live server without them, the page says reset is not available.

| File | What |
|---|---|
| `server/src/routes/auth.js` | `forgot-password`, `reset-password`, `PATCH /me` |
| `server/src/services/emailVerification.js` | Codes for both sign-up (`verify`) and reset (`reset`) |
| `server/src/middleware/auth.js` | Rejects logins older than the last password change |
| `web/src/components/ForgotPassword.jsx`, `web/src/pages/AccountPage.jsx` | Website screens |
| `mobile/src/components/ForgotPassword.js`, `mobile/src/screens/ProfileScreen.js` | Mobile screens |
| `server/tests/account.test.js` | 15 tests |
