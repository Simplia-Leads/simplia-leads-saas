alter type public.app_role add value if not exists 'company_owner' after 'platform_admin';
alter type public.app_role add value if not exists 'project_admin' after 'company_admin';
alter type public.app_role add value if not exists 'viewer' after 'operator';
