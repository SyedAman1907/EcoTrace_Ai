# EcoTrace AI — AI-Powered Plastic & Electronic Waste Recycling Platform

**EcoTrace AI** is a production-ready PERN (PostgreSQL, Express.js, React, Node.js) circular economy platform connecting **Waste Contributors**, **Waste Collectors**, **Recycling Centers**, **Municipal/Business Partners**, and **Administrators** through QR-based Digital Waste Passports, Gemini multimodal plastic and e-waste classification, Cloudinary evidence storage, live GPS fleet tracking, and mass-balance verified material recovery.

## System Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│  Frontend (React + Vite + TypeScript + Tailwind + Leaflet + QR)     │
│  • Public: Landing, EcoMap, QR Waste Passport (/track), Partnerships │
│  • Portals: Contributor, Collector, Recycling Center, Administrator   │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ HTTPS REST (/api/v1) + Socket.IO
┌───────────────────────────────▼──────────────────────────────────────┐
│  Backend (Node.js + Express + TypeScript + Zod + JWT + Socket.IO)    │
│  • Auth & RBAC (Access/Refresh rotation, Email Verify, Admin Approval)│
│  • AI Classification (Gemini Vision: Plastic Resins + E-Waste/Battery)│
│  • Location Sync (Nominatim Geocoding + Overpass Facility Discovery) │
│  • Collection OTP, Atomic Rewards, Mass Balance & PDFKit Certificates│
└──────┬────────────────────────┬───────────────────────────┬──────────┘
       │ Prisma ORM             │                           │
┌──────▼──────────┐    ┌────────▼─────────┐       ┌─────────▼──────────┐
│   PostgreSQL    │    │   Cloudinary     │       │  Gemini Vision AI  │
│ (Single Source  │    │ (Waste/Evidence  │       │ & Nodemailer SMTP  │
│   of Truth)     │    │  Image Storage)  │       │                    │
└─────────────────┘    └──────────────────┘       └────────────────────┘
```

## Key Features

- **3-Step Waste Registration & Automatic AI Classification**: Instant preview, client-side image compression, and automatic Gemini Vision triage for **Plastic Waste** (`PET`, `HDPE`, `PVC`, `LDPE`, `PP`, `PS`, `OTHER`, `MIXED_PLASTIC`) and **Electronic / Battery Waste** (`MOBILE_PHONE`, `LAPTOP`, `DESKTOP_COMPUTER`, `KEYBOARD`, `CHARGER`, `CABLE`, `CIRCUIT_BOARD`, `MONITOR`, `TELEVISION`, `SMALL_APPLIANCE`, `BATTERY`, `OTHER_EWASTE`) with data privacy and special handling reminders.
- **Smart Weight Unit System**: Supports `mg`, `g`, and `kg` with `Decimal` precision normalized to kilograms in PostgreSQL.
- **Global Location Synchronization**: Profile updates automatically geocode addresses via Nominatim, refresh authenticated user context, and invalidate EcoMap and registration queries—eliminating stale or hardcoded fallback cities.
- **QR Digital Waste Passports**: Generates high-contrast scannable QR URLs (`${CLIENT_URL}/track/<batchNumber>?t=<qrToken>`) with zero PII, camera/URL/manual scanning, and immutable lifecycle timelines.
- **Real-World Recycling Network (EcoMap) & Data Sources**: Interactive React-Leaflet map with OpenStreetMap, Overpass discovery, distance filters (`5–250 km`), category/material filters, verified partner badges, live collection van markers, and Admin CPCB/SPCB CSV directory imports.
- **Live Collection Fleet, OTP & Atomic Rewards**: Collector `Start Trip` / `End Trip` with browser `watchPosition`, throttled PostgreSQL history, authenticated Socket.IO broadcasts, 6-digit contributor collection OTP verification, and atomic reward point crediting.
- **Mass Balance, Plastic Regeneration & E-Waste Recovery**: Enforces `Received = Recycled + Rejected + Loss + Remaining` in PostgreSQL transactions, issues PDF certificates with verification QR codes, and tracks multi-stage plastic regeneration and e-waste material recovery (`RECOVERED_PLASTIC`, `RECOVERED_COPPER`, `RECOVERED_ALUMINIUM`, `RECOVERED_STEEL`).
- **Production Security & Rate Limiting**: Helmet CSP, strict CORS allowlist, JWT access/refresh rotation, bcryptjs, Zod validation, structured logging, and per-endpoint `express-rate-limit` protections.

## Technology Stack

- **Frontend**: React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, React Router, TanStack Query, Recharts, React-Leaflet, HTML5-QRCode, Socket.IO Client.
- **Backend**: Node.js, Express.js, TypeScript, Socket.IO, Zod, JWT, bcryptjs, Multer, `express-rate-limit`, PDFKit, QRCode, Nodemailer, Swagger/OpenAPI.
- **Database & External Services**: PostgreSQL + Prisma ORM, Google Gemini Vision API, Cloudinary, OpenStreetMap Nominatim & Overpass API, OSRM Routing.

## Local Installation

1. Copy `.env.example` to `server/.env` and configure `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`, `CLOUDINARY_*`, `SMTP_*`, and `ADMIN_*`.
2. Create `client/.env` with `VITE_API_URL=http://localhost:5000/api/v1` and `VITE_SOCKET_URL=http://localhost:5000`.
3. Install dependencies, generate Prisma Client, apply migrations, and seed reference data:
   ```powershell
   npm --prefix server install
   npm --prefix client install
   npm --prefix server run prisma:generate
   npx --prefix server prisma migrate deploy
   npm --prefix server run prisma:seed
   ```
4. Start development servers:
   ```powershell
   npm run dev:server
   npm run dev:client
   ```

## Testing & Verification

```powershell
# Backend unit & integration tests (Vitest)
npx --prefix server vitest run

# TypeScript checks & production builds
npx --prefix server tsc --noEmit
npm --prefix server run build
npm --prefix client run lint
npm --prefix client run build
```

## Railway Deployment

- **Backend**: `server/Dockerfile` / `server/railway.toml` runs `npx prisma migrate deploy && node dist/server.js` with `/health/live` and `/health/ready` healthchecks.
- **Frontend**: `client/Dockerfile` / `client/railway.toml` serves the production Vite build.
- **Database Backup & Restore**: Use `pg_dump "$DATABASE_URL" > backup.sql` and `psql "$DATABASE_URL" < backup.sql`.
