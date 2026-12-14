/**
 * Clave de OpenAI de QA por negocio (2026-12-13).
 *
 * El arnés de QA no llama a OpenAI: manda el mensaje por Chatwoot y paga la clave que el negocio tiene en su
 * vault. Por eso una corrida sobre un negocio REAL le cobraba al cliente. Ahora, si la conversación está marcada
 * como prueba silenciosa y el negocio tiene `openai_api_key_qa`, paga esa.
 *
 * Lo que vigila esta prueba:
 *   - el parche de n8n deja la clave de QA SOLO en una conversación de prueba, y cae en la del negocio si no hay;
 *   - el alias de la columna no cambia, porque lo leen Variables, BOT_BUILD_REQUEST y los nodos de audio;
 *   - el tercer parámetro NUNCA manda el texto del visitante: solo 'silenciosa' o vacío (`queryReplacement` se
 *     parte por comas, y ese atributo lo escribe cualquiera desde el widget);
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

const { patchWorkflow, MARK, NEW_REPLACEMENT } = await import(
    new URL("../../scripts/n8n_qa_openai_key_2026-12-13.mjs", import.meta.url).href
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

/** Evalúa la expresión de n8n con un webhook de mentira, para ver qué parámetros salen de verdad. */
const evaluateReplacement = (contactAttributes) => {
    const body = { account: { id: 7 }, conversation: { messages: [{ sender: { custom_attributes: contactAttributes } }] } };
    const item = { json: { query: { integration: "tok" }, body } };
    const $ = (nodeName) => {
        assert.equal(nodeName, "Webhook", "la expresión leyó otro nodo");
        return { first: () => item };
    };
    const source = NEW_REPLACEMENT.replace(/^=\{\{/, "").replace(/\}\}$/, "");
    // eslint-disable-next-line no-new-func
    return new Function("$", `return (${source});`)($);
};

test("el parche usa la clave de QA solo en una conversación de prueba, y si no cae en la del negocio", () => {
    for (const name of WORKFLOWS) {
        const query = String(resolveBusiness(name).parameters.query);
        assert(query.includes(MARK), `${name}: falta la marca del parche`);
        assert(
            /coalesce\(\s*case when lower\(trim\(coalesce\(\$3::text, ''\)\)\) = 'silenciosa'/.test(query),
            `${name}: la clave de QA no está condicionada a la marca de prueba`,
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

test("el tercer parámetro solo puede valer 'silenciosa' o vacío", () => {
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "silenciosa" }), ["tok", "7", "silenciosa"]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "  SILENCIOSA  " }), ["tok", "7", "silenciosa"]);
    assert.deepEqual(evaluateReplacement({}), ["tok", "7", ""]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "" }), ["tok", "7", ""]);
    // Lo que escriba un visitante nunca viaja: ni comas (que parten queryReplacement) ni comillas.
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "silenciosa, otra" }), ["tok", "7", ""]);
    assert.deepEqual(evaluateReplacement({ simplia_prueba: "' or true --" }), ["tok", "7", ""]);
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
