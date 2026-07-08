-- The public-read policy on billing_settings referenced
-- public.check_is_platform_admin(), which anon can no longer EXECUTE after
-- 20260706120000 — so the whole SELECT failed for anon (register page).
-- Split the concerns: public rows for everyone, non-public rows only via the
-- authenticated admin policy (billing_settings_admin_all already covers
-- platform_admin reads).
drop policy if exists billing_settings_public_read on public.billing_settings;
create policy billing_settings_public_read on public.billing_settings
    for select to anon, authenticated
    using (is_public);
