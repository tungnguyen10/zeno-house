-- Supabase default privileges grant service_role every privilege on new public tables.
-- The announcements table is immutable after publish, so service_role keeps only
-- select, insert and delete. Aligns production with 20261204090000 and its verification script.
revoke update, truncate, references, trigger on table public.tenant_announcements from service_role;
