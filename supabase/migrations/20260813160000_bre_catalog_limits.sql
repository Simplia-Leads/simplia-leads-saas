-- Límites de carga del catálogo, parametrizables sin redeploy.
--
-- `is_public = false` a propósito: la UI NUNCA lee billing_settings. Lee los
-- números ya resueltos que la Edge Function mete en el DTO del proyecto
-- (`catalogLimits`, con lo usado y lo disponible), para poder renderizar
-- "quedan 12 de 20" sin exponer la configuración comercial completa.
--
-- `maxChunksPerProject` no es cosmético: es lo que sostiene la decisión de NO
-- poner índice vectorial (ver el comentario largo en 20260813120000). Subirlo
-- mucho obliga a revisar esa decisión con un p95 medido.
--
-- El tope del bucket es 25 MB (20260813120000) para que subir `maxFileBytes`
-- hasta ahí sea un UPDATE y no una migración.

insert into public.billing_settings (key, value, is_public)
values (
    'bre_catalog_limits',
    jsonb_build_object(
        'maxFileBytes', 20971520,
        'maxFiles', 20,
        'maxTotalBytes', 52428800,
        'maxCatalogItems', 60,
        'maxChunksPerProject', 6000,
        'allowedExtensions', jsonb_build_array('pdf', 'docx', 'xlsx', 'csv', 'txt', 'md'),
        -- Una prueba gratuita que acabará purgada no debe poder indexar 50 MB de
        -- embeddings. Sigue siendo suficiente para demostrar el valor.
        'byPlanTier', jsonb_build_object(
            'trial', jsonb_build_object('maxFiles', 5, 'maxTotalBytes', 10485760)
        )
    ),
    false
)
on conflict (key) do nothing;
