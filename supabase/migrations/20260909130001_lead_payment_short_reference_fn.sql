-- Cobros en el Chat — Servicios (SL-PMO-016), Fase 3: expone
-- lead_payment_short_ref_seq (creada en la Fase 1, sin uso hasta ahora) a
-- través de una función, porque PostgREST/supabase-js no pueden llamar a
-- nextval() directamente sobre una secuencia.

create or replace function public.next_lead_payment_short_reference()
returns bigint
language sql
security definer
set search_path = public
as $$
    select nextval('public.lead_payment_short_ref_seq');
$$;

revoke all on function public.next_lead_payment_short_reference() from public, anon, authenticated;
grant execute on function public.next_lead_payment_short_reference() to service_role;
