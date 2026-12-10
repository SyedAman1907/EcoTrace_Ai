# EcoTrace AI — AI-Powered Plastic Waste Tracking, Recycling & Regeneration Platform

**EcoTrace AI** is a production-ready PERN (PostgreSQL, Express.js, React, Node.js) platform connecting **Waste Contributors**, **Waste Collectors**, **Recycling Centers**, **Municipal/Business Partners**, and **Administrators** through QR-based Digital Waste Passports, Gemini multimodal plastic classification, Cloudinary evidence storage, live GPS fleet tracking, and mass-balance verified regeneration passports.

## Features
- **3-Step Waste Registration & Automatic Gemini Classification**: Instant preview, client-side image compression, automatic Gemini resin triage (`PET`, `HDPE`, `PVC`, `LDPE`, `PP`, `PS`, `OTHER`, `UNKNOWN`, `NON_PLASTIC`, `MIXED_PLASTIC`), Nominatim reverse-geocoded pickup address, interactive map pin, and dynamic PostgreSQL reward preview.
- **QR Digital Waste Passports**: Generates high-contrast scannable QR URLs (`${CLIENT_URL}/track/<batchNumber>?t=<qrToken>`) with zero PII, camera/URL/manual scanning, and immutable lifecycle timelines.
- **Real-World Recycling Network (EcoMap)**: Interactive React-Leaflet map with OpenStreetMap, Nominatim, Overpass discovery, distance filters (`5–250 km`), category/plastic filters, verified partner badges, and live collection van markers.
- **Live Collection Fleet & GPS Tracking**: Collector `Start Trip` / `End Trip` with `watchPosition`, throttled PostgreSQL history, authenticated Socket.IO broadcasts, and ETA calculation.
- **Mass Balance & Plastic Regeneration**: Enforces `Received = Recycled + Rejected + Loss + Remaining` in PostgreSQL transactions, issues PDF certificates with verification QR codes, and tracks multi-stage regeneration (`REGEN-...` flake/pellet/granule passports).
- **Automated Collection Rewards & EcoRewards Marketplace**: Credits reward points atomically upon collector weight verification with idempotency keys; features an illustrative `Coming Soon` marketplace gated by server-side feature flag (`FEATURE_ECOREWARDS_MARKETPLACE`).
- **Production Security & Rate Limiting**: Helmet CSP, strict CORS allowlist, JWT access/refresh rotation, bcryptjs, Zod validation, request IDs, structured JSON logging, and per-endpoint `express-rate-limit` protections.

## Technology Stack
- **Frontend**: React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons, React Router, TanStack Query, Recharts, React-Leaflet, HTML5-QRCode, Socket.IO Client.
- **Backend**: Node.js, Express.js, TypeScript, Socket.IO, Zod, JWT, bcryptjs, Multer, `express-rate-limit`, PDFKit, QRCode, Nodemailer, Swagger/OpenAPI.
- **Database & Services**: PostgreSQL + Prisma ORM, Google Gemini Vision API, Cloudinary, OpenStreetMap Nominatim & Overpass API, OSRM Routing.

## Local Installation
1. Copy `.env.example` to `server/.env` and configure `DATABASE_URL`, `JWT_SECRET`, `JWT_REFRESH_SECRET`, `GEMINI_API_KEY`, `CLOUDINARY_*`, `SMTP_*`, and `ADMIN_*`.
2. Create `client/.env` with `VITE_API_URL=http://localhost:5000/api/v1` and `VITE_SOCKET_URL=http://localhost:5000`.
3. Install dependencies and apply migrations:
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

## Security & Rate Limiting
- **Rate Limits**: General API (`300/15m`), Login (`5 failed/15m`), Registration (`5/hr`), Password Reset (`3/hr`), AI Classification (`10/min`), Image Upload (`20/10m`), Report Exports (`5/min`), Public Tracking (`60/min`), Facility Discovery (`10/min`), GPS Updates (`30/min`), Chatbot (`10/min`).
- **Health Endpoints**: `GET /health/live` and `GET /health/ready` (plus Admin `/admin/integrations` diagnostics).

## Testing & Load Testing
```powershell
npm --prefix server test
npm run lint
npm run build

# k6 load test (50 -> 500 concurrent users)
k6 run load-tests/ecotrace-load.js
```

## Railway Deployment
- **Backend**: `server/Dockerfile` / `server/railway.toml` runs `npx prisma migrate deploy && node dist/server.js` with `/health/live` healthcheck.
- **Frontend**: `client/Dockerfile` / `client/railway.toml` serves the production Vite build.
- **Backup & Restore**: Use `pg_dump "$DATABASE_URL" > backup.sql` and `psql "$DATABASE_URL" < backup.sql`.
