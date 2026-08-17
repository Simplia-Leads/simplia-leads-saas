/**
 * Cerrojos entre corridas paralelas.
 *
 * Los 5 negocios de prueba son COMPARTIDOS, asi que dos agentes corriendo a la
 * vez pueden pisarse. La unidad real de aislamiento es
 * `(project_id, conversation_id)`: es la key del buffer de Redis y el
 * `session_id` de la memoria. Tres niveles:
 *
 *   conversacion  memoria, buffer, atributos del contacto
 *   negocio       scheduled_appointments del proyecto (cupo, listados, cancelar)
 *   global        perfil Wait, agenda, workflows de n8n
 *
 * Implementados con creacion exclusiva de fichero (`wx`), que es atomica tanto
 * en Windows como en POSIX y no necesita ningun servicio aparte.
 */
import { mkdirSync, openSync, closeSync, readFileSync, rmSync, existsSync, writeFileSync } from "node:fs";
import path from "node:path";

const CADUCIDAD_MS = 20 * 60 * 1000;

const nombreCerrojo = (suite) => {
    switch (suite.aislamiento ?? "conversacion") {
        case "global": return "global";
        case "negocio": return `neg-${suite.negocio}`;
        default: return `conv-${suite.negocio}-${suite.conversacion ?? "principal"}`;
    }
};

/**
 * Toma el cerrojo que la suite necesita y devuelve la funcion para soltarlo.
 * Un cerrojo caducado se reclama: si no, un proceso muerto bloquearia la
 * bateria para siempre y alguien acabaria borrando el directorio a mano.
 */
export const tomarCerrojo = async (suite, dirBase) => {
    const dir = path.join(dirBase, ".locks");
    mkdirSync(dir, { recursive: true });

    // El cerrojo global excluye a todo lo demas, asi que quien no sea global
    // tambien tiene que esperar a que se libere.
    const propios = [nombreCerrojo(suite)];
    if (suite.aislamiento !== "global") propios.unshift("global");

    const tomados = [];
    for (const nombre of propios) {
        const fichero = path.join(dir, `${nombre}.lock`);
        for (let intento = 0; ; intento += 1) {
            if (nombre === "global" && suite.aislamiento !== "global") {
                // Solo se ESPERA a que no exista; no se toma.
                if (!existsSync(fichero) || caducado(fichero)) break;
            } else {
                try {
                    const fd = openSync(fichero, "wx");
                    closeSync(fd);
                    writeFileSync(fichero, JSON.stringify({ pid: process.pid, suite: suite.id, ts: Date.now() }));
                    tomados.push(fichero);
                    break;
                } catch (e) {
                    if (e.code !== "EEXIST") throw e;
                    if (caducado(fichero)) { rmSync(fichero, { force: true }); continue; }
                }
            }
            if (intento > 240) throw new Error(`Cerrojo "${nombre}" ocupado mas de 20 min; revisa scripts/qa/.locks/`);
            await new Promise((r) => setTimeout(r, 5000));
        }
    }
    return () => tomados.forEach((f) => rmSync(f, { force: true }));
};

const caducado = (fichero) => {
    try {
        const { ts } = JSON.parse(readFileSync(fichero, "utf8"));
        return Date.now() - Number(ts) > CADUCIDAD_MS;
    } catch { return true; }
};
