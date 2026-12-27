# NAMMA CITY (ನಮ್ಮ ಸಿಟಿ) — Full-Stack Civic Issue Reporter

> A secure, open-source, AI/ML-assisted civic issue reporting and municipal transparency platform for **Bengaluru** (BBMP, BWSSB, BESCOM, BTP).
>
> **100% Free & Open-Source Stack — Zero Paid APIs, Zero Subscriptions, Self-Hosted First.**

---

## Architecture

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + Leaflet (OpenStreetMap)
- **Backend API (`server/`):** Node.js + Express + TypeScript + PostgreSQL + Prisma ORM + Zod + Argon2id + Helmet + Sharp
- **AI/ML Service (`ai-service/`):** Python FastAPI microservice (internal network only)
  - Image classification & spam relevance: **`google/siglip2-base-patch16-224`** *(Apache 2.0)*
  - EN/KN text embeddings & semantic duplicates: **`intfloat/multilingual-e5-small`** *(MIT)*
  - Image perceptual hash & blur check: **`ImageHash`** *(BSD-2-Clause)* + **`OpenCV`** *(Apache 2.0)*
  - Priority scoring: **Transparent, explainable rule-based engine** (no black-box ML bias)
  - Honest graceful fallback when `ENABLE_TRANSFORMERS=false` or the AI service is offline
- **Workflow (enforced server-side):**
  `Submitted → Under Review → Approved → Assigned → In Progress → Resolved` *(plus `Rejected` with required official reason)*
- **Security Highlights:**
  - Zero hardcoded admin passwords (`OFFICIAL_PASSCODE` removed)
  - Argon2id password hashing + revocable server-side sessions in `HttpOnly`, `SameSite=Lax` cookies
  - Role-Based Access Control (`admin`, `officer` scoped to department, extendable `moderator`, optional `citizen`)
  - Strict PII isolation (`complaint_contacts` table never returned on public routes; admin reads audited)
  - Immutable `audit_logs` for logins, approvals, assignments, rejections, resolutions, AI corrections, and PII access
  - Rate limiting, CSRF Origin checks, Zod input validation, magic-byte image validation & EXIF stripping

---

## Option A: Run with Docker Compose (Recommended)

```bash
# 1. Start PostgreSQL, AI service, API (auto-pushes schema & seeds), and Frontend
docker compose up --build

# 2. Provision the first admin account securely (no default passwords exist)
docker compose exec api node dist/scripts/createAdmin.js
```

Open:
- **App:** `http://localhost:3000`
- **API Health:** `http://localhost:4000/api/v1/health`

To enable local open-source ML models inside Docker (`google/siglip2-base-patch16-224` + `intfloat/multilingual-e5-small`):
```bash
INSTALL_ML=true ENABLE_TRANSFORMERS=true docker compose up --build
```

---

## Option B: Native Local Development (No Docker Required)

### 1. Start local PostgreSQL & Backend API (`server/`)
```bash
cd server
npm install
cp .env.example .env

# Start a zero-Docker local PostgreSQL server powered by Prisma + PGlite
# Copy the printed postgres:// URL into server/.env as DATABASE_URL
npx prisma dev
```
In a second terminal:
```bash
cd server
npx prisma generate
npx prisma db push
npm run db:seed

# Create your first admin account interactively (password min 12 chars)
npm run create-admin

# Start API server on http://localhost:4000
npm run dev
```

*(Optional PostGIS setup when using a full PostgreSQL server with PostGIS & pgvector installed: run `server/prisma/postgis-setup.sql` and set `USE_POSTGIS=true` in `server/.env`.)*

### 2. Start Python FastAPI AI/ML Service (`ai-service/`)
```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate      # Windows (use `source .venv/bin/activate` on Linux/macOS)
pip install -r requirements.txt

# Optional: install open-source ML models (CPU-capable, ~3-4 GB RAM when loaded)
# pip install -r requirements-ml.txt
# set ENABLE_TRANSFORMERS=true

uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### 3. Start Frontend (`./`)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. Vite proxies `/api/*` directly to `http://localhost:4000`.

---

## Migrating Existing Browser `localStorage` Data
- Legacy browser `localStorage` complaints (`namma_city_complaints_v1`) are **never cleared automatically**.
- Sign in as an **Admin** → open the **Admin Control Room** → click **Migrate to PostgreSQL** in the banner to import legacy complaints safely (existing tracking codes are skipped to avoid duplicates).

---

## Running Tests & Type Checks

```bash
# Frontend TypeScript check & production build
npx tsc --noEmit --noUnusedLocals
npm run build

# Backend TypeScript check & unit tests (workflow, priority, geo, similarity, crypto)
cd server
npx tsc --noEmit
npm test

# AI/ML service unit tests (EN / Kannada / Kanglish / spam / similarity)
cd ..
python -m unittest discover -s ai-service/tests -t ai-service -v
```

---

## Future Scaling Notes (Zero Paid Requirements)
- **Image storage:** Local disk (`server/uploads/`) by default; swap to self-hosted **SeaweedFS** *(Apache 2.0)* for multi-node deployments.
- **Ward boundaries:** Replace baseline ward centers with official Bengaluru ward GeoJSON polygons (DataMeet `CC BY 4.0` / OpenCity `ODbL-1.0`) loaded into `wards.boundary_geojson` + PostGIS `ST_Contains`.
- **Maps & Geocoding:** Respects OpenStreetMap Nominatim's 1 req/sec policy with database caching. For heavy public traffic, self-host regional **Nominatim** and **PMTiles/Protomaps** *(BSD)*.
- **Kannada/Kanglish ML fine-tuning:** Use corrected rows from `ai_predictions` (PII-free) to fine-tune **`google/muril-base-cased`** *(Apache 2.0)* once 300–500+ verified complaints are collected.
