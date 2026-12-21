# Deployment (Sprint 6, EN-03)

The release runs on free student tiers:

| Part | Where | Cost |
|---|---|---|
| Database | **Supabase** PostgreSQL (the one Maisha already uses) | Free |
| API + web dashboard | **Render** web service, one service for both (`render.yaml`) | Free |
| Android app | **APK** built with **EAS Build** (Expo) | Free tier |

> Free-tier limits to know for the demo: Render's free web service **sleeps after 15 minutes without visitors** and takes about **one minute** to wake up; open the site a minute before presenting. A free Supabase project **pauses after a week without use**; click *Restore project* in the dashboard. NFR-02 (99.9 % uptime) needs a paid plan — the free setup is for the class demo.

## 1. Put the code on GitHub
The repo `Sadik04/MoveMate` must contain the Sprint 6 code on `main` (pull request merged).

## 2. Deploy the API + web dashboard on Render (≈10 minutes)
1. Go to https://render.com → **Sign up with GitHub** (Ahmed, as the repo owner).
2. **New + → Blueprint** → choose the **MoveMate** repo → Render finds `render.yaml` → **Apply**.
3. Render asks for the secret values:
   - `DATABASE_URL` — Supabase → your project → **Connect** → **Session pooler** → copy the URI and put the real password in it.
   - `GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_BROWSER_KEY` — optional; leave empty to use the free map and estimated ETAs.
4. Wait for the first deploy (5–8 minutes: it builds the web app, installs the server, and runs `npm run db:setup`, which creates the tables and demo accounts).
5. Open `https://movemate-XXXX.onrender.com` (the address is at the top of the Render page). The login page appears; log in with the demo accounts.
6. Check `https://movemate-XXXX.onrender.com/api/health` → `{"status":"ok","database":"connected"}`.

If you use the Google browser key, add `https://movemate-XXXX.onrender.com/*` to its **Websites** restriction in Google Cloud.

Every push to `main` redeploys automatically.

## 3. Build the Android APK (≈20 minutes, mostly waiting)
On the laptop, in the `mobile` folder:
1. Open `eas.json` and replace `https://YOUR-RENDER-APP.onrender.com` (two places) with your Render address. The phone app will then talk to the deployed server instead of the laptop.
2. Optional, for the map inside the APK: create a Google key with **Maps SDK for Android** enabled and put it in `eas.json` as `GOOGLE_MAPS_ANDROID_KEY`. (Expo Go doesn't need it; without it the installed APK shows a blank map, everything else works.)
3. Install the EAS tool and log in with your Expo account:
   ```bash
   npm install -g eas-cli
   eas login
   ```
4. Link the project to Expo (once; it adds a project ID to `app.json`):
   ```bash
   eas init
   ```
5. Build:
   ```bash
   npm run build:apk          # same as: eas build -p android --profile preview
   ```
   Answer **Yes** when it offers to generate an Android keystore. The build runs on Expo's servers; free builds can wait in a queue.
6. When it finishes, the terminal prints a link (and a QR code). Open it on an Android phone → **Install**. Allow "install unknown apps" for the browser when asked.

> iPhone: installing outside the App Store needs a paid Apple Developer account, so iPhones keep using **Expo Go** for the demo.

## 4. After deploying: checklist
- [ ] Website opens and the four demo logins work
- [ ] `/api/health` says connected
- [ ] Customer books and pays; agency accepts and assigns; driver completes; invoice PDF downloads; review saved
- [ ] Admin: Verification, Users, Reports (CSV download) work
- [ ] APK installs on an Android phone and logs in to the deployed server
- [ ] Release 1.1: `/api/health` shows `"emailVerification":"email"`, and a new sign-up receives the 6-digit code by email ([`EMAIL_VERIFICATION.md`](EMAIL_VERIFICATION.md))

## Running the load test (NFR-01)
On the laptop (against your own database):
```bash
cd server
npm run loadtest                         # 50 users for 30 s
npm run loadtest -- --users 200 --seconds 60
```
It prints p50 / p95 / p99 response times per request and **PASS** when 95 % of requests answer in under 2 seconds with no server errors. With Supabase, response times include the trip from Dhaka to the database region.
