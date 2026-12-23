#!/usr/bin/env node
/**
 * MyanAnts DB Setup Script
 * Runs migration + seed SQL against the Supabase Postgres database.
 *
 * Usage:
 *   1. Set DATABASE_URL in .env.local:
 *      postgresql://postgres:[PASSWORD]@db.bjlqncedpbcoammqturn.supabase.co:5432/postgres
 *      (Get PASSWORD: Supabase Dashboard → Settings → Database → Connection string → URI)
 *   2. node scripts/setup-db.js
 */

const { readFileSync } = require('fs')
const { join } = require('path')
const { Client } = require('pg')

// Load .env.local manually (Next.js only loads this in the Next runtime)
function loadEnv() {
  try {
    const env = readFileSync(join(__dirname, '../.env.local'), 'utf8')
    for (const line of env.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq === -1) continue
      const key = trimmed.slice(0, eq).trim()
      const val = trimmed.slice(eq + 1).trim()
      if (!process.env[key]) process.env[key] = val
    }
  } catch {
    // .env.local not found — rely on environment variables
  }
}

async function main() {
  loadEnv()

  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl || databaseUrl === '') {
    console.error(`
ERROR: DATABASE_URL is not set in .env.local

To get it:
  1. Go to https://supabase.com/dashboard/project/bjlqncedpbcoammqturn/settings/database
  2. Scroll to "Connection string" → select "URI" tab
  3. Copy the string (it looks like: postgresql://postgres:[PASSWORD]@db.bjlqncedpbcoammqturn.supabase.co:5432/postgres)
  4. Paste it as DATABASE_URL= in .env.local
  5. Run this script again: node scripts/setup-db.js
`)
    process.exit(1)
  }

  const client = new Client({ connectionString: databaseUrl, ssl: { rejectUnauthorized: false } })

  try {
    console.log('Connecting to database...')
    await client.connect()
    console.log('✓ Connected\n')

    const migration = readFileSync(
      join(__dirname, '../supabase/migrations/20260326000000_init.sql'),
      'utf8'
    )
    const migration1 = readFileSync(
      join(__dirname, '../supabase/migrations/20260326000001_add_worker_gender.sql'),
      'utf8'
    )
    const migration2 = readFileSync(
      join(__dirname, '../supabase/migrations/20260328000001_add_package_features.sql'),
      'utf8'
    )
    const seed = readFileSync(join(__dirname, '../supabase/seed.sql'), 'utf8')

    console.log('Running migration (12 tables + RLS)...')
    await client.query(migration)
    console.log('✓ Migration complete\n')

    console.log('Running migration: add_worker_gender...')
    await client.query(migration1)
    console.log('✓ add_worker_gender complete\n')

    console.log('Running migration: add_package_features (columns + package_workers + seed)...')
    await client.query(migration2)
    console.log('✓ add_package_features complete\n')

    console.log('Running seed (services + add-ons + holidays)...')
    await client.query(seed)
    console.log('✓ Seed complete\n')

    // Verify
    const { rows } = await client.query(`
      SELECT
        (SELECT count(*) FROM service_types) AS service_types,
        (SELECT count(*) FROM services)      AS services,
        (SELECT count(*) FROM addons)        AS addons,
        (SELECT count(*) FROM holidays)      AS holidays
    `)
    console.log('Verification:')
    console.table(rows[0])
    console.log('\n✅ Database setup complete!')
  } catch (err) {
    console.error('❌ Setup failed:', err.message)
    process.exit(1)
  } finally {
    await client.end()
  }
}

main()
