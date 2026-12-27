# Namma City Issue Reporter — Production Deployment Guide

> **Safety Notice:** This guide is for planned production deployment on a Linux server with Docker Compose. **No deployment, secret generation, database modification, or Git initialization was performed automatically.** Review each step carefully before running commands in production.

---

## 1. Architecture & Review Summary

| Service | Container / Image | Exposed Ports | Notes |
|---|---|---|---|
| **Database** | `db` (`postgres:16-alpine`) | `127.0.0.1:5432` (loopback only) | Persistent volume `pgdata`. Not reachable from the public internet. |
| **AI/ML Service** | `ai-service` (Python 3.12 + FastAPI) | Internal `8000` (`expose` only) | Runs as unprivileged `appuser`. Protected by `AI_INTERNAL_TOKEN`; fails closed (`HTTP 503`) if unset. Cache mounted at `/home/appuser/.cache/huggingface`. |
| **Backend API** | `api` (Node 22 + Express + Prisma) | `127.0.0.1:4000` (loopback only) | Runs as non-root `node` user behind Caddy. Uploads persisted in `uploads_data` (`750`, `node:node`). |
| **Reverse Proxy + SPA** | `frontend` (Vite 7 build + `caddy:2-alpine`) | `${HTTP_PORT:-3000}:80`, `${HTTPS_PORT:-443}:443` | Automatic HTTPS/TLS via Let's Encrypt when `SITE_ADDRESS` is a real domain. |

### Key Configuration Observations
- **`docker-compose.yml` fails fast** if `POSTGRES_PASSWORD`, `AI_INTERNAL_TOKEN`, or `VOTER_SALT` are unset.
- **`api.command` currently runs `npx prisma db push && npm run db:seed && npm run start`** using `POSTGRES_USER` (DB owner). To run the API as the least-privilege `namma_city_app` role after applying `server/prisma/db-security.sql`, see **Section 3**.
- **URL-safe DB password:** Always generate `POSTGRES_PASSWORD` with hex (no `@`, `:`, `/`, `#`, `?`, `%`) so the `postgresql://user:pass@db:5432/db?schema=public` URI in `docker-compose.yml` parses cleanly.
- **No secrets in frontend bundle:** Vite builds static assets inside `Dockerfile.frontend` without backend env vars.
- **Existing Docker volumes & non-root migration:** Empty named volumes inherit ownership from the image directory (`/app/uploads` → `node:node`, `/home/appuser/.cache/huggingface` → `appuser:appgroup`). If upgrading an *existing* root-owned volume, fix ownership once before starting:
  - `docker run --rm -v <proj>_uploads_data:/data alpine chown -R 1000:1000 /data`
  - `docker run --rm -v <proj>_hf_cache:/data alpine chown -R 999:999 /data` *(verify exact UID/GID in container with `id node` / `id appuser`)*
- **Nominatim policy:** In production, `docker-compose.prod.yml` requires `NOMINATIM_USER_AGENT` with your real app name + domain/contact email (e.g. `NammaCityIssueReporter/1.0 (admin@issues.example.org)`), or disable reverse geocoding with `NOMINATIM_ENABLED=false`.

---

## 2. Production Environment Variables

Copy [.env.example](.env.example) to `.env` on the **production Linux server** (never commit `.env` to Git):

```bash
cp .env.example .env
chmod 600 .env
```

### Required & Optional Variables (Root `.env` for Docker Compose)

| Variable | Required | Format / Requirement | How to Generate / Example |
|---|---|---|---|
| `POSTGRES_DB` | No (default `namma_city`) | PostgreSQL DB name | `namma_city` |
| `POSTGRES_USER` | No (default `namma_city`) | DB owner role (used for migrations & backups) | `namma_city` |
| `POSTGRES_PASSWORD` | **YES** | Strong, unique, URL-safe (>= 32 chars) | `openssl rand -hex 32` |
| `AI_INTERNAL_TOKEN` | **YES** | Strong random shared secret (>= 32 chars) | `openssl rand -hex 32` |
| `VOTER_SALT` | **YES** | Strong random salt (>= 16 chars; **must differ** from `AI_INTERNAL_TOKEN` and placeholder) | `openssl rand -hex 32` |
| `FRONTEND_ORIGIN` | **YES** | Exact HTTPS origin(s), comma-separated if multiple, no trailing slash | `https://issues.example.org` |
| `SITE_ADDRESS` | **YES** | Bare domain for automatic Caddy HTTPS/TLS (use `:80` only for local HTTP Docker dev) | `issues.example.org` |
| `HTTP_PORT` | **YES (prod)** | Host port mapped to Caddy `:80` (required for Let's Encrypt HTTP-01) | `80` |
| `HTTPS_PORT` | **YES (prod)** | Host port mapped to Caddy `:443` | `443` |
| `COOKIE_SECURE` | **YES (prod)** | Must be `true` in production over HTTPS | `true` |
| `INSTALL_ML` | No | `true` only if installing SigLIP 2 / multilingual-e5-small (~3–4 GB RAM) | `false` |
| `ENABLE_TRANSFORMERS` | No | `true` to load local ML models when `INSTALL_ML=true` | `false` |
| `NOMINATIM_ENABLED` | No | `true` or `false` (cached, max 1 req/sec) | `true` |
| `USE_POSTGIS` | No | `true` only when PostgreSQL has PostGIS + ward polygons loaded | `false` |

### Additional Backend Variables (`server/.env` for non-Docker runs)
- `NODE_ENV` (`production` on server, `development` locally)
- `PORT` (`4000`)
- `DATABASE_URL` (use `namma_city_app` role at runtime once hardened)
- `SESSION_TTL_HOURS_ADMIN` (default `8`), `SESSION_TTL_HOURS_CITIZEN` (default `168`)
- `UPLOAD_DIR` (default `./uploads`, `/app/uploads` in Docker)
- `MAX_UPLOAD_BYTES` (default `5242880` = 5 MB)
- `AI_SERVICE_URL` (`http://ai-service:8000` in Docker; `http://127.0.0.1:8000` natively)
- `AI_TIMEOUT_MS` (default `8000`)
- `NOMINATIM_BASE_URL` (default `https://nominatim.openstreetmap.org`)
- `NOMINATIM_USER_AGENT` (e.g. `NammaCityIssueReporter/1.0 (admin@issues.example.org)`)

### Additional AI Service Variables (`ai-service/.env` for non-Docker runs)
- `AI_INTERNAL_TOKEN` (must match backend `AI_INTERNAL_TOKEN` exactly)
- `ENABLE_TRANSFORMERS`, `SIGLIP_MODEL`, `E5_MODEL`

### Generate Strong Values Safely (run on the server — do NOT paste outputs into chat/logs)
```bash
printf "POSTGRES_PASSWORD=%s\n" "$(openssl rand -hex 32)"
printf "AI_INTERNAL_TOKEN=%s\n" "$(openssl rand -hex 32)"
printf "VOTER_SALT=%s\n" "$(openssl rand -hex 32)"
```

---

## 3. Safe Database Security Hardening (`server/prisma/db-security.sql`)

**Do NOT run `db-security.sql` before taking a backup and running initial migrations/seed.**

### Compatibility Notes
- Exact table name matches Prisma schema (`audit_logs`).
- Grants `SELECT, INSERT` only on `audit_logs` to `namma_city_app`; revokes `UPDATE, DELETE, TRUNCATE`.
- Restricts `CREATE` on schema `public` from `PUBLIC`.
- Compatible with runtime `maintenanceService.ts` (only deletes expired `sessions` and orphaned `complaint_media`, never `audit_logs`).
- Note: Direct SQL `DELETE FROM users` will be blocked while connected as `namma_city_app` because `audit_logs.actor_user_id` uses `ON DELETE SET NULL`. Deactivate users (`isActive = false`) in the app instead of hard-deleting.

### Step-by-Step Procedure
1. **Start database and run initial schema push + seed (as DB owner):**
   ```bash
   docker compose up -d db
   docker compose run --rm api sh -c "npx prisma db push && npm run db:seed"
   ```
2. **Create the first Admin account securely (interactive, no default password):**
   ```bash
   docker compose run --rm api node dist/scripts/createAdmin.js
   ```
3. **Take an initial encrypted backup** (see Section 4) **before** changing role permissions.
4. **Generate a unique hex password for `namma_city_app`** (distinct from `POSTGRES_PASSWORD`):
   ```bash
   APP_DB_PASS="$(openssl rand -hex 32)"
   ```
5. **Apply `server/prisma/db-security.sql` with the placeholder replaced in-stream (never modifying the tracked SQL file with a real secret):**
   ```bash
   sed "s/REPLACE_WITH_STRONG_PASSWORD/${APP_DB_PASS}/g" server/prisma/db-security.sql \
     | docker compose exec -T db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1
   ```
6. **Verify `audit_logs` immutability as `namma_city_app` (non-destructive check):**
   ```bash
   docker compose exec -T -e PGPASSWORD="$APP_DB_PASS" db \
     psql -U namma_city_app -d "$POSTGRES_DB" -c "SELECT has_table_privilege('namma_city_app', 'audit_logs', 'INSERT') AS can_insert, has_table_privilege('namma_city_app', 'audit_logs', 'UPDATE') AS can_update, has_table_privilege('namma_city_app', 'audit_logs', 'DELETE') AS can_delete, has_table_privilege('namma_city_app', 'audit_logs', 'TRUNCATE') AS can_truncate;"
   ```
   Expected result: `can_insert = t`, `can_update = f`, `can_delete = f`, `can_truncate = f`.
7. **Switch runtime API connections to `namma_city_app`:**
   Use the included [docker-compose.prod.yml](docker-compose.prod.yml) override (which sets `DATABASE_URL` to `namma_city_app`, requires `APP_DB_PASSWORD` and `NOMINATIM_USER_AGENT`, forces `COOKIE_SECURE: "true"`, and overrides `command` to `["npm", "run", "start"]` so migrations/seeds never run under the runtime user):
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
   ```
   *(Keep running future schema migrations, seeds, and `create-admin` via one-shot `docker compose run --rm api ...` commands using the base owner credentials.)*

---

## 4. Automated Encrypted Database Backup & Restore

> **Gotcha:** `pg_dump` does **not** accept Prisma's `?schema=public` query parameter. Always connect via `pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"` (or strip `?schema=public` from `DATABASE_URL`).

### Option A: Automated Backup Script with `age` (Recommended) or `gpg`

1. **Install `age` (or `gpg`) on the Linux server and create a key pair:**
   ```bash
   # On Ubuntu/Debian:
   sudo apt-get update && sudo apt-get install -y age
   # Generate key (store the private key OFFLINE in a password manager!)
   age-keygen -o /root/namma_city_backup.key
   chmod 600 /root/namma_city_backup.key
   # Note ONLY the public key ("age1...") for the server backup script
   ```
2. **Create `/opt/namma-city/backup.sh` (`chmod 700`):**
   ```bash
   #!/usr/bin/env bash
   set -euo pipefail

   PROJECT_DIR="/opt/namma-city"
   BACKUP_DIR="/opt/namma-city/backups"
   AGE_PUBLIC_KEY="age1REPLACE_WITH_YOUR_PUBLIC_KEY"
   RETENTION_DAYS=14
   TS="$(date +%Y%m%d_%H%M%S)"

   mkdir -p "$BACKUP_DIR"
   chmod 700 "$BACKUP_DIR"

   cd "$PROJECT_DIR"
   source .env

   # Note on consistency: `pg_dump` runs BEFORE archiving `uploads_data` so any newly
   # uploaded file referenced by the dump is present in the tarball. For strict
   # point-in-time consistency under heavy upload traffic, briefly pause `api`
   # (`docker compose stop api` before step 1 and `docker compose start api` after step 2).

   # 1. Encrypted PostgreSQL custom-format dump
   docker compose exec -T db pg_dump -U "${POSTGRES_USER:-namma_city}" -d "${POSTGRES_DB:-namma_city}" \
     --format=custom --no-owner --no-acl \
     | age -r "$AGE_PUBLIC_KEY" -o "$BACKUP_DIR/db_${TS}.dump.age"

   # 2. Encrypted uploaded media backup
   docker run --rm -v namma-city_uploads_data:/data:ro alpine tar -C /data -czf - . \
     | age -r "$AGE_PUBLIC_KEY" -o "$BACKUP_DIR/uploads_${TS}.tar.gz.age"

   # 3. Verify files are non-empty
   test -s "$BACKUP_DIR/db_${TS}.dump.age"
   test -s "$BACKUP_DIR/uploads_${TS}.tar.gz.age"

   # 4. Prune old local backups (copy off-host first!)
   find "$BACKUP_DIR" -type f -name "*.age" -mtime "+${RETENTION_DAYS}" -delete

   # 5. Optional off-host sync (e.g. rclone to S3/B2/encrypted remote)
   # rclone copy "$BACKUP_DIR" remote:namma-city-backups/
   ```
   *(If using `gpg` instead of `age`, replace `age -r "$AGE_PUBLIC_KEY" -o file` with `gpg --batch --yes --symmetric --cipher-algo AES256 --passphrase-file /root/.backup_passphrase -o file`.)*
3. **Schedule daily at 02:30 UTC via cron:**
   ```bash
   crontab -e
   # Add:
   30 2 * * * /opt/namma-city/backup.sh >> /var/log/namma_city_backup.log 2>&1
   ```
   *(Confirm your actual Docker volume name for uploads with `docker volume ls` — it is usually `<foldername>_uploads_data`.)*

### Safe Restore Procedure (Test on a Staging DB First!)
```bash
# 1. Decrypt to a temporary file on restricted directory
umask 077
age -d -i /root/namma_city_backup.key -o /tmp/restore.dump /opt/namma-city/backups/db_YYYYMMDD_HHMMSS.dump.age

# 2. Restore into a dedicated verification/staging database first (NEVER blind-overwrite prod!)
docker compose exec -T db psql -U "$POSTGRES_USER" -d postgres -c "CREATE DATABASE namma_city_restore_test;"
docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d namma_city_restore_test --no-owner --no-acl < /tmp/restore.dump

# 3. Verify row counts
docker compose exec -T db psql -U "$POSTGRES_USER" -d namma_city_restore_test \
  -c "SELECT 'users' AS tbl, count(*) FROM users UNION ALL SELECT 'complaints', count(*) FROM complaints UNION ALL SELECT 'audit_logs', count(*) FROM audit_logs;"

# 4. Securely remove decrypted temp file
shred -u /tmp/restore.dump
```

---

## 5. DNS, Firewall & Automatic HTTPS/TLS (Caddy)

1. **DNS Configuration:**
   - Create an `A` record pointing `issues.example.org` → your Linux server's public IPv4 address.
   - Create an `AAAA` record if your server has public IPv6.
   - Wait until DNS resolves cleanly: `dig +short issues.example.org`.
2. **Firewall (Ubuntu `ufw` + cloud provider security group):**
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 22/tcp    # SSH (restrict to your IP if possible)
   sudo ufw allow 80/tcp    # Required for Let's Encrypt HTTP-01 challenge + HTTPS redirect
   sudo ufw allow 443/tcp   # HTTPS
   sudo ufw enable
   ```
   *(Do **NOT** open ports `4000`, `5432`, or `8000` publicly.)*
3. **Production `.env` values for HTTPS:**
   ```dotenv
   SITE_ADDRESS=issues.example.org
   FRONTEND_ORIGIN=https://issues.example.org
   HTTP_PORT=80
   HTTPS_PORT=443
   COOKIE_SECURE=true
   ```
4. **Verify Caddy & TLS after starting:**
   - Validate Compose config before starting:
     ```bash
     docker compose config --quiet && echo "COMPOSE_OK"
     ```
   - Build & start:
     ```bash
     docker compose up -d --build
     ```
   - Verify HTTPS certificate & headers:
     ```bash
     curl -I https://issues.example.org
     curl -I https://issues.example.org/api/v1/health
     ```
     Confirm `Strict-Transport-Security`, `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`, and `Referrer-Policy` headers are present.
   - Confirm port `4000` and `5432` are **not** reachable from an external machine.

---

## 6. Git Readiness & Safe Initialization Commands

Current status: **Git is NOT initialized yet.** [.gitignore](.gitignore) already excludes `.env`, `.env.*` (keeping `!.env.example`, `!server/.env.example`, `!ai-service/.env.example`), `node_modules/`, `dist/`, `server/dist/`, `server/uploads/`, `ai-service/.venv/`, `ai-service/__pycache__/`, `backups/`, `*.log`, `*.pem`, `*.key`, `*.crt`, `*.dump`, `*.bak`, `*.sql.gz`, `*.gpg`, and `*.age`.

Run these commands **only when you are ready** to initialize Git:

```bash
# 1. Initialize repository
git init -b main

# 2. Preview everything that would be staged (MUST NOT include .env, uploads/, node_modules/, dist/, backups/)
git status

# 3. Verify explicitly that all real .env files are ignored
git check-ignore -v server/.env ai-service/.env .env

# 4. Stage tracked source & template files (review carefully before committing)
git add .
git status

# 5. Double-check staged file list contains zero secrets/env/generated files
git diff --cached --name-only

# 6. Create initial commit
git commit -m "Initial commit: hardened Namma City Issue Reporter"
```

---

## 7. Production Deployment Checklist

- [ ] Linux server provisioned with Docker Engine + Docker Compose v2.
- [ ] DNS `A`/`AAAA` record resolves to server IP; firewall allows only `22`, `80`, `443`.
- [ ] Root `.env` created on server (`chmod 600`) with unique `openssl rand -hex 32` values for `POSTGRES_PASSWORD`, `AI_INTERNAL_TOKEN`, and `VOTER_SALT`.
- [ ] `SITE_ADDRESS`, `FRONTEND_ORIGIN` (`https://...`), `HTTP_PORT=80`, `HTTPS_PORT=443`, `COOKIE_SECURE=true` configured.
- [ ] `docker compose config --quiet` passes cleanly.
- [ ] Database started, Prisma schema pushed, reference seed executed, and first Admin created via `npm run create-admin`.
- [ ] Initial encrypted backup taken before hardening DB role.
- [ ] `server/prisma/db-security.sql` applied; `audit_logs` privilege query returns `t, f, f, f`.
- [ ] Runtime `api` switched to `namma_city_app` role (via `docker-compose.prod.yml` override).
- [ ] Automated encrypted daily backup cron configured + **off-host copy** enabled + **restore tested** on staging DB.
- [ ] HTTPS certificate issued by Caddy; `Strict-Transport-Security`, CSP, `X-Content-Type-Options`, `Permissions-Policy`, and `Secure` cookies verified in browser/curl.
- [ ] Smoke tests passed: Citizen register/login, Admin login/dashboard (forced password change works on temp password), Issue submission & 6-stage workflow, RBAC (`403` for citizens on `/admin/*`), and `audit_logs` recorded.
- [ ] Ports `4000`, `5432`, and `8000` confirmed closed from external network.

---

## 8. Remaining Security Risks & Operational Notes

1. **Docker container user (`root`):** **Resolved** — `server/Dockerfile` now runs as non-root `node` and `ai-service/Dockerfile` runs as unprivileged `appuser`.
2. **In-memory rate limiting & Redis migration strategy:** `server/src/middleware/rateLimit.ts` currently uses `express-rate-limit` default in-memory storage (safe for a single API replica; counters reset on restart and are not shared across multiple replicas). When scaling horizontally:
   - Add an internal-only `redis:7-alpine` service with `requirepass`, no public port, and `appendonly yes` (do not expose port `6379`).
   - Install `rate-limit-redis` and `ioredis` in `server/`.
   - Create a shared Redis store helper gated by optional `REDIS_URL` env var so local dev and single-node deployments continue working without Redis.
   - Pass distinct `prefix` values per limiter (`rl:general:`, `rl:login:`, `rl:register:`, `rl:submit:`, `rl:ai:`, `rl:upvote:`) to avoid counter collisions.
   - Keep `standardHeaders: true`, `legacyHeaders: false`, and existing `max`/`windowMs` thresholds.
   - Test with 2 API replicas to verify shared lockout counts on `/auth/login` and `/auth/register`, and configure Redis connection timeout/fail-safe behavior so a Redis restart does not crash Express.
3. **Database owner vs runtime role:** **Resolved via `docker-compose.prod.yml`** — always start production with `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build` so runtime `api` runs as `namma_city_app` while migrations/seeds/admin creation run separately via the owner account.
4. **Nominatim user agent:** **Wired & enforced** — `docker-compose.yml` now forwards `NOMINATIM_USER_AGENT` and `docker-compose.prod.yml` requires it in production with a real domain/contact email per OpenStreetMap usage policy (or set `NOMINATIM_ENABLED=false`).
5. **Uploads volume backup:** Uploaded photos live in the `uploads_data` Docker volume, not PostgreSQL. Both DB and uploads must be backed up together (included in `backup.sh` above).
6. **Git not initialized & Docker not installed locally:** Both `docker compose config` and live Let's Encrypt certificate issuance must be verified on the target Linux host.
7. **Post-deploy monitoring & patching:** Set up uptime/health monitoring against `https://<domain>/api/v1/health`, log rotation for Docker/cron logs, and periodic `npm audit` + container image updates (`postgres:16-alpine`, `node:22-alpine`, `caddy:2-alpine`, `python:3.12-slim`).
