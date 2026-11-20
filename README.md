# MoveMate — Seamless Relocation

CSE327.4 Software Engineering project.

This repo is the **Sprint 1 (Week 1) increment: Foundation & Design**. Scrum Master for this sprint: Maisha Zafri.

| Folder | What it is | Tech |
|---|---|---|
| `server/` | REST API: register, login, role-based access, plus the PostgreSQL schema | Node.js, Express, PostgreSQL, bcrypt, JWT |
| `web/` | Web dashboard (Agency & Super Admin): login, sign-up, role home pages | React + Vite |
| `mobile/` | Mobile app (Customer & Driver): welcome, login, sign-up, role home | React Native (Expo) |
| `docs/` | Database ERD, plus the Figma-ready UI / use case / UML class diagrams | Mermaid, SVG |

---

## 1. What you need to install first

1. **Node.js 22 LTS** (version 22.13 or newer): https://nodejs.org. Check it with `node -v`.
2. **PostgreSQL 16**. Choose one of:
   - **Install it:** https://www.postgresql.org/download/. On Windows, use the EDB installer. Remember the password you give the `postgres` user.
   - **Docker Desktop:** no PostgreSQL install needed, see step 2B.
   - **Supabase:** free cloud PostgreSQL, see step 2C.
3. **Expo Go** app on your phone, from the Play Store or App Store. This is only for the mobile app.
4. Optional: **VS Code** and **Git**.

---

## 2. Set up the database

### 2A. Local PostgreSQL (recommended)

You don't need to create anything by hand. The setup script in step 3 creates the `movemate` database for you.

If your `postgres` password is **not** `postgres`, put your password in `server/.env` in step 3:

```
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/movemate
```

### 2B. Docker

In the project root, run:

```bash
docker compose up -d
```

The default `.env` values already match this.

### 2C. Supabase

1. Go to Project Settings → Database → **Connection string (URI)**.
2. Paste it into `DATABASE_URL` in `server/.env`.
3. Set `DATABASE_SSL=true` in the same file.

---

## 3. Run the API server

```bash
cd server
copy .env.example .env      # Windows (use: cp .env.example .env on macOS/Linux)
npm install
npm run db:setup            # creates database + 13 tables + demo accounts
npm run dev                 # starts http://localhost:5000
```

Open http://localhost:5000/api/health. You should see `{"status":"ok","database":"connected"}`.

To run the automated tests (14 tests), open a **second** terminal:

```bash
cd server
npm test
```

### Demo accounts (created by `npm run db:setup`)

| Role | Email | Password | Where to log in |
|---|---|---|---|
| Super Admin | admin@movemate.com | Admin@1234 | Web |
| Agency Staff | agency@movemate.com | Agency@1234 | Web |
| Customer | customer@movemate.com | Customer@1234 | Mobile or web |
| Driver | driver@movemate.com | Driver@1234 | Mobile or web |

The demo data also includes a verified agency, "Shifty Movers Ltd.", with 3 trucks.

---

## 4. Run the web dashboard

Keep the server running. In a new terminal:

```bash
cd web
npm install
npm run dev
```

Then:

1. Open http://localhost:5173.
2. Click a demo-account chip (Admin, Agency, Customer or Driver).
3. Press **Log in**. Each role opens its own home page.
4. Press **Run check**. Your own role shows **200 Allowed** and every other role shows **403 Forbidden**.

---

## 5. Run the mobile app

Keep the server running. In a new terminal:

```bash
cd mobile
npm install
npx expo install --fix      # makes every package match your Expo SDK
npx expo start
```

**On your phone:**

1. Connect the phone to the **same Wi-Fi** as your computer.
2. Scan the QR code. On Android, scan it inside Expo Go. On iPhone, use the Camera app.
3. The app finds the API automatically through your computer's IP address, on port 5000.
4. On Windows, if a firewall pop-up asks about **Node.js**, click **Allow** (Private networks). Otherwise the phone cannot reach the server.

**Without a phone:** press `w` in the Expo terminal to open the app in your browser. You can also press `a` for an Android emulator or `i` for an iOS simulator on a Mac.

---

## 6. API reference

Base URL: `http://localhost:5000`. Protected routes need the header `Authorization: Bearer <token>`.

| Method | Path | Who | What it does |
|---|---|---|---|
| GET | `/api/health` | anyone | Checks the server and the database connection |
| POST | `/api/auth/register` | anyone | Creates an account and returns `{ token, user }`. Body: `fullName, email, phone?, password, role?` (`customer`, `driver` + `licenseNo`, or `agency_staff` + `agencyName`) |
| POST | `/api/auth/login` | anyone | Logs in and returns `{ token, user }`. Body: `identifier` (email or phone), `password` |
| GET | `/api/auth/me` | logged in | Returns the current user and role details |
| GET | `/api/customer/home` | customer | Home screen data (C3) |
| GET | `/api/agency/dashboard` | agency_staff | Dashboard counts (A1) |
| GET | `/api/driver/jobs` | driver | Assigned jobs (D1) |
| GET | `/api/admin/overview` | admin | Users by role, pending verifications (S1) |
| GET | `/api/admin/users?role=` | admin | List users (S3) |

### Error codes

| Code | Meaning |
|---|---|
| `400` | A field is wrong. The `fields` object says which one. |
| `401` | Not logged in, or the token is invalid or expired |
| `403` | Wrong role, or the account is suspended |
| `409` | The email, phone or licence is already registered |
| `429` | Too many login attempts |

---

## 7. Sprint 1 acceptance criteria and where they are met

| Backlog item | Acceptance criterion | Where |
|---|---|---|
| **EN-01** Project setup & database | Repo has `/mobile`, `/web`, `/server`, and each runs from this README | This repo |
| | Schema has users, agencies, vehicles, bookings, move details, payments and invoices, with foreign keys | `server/db/schema.sql`, `docs/DATABASE.md` |
| | `main` is protected and merges need one reviewed PR | `.github/pull_request_template.md`, plus GitHub settings (see section 8) |
| **EN-02** UI/UX wireframes | Done in Figma | `docs/design/` (UI, use case and UML class diagrams, editable in Figma) |
| **PB-01** Secure login & role-based access | Register with name, email/phone and password. Passwords are hashed with bcrypt and login returns a JWT. | `server/src/routes/auth.js` |
| | 4 roles. Wrong-role API calls return 403. | `server/src/middleware/auth.js`, `server/src/routes/roles.js`, tests in `server/tests/api.test.js` |
| | After login, the app opens the correct home screen for the role | `web/src/App.jsx`, `mobile/src/screens/HomeScreen.js` |

### Extra security in this build

- Admin accounts cannot be created through sign-up. The only admin is the one `db:setup` creates.
- A wrong password and an unknown email give the same message and take the same time. This stops attackers from finding out which emails are registered.
- Login and sign-up are rate-limited.
- Suspended accounts are blocked immediately, even if they already hold a valid token.
- The mobile app keeps the token in the phone's secure storage (Keychain or Keystore).

---

## 8. Put it on GitHub

```bash
git init
git add .
git commit -m "Sprint 1: database, auth API, web & mobile login"
git branch -M main
git remote add origin https://github.com/<your-team>/movemate.git
git push -u origin main
```

Then protect `main`:

1. Open GitHub → **Settings → Branches → Add branch protection rule**.
2. Set the branch name pattern to `main`.
3. Tick **Require a pull request before merging** with **1 approval**.

`.env` files are in `.gitignore`, so passwords and secrets are never committed.

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `db:setup` says **ECONNREFUSED** | PostgreSQL is not running. Start it from Windows Services, with `docker compose up -d`, or check that the Supabase URL is correct. |
| `password authentication failed` | Put your real `postgres` password in `DATABASE_URL` in `server/.env`. |
| Web shows "Cannot reach the MoveMate server" | Start the server (`npm run dev` in `server/`) and keep that terminal open. |
| Phone shows "Cannot reach the MoveMate server at http://…:5000" | Put the phone on the same Wi-Fi as the computer and allow Node.js through the firewall. If it still fails, find your computer's IP (`ipconfig` on Windows) and put it in `mobile/.env`, e.g. `EXPO_PUBLIC_API_URL=http://192.168.0.105:5000`. Then restart `npx expo start`. |
| Expo Go says "Project is incompatible with this version of Expo Go" | The message names the SDK your Expo Go supports. Run `npx expo install expo@~<that SDK>.0.0`, then `npx expo install --fix`. |
| Expo cannot connect in "Tunnel" mode | Use the default LAN mode. In tunnel mode, set `EXPO_PUBLIC_API_URL` as shown above. |
| Port 5000 is already in use (common on macOS: AirPlay) | Set `PORT=5001` in `server/.env`. Then set `VITE_API_PROXY=http://localhost:5001` in `web/.env` and `EXPO_PUBLIC_API_URL=http://<your-ip>:5001` in `mobile/.env`. |
| `npm test` fails at login | Run `npm run db:setup` first so the demo accounts exist. |

---

## 10. Team & Scrum roles

- **Product Owner:** Intisar Tahmid Naheen
- **Scrum Master (rotating weekly):**
  - Sprints 1 & 4: Maisha Zafri
  - Sprints 2 & 5: Ahmed As Sadik
  - Sprints 3 & 6: Syed Mohammad Zubaer Abdullah
- **Development Team:**
  - Maisha Zafri (backend & database)
  - Ahmed As Sadik (backend + API)
  - Syed Mohammad Zubaer Abdullah (frontend & UI/UX)

**Next: Sprint 2 (Week 2).** Instant estimate & matching: PB-02, PB-03 and PB-04.
