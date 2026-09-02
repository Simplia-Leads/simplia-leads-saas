-- Arregla el borrado de negocio, que estaba ROTO para cualquier organización
-- con al menos una conversación sincronizada.
--
-- SÍNTOMA (encontrado en producción el 2026-09-02, aprobando 4 solicitudes
-- "Eliminar negocio" desde /admin → Seguridad → Aprobaciones): 3 de las 4
-- quedaron en estado `failed` con
--
--     update or delete on table "contacts_current_v2" violates foreign key
--     constraint "conversations_current_v2_contact_fk" on table
--     "conversations_current_v2"
--
-- La cuarta (un negocio sin conversaciones) sí se ejecutó — por eso el fallo
-- parecía intermitente y no lo era: dependía únicamente de si el negocio
-- tenía o no filas en cw.conversations_current_v2.
--
-- CAUSA: al cortar a las tablas v2 tenant-safe (20260820130000) esta FK se
-- declaró `on delete no action`, siendo la ÚNICA de las seis de esa familia
-- que no es `on delete cascade`. Al borrar la organización, Postgres dispara
-- en paralelo los CASCADE de `contacts_current_v2` y de
-- `conversations_current_v2`; si el de contactos corre primero, la FK NO
-- ACTION se comprueba de INMEDIATO, todavía con conversaciones vivas
-- apuntando al contacto, y aborta la transacción entera. El orden de esos
-- cascades no está garantizado, así que no era arreglable "borrando en el
-- orden correcto" desde purge_organization_data.
--
-- POR QUÉ SE DIFIERE EN VEZ DE PASARLA A CASCADE: el `no action` protege una
-- invariante real y deseada — una conversación nunca debe quedarse sin su
-- contacto — y cw.chatwoot_sync_v2 se apoya en ella (borra contactos sólo
-- `where not exists (select 1 from cw.conversations_current_v2 ...)`).
-- Pasarla a CASCADE debilitaría esa guarda: borrar un contacto arrastraría en
-- silencio sus conversaciones y sus mensajes. DEFERRABLE INITIALLY DEFERRED
-- no cambia QUÉ se permite, sólo CUÁNDO se comprueba: la verificación se mueve
-- al COMMIT, así que borrar un contacto dejando conversaciones vivas SIGUE
-- fallando, mientras que el cascade de la organización — que borra ambos lados
-- en la misma transacción — ya encuentra las dos partes limpias al validar.
--
-- ALCANCE REAL: purge_organization_data tiene DOS llamadores y los dos estaban
-- afectados — el borrado manual desde /admin y el cron `cleanup-expired-trials`,
-- que corre desatendido. Al corte de esta migración no había ninguna prueba
-- expirada pendiente, así que el cron no llegó a fallar; lo habría hecho con la
-- primera prueba que hubiera conversado con el bot, que es el caso normal.
--
-- Verificado antes de escribirla: es la ÚNICA FK de toda la base entre dos
-- tablas que cascadean desde `organizations` declarada NO ACTION/RESTRICT sin
-- ser diferible (consulta en tests/features/organizationPurgeCoverage.test.mjs).

alter table cw.conversations_current_v2
    drop constraint conversations_current_v2_contact_fk;

alter table cw.conversations_current_v2
    add constraint conversations_current_v2_contact_fk
    foreign key (organization_id, chatwoot_contact_id)
    references cw.contacts_current_v2 (organization_id, chatwoot_contact_id)
    on delete no action
    deferrable initially deferred;

comment on constraint conversations_current_v2_contact_fk on cw.conversations_current_v2 is
    'DEFERRABLE INITIALLY DEFERRED a propósito (20260902130000): mantiene la invariante '
    '"ninguna conversación sin contacto" pero la comprueba en el COMMIT, para que el '
    'CASCADE de borrar una organización pueda vaciar contactos y conversaciones en '
    'cualquier orden. Siendo inmediata, rompía el borrado de todo negocio con conversaciones.';
