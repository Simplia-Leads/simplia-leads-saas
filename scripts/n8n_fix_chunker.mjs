/**
 * A3 del plan (defecto D3) — tope de longitud en los dos flujos y un solo
 * criterio de viñetas.
 *
 *   node scripts/n8n_fix_chunker.mjs --dry-run
 *   node scripts/n8n_fix_chunker.mjs --apply
 *
 * MEDIDO sobre 95 mensajes reales: viñetas huérfanas ("• Nombre y Apellido"
 * como mensaje propio) y bloques de 659 caracteres en 7 líneas.
 *
 * Dos causas distintas:
 *
 *  1. Los dos workflows ejecutan CÓDIGO DISTINTO bajo el mismo nombre de nodo
 *     (`RESPONSE_CHUNKER_FINAL`). Citas es la variante "SMART" y agrupa por
 *     huecos; reuniones agrupa las viñetas consecutivas en un bloque. La viñeta
 *     huérfana de citas es deliberada: `if (cleanTexts.length <= slots) return
 *     cleanTexts;` ⇒ con ≤4 viñetas cada una sale suelta.
 *  2. NINGUNO de los dos tiene tope de longitud. El troceo es puramente
 *     semántico (línea, viñeta, interrogación), así que un párrafo largo sin
 *     viñetas ni "?" sale como UN SOLO mensaje. El párrafo feo es por omisión,
 *     no por un empaquetado roto.
 *
 * EL TOPE ES UN OBJETIVO, NO UNA GARANTÍA — y esto es una decisión, no un
 * descuido. La salida sólo tiene `part_1..part_5`, así que más de 5 mensajes es
 * estructuralmente imposible sin tocar los nodos de envío de aguas abajo; y
 * truncar está prohibido, porque perdería texto del negocio. Por eso se reparte
 * hasta agotar los huecos libres y, si aun así algo pasa del tope, se deja
 * pasar. Con el tope en 350 y 5 huecos caben 1750 caracteres: los bloques de
 * 659 que motivaron esto entran de sobra.
 *
 * NO se toca la confirmación de reuniones: tiene un `return` temprano
 * (`isConfirmationMeeting`) antes del empaquetado general, y el contrato es que
 * sea EXACTAMENTE un mensaje. El parche entra sólo en el camino general.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOST = process.env.N8N_HOST || "https://primary-production-407f7.up.railway.app";
const KEY = process.env.N8N_API_KEY;

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backupDir = path.join(root, "scripts", ".n8n_backups");

const api = async (method, endpoint, body) => {
    const response = await fetch(`${HOST}/api/v1${endpoint}`, {
        method,
        headers: { "X-N8N-API-KEY": KEY, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
        throw new Error(`${method} ${endpoint} -> HTTP ${response.status}: ${(await response.text()).slice(0, 600)}`);
    }
    return response.json();
};

const assert = (condition, message) => {
    if (!condition) throw new Error(`ABORTA (no se toca nada): ${message}`);
};

/** El mismo código en los dos workflows, que es justo lo que faltaba. */
export const TOPE_JS = `
// === Tope de longitud (D3) ===================================================
// OBJETIVO, no garantia: la salida solo tiene part_1..part_5, asi que mas de 5
// mensajes es imposible sin tocar los nodos de envio, y truncar perderia texto
// del negocio. Se reparte hasta agotar los huecos; si aun asi algo pasa del
// tope, se deja pasar.
const LONGITUD_OBJETIVO = 350;

// Corta en la mejor frontera <= tope, de mas limpia a menos: parrafo, linea,
// fin de frase, espacio. Nunca parte una palabra, y cabeza+resto reconstruyen
// el original: aqui no se pierde texto.
function cortarEnFrontera(texto, tope) {
  if (texto.length <= tope) return [texto, ""];

  // Un corte demasiado temprano produce un mensaje de dos palabras, que se lee
  // peor que el bloque largo. Si ninguna frontera llega aqui, se prueba la
  // siguiente estrategia y, al final, se deja largo.
  const minimo = Math.floor(tope * 0.4);
  const ventana = texto.slice(0, tope + 1);

  let finFrase = -1;
  for (let i = 0; i < ventana.length - 1; i += 1) {
    if (".!?".indexOf(ventana.charAt(i)) !== -1 && /\\s/.test(ventana.charAt(i + 1))) {
      finFrase = i + 1;
    }
  }

  const candidatos = [
    ventana.lastIndexOf("\\n\\n"),
    ventana.lastIndexOf("\\n"),
    finFrase,
    ventana.lastIndexOf(" "),
  ];

  for (let i = 0; i < candidatos.length; i += 1) {
    const corte = candidatos[i];
    if (corte >= minimo) {
      const cabeza = texto.slice(0, corte).trim();
      const resto = texto.slice(corte).trim();
      // Un corte que deja la cabeza ANUNCIANDO algo que no llega no vale: el
      // cliente recibiria "Estas son nuestras sedes disponibles:" y las sedes
      // en el mensaje siguiente. Igual con "Fecha:" separado de su valor.
      // Se prueba la siguiente frontera; si ninguna sirve, se deja largo, que
      // es preferible a partir una informacion por la mitad.
      if (cabeza && resto && !anunciaLoQueNoLlega(cabeza)) return [cabeza, resto];
    }
  }

  return [texto, ""];
}

// Una cabeza que termina en dos puntos —o en una linea que es solo un
// encabezado— esta presentando algo que se quedaria en el otro mensaje.
function anunciaLoQueNoLlega(cabeza) {
  const lineas = String(cabeza).split("\\n");
  const ultima = lineas[lineas.length - 1].trim();
  if (/:$/.test(ultima)) return true;
  // "Fecha", "Hora", "Precio"... a secas: nombre de dato sin su valor.
  if (/^[A-ZÁÉÍÓÚÑ][\\wáéíóúñ ]{1,24}$/.test(ultima) && lineas.length > 1) return true;
  return false;
}

// Parte la pieza mas larga mientras quede hueco libre. Se ataca siempre la
// mayor para que el reparto quede parejo en vez de dejar una enorme al final.
function repartirHastaElTope(partes, maxPartes, tope) {
  const salida = partes.slice();

  while (salida.length < maxPartes) {
    let indice = -1;
    let mayor = tope;
    for (let i = 0; i < salida.length; i += 1) {
      if (salida[i].length > mayor) {
        mayor = salida[i].length;
        indice = i;
      }
    }
    if (indice === -1) break;

    const par = cortarEnFrontera(salida[indice], tope);
    if (!par[1]) break;
    salida.splice(indice, 1, par[0], par[1]);
  }

  return salida;
}
`;

// --- Parches, uno por workflow ----------------------------------------------

const PARCHES = {
    citas: {
        // Los helpers, antes de la funcion que los usa.
        anclaHelpers: "function mergeUntilMax(parts, maxParts) {",
        // Una viñeta suelta por mensaje era deliberado; se pasa al criterio de
        // reuniones pidiendo UN solo hueco, que en groupContiguousByCount ya
        // significa "todo junto" (`if (slots <= 1) return [joinTexts(...)]`).
        // Se cambia la LLAMADA, no la funcion: menos superficie tocada.
        de: "let itemGroups = groupContiguousByCount(itemBlocks, availableSlotsForItems);",
        a: "let itemGroups = groupContiguousByCount(itemBlocks, 1);",
        anclaTope: "finalParts = mergeUntilMax(finalParts, MAX_PARTS);",
        tope: "finalParts = mergeUntilMax(finalParts, MAX_PARTS);\nfinalParts = repartirHastaElTope(finalParts, MAX_PARTS, LONGITUD_OBJETIVO);",
    },
    reuniones: {
        anclaHelpers: "// =========================\n// 17) Guarantee max 5 parts",
        // Reuniones ya agrupa las viñetas: no hay nada que unificar de su lado.
        de: null,
        a: null,
        anclaTope: "  finalBlocks.pop();\n}",
        tope: "  finalBlocks.pop();\n}\n\nfinalBlocks = repartirHastaElTope(finalBlocks, 5, LONGITUD_OBJETIVO);",
    },
};

const parchear = (codigo, objetivo) => {
    const p = PARCHES[objetivo];
    assert(!codigo.includes("repartirHastaElTope"), `${objetivo}: ya tiene el tope (¿script ya aplicado?)`);
    assert(codigo.includes(p.anclaHelpers), `${objetivo}: no se encontró el ancla de los helpers`);
    assert(codigo.includes(p.anclaTope), `${objetivo}: no se encontró el ancla del tope`);

    let salida = codigo.replace(p.anclaHelpers, `${TOPE_JS}\n${p.anclaHelpers}`);

    if (p.de) {
        assert(salida.includes(p.de), `${objetivo}: no se encontró la llamada de agrupación de viñetas`);
        salida = salida.replace(p.de, p.a);
    }

    salida = salida.replace(p.anclaTope, p.tope);

    // `finalBlocks` se declara con const en reuniones? Si fuera const, asignarle
    // reventaria en ejecucion y n8n no avisa hasta que corre.
    if (objetivo === "reuniones") {
        assert(/\b(let|var)\s+finalBlocks\b/.test(salida),
            "reuniones: finalBlocks no es reasignable (¿const?), el parche lo rompería en ejecución");
    }

    try {
        new Function(salida);
    } catch (error) {
        throw new Error(`ABORTA: ${objetivo} no compila tras el parche: ${error.message}`);
    }

    return salida;
};

/** Compila los helpers fuera de n8n para poder probarlos de verdad. */
export const compilarReparto = () =>
    new Function(`${TOPE_JS}\nreturn { cortarEnFrontera, repartirHastaElTope, LONGITUD_OBJETIVO };`)();

const run = async () => {
    if (!KEY) {
        console.error("Falta N8N_API_KEY en el entorno.");
        process.exit(2);
    }
    const apply = process.argv.includes("--apply");
    mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "").slice(0, 15);

    for (const [objetivo, id] of Object.entries(WORKFLOWS)) {
        console.log(`\n=== ${objetivo} ===`);
        const workflow = await api("GET", `/workflows/${id}`);
        console.log(`${workflow.nodes.length} nodos, active=${workflow.active}`);

        const backupPath = path.join(backupDir, `${objetivo}_pre_chunker_${stamp}Z.json`);
        writeFileSync(backupPath, JSON.stringify(workflow, null, 2), "utf8");
        console.log(`backup: ${path.relative(root, backupPath)}`);

        const chunker = workflow.nodes.find((n) => /CHUNKER/i.test(n.name));
        assert(chunker, `${objetivo}: no existe el nodo chunker`);

        const antes = chunker.parameters.jsCode || "";
        const despues = parchear(antes, objetivo);
        chunker.parameters.jsCode = despues;

        console.log(`  · ${chunker.name}: + tope de longitud (${antes.length} -> ${despues.length} chars)`);
        if (PARCHES[objetivo].de) console.log("  · viñetas: una tanda = un mensaje (como reuniones)");

        if (!apply) {
            console.log("  (dry-run: no se envía nada)");
            continue;
        }

        await api("PUT", `/workflows/${id}`, {
            name: workflow.name,
            nodes: workflow.nodes,
            connections: workflow.connections,
            settings: { executionOrder: "v1" },
        });

        const after = await api("GET", `/workflows/${id}`);
        const codigoDespues = after.nodes.find((n) => /CHUNKER/i.test(n.name)).parameters.jsCode || "";
        const checks = [
            [after.nodes.length === workflow.nodes.length, `conteo de nodos ${after.nodes.length}`],
            [after.active === true, "sigue activo"],
            [after.settings?.binaryMode === "separate", "binaryMode preservado"],
            [after.settings?.errorWorkflow === "lwvhKbhFCKEPXJth", "errorWorkflow preservado"],
            [codigoDespues.includes("repartirHastaElTope"), "el tope está aplicado"],
            [objetivo !== "citas" || codigoDespues.includes("groupContiguousByCount(itemBlocks, 1)"),
                "citas agrupa las viñetas"],
            // La confirmacion de reuniones NO puede haberse tocado.
            [objetivo !== "reuniones" || codigoDespues.includes("if (isConfirmationMeeting(text)) {"),
                "el retorno temprano de la confirmación sigue intacto"],
        ];

        let ok = true;
        for (const [passed, description] of checks) {
            console.log(`  ${passed ? "OK " : "MAL"} ${description}`);
            if (!passed) ok = false;
        }
        if (!ok) {
            console.error(`\n  ${objetivo}: la verificación posterior FALLÓ. Restaura desde el backup.`);
            process.exit(1);
        }
    }

    console.log(apply ? "\naplicado y verificado en los dos." : "\n(dry-run)");
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    run().catch((error) => {
        console.error(error.message);
        process.exit(1);
    });
}
