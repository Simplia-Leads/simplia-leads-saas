-- Catalogo de videos v3 (2026-09-04): amplia el catalogo de 20 a 26 videos.
--
-- El catalogo original (20260722120000_help_center_support.sql) tiene fecha
-- de corte 29-jul-2026. Desde entonces nacieron modulos enteros sin ningun
-- video que los explique: Campanas, Integraciones/Canales, Asistente de
-- Ventas, Catalogo+RAG, Preguntas filtro y Reparto de leads por producto.
-- Los guiones completos viven en
-- docs/help-center/Plan_Centro_Ayuda_Soporte_Videos_SimpliaLeads_v2.md (v3.0).
--
-- Tambien corrige el titulo del Video 18: el plan aprobado por jefatura dice
-- "Plan, consumo, facturacion y pagos", pero la fila sembrada el 22-jul-2026
-- quedo con "Datos de facturacion, pagos y comprobantes" -- nunca se
-- actualizo tras la aprobacion. El UPDATE solo toca la fila si sigue en su
-- valor sembrado original, para no pisar una edicion manual hecha desde
-- /admin.

begin;

-- 1) Nueva categoria 'campaigns' para el modulo Campanas (no encajaba en
--    ninguna de las 10 categorias existentes). El resto de los 6 videos
--    nuevos reutiliza categorias ya existentes: 'integrations' (Canales),
--    'settings' (Asistente de Ventas y sus submodulos Catalogo/Preguntas
--    filtro -- el modulo vivia bajo "Ajustes -> Bot" antes de tener ruta
--    propia) y 'team' (Reparto de leads, configurado desde Equipo).
alter table public.help_videos
    drop constraint help_videos_category_check;
alter table public.help_videos
    add constraint help_videos_category_check
    check (category in (
        'start', 'onboarding', 'integrations', 'dashboard', 'zero_data',
        'sql', 'billing', 'team', 'settings', 'support', 'campaigns'
    ));

alter table public.help_faq_items
    drop constraint help_faq_items_category_check;
alter table public.help_faq_items
    add constraint help_faq_items_category_check
    check (category in (
        'start', 'onboarding', 'integrations', 'dashboard', 'zero_data',
        'sql', 'billing', 'team', 'settings', 'support', 'campaigns'
    ));

-- 2) Los 6 videos nuevos, sembrados como 'draft' igual que los 20 originales.
insert into public.help_videos (
    slug, title, description, category, priority, duration_seconds,
    display_order, is_start_here, status, audience_roles
) values
    ('campanas-seguimiento-automatico', 'Campañas de seguimiento automático', 'Recordatorios configurables y paso a seguimiento humano cuando un lead deja de responder.', 'campaigns', 'high', 240, 21, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('canales-conversacion-integraciones', 'Canales de conversación en Integraciones', 'WhatsApp, Telegram y sitio web de autoservicio; Facebook, Instagram y TikTok asistidos por Simplia.', 'integrations', 'high', 270, 22, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('asistente-ventas-disponibilidad-configuracion', 'Asistente de Ventas: disponibilidad y configuración', 'Interruptor y horario de atención frente al ciclo de publicación de contenido del asistente.', 'settings', 'high', 300, 23, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('catalogo-productos-busqueda-inteligente', 'Catálogo de productos y búsqueda inteligente', 'Carga de catálogo, índice en el prompt y detalle recuperado solo cuando el lead lo pide.', 'settings', 'medium', 240, 24, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('preguntas-filtro-asistente', 'Preguntas filtro del asistente', 'Árbol de calificación condicional, casilla bloqueante y tope de preguntas.', 'settings', 'medium', 240, 25, false, 'draft', array['company_owner','company_admin','project_admin']),
    ('reparto-leads-producto-asesor', 'Reparto de leads por producto y asesor', 'Asignación automática de la cola de seguimiento según los productos que atiende cada asesor.', 'team', 'medium', 240, 26, false, 'draft', array['company_owner','company_admin','project_admin'])
on conflict (slug) do nothing;

-- 3) Titulo/descripcion del Video 18, alineados al guion aprobado por
--    jefatura el 29-jul-2026. Guardado condicionalmente para no pisar una
--    edicion manual ya hecha desde /admin.
update public.help_videos
set
    title = 'Plan, consumo, facturación y pagos',
    description = 'Recorrido completo por Ajustes → Facturación: plan contratado, consumo de SQLs y WhatsApp, alertas, próximo pago, datos fiscales, periodos y comprobantes.'
where slug = 'datos-facturacion-pagos-comprobantes'
  and title = 'Datos de facturación, pagos y comprobantes'
  and description = 'Cómo actualizar datos fiscales, revisar periodos y enviar un comprobante.';

commit;
