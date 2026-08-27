-- audit_events.organization_id no tenía "on delete set null" (migración
-- 20260826120000), la misma clase de landmine que docs/operacion/BORRADO_DE_NEGOCIO.md
-- ya documentó para otras 10 tablas colgadas de organizations: borrar un
-- negocio con CUALQUIER fila de auditoría que lo referencie (p. ej. una
-- solicitud de aprobación de eliminación, generada por la propia extensión
-- de Fase D del RBAC interno) rompía purge_organization_data con
-- "violates foreign key constraint audit_events_organization_id_fkey" —
-- encontrado en la verificación en vivo de esa extensión (2026-08-28).
-- audit_events es exactamente el tipo de tabla que debe SOBREVIVIR al
-- borrado del negocio (es un registro de auditoría de acciones de staff,
-- no un dato del negocio) — set null, nunca cascade.
alter table public.audit_events
    drop constraint if exists audit_events_organization_id_fkey;

alter table public.audit_events
    add constraint audit_events_organization_id_fkey
    foreign key (organization_id) references public.organizations(id) on delete set null;
