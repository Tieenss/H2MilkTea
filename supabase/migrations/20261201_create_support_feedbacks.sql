-- Migration: Create support_feedbacks table for Tier-2 Escalation (H2MilkTea Hybrid Support Agent)
-- Policy: RLS enabled & direct anon/authenticated access revoked; all access goes through authenticated Next.js API Routes with RBAC.

CREATE TABLE IF NOT EXISTS public.support_feedbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  user_role TEXT NOT NULL,
  route TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('api_error', 'runtime_crash', 'ux_confusion', 'feature_request', 'other')),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  title TEXT NOT NULL,
  user_message TEXT NOT NULL,
  device_info JSONB NOT NULL DEFAULT '{}'::jsonb,
  diagnostics JSONB NOT NULL DEFAULT '{}'::jsonb,
  recent_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  chat_context JSONB NOT NULL DEFAULT '[]'::jsonb,
  ai_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  admin_note TEXT,
  resolved_by TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Composite index for persistent serverless rate limiting (5 tickets / 10 minutes / username)
CREATE INDEX IF NOT EXISTS idx_support_feedbacks_user_created
  ON public.support_feedbacks (username, created_at DESC);

-- Index for Admin Inbox filtering by status & recency
CREATE INDEX IF NOT EXISTS idx_support_feedbacks_status_created
  ON public.support_feedbacks (status, created_at DESC);

-- Enable Row-Level Security and block direct client access (API uses service_role + RBAC)
ALTER TABLE public.support_feedbacks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.support_feedbacks FROM anon, authenticated;
