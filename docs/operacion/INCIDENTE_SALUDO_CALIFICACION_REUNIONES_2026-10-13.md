# Incidente: saludo inicial detenido por el runtime de calificación (13-10-2026)

## Evidencia y causa

La ejecución n8n `49443` de `Onborading Meeting scheduling` empezó a las 01:01 de Ecuador y falló a las 01:02 en `QUALIFICATION_RUNTIME_ADVANCE`. La organización estaba en etapa `enforce`. La entrada era un saludo corto y no había una solicitud de calificación abierta para esa conversación.

La rama informativa de `qualification-runtime-api` devolvía HTTP 200 con `action: "answer_catalog"`, `requestId: null` y `bookingAllowed: false`, pero omitía `stage`. El nodo de n8n exige `stage` en cada respuesta del avance y lanzó `Qualification runtime returned an invalid response`. Por eso se disparó la alerta técnica y no llegó respuesta al visitante. Una repetición controlada de esa misma entrada reprodujo la respuesta sin `stage` antes del cambio.

## Corrección aplicada

- La rama informativa sin solicitud ahora incluye `stage`, igual que las demás salidas del avance. El código de la función desplegada se recuperó de Supabase y se incorporó en `supabase/functions/qualification-runtime-api/index.ts` para que el cambio sea rastreable.
- `QUALIFICATION_RUNTIME_ADVANCE` en los workflows de citas y reuniones tolera exclusivamente la respuesta informativa antigua con `requestId: null` y `bookingAllowed: false`, asignándole la etapa que ya resolvió `Variables`. Otras respuestas inválidas siguen fallando cerradas. El cambio reproducible está en `scripts/n8n_fix_qualification_catalog_stage.mjs`; guarda una copia local de cada workflow antes de aplicar.
- La función quedó activa en versión 6 y ambos workflows se verificaron tras el `PUT`.

## Verificación

La misma entrada contra la función nueva respondió HTTP 200 con `action: "answer_catalog"`, `stage: "enforce"` y `bookingAllowed: false`. No se abrió ninguna solicitud de calificación, por lo que el saludo continúa hacia la respuesta conversacional normal sin habilitar agenda.

`deno check supabase/functions/qualification-runtime-api/index.ts` pasó. El adaptador de tipos del runtime conserva el formato publicado sin ampliar el modelo antiguo del editor. `npm run verify:n8n` reportó 11 comprobaciones fallidas en los workflows activos de citas y reuniones, ajenas a esta salida del runtime; requieren reconciliar las reglas del verificador con la versión actual de los flujos. El chequeo completo del proyecto también detectó errores de tipos en `meta-capi` y `meta-capi-sweeper`, sin relación con este incidente.
