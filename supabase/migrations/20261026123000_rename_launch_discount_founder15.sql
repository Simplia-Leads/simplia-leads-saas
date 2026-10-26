-- Renombra el código público de la promoción de lanzamiento sin alterar
-- sus beneficios ni los snapshots ya capturados por suscripciones existentes.
do $$
declare
  v_legacy_id uuid;
  v_founder_id uuid;
begin
  select id
    into v_legacy_id
    from public.billing_discounts
   where upper(code) = 'LANZAMIENTO'
   limit 1;

  select id
    into v_founder_id
    from public.billing_discounts
   where upper(code) = 'FUNDADOR15'
   limit 1;

  if v_founder_id is not null and v_founder_id is distinct from v_legacy_id then
    raise exception 'No se puede renombrar LANZAMIENTO: FUNDADOR15 ya existe con otro id';
  end if;

  if v_legacy_id is null then
    raise exception 'No se encontró el descuento LANZAMIENTO para renombrarlo';
  end if;

  update public.billing_discounts
     set code = 'FUNDADOR15',
         label = 'Fundadores: onboarding USD 300 + 15% permanente en el plan',
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object(
           'public_code', 'FUNDADOR15',
           'previous_public_code', 'LANZAMIENTO'
         ),
         updated_at = now()
   where id = v_legacy_id;
end
$$;

