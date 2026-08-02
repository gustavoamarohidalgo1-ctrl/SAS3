-- migration-mode: contract
-- contract-approved: true
-- minimum-compatible-release: 2026-08-01
-- backup-evidence: ci://migration-policy/202607310003_drop_legacy_worker_rpcs
-- rollback-plan: recrear las funciones v1 copiando sus definiciones de supabase/migrations/202607280021_commercial_hardening.sql, 202607280022_documents_notifications_templates.sql y 202607280024_commercial_worker_recovery.sql (inmutables en el repositorio).

-- Elimina la generación v1 de las RPCs claim/complete de los workers
-- comerciales. La migración 202607280025 introdujo las variantes *_v2 con
-- fencing por lease y revocó EXECUTE de service_role sobre las v1; desde
-- entonces ningún consumidor del repositorio (edge functions, scripts,
-- supabase/tests ni supabase/cron) referencia los nombres v1.

drop function public.claim_secure_documents(text, integer);
drop function public.complete_secure_document(uuid, boolean, text, text, bigint, text);
drop function public.claim_expired_secure_documents(integer);
drop function public.complete_secure_document_expiry(uuid, boolean, text);
drop function public.claim_message_template_submissions(integer);
drop function public.complete_message_template_submission(uuid, text, text, text);
drop function public.claim_portfolio_import_jobs(text, integer);
drop function public.process_portfolio_import_chunk(uuid, text, integer);
