-- Optional PostGIS + pgvector setup for PostgreSQL (Docker Compose / full Postgres server).
-- Run AFTER Prisma migrations when using an image that includes PostGIS & pgvector.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS vector;

-- Add spatial geometry column to wards for real ST_Contains() lookups
ALTER TABLE wards
  ADD COLUMN IF NOT EXISTS boundary geometry(MultiPolygon, 4326);

CREATE INDEX IF NOT EXISTS idx_wards_boundary_gist
  ON wards USING GIST (boundary);

-- Populate ward boundary from boundary_geojson when present
UPDATE wards
SET boundary = ST_SetSRID(ST_Multi(ST_GeomFromGeoJSON(boundary_geojson::text)), 4326)
WHERE boundary_geojson IS NOT NULL AND boundary IS NULL;

-- Add spatial point column to complaints
ALTER TABLE complaints
  ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326);

UPDATE complaints
SET geom = ST_SetSRID(ST_MakePoint(lng, lat), 4326)
WHERE geom IS NULL;

CREATE INDEX IF NOT EXISTS idx_complaints_geom_gist
  ON complaints USING GIST (geom);

-- Enforce least-privilege append-only pattern for audit_logs (example for dedicated DB role)
-- REVOKE UPDATE, DELETE ON audit_logs FROM namma_city_app;
