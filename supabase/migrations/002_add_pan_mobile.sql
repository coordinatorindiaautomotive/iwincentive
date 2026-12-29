-- ============================================================
-- Migration 002: Add PAN Card & Mobile Number to bank tables
-- Run this once in Supabase Dashboard -> SQL Editor -> New query
-- Safe to re-run (uses IF NOT EXISTS; keeps all existing rows).
-- ============================================================

ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS pan_no TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mobile_no TEXT NOT NULL DEFAULT '';

ALTER TABLE public.bank_requests
  ADD COLUMN IF NOT EXISTS pan_no TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS mobile_no TEXT NOT NULL DEFAULT '';
