# PETAiKARAN GAMING — Free Fire Tournament Website

Full-stack Free Fire squad tournament registration, UPI payment verification, and admin command platform powered by **React + Vite**, **Node.js + Express**, and **SQLite (`node:sqlite`)**.

## Features

1. **Opening Page (`/`)**: Full-screen dark esports hero with custom artwork, live tournament banner, glowing **JOIN TOURNAMENT** and **VIEW TOURNAMENT** buttons.
2. **Team Registration Page (`/register`)**: Collects Team Name, Captain Name, Captain Contact Number, and Players 2–4 Names, validates all inputs, prevents duplicate active registrations (Team Name or Captain Contact Number), and saves records permanently with `PENDING` status.
3. **Tournament Details & Payment Page (`/tournament`)**: Displays live Admin-configured Entry Fee, Prize Pool, First Prize, optional 2nd/3rd Prizes, Tournament Date, Match Timing, dynamic Available Slots (`Maximum - Approved`), Rules, Admin-uploaded UPI QR Scanner image, and private payment screenshot/UTR confirmation upload.
4. **Admin Dashboard (`/admin`)**: Secure cookie-authenticated login (`HttpOnly` signed session), Overview stats (`Total`, `Pending`, `Approved`, `Rejected`), Applications list with `APPROVE` / `REJECT` / `VIEW DETAILS`, and **MANAGE TOURNAMENT** settings & QR/Banner/Hero artwork uploader (`EDIT SETTINGS` / `SAVE SETTINGS` / `CANCEL CHANGES`).
5. **Strict Privacy Protection**: Applicant lists, player details, contact numbers, and payment screenshots are accessible only to authenticated admins (and a team's own registration receipt token).

## Getting Started

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000` in your browser.

### Development Mode

Run backend and frontend dev servers separately:

```bash
npm run dev:server
npm run dev:client
```

## Default Admin Credentials

On first startup, if no admin user exists in SQLite, a default admin account is seeded:

- **Username**: `admin` (override via `ADMIN_USERNAME` env var)
- **Password**: `Petaikaran@2026` (override via `ADMIN_PASSWORD` env var)

> Change the password immediately from **Admin Dashboard -> MANAGE TOURNAMENT -> Admin Security** after signing in.
