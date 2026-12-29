/**
 * Clave de OpenAI de QA por negocio (2026-12-13, ampliada el 2026-12-14).
 *
 * El arnés de QA no llama a OpenAI: manda el mensaje por Chatwoot y paga la clave que el negocio tiene en su
 * vault. Por eso una corrida se la cobraba al negocio. Ahora **toda** conversación marcada como de QA paga
 * `openai_api_key_qa`: `silenciosa` en un negocio real (que además no recibe ningún aviso) y `qa` en uno de
 * prueba (donde los avisos salen normales, porque son parte de lo que se comprueba).
 *
 * Lo que vigila esta prueba:
 *   - el parche de n8n deja la clave de QA en CUALQUIERA de las dos marcas, y cae en la del negocio si no hay;
 *   - el alias de la columna no cambia, porque lo leen Variables, BOT_BUILD_REQUEST y los nodos de audio;
 *   - el tercer parámetro NUNCA manda el texto del visitante: solo una de las dos marcas, o vacío
 *     (`queryReplacement` se parte por comas, y ese atributo lo escribe cualquiera desde el widget);
 *   - el arnés marca TODA corrida y aborta si el negocio no tiene clave de QA cargada;
 *   - las dos acciones nuevas están en el mapa de capacidades, o la función responde «Acción desconocida»;
 *   - el estado expone `openaiQaConfigured` de punta a punta.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (relative) => readFileSync(join(ROOT, relative), "utf8");

const { patchWorkflow, MARK, PREVIOUS_MARK, NEW_REPLACEMENT } = await import(
    new URL("../../scripts/n8n_qa_openai_key_marca_contacto_2026-12-14.mjs", import.meta.url).href
);

const WORKFLOWS = ["citas", "reuniones"];
/**
 * El inventario versionado ya trae el parche (`--write-local`), así que aquí se lee tal cual: lo que se comprueba
 * es el estado final, que es lo que el despliegue guardado compara contra lo vivo.
 */
const resolveBusiness = (name) => {
    const workflow = JSON.parse(read(`n8n/workflows/${name}.json`));
    const node = workflow.nodes.find((candidate) => candidate.name === "Resolve Business");
    assert(node, `${name}: Resolve Business no encontrado`);
    return node;
};

/**
 * Evalúa la expresión de n8n con un webhook de mentira, para ver qué parámetros salen de verdad.
 *
 * Por defecto imita el PRIMER webhook de una conversación nueva, que es el caso que rompió el 2026-12-14:
 * Chatwoot manda los atributos en el contacto de la conversación y deja `messages[0].sender` en null.
 */
const evaluateReplacement = (contactAttributes, { shape = "primer-mensaje" } = {}) => {
    const conversation = { meta: {}, messages: [{ sender: null }] };
    const body = { account: { id: 7 }, conversation };
    if (shape === "primer-mensaje") conversation.meta.sender = { custom_attributes: contactAttributes };
    if (shape === "solo-sender-raiz") body.sender = { custom_attributes: contactAttributes };
    if (shape === "solo-mensaje") conversation.messages = [{ sender: { custom_attributes: contactAttributes } }];
    const item = { json: { query: { integration: "tok" }, body } };
    const $ = (nodeName) => {
        assert.equal(nodeName, "Webhook", "la expresión leyó otro nodo");
        return { first: () => item };
    };
    const source = NEW_REPLACEMENT.replace(/^=\{\{/, "").replace(/\}\}$/, "");
    // eslint-disable-next-line no-new-func
    return new Function("$", `return (${source});`)($);
};

test("el parche usa la clave de QA en cualquier marca de QA, y si no cae en la del negocio", () => {
    for (const name of WORKFLOWS) {
        const query = String(resolveBusiness(name).parameters.query);
        assert(query.includes(MARK), `${name}: falta la marca del parche`);
        assert(query.includes(PREVIOUS_MARK), `${name}: falta la marca del parche anterior`);
        assert(
            /coalesce\(\s*case when nullif\(trim\(coalesce\(\$3::text, ''\)\), ''\) is not null/.test(query),
            `${name}: la clave de QA no está condicionada a la marca de QA`,
        );
        // Si volviera a mirar solo 'silenciosa', las corridas en negocios de prueba las pagaría el negocio.
        assert(
            !query.includes("= 'silenciosa'"),
            `${name}: la condición volvió a mirar solo la marca silenciosa`,
        );
        assert(
            query.includes("public.get_organization_secret(oca.organization_id, 'openai_api_key_qa')"),
            `${name}: no lee la clave de QA`,
        );
        assert(
            query.includes("public.get_organization_secret(oca.organization_id, 'openai_api_key_bot')"),
            `${name}: perdió el respaldo con la clave del negocio`,
        );
        // Un solo alias: si quedaran dos columnas con el mismo nombre, el nodo devolvería la última en silencio.
        assert.equal(
            query.split(" as openai_api_key_bot,").length,
            2,
            `${name}: el alias openai_api_key_bot aparece más de una vez`,
        );
    }
});

test("el tercer parámetro solo puede valer una de las dos marcas, o vacío", () => {
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "silenciosa" }), ["tok", "7", "silenciosa"]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "  SILENCIOSA  " }), ["tok", "7", "silenciosa"]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "qa" }), ["tok", "7", "qa"]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: " QA " }), ["tok", "7", "qa"]);
    assert.deepEqual(evaluateReplacement({}), ["tok", "7", ""]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "" }), ["tok", "7", ""]);
    // Lo que escriba un visitante nunca viaja: ni comas (que parten queryReplacement) ni comillas.
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "silenciosa, otra" }), ["tok", "7", ""]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "' or true --" }), ["tok", "7", ""]);
    // Ni nada heredado del prototipo: una lista cerrada, no una búsqueda por clave en un objeto.
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "constructor" }), ["tok", "7", ""]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "toString" }), ["tok", "7", ""]);
});

/**
 * Regresión del 2026-12-14: la expresión leía solo `conversation.messages[0].sender.custom_attributes`, que en el
 * PRIMER webhook de una conversación nueva viene null. El primer turno de cada conversación lo pagaba el negocio,
 * también en un negocio real con la marca silenciosa. Lo cazó el guardián del arnés, con la entrega real delante.
 */
test("la marca se lee también en el primer mensaje, donde messages[0].sender viene null", () => {
    for (const shape of ["primer-mensaje", "solo-sender-raiz", "solo-mensaje"]) {
        assert.deepEqual(
            evaluateReplacement({ simplia_prueba: "qa" }, { shape }),
            ["tok", "7", "qa"],
            `la marca se pierde cuando llega por «${shape}»`,
        );
    }
    // Un contacto sin atributos es «sin marca», no una excusa para seguir buscando en otra ruta.
    assert.deepEqual(evaluateReplacement({}), ["tok", "7", ""]);
});

/**
 * La corrida del 2026-12-14 en pruebas pasó con la clave del NEGOCIO: el arnés solo marcaba los contactos en las
 * suites de negocios reales, así que en Prodeseg Test no marcó ninguno. Esto es esa regresión.
 */
test("el arnés marca toda corrida y no arranca sin clave de QA cargada", () => {
    const harness = read("scripts/qa/widget-multi-business-suite.mjs");
    assert(
        !/if \(!suite\.silentTest && !PREFLIGHT\) return \{ headers, contactId: null \}/.test(harness),
        "el arnés volvió a marcar solo las suites silenciosas: una corrida en un negocio de prueba la pagaría el negocio",
    );
    assert(
        harness.includes("const MARK_VALUE = suite.silentTest ? SILENT_VALUE : QA_VALUE;"),
        "el arnés no elige la marca según el tipo de suite",
    );
    assert(
        harness.includes("'openai_api_key_qa') qa_key"),
        "el arnés no lee la clave de QA del negocio",
    );
    assert(
        /if \(!qaKey\) \{\s*throw new Error/.test(harness),
        "el arnés no aborta cuando el negocio no tiene clave de QA cargada",
    );
    // La prueba de que la marca viajó en el webhook, que es de donde Resolve Business decide quién paga.
    assert(
        harness.includes("MARCA NO LLEGÓ AL WEBHOOK"),
        "el arnés ya no comprueba que la marca llegara al webhook",
    );
    // Y la mira donde de verdad llega en el primer mensaje, no solo en messages[0].
    assert(
        harness.includes("payload->'conversation'->'meta'->'sender'->'custom_attributes'"),
        "el guardián del arnés volvió a mirar solo messages[0]: daría una falsa alarma en el primer turno",
    );
});

test("el tercer parámetro está en la consulta y en los parámetros, no solo en uno", () => {
    for (const name of WORKFLOWS) {
        const node = resolveBusiness(name);
        assert(
            String(node.parameters.query).includes("$3::text"),
            `${name}: la consulta no usa el tercer parámetro`,
        );
        assert.equal(
            String(node.parameters.options.queryReplacement),
            NEW_REPLACEMENT,
            `${name}: los parámetros no mandan la marca de prueba, así que $3 llegaría vacío siempre`,
        );
    }
});

test("volver a aplicar el parche se rechaza en vez de duplicar la columna", () => {
    const workflow = JSON.parse(read("n8n/workflows/citas.json"));
    assert.throws(() => patchWorkflow(workflow), /ya está aplicado|cambió/);
});

test("las dos acciones nuevas están en el mapa de capacidades", () => {
    const source = read("supabase/functions/organization-integrations-api/index.ts");
    for (const action of ["admin_save_qa_openai_key", "admin_remove_qa_openai_key"]) {
        assert(
            new RegExp(`^\\s*${action}: `, "m").test(source),
            `${action} no está en el mapa de capacidades: la función respondería «Acción desconocida»`,
        );
        assert(source.includes(`action === "${action}"`), `${action} no tiene rama que lo atienda`);
    }
    // La clave de QA se prueba contra OpenAI antes de guardarla, igual que la del bot.
    const save = source.slice(source.indexOf('action === "admin_save_qa_openai_key"'));
    assert(
        save.slice(0, 2000).includes("probeOpenAiKey"),
        "la clave de QA se guarda sin probarla contra OpenAI",
    );
});

/**
 * La lista blanca de nombres de secreto NO vive en `set_organization_secret`, sino en un CHECK de
 * `organization_integration_secrets`. Por buscarla en la función y no en la tabla, la clave de QA se construyó
 * entera y falló recién al guardarla en vivo: ningún gate la miraba. Esta prueba es ese gate.
 */
test("todo nombre de secreto que escribe el código está en la lista blanca de la base", () => {
    const migrations = readdirSync(join(ROOT, "supabase/migrations"))
        .filter((file) => file.endsWith(".sql"))
        .sort();
    // Un CHECK no se extiende: se reemplaza. Manda la ÚLTIMA migración que lo redefine.
    const last = migrations.filter((file) => {
        const sql = read(`supabase/migrations/${file}`);
        return sql.includes("add constraint organization_integration_secrets_secret_key_check");
    }).pop();
    assert(last, "ninguna migración define la lista blanca de secretos");

    const sql = read(`supabase/migrations/${last}`);
    const list = sql.slice(sql.indexOf("add constraint organization_integration_secrets_secret_key_check"));
    const allowed = new Set([...list.slice(0, list.indexOf("]))")).matchAll(/'([a-z0-9_]+)'/g)].map((match) => match[1]));
    assert(allowed.size > 10, `${last}: no se pudo leer la lista blanca`);

    const used = new Set();
    const walk = (dir) => {
        for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
            const next = `${dir}/${entry.name}`;
            if (entry.isDirectory()) walk(next);
            else if (entry.name.endsWith(".ts")) {
                for (const match of read(next).matchAll(/p_secret_key: *"([a-z0-9_]+)"/g)) used.add(match[1]);
            }
        }
    };
    walk("supabase/functions");
    assert(used.has("openai_api_key_qa"), "la clave de QA ya no se escribe: ¿se quitó la tarjeta?");

    const missing = [...used].filter((key) => !allowed.has(key)).sort();
    assert.deepEqual(
        missing,
        [],
        `estos secretos los escribe el código y la base los rechazaría; hace falta una migración que los sume al CHECK (la última es ${last})`,
    );
});

test("openaiQaConfigured llega de la función a la pantalla", () => {
    assert(
        read("supabase/functions/organization-integrations-api/index.ts").includes("openaiQaConfigured: Boolean(openaiQaKeySet.data)"),
        "la función no devuelve openaiQaConfigured",
    );
    assert(
        read("src/infrastructure/supabase/OrganizationIntegrationsClient.ts").includes("openaiQaConfigured: boolean"),
        "el tipo del estado no trae openaiQaConfigured",
    );
    const card = read("src/features/admin/ui/OrganizationConnectionsSection.tsx");
    assert(card.includes("openaiQaConfigured"), "la tarjeta no lee el estado de la clave de QA");
    assert(card.includes("<OpenAiQaConnection {...props} />"), "la tarjeta de QA no está montada en /admin");
});
