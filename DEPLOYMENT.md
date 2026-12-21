# PETAiKARAN GAMING — Production Deployment Guide (Vercel + Render + PostgreSQL)

## Architecture Overview

- **Frontend (Vercel)**: React + Vite SPA (`client/`) built to `dist/` with SPA rewrites (`vercel.json`) and API requests routed to `VITE_API_BASE_URL`.
- **Backend (Render)**: Node.js + Express API (`server/index.js`) listening on `process.env.PORT`, with production CORS (`CORS_ORIGIN`), signed `HttpOnly` cookie + `Bearer` admin auth, and `trust proxy` enabled.
- **Persistent Database & File Storage (Render PostgreSQL)**:
  - When `DATABASE_URL` is configured, all admins, tournament settings, team registrations, **and uploaded images (UPI QR scanner, banner, hero background, payment screenshots)** are persisted permanently inside PostgreSQL (`media_assets` `BYTEA` table + relational tables).
  - Locally (when `DATABASE_URL` is unset), the app automatically uses SQLite (`data/tournament.db`) and `storage/`.

---

## 1. GitHub Repository Settings

- Repository: `https://github.com/prabakar09/Free-fire-gaming.git`
- Default Branch: `main`
- Ignored Secret/Local Paths (`.gitignore`): `node_modules/`, `dist/`, `data/`, `storage/`, `.env`, `*.log`

---

## 2. Backend & PostgreSQL Deployment (Render)

### Option A: Using `render.yaml` Blueprint (Recommended)
1. Go to [Render Dashboard](https://dashboard.render.com/) -> **New +** -> **Blueprint**.
2. Connect GitHub repository **`prabakar09/Free-fire-gaming`** (`main` branch).
3. Render automatically reads `render.yaml` and creates:
   - PostgreSQL database: **`petaikaran-db`**
   - Web Service: **`petaikaran-gaming-api`**
4. Enter prompted environment variables:
   - `CORS_ORIGIN`: Your Vercel frontend URL once created (e.g. `https://your-app.vercel.app`) — you can deploy Vercel right after and update `CORS_ORIGIN` on Render.
   - `ADMIN_PASSWORD`: Strong admin password for initial admin creation.

### Option B: Manual Render Setup
- **Root Directory**: `.` (repository root)
- **Runtime**: `Node`
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`
- **Environment Variables on Render**:
  - `NODE_ENV` = `production`
  - `DATABASE_URL` = *(External/Internal Connection String from Render PostgreSQL)*
  - `SESSION_SECRET` = *(32+ random characters)*
  - `CORS_ORIGIN` = `https://<your-vercel-domain>.vercel.app`
  - `ADMIN_USERNAME` = `admin`
  - `ADMIN_PASSWORD` = `<strong-password>`

Verify backend health after deploy:
```bash
curl https://<your-render-service>.onrender.com/api/health
```
Expected response includes `"ok":true,"database":"postgresql"`.

---

## 3. Migrating Existing Local Data to Render PostgreSQL (Optional)

If you already saved tournament details or team registrations locally in `data/tournament.db`:

```powershell
$env:DATABASE_URL="postgresql://<render-external-postgres-url>"
npm run migrate:pg
```

*(Note: Use the **External Database URL** from Render Postgres Info page when running from your local PC.)*

---

## 4. Frontend Deployment (Vercel)

1. Go to [Vercel Dashboard](https://vercel.com/new) -> **Import Git Repository** -> select **`prabakar09/Free-fire-gaming`**.
2. Configure Project Settings:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add **Environment Variable**:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
4. Click **Deploy**.
5. Once Vercel assigns your live URL (`https://<your-app>.vercel.app`), copy that exact URL back into Render's **`CORS_ORIGIN`** environment variable and redeploy/save on Render.

---

## 5. Post-Deployment Verification Checklist

1. Open `https://<your-app>.vercel.app` on desktop and mobile.
2. Refresh directly on `/register`, `/tournament`, and `/admin` to confirm `vercel.json` SPA routing works with zero 404s.
3. Log in at `/admin` -> **MANAGE TOURNAMENT**:
   - Edit Tournament Title, Prizes, Entry Fee, Date, Time, Maximum Slots -> click **SAVE SETTINGS**.
   - Upload a UPI QR Scanner Image -> verify it renders on `/tournament`.
4. Submit a test squad at `/register` + upload payment screenshot at `/tournament`.
5. Approve/Reject the squad in `/admin` and verify `Approved Teams` / `Available Slots` update dynamically.
6. Restart the Render service (or refresh browser) and confirm all settings, registrations, and uploaded images remain intact.
