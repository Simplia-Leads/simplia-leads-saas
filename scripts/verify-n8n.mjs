// Comprueba que los workflows de n8n siguen teniendo los arreglos críticos.
//
// Por qué existe: los workflows viven FUERA del repo, en la instancia de n8n, y
// se editan a mano desde su interfaz. El 2026-08-04 una edición manual revirtió
// el horario por día (N8N_WORKFLOW.md §9.1) sin que nadie se enterara: el
// negocio configuró martes hasta las 23:00, el bot siguió leyendo las columnas
// viejas (09:00-18:00) y dejó de responder a las 18:01. Nada falló ni avisó —
// simplemente el bot se quedó callado.
//
// Ningún test del repo puede cubrir eso. Este script sí: es de SOLO LECTURA
// (GET) y se puede correr cuando se quiera, sobre todo después de tocar los
// workflows a mano.
//
// Uso:  N8N_API_TOKEN=... npm run verify:n8n

const BASE = process.env.N8N_BASE_URL || "https://primary-production-407f7.up.railway.app";
const TOKEN = process.env.N8N_API_TOKEN;

if (!TOKEN) {
    console.error("Falta N8N_API_TOKEN. Uso: N8N_API_TOKEN=... npm run verify:n8n");
    process.exit(2);
}

const WORKFLOWS = { citas: "AxLLw9gXslVlv4Mn", reuniones: "wPpki2jnvFZNInw3" };

/** Cada regla dice qué debe cumplirse y por qué, para que un fallo se entienda sin buscar. */
const REGLAS = [
    {
        id: "§9.1 horario por día",
        ambos: true,
        porque: "Sin esto el bot lee las columnas weekday_* (09:00-18:00 por defecto) en vez del horario que configuró el negocio, y deja de responder fuera de esa franja.",
        check: (w) => {
            const q = nodo(w, "Resolve Business").parameters.query;
            const sc = nodo(w, "activation schedule").parameters.jsCode;
            const dias = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
            return dias.every((d) => q.includes(`service_hours_${d}_enabled`))
                && !/service_hours_weekday/.test(q)
                && /DAY_KEYS/.test(sc)
                && !/serviceHours\.weekday/.test(sc);
        },
    },
    {
        id: "§12 lectura del formato nuevo de memoria",
        ambos: true,
        porque: "Sin esto el bot confirma citas/reuniones al cliente pero no crea nada, y todas las conversaciones quedan etiquetadas igual.",
        check: (w) => /message\.data\?\.content/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode)
            && /message\.data\?\.content/.test(nodo(w, "EXTRACT_TEMPLATE_LIST_OF_MEETINGS_TO_CANCEL").parameters.jsCode),
    },
    {
        id: "§13 zona horaria real del negocio",
        soloEn: "reuniones",
        porque: "Sin esto la zona sale del horario de atención y el evento de Calendar cae con horas de desfase.",
        check: (w) => /as business_timezone/.test(nodo(w, "Resolve Business").parameters.query)
            && /json\.business_timezone/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode),
    },
    {
        id: "§14 aviso por correo al negocio",
        soloEn: "reuniones",
        porque: "Sin esto el negocio no se entera de las reuniones que le agendan.",
        check: (w) => w.nodes.some((n) => n.name === "Business Meeting Email")
            && w.nodes.some((n) => n.name === "Send business notification"),
    },
    {
        id: "§15 fecha del evento determinista",
        soloEn: "reuniones",
        porque: "Sin esto la creación del evento depende de cómo el modelo escriba la fecha, y Google responde 400.",
        check: (w) => /localIsoFromParts/.test(nodo(w, "EXTRACT_CONFIRMATION_TEMPLATE").parameters.jsCode),
    },
    {
        id: "settings intactos (binaryMode)",
        ambos: true,
        porque: "binaryMode:'separate' es crítico para los audios; un PUT que lo incluya en el body lo rompe.",
        check: (w) => w.settings?.binaryMode === "separate",
    },
];

const nodo = (w, nombre) => {
    const n = w.nodes.find((x) => x.name === nombre);
    if (!n) throw new Error(`falta el nodo "${nombre}"`);
    return n;
};

let fallos = 0;
for (const [etiqueta, id] of Object.entries(WORKFLOWS)) {
    const r = await fetch(`${BASE}/api/v1/workflows/${id}`, { headers: { "X-N8N-API-KEY": TOKEN } });
    if (!r.ok) {
        console.error(`  No se pudo leer el workflow ${etiqueta}: HTTP ${r.status}`);
        process.exit(2);
    }
    const w = await r.json();
    console.log(`\n=== ${etiqueta} (${w.nodes.length} nodos, activo: ${w.active}) ===`);
    for (const regla of REGLAS) {
        if (regla.soloEn && regla.soloEn !== etiqueta) continue;
        let ok = false;
        let detalle = "";
        try {
            ok = regla.check(w);
        } catch (e) {
            detalle = ` (${e.message})`;
        }
        if (ok) {
            console.log(`  OK     ${regla.id}`);
        } else {
            fallos += 1;
            console.error(`  FALLA  ${regla.id}${detalle}`);
            console.error(`         ${regla.porque}`);
        }
    }
}

if (fallos) {
    console.error(`\n${fallos} comprobación(es) fallida(s). Alguien editó los workflows a mano y revirtió un arreglo.`);
    console.error("Cómo repararlo: N8N_WORKFLOW.md, sección 0 (receta de PUT) y la sección del arreglo que falla.");
    process.exit(1);
}
console.log("\nTodos los arreglos críticos siguen aplicados en ambos workflows.");
