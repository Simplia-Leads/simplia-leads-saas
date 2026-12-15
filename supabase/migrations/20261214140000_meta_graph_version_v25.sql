-- Versión de la Graph API de Meta: v20.0 -> v25.0 (2026-12-14).
--
-- Por qué: Meta retiró v20.0 el 24/09/2026. Los dos defaults de estas tablas seguían en esa
-- versión, así que cada negocio guardado llamaba a una versión muerta y la pantalla incluso decía
-- «déjalo en v20.0». El valor pasa a resolverse en un solo sitio
-- (`src/domain/meta/metaGraphVersion.ts` ↔ `supabase/functions/_shared/meta-graph-version.ts`);
-- aquí solo se alinean los defaults y las filas que quedaron atrás.
--
-- Se puede aplicar sobre una base vacía: las dos tablas se crean en migraciones anteriores y un
-- `update` sin filas no aborta.

alter table if exists cw.meta_capi_configs
    alter column graph_version set default 'v25.0';

alter table if exists cw.meta_ads_configs
    alter column graph_api_version set default 'v25.0';

-- Solo las versiones que Meta ya retiró. Una versión más nueva que la recomendada (v26, v27) se
-- respeta: el negocio o Soporte la pusieron a propósito.
update cw.meta_capi_configs
set graph_version = 'v25.0',
    updated_at = now()
where lower(coalesce(graph_version, '')) in
    ('v18.0', 'v19.0', 'v20.0', 'v21.0', 'v22.0', 'v23.0', 'v24.0', '');

update cw.meta_ads_configs
set graph_api_version = 'v25.0',
    updated_at = now()
where lower(coalesce(graph_api_version, '')) in
    ('v18.0', 'v19.0', 'v20.0', 'v21.0', 'v22.0', 'v23.0', 'v24.0', '');

comment on column cw.meta_capi_configs.graph_version is
    'Versión de la Graph API con la que se envían los eventos. Lista aprobada y valor por defecto: _shared/meta-graph-version.ts.';
comment on column cw.meta_ads_configs.graph_api_version is
    'Versión de la Graph API con la que se leen los insights. Lista aprobada y valor por defecto: _shared/meta-graph-version.ts.';
