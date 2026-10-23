-- Contact purge is now an explicitly direct platform-admin operation after
-- typed confirmation and a fresh MFA step-up. Retire stale maker/checker
-- requests so an old approval cannot execute after the product flow changed.
update public.approval_requests
set status = 'canceled',
    execution_result = coalesce(execution_result, '{}'::jsonb)
        || jsonb_build_object('canceled_reason', 'contact_purge_now_executes_directly_after_mfa'),
    updated_at = now()
where action_type = 'purge_contact'
  and status = 'pending';

