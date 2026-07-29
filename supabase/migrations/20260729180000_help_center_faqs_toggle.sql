-- Centro de Ayuda: interruptor de FAQs independiente del de Videos
-- (SL-PMO-009 C08). Antes un solo `is_enabled` bloqueaba TODO el contenido
-- editorial detrás del mínimo de 12 videos de Loom, así que las FAQs (ya
-- redactadas y revisadas) no podían salir sin esperar la producción
-- audiovisual completa.
--
-- También agrega las dos categorías que exige la cobertura mínima de C08
-- ("Datos en cero" y "SQL") — hoy esos dos temas son solo FAQs sueltas dentro
-- de "dashboard".

-- 1. Dos interruptores en vez de uno. Se migra el valor actual de is_enabled
--    a ambos, así que nada cambia de estado hasta que se togglee explícitamente.
alter table public.help_center_settings
    add column if not exists faqs_enabled boolean not null default false,
    add column if not exists videos_enabled boolean not null default false;

update public.help_center_settings
set faqs_enabled = is_enabled,
    videos_enabled = is_enabled
where id = 'default';

comment on column public.help_center_settings.is_enabled is
    'Legacy: reemplazado por faqs_enabled/videos_enabled. Se conserva por compatibilidad de esquema, ya no se lee.';

-- 2. Nuevas categorías.
alter table public.help_videos drop constraint help_videos_category_check;
alter table public.help_videos add constraint help_videos_category_check
    check (category in ('start', 'onboarding', 'integrations', 'dashboard', 'zero_data', 'sql', 'billing', 'team', 'settings', 'support'));

alter table public.help_faq_items drop constraint help_faq_items_category_check;
alter table public.help_faq_items add constraint help_faq_items_category_check
    check (category in ('start', 'onboarding', 'integrations', 'dashboard', 'zero_data', 'sql', 'billing', 'team', 'settings', 'support'));

-- 3. Recategoriza las dos FAQs que ya cubrían estos temas dentro de "dashboard".
update public.help_faq_items set category = 'zero_data' where slug = 'datos-en-cero';
update public.help_faq_items set category = 'sql' where slug = 'que-es-sql';

-- 4. Completa cobertura mínima donde el recategorizado dejó una sola FAQ
--    (dashboard) o donde la categoría nueva nace con una sola (zero_data, sql),
--    y suma una FAQ de facturación y una de soporte que reflejan trabajo ya
--    entregado (consumo/alertas de Facturación, "Mis solicitudes" de Soporte).
insert into public.help_faq_items (slug, category, question, answer, display_order, status, audience_roles) values
    ('secciones-del-dashboard', 'dashboard', '¿Qué muestra cada sección del dashboard?', 'Estrategia resume tus KPIs comerciales; Embudo muestra en qué etapa se pierden oportunidades; Operación mide tiempos de respuesta; Seguimiento es tu cola diaria de acciones; Conversaciones es el historial completo con cada lead.', 4, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('datos-en-cero-no-es-falla', 'zero_data', '¿Ver datos en cero significa que algo falló?', 'No necesariamente. Revisa primero el periodo y el canal seleccionados: es la causa más común de un cero. Si el periodo y canal son correctos y el cero persiste, escríbenos desde Contactarnos.', 2, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('quien-define-sql', 'sql', '¿Quién define qué hace que un lead sea SQL?', 'Los criterios de calificación se definen durante la configuración inicial de tu negocio, junto con Simplia. Un SQL es la primera vez que una conversación cumple esos criterios.', 2, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer']),
    ('excedentes-sql-whatsapp', 'billing', '¿Qué pasa si supero mi cupo de SQLs o WhatsApp?', 'Facturación te avisa al acercarte al cupo (70%, 90% y a partir del 100% ya en excedente). Cada unidad adicional se cobra a la tarifa de tu plan y el monto definitivo se confirma al cerrar el periodo.', 4, 'draft', array['company_owner','company_admin']),
    ('cuando-se-cobra-definitivo', 'billing', '¿Cuándo se cobra el valor definitivo de mi plan?', 'El valor base se cobra al inicio del periodo. Los consumos adicionales de SQLs y WhatsApp se calculan y cobran al cerrar ese periodo, en la fecha de renovación que ves en Facturación.', 5, 'draft', array['company_owner','company_admin']),
    ('ver-estado-solicitud', 'support', '¿Cómo veo el estado de mi solicitud de soporte?', 'En Contactarnos, en la sección "Mis solicitudes", verás cada solicitud con su código, estado y las respuestas del equipo. Puedes responder ahí mismo, incluso si ya fue cerrada, para reabrirla.', 4, 'draft', array['company_owner','company_admin','project_admin','marketing','operator','viewer'])
on conflict (slug) do nothing;

-- 5. "¿Cuándo debo escribir por WhatsApp?" describía WhatsApp como último
--    recurso ("cuando la duda continúa"). Ya no es así: el botón de WhatsApp
--    es un canal directo y siempre visible en Contactarnos (cuando el negocio
--    tiene grupo asignado), no algo detrás de un filtro.
update public.help_faq_items
set answer = 'Puedes escribir por WhatsApp en cualquier momento desde el botón en Contactarnos, si tu negocio ya tiene un grupo asignado. También puedes crear una solicitud desde el mismo formulario: ambos canales quedan registrados y puedes seguir el caso en "Mis solicitudes".'
where slug = 'cuando-whatsapp';

-- 6. Publica todo el catálogo de FAQs (17 sembradas + 6 nuevas = 23). Fueron
--    revisadas en esta misma entrega (SL-PMO-009); quedan con cobertura ≥2
--    en cada una de las categorías que exige C08 (start, dashboard, zero_data,
--    sql, billing, support).
update public.help_faq_items
set status = 'published',
    last_reviewed_at = now(),
    published_at = coalesce(published_at, now())
where status = 'draft';
