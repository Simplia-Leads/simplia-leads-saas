// Baja de las Campañas por correo. PÚBLICA: se despliega con --no-verify-jwt.
// Doc: docs/campaigns/CAMPANAS_POR_CORREO.md §7.
//
// La llaman dos caminos, los dos con el token firmado de _shared/campaign-unsubscribe.ts:
// - El cliente de correo (botón «Anular suscripción» de Gmail): POST con
//   `List-Unsubscribe=One-Click` (RFC 8058). Da de baja sin más preguntas.
// - La página /baja de la app: POST JSON {token, action: "info" | "confirm"}.
//
// Un GET nunca da de baja: los escáneres de enlaces de las empresas abren los
// enlaces de los correos. El GET redirige a /baja, que pide confirmar con un botón.
//
// La baja es por NEGOCIO (campaign_suppressions, motivo `unsubscribed`): esa
// persona no vuelve a recibir campañas por correo de ese negocio, de ninguna lista.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { verifyCampaignUnsubscribeToken } from "../_shared/campaign-unsubscribe.ts";
import { maskEmailAddress } from "../_shared/email-address.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const cleanText = (value: unknown) => String(value ?? "").trim();

const json = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    const url = new URL(req.url);
    const appUrl = resolveAppBaseUrl();
    const queryToken = cleanText(url.searchParams.get("t"));

    if (req.method === "GET") {
        return Response.redirect(`${appUrl}/baja${queryToken ? `?t=${encodeURIComponent(queryToken)}` : ""}`, 302);
    }
    if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);

    try {
        const secret = cleanText(Deno.env.get("CAMPAIGN_UNSUBSCRIBE_SECRET"));
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!secret || !supabaseUrl || !serviceRoleKey) return json({ ok: false, error: "La baja no está disponible en este momento." }, 503);

        let token = queryToken;
        let action: "info" | "confirm" = "confirm";
        if ((req.headers.get("content-type") ?? "").includes("application/json")) {
            const body = await req.json().catch(() => ({})) as Record<string, unknown>;
            token = cleanText(body.token) || token;
            action = body.action === "info" ? "info" : "confirm";
        } else {
            // One-click: el cuerpo es «List-Unsubscribe=One-Click»; el token viene en la URL.
            await req.text().catch(() => "");
        }

        const recipientId = await verifyCampaignUnsubscribeToken(token, secret);
        if (!recipientId) return json({ ok: false, error: "El enlace de baja no es válido o está incompleto." }, 400);

        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
        const { data: recipient } = await supabase.from("campaign_recipients")
            .select("id, organization_id, campaign_id, email").eq("id", recipientId).maybeSingle();
        if (!recipient?.email) {
            return json({ ok: false, error: "No encontramos este envío. Puede que el negocio ya no use SimpliaLeads." }, 404);
        }
        const { data: organization } = await supabase.from("organizations").select("name").eq("id", recipient.organization_id).maybeSingle();
        const { data: existing } = await supabase.from("campaign_suppressions").select("id")
            .eq("organization_id", recipient.organization_id).eq("email", recipient.email).maybeSingle();
        const info = {
            businessName: cleanText(organization?.name),
            email: maskEmailAddress(recipient.email),
            alreadyUnsubscribed: Boolean(existing),
        };
        if (action === "info") return json({ ok: true, ...info });

        if (!existing) {
            const { error } = await supabase.from("campaign_suppressions").upsert({
                organization_id: recipient.organization_id,
                email: recipient.email,
                reason: "unsubscribed",
                source_campaign_id: recipient.campaign_id,
            }, { onConflict: "organization_id,email" });
            if (error) throw new Error(error.message);
        }
        await supabase.from("campaign_recipients").update({ unsubscribed_at: new Date().toISOString() })
            .eq("id", recipient.id).is("unsubscribed_at", null);
        return json({ ok: true, ...info, alreadyUnsubscribed: true });
    } catch (error) {
        console.error("campaign-email-unsubscribe", error instanceof Error ? error.message : String(error));
        return json({ ok: false, error: "No se pudo procesar la baja. Intenta de nuevo en unos minutos." }, 500);
    }
});
