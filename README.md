# EcoTrace AI — AI-Powered Plastic Waste Tracking & Recycling Management Platform

## 1. Project Overview
**EcoTrace AI** is a production-ready PERN (PostgreSQL, Express.js, React, Node.js) platform that connects **Waste Contributors**, **Waste Collectors**, **Recycling Centers**, and **Administrators** through a centralized, auditable plastic waste traceability system. Every registered batch receives a cryptographic **QR-Based Digital Waste Passport** (`ECO-YYYY-XXXXXX`), advisory AI resin triage, strict backend lifecycle state transitions, mass-balance verification, automated idempotent rewards, fraud risk screening, and verifiable PDF recycling certificates.

## 2. Problem Statement & Solution
- **Problem**: Plastic recycling chains suffer from unverified collection claims, lack of material traceability, double-counting of recycled quantities, and low contributor engagement.
- **Solution**: EcoTrace AI enforces end-to-end digital custody from registration to final recycling verification using PostgreSQL decimal mass-balance reconciliation (`Received = Recycled + Rejected + Processing Loss + Remaining Inventory`), atomic idempotent reward credits, and role-based operational portals.

## 3. Technology Stack
- **Frontend**: React 18, Vite, TypeScript, Tailwind CSS, Shadcn-style UI primitives, Lucide React, Framer Motion, React Router, TanStack Query, Recharts, Leaflet + OpenStreetMap, HTML5-QRCode, Socket.IO Client.
- **Backend**: Node.js, Express.js, TypeScript, Socket.IO, Zod, JWT (Access + Refresh Token rotation), bcryptjs, Multer, Swagger/OpenAPI.
- **Database**: PostgreSQL + Prisma ORM (33 normalized models, UUID primary keys, Decimal weight fields, foreign keys, indexes, soft deletion).
- **AI & External Services**: Google Gemini Vision API (advisory plastic classification + multilingual AI Waste Assistant in English, Telugu, Hindi), Cloudinary (image storage with local dev fallback), QRCode, Nodemailer, PDFKit.

## 4. Project Structure
```text
Plastic/
├── .env.example
├── package.json
├── server/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── railway.toml
│   └── src/
│       ├── config/         # env, prisma, swagger
│       ├── middleware/     # auth, rbac, validate, upload, errorHandler
│       ├── modules/        # auth, users, waste, classification, collectors,
│       │                   # pickups, recycling, rewards, fraud, analytics,
│       │                   # challenges, notifications, reports
│       ├── services/       # email, storage, audit
│       ├── sockets/        # authenticated Socket.IO server
│       ├── tests/          # Vitest + Supertest suite
│       ├── utils/          # crypto, errors, response helpers
│       ├── app.ts
│       └── server.ts
└── client/
    ├── railway.toml
    └── src/
        ├── components/     # UI primitives, QRScannerModal, TrackingTimeline,
        │                   # RecyclingMap, ChatbotWidget, StatusBadge
        ├── context/        # AuthContext, ThemeContext, SocketContext
        ├── layouts/        # DashboardLayout
        ├── pages/          # public/, contributor/, collector/, recycler/, admin/
        ├── services/       # Axios API client with refresh interceptor
        └── types/
```

## 5. Local Setup & Installation

### Prerequisites
- Node.js >= 20
- PostgreSQL >= 14

### Steps
1. Copy `.env.example` to `server/.env` and configure `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and optional service keys (`GEMINI_API_KEY`, `CLOUDINARY_*`, `SMTP_*`).
2. Install dependencies:
   ```bash
   npm --prefix server install
   npm --prefix client install
   ```
3. Generate Prisma client, run migrations, and optionally seed reference data:
   ```bash
   npm --prefix server run prisma:generate
   npx --prefix server prisma migrate dev --name init
   npm --prefix server run prisma:seed
   ```
4. Start backend and frontend in separate terminals:
   ```bash
   npm run dev:server
   npm run dev:client
   ```
5. Open `http://localhost:5173` (Frontend) and `http://localhost:5000/api/docs` (Swagger API Docs).

## 6. Testing & Production Builds
```bash
npm --prefix server test
npm --prefix server run lint
npm --prefix server run build
npm --prefix client run lint
npm --prefix client run build
```

## 7. Railway Deployment Guide
1. Create a Railway project and provision a **PostgreSQL** service.
2. Deploy **Backend** from `/server` (`server/railway.toml`):
   - Set `DATABASE_URL` (linked to Railway PostgreSQL), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CLIENT_URL`, `CORS_ORIGINS`, `GEMINI_API_KEY`, `CLOUDINARY_*`, `SMTP_*`.
   - Health check path: `/health`, readiness path: `/ready`.
3. Deploy **Frontend** from `/client` (`client/railway.toml`):
   - Set `VITE_API_URL=https://<your-backend>.up.railway.app/api/v1` and `VITE_SOCKET_URL=https://<your-backend>.up.railway.app`.

## 8. Security & Limitations
- Visual AI classification is **advisory only**; photographs cannot determine exact polymer composition. Human verification and resin codes (1–7) are prioritized.
- Admin accounts cannot be created via public registration.
- Collectors and Recycling Centers require explicit Admin approval before operational access.
- Reward points are platform loyalty credits and do not represent cash currency.
