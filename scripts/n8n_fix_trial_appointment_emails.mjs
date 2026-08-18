/**
 * Citas: que el negocio en prueba gratuita tambien reciba los correos.
 *
 *   node scripts/n8n_fix_trial_appointment_emails.mjs --dry-run
 *   node scripts/n8n_fix_trial_appointment_emails.mjs --apply
 *
 * POR QUE
 * Los 4 nodos de correo de citas (§24) cuelgan de `create new appointment`, y
 * `TRIAL_PERSIST_GATE` corta el insert cuando la organizacion esta en prueba
 * gratuita (§17). Consecuencia no buscada: en trial no salia NINGUN correo de
 * confirmacion — ni al cliente ni al negocio— justo en el periodo en que el
 * negocio esta evaluando el producto y mirando si funciona.
 *
 * La diferencia documentada del trial (SL-PMO-011) es no persistir la cita y no
 * disparar Meta CAPI. Nada mas. Reuniones ya lo cumplia por accidente, porque
 * alli los correos van por delante del insert.
 *
 * QUE HACE
 * Conecta la rama FALSE de TRIAL_PERSIST_GATE (la de trial, hoy vacia) a
 * `Appointment Email`, que es la cabeza de la cadena de correo. La rama de pago
 * no se toca: sigue yendo al insert y los correos siguen colgando de el, asi
 * que en un negocio de pago el correo se manda DESPUES de que la fila exista,
 * que es la razon por la que §24 los puso ahi.
 *
 * Es seguro porque `Appointment Email` y `Business Appointment Email` solo
 * referencian `EXTRACT_CONFIRMATION_TEMPLATE` y `Variables` — verificado, no
 * leen nada del nodo del insert—, asi que funcionan igual por los dos caminos.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;
const WF_CITAS = "AxLLw9gXslVlv4Mn";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (m, e, b) => {
    const r = await fetch(`${HOST}/api/v1${e}`, {
        method: m,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: b ? JSON.stringify(b) : undefined,
    });
    if (!r.ok) throw new Error(`${m} ${e} -> ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r.json();
};

const TRIAL = "TRIAL_PERSIST_GATE";
const CORREO = "Appointment Email";
const INSERT = "create new appointment";

const run = async () => {
    if (!KEY) { console.error("Falta N8N_API_KEY"); process.exit(2); }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    const wf = await api("GET", `/workflows/${WF_CITAS}`);
    writeFileSync(path.join(backupDir, `citas_pre_trial_emails_${stamp}Z.json`), JSON.stringify(wf, null, 2), "utf8");

    const aborta = (m) => { console.error(`ABORTA: ${m}`); process.exit(1); };
    for (const n of [TRIAL, CORREO, INSERT]) {
        if (!wf.nodes.some((x) => x.name === n)) aborta(`no existe el nodo "${n}"`);
    }

    const ramas = wf.connections[TRIAL]?.main ?? [];
    const pagado = (ramas[0] ?? []).map((s) => s.node);
    if (!pagado.includes(INSERT)) {
        aborta(`la rama de pago de ${TRIAL} no va al insert, va a ${JSON.stringify(pagado)}`);
    }
    // El correo tiene que seguir colgando del insert para los negocios de pago:
    // si alguien ya lo movio, este script no es lo que hace falta.
    const desdeInsert = (wf.connections[INSERT]?.main?.[0] ?? []).map((s) => s.node);
    if (!desdeInsert.includes(CORREO)) {
        aborta(`"${CORREO}" ya no cuelga del insert (${JSON.stringify(desdeInsert)}); revisar a mano`);
    }

    const trialAntes = (ramas[1] ?? []).map((s) => s.node);
    if (trialAntes.includes(CORREO)) { console.log("ya estaba aplicado; nada que hacer."); return; }
    if (trialAntes.length) {
        aborta(`la rama de trial ya lleva a ${JSON.stringify(trialAntes)}; no la piso a ciegas`);
    }

    wf.connections[TRIAL] = {
        main: [
            [{ node: INSERT, type: "main", index: 0 }],
            [{ node: CORREO, type: "main", index: 0 }],
        ],
    };
    console.log(`  · rama de trial de ${TRIAL} -> ${CORREO} (antes: vacia)`);

    if (!apply) { console.log("\n(dry-run)"); return; }

    await api("PUT", `/workflows/${WF_CITAS}`, {
        name: wf.name, nodes: wf.nodes, connections: wf.connections,
        settings: { executionOrder: "v1" },
    });

    const after = await api("GET", `/workflows/${WF_CITAS}`);
    const r = after.connections[TRIAL]?.main ?? [];
    const checks = [
        [after.nodes.length === wf.nodes.length, `nodos ${after.nodes.length} (no se anade ninguno)`],
        [after.active === true, "sigue activo"],
        [after.settings?.binaryMode === "separate", "binaryMode preservado"],
        [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
        [(r[0] ?? []).some((s) => s.node === INSERT), "la rama de pago sigue yendo al insert"],
        [(r[1] ?? []).some((s) => s.node === CORREO), "la rama de trial llega al correo"],
        [((after.connections[INSERT]?.main?.[0] ?? []).map((s) => s.node)).includes(CORREO),
            "y en pago el correo sigue colgando del insert (sale despues de la fila)"],
    ];
    let ok = true;
    for (const [p, d] of checks) { console.log(`  ${p ? "OK " : "MAL"} ${d}`); if (!p) ok = false; }
    if (!ok) { console.error("verificacion FALLO. Restaura desde el respaldo."); process.exit(1); }
    console.log("\naplicado y verificado.");
};

run().catch((e) => { console.error(e.message); process.exit(1); });
