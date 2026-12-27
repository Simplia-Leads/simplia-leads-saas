-- «Registrar venta manual» e «Importar leads» son solo de los administradores (decisión del dueño, 2026-12-26;
-- docs/operacion/BANDEJAS_Y_APROBACIONES.md §5).
--
-- lead-workflow-api ya responde 403 a quien no es administrador. Pero cw.save_manual_sale_v2 se podía ejecutar
-- con cualquier sesión del negocio (grant a `authenticated` de 20261217140000), y su cuerpo solo comprueba que la
-- persona pertenezca al negocio: un asesor podía registrar una venta llamando a /rest/v1/rpc/save_manual_sale_v2
-- y saltarse la regla. Desde 20261217140000 la única que la llama es lead-bulk-executor, con service_role.
--
-- Reproducible sobre una base vacía: la función la crea 20261217140000. No toca datos.

revoke execute on function cw.save_manual_sale_v2(
    uuid, bigint, bigint, text, text, bigint, text, text, text, date,
    text, numeric, text, text, text, uuid
) from authenticated, anon, public;

grant execute on function cw.save_manual_sale_v2(
    uuid, bigint, bigint, text, text, bigint, text, text, text, date,
    text, numeric, text, text, text, uuid
) to service_role;
