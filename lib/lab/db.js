// lib/lab/db.js
// The Lab's own database. A SEPARATE Neon project from the main site (LAB_DATABASE_URL), so a Lab problem can never take the site down.
// Tables are created on first use. Until LAB_DATABASE_URL is set, everything here reports "no lab database" and does nothing.
import { neon } from "@neondatabase/serverless";

export function labSql() {
  const url = process.env.LAB_DATABASE_URL;
  return url ? neon(url) : null;
}

export async function ensureLabTables(sql) {
  await sql`CREATE TABLE IF NOT EXISTS lab_trades (
    id SERIAL PRIMARY KEY,
    strategy TEXT NOT NULL,
    tf TEXT NOT NULL,
    dir TEXT NOT NULL,
    bar_time BIGINT NOT NULL,
    fired_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    entry DOUBLE PRECISION NOT NULL,
    stop DOUBLE PRECISION NOT NULL,
    target DOUBLE PRECISION NOT NULL,
    max_bars INT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    exit_price DOUBLE PRECISION,
    exit_at TIMESTAMPTZ,
    r DOUBLE PRECISION
  )`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS lab_trades_one_per_bar ON lab_trades (strategy, bar_time)`;
  await sql`CREATE TABLE IF NOT EXISTS lab_status (
    strategy TEXT PRIMARY KEY,
    state TEXT NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
}
