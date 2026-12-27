-- Least-privilege PostgreSQL security hardening for Namma City Issue Reporter.
-- Run as a PostgreSQL superuser/owner AFTER Prisma schema push/migrations.
-- Replace 'REPLACE_WITH_STRONG_PASSWORD' before running in production.
-- Safe and non-destructive: does NOT drop tables or delete any existing rows.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'namma_city_app') THEN
    CREATE ROLE namma_city_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END
$$;

-- Restrict PUBLIC schema creation rights
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

-- Grant minimal schema/database connection rights
GRANT USAGE ON SCHEMA public TO namma_city_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO namma_city_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO namma_city_app;

-- Default privileges for future Prisma-created tables/sequences
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO namma_city_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO namma_city_app;

-- Enforce append-only immutable audit logs (app can read and insert, NEVER update, delete, or truncate)
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM namma_city_app;
GRANT SELECT, INSERT ON TABLE audit_logs TO namma_city_app;

-- Recommended encrypted backup command (run from cron/systemd with off-host storage):
-- pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" | gpg --symmetric --cipher-algo AES256 --output "backups/namma_city_$(date +%Y%m%d_%H%M%S).dump.gpg"
-- Or using age:
-- pg_dump --format=custom --no-owner --no-acl "$DATABASE_URL" | age -r "<YOUR_AGE_PUBLIC_KEY>" -o "backups/namma_city_$(date +%Y%m%d_%H%M%S).dump.age"
