-- Migration: Add gender column to workers table
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/bjlqncedpbcoammqturn/sql

ALTER TABLE workers
  ADD COLUMN IF NOT EXISTS gender TEXT DEFAULT 'female'
  CHECK (gender IN ('female', 'male'));

-- Backfill all existing workers to 'female' (per CLAUDE.md §1: all workers are female)
UPDATE workers SET gender = 'female' WHERE gender IS NULL;
