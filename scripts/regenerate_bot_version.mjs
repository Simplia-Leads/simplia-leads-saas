// Regenera y publica una nueva versión del bot (prompt + matcher) para UN
// proyecto puntual, sin pasar por la UI.
//
// Por qué existe: la reclasificación de SQL del 2026-08-25 (interesado como
// red de seguridad, PLANTILLA_LEAD_CALIFICADO, PLANTILLA_CLIENTE_INTERESADO
// condicional) solo se aplica a generaciones NUEVAS del prompt/matcher — un
// negocio ya publicado sigue con su versión vieja hasta que alguien presiona
// "Generar" y publica. Decisión explícita: NO regenerar todos los negocios
// en producción hoy (afectaría lo que el bot le dice a clientes reales sin
// poder correr la batería conversacional para verificarlo). Se regenera
// solo "Test 3 Leads SaaS" (organization_id d9df8297-bf6c-4e5e-8a83-b5e8a97b0fd7,
// bre_project_id c17cce97-577d-42be-96b3-73717a37dd1b), que es un negocio de
// prueba real (Chatwoot activo, cuenta 4) del propio equipo.
//
// Cómo funciona: no hay ninguna sesión de navegador disponible en este
// entorno, así que el script usa el service_role key para emitir un
// magiclink de Supabase Auth para el dueño del proyecto y lo canjea por una
// sesión — nunca se envía ningún correo real, el token se toma directo de
// la respuesta de la Admin API. Con esa sesión llama a onboarding-bre-api
// (generate_bot_version, luego publish_prompt_version) exactamente como lo
// haría el botón "Generar" + "Publicar" de Ajustes → Bot.
//
// Uso (nunca commitear estos valores):
//   SUPABASE_URL=https://<ref>.supabase.co \
//   SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
//   SUPABASE_ANON_KEY=<anon-key> \
//   node scripts/regenerate_bot_version.mjs [email] [projectId]
//
// Por defecto: email=justin.gomezcoello@simpliaconsulting.com,
// projectId=c17cce97-577d-42be-96b3-73717a37dd1b (Test 3 Leads SaaS).

import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY;
const email = process.argv[2] || "justin.gomezcoello@simpliaconsulting.com";
const projectId = process.argv[3] || "c17cce97-577d-42be-96b3-73717a37dd1b";

if (!url || !serviceKey || !anonKey) {
    console.error("Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY.");
    process.exit(1);
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

const mintSessionFor = async (targetEmail) => {
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email: targetEmail,
    });
    if (linkError) throw new Error(`generateLink failed: ${linkError.message}`);

    const hashedToken = linkData.properties?.hashed_token;
    if (!hashedToken) throw new Error("generateLink no devolvió hashed_token.");

    const { data: verifyData, error: verifyError } = await admin.auth.verifyOtp({
        type: "magiclink",
        token_hash: hashedToken,
    });
    if (verifyError) throw new Error(`verifyOtp failed: ${verifyError.message}`);
    if (!verifyData.session?.access_token) throw new Error("verifyOtp no devolvió sesión.");
    return verifyData.session.access_token;
};

const callFn = async (accessToken, body) => {
    const res = await fetch(`${url}/functions/v1/onboarding-bre-api`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
            apikey: anonKey,
        },
        body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok || json?.error) {
        throw new Error(`${body.action} -> HTTP ${res.status}: ${json?.error || JSON.stringify(json)}`);
    }
    return json;
};

const main = async () => {
    console.log(`Emitiendo sesión para ${email}...`);
    const accessToken = await mintSessionFor(email);

    console.log(`Generando nueva versión del bot para el proyecto ${projectId}...`);
    const genResult = await callFn(accessToken, { action: "generate_bot_version", projectId });
    const promptVersionId = genResult.project?.promptVersion?.id;
    const versionNumber = genResult.project?.promptVersion?.versionNumber;
    if (!promptVersionId) throw new Error("generate_bot_version no devolvió promptVersion.id.");
    console.log(`Candidato creado: versión ${versionNumber} (${promptVersionId}).`);

    console.log("Publicando...");
    const pubResult = await callFn(accessToken, {
        action: "publish_prompt_version",
        projectId,
        promptVersionId,
    });
    console.log("Publicado. Estado de settings:", JSON.stringify(pubResult.settings?.promptVersion || pubResult, null, 2).slice(0, 800));
    console.log("\nListo. n8n leerá esta versión en el próximo turno de conversación de ese negocio.");
};

main().catch((err) => {
    console.error("FALLÓ:", err.message || err);
    process.exit(1);
});
