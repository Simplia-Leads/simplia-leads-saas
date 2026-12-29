// Los pasos de datos de la subida en curso (`staging` → `main`), en su orden, para scripts/publicar.mjs
// (docs/operacion/ENTORNO_DE_PRUEBAS.md §4, política 12).
//
// Dos clases:
// - `script`: un script con ensayo por defecto y `--apply`. publicar corre el ensayo y lo da por hecho en ese
//   entorno si su última línea es «Nada pendiente.»: nada se marca a mano, así que un paso no se repite ni se salta
//   por un olvido. Pueden quedarse en la lista después de la subida: su ensayo dirá «Nada pendiente.».
// - `manual`: lo que no es un script (una decisión del dueño, una revisión). publicar no lo corre: lo recuerda al
//   final. `done` dice en qué entorno ya se hizo; se borra de la lista cuando está hecho en los dos.
export const NOTHING_PENDING = "Nada pendiente.";

export const RELEASE_STEPS = Object.freeze([
    {
        id: "catalogo-chatwoot",
        kind: "script",
        title: "Catálogo de Chatwoot: etiquetas y atributos nuevos, y sus descripciones, en cada negocio conectado",
        script: "scripts/chatwoot_catalog_backfill.mjs",
        why: "Lo mismo que hace conectar un Chatwoot, para los que ya estaban conectados (BANDEJAS_Y_APROBACIONES.md §8, paso 6).",
    },
    {
        id: "espejo-historial",
        kind: "script",
        title: "Espejo del Historial en Chatwoot para las entradas que movió la migración de datos",
        script: "scripts/sync_history_mirror.mjs",
        why: "Va después del catálogo (usa sus etiquetas) y antes de una sola etiqueta, que no toca lo que ya está en el Historial.",
    },
    {
        id: "una-etiqueta",
        kind: "script",
        title: "Una sola etiqueta de la política en cada conversación",
        script: "scripts/migrate_single_label_2026-12-08.mjs",
        why: "Después de n8n: con el flujo anterior, el asistente volvería a sumar `interesado` en el siguiente turno.",
    },
    {
        id: "qa-del-dueno",
        kind: "manual",
        title: "QA del dueño en pruebas.simplialeads.com: bandejas, aprobaciones, importar y venta manual, recordatorio, «Enviar plantilla», Simplia dentro de un negocio y textos legales",
        blocking: true,
        done: { pruebas: false, produccion: false },
        why: "Lo decide el dueño antes de decir «a producción».",
    },
    {
        id: "envio-desde-historial",
        kind: "manual",
        title: "Decidir si se enciende el envío del seguimiento desde el Historial (`billing_settings.followup_enrollment.delivery_enabled`); en producción, con una migración",
        blocking: true,
        done: { pruebas: true, produccion: false },
        why: "En pruebas se encendió el 2026-12-23 (BANDEJAS_Y_APROBACIONES.md).",
    },
    {
        id: "campana-del-anuncio",
        kind: "manual",
        title: "Completar con Graph el `campaign_id` de las atribuciones rellenadas hacia atrás (un barrido por negocio con Meta conectado)",
        blocking: false,
        done: { pruebas: false, produccion: false },
        why: "Sin él esas filas no entran al cruce con Meta Ads; no rompe nada (META_ADS_Y_CAPI.md §11). Todavía no hay script.",
    },
    {
        id: "plan-de-copia",
        kind: "manual",
        title: "Después de la subida: decidir `lead_history_entries` y `lead_approval_requests` en `TABLE_PLAN` (scripts/pruebas/clone-plan.mjs) y regenerar la foto de tests/features/cloneCatalog",
        blocking: false,
        done: { pruebas: false, produccion: false },
        why: "La copia de negocios a pruebas se detiene ante una tabla nueva sin decidir (ENTORNO_DE_PRUEBAS.md §15).",
    },
]);

/** Los argumentos de un paso `script` para un entorno: el ensayo, o con `apply` la escritura. */
export const scriptStepArgs = (step, environment, { apply = false } = {}) => {
    if (step.kind !== "script") throw new Error(`${step.id} no es un script.`);
    const args = [step.script, `--env=${environment}`];
    if (apply) args.push("--apply");
    if (apply && environment === "produccion") args.push("--confirmar-produccion");
    return args;
};

/** El ensayo dejó el paso hecho: su última línea con texto es la marca. */
export const stepIsDone = (dryRunOutput) =>
    String(dryRunOutput).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).at(-1) === NOTHING_PENDING;

/** Los pasos a mano que faltan en un entorno. */
export const pendingManualSteps = (environment, steps = RELEASE_STEPS) =>
    steps.filter((step) => step.kind === "manual" && !step.done?.[environment]);
