// Confirmar el correo nuevo de una persona del equipo. PÚBLICA: se despliega con --no-verify-jwt.
// Doc: docs/operacion/PERFILES_DE_ASESOR_EN_LA_APP.md §1 ter.
//
// Decisión del dueño (2026-12-22): cuando un administrador cambia el correo de alguien del equipo, el correo no cambia
// hasta que la persona abre el enlace que le llega al correo NUEVO y confirma. Mientras tanto entra con el actual.
//
// La llama la página /confirmar-correo de la app: POST JSON {token, action: "info" | "confirm"}.
// - Un GET nunca cambia nada (los escáneres de enlaces de las empresas abren los enlaces de los correos): redirige a la
//   página, que pide confirmar con un botón.
// - El token es de un solo uso, vence a las 48 horas y solo se guarda su hash (`organization_member_email_changes`).
// - Al confirmar: Auth cambia el correo (ya confirmado), el disparador lleva el correo nuevo al perfil y a la historia
//   (`user_identity_history`), y al correo viejo le llega el aviso.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import type { Database } from "../_shared/database.types.ts";
import { maskEmailAddress } from "../_shared/email-address.ts";
import { resolveAppBaseUrl } from "../_shared/environment.ts";
import {
    hashEmailChangeToken,
    isEmailChangeExpired,
    renderEmailChangedNoticeEmail,
} from "../_shared/member-email-change.ts";
import { logOrgActionEvent } from "../_shared/organization-action-log.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const cleanText = (value: unknown) => String(value ?? "").trim();

const json = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const INVALID_LINK = "El enlace no es válido. Ábrelo de nuevo desde el correo, o pídele al administrador que lo reenvíe.";

serve(async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
    const url = new URL(req.url);

    if (req.method === "GET") {
        const token = cleanText(url.searchParams.get("token"));
        return Response.redirect(`${resolveAppBaseUrl()}/confirmar-correo${token ? `?token=${encodeURIComponent(token)}` : ""}`, 302);
    }
    if (req.method !== "POST") return json({ ok: false, error: "Método no permitido." }, 405);

    try {
        const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) return json({ ok: false, error: "No está disponible en este momento." }, 503);
        const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

        const body = await req.json().catch(() => ({})) as Record<string, unknown>;
        const token = cleanText(body.token);
        const action = body.action === "confirm" ? "confirm" : "info";
        if (!token || token.length > 200) return json({ ok: false, error: INVALID_LINK }, 400);

        const { data: change, error: changeError } = await supabase
            .from("organization_member_email_changes")
            .select("id, organization_id, user_id, old_email, new_email, status, expires_at")
            .eq("token_hash", await hashEmailChangeToken(token))
            .maybeSingle();
        if (changeError) throw new Error(changeError.message);
        if (!change) return json({ ok: false, error: INVALID_LINK }, 404);

        const maskedEmail = maskEmailAddress(change.new_email);
        if (change.status === "confirmed") return json({ ok: true, status: "confirmed", maskedEmail });
        if (change.status === "cancelled") {
            return json({ ok: false, error: "Este cambio de correo se canceló. Sigues entrando con tu correo de siempre." }, 410);
        }
        if (change.status === "expired" || isEmailChangeExpired(change.expires_at)) {
            if (change.status === "pending") {
                await supabase.from("organization_member_email_changes")
                    .update({ status: "expired", resolved_at: new Date().toISOString() })
                    .eq("id", change.id)
                    .eq("status", "pending");
            }
            return json({ ok: false, error: "El enlace venció. Pídele al administrador de tu negocio que lo reenvíe." }, 410);
        }

        const [{ data: member }, { data: organization }] = await Promise.all([
            supabase.from("organization_members").select("status")
                .eq("organization_id", change.organization_id).eq("user_id", change.user_id).maybeSingle(),
            supabase.from("organizations").select("name").eq("id", change.organization_id).maybeSingle(),
        ]);
        if (cleanText(member?.status) !== "active") {
            return json({ ok: false, error: "Esta cuenta ya no tiene acceso a este negocio, así que el cambio no se aplicó." }, 409);
        }
        const businessName = cleanText(organization?.name) || "tu negocio";
        if (action === "info") return json({ ok: true, status: "pending", maskedEmail, businessName });

        // Se reclama antes de tocar Auth: dos clics seguidos no cambian el correo dos veces.
        const resolvedAt = new Date().toISOString();
        const { data: claimed, error: claimError } = await supabase
            .from("organization_member_email_changes")
            .update({ status: "confirmed", resolved_at: resolvedAt })
            .eq("id", change.id)
            .eq("status", "pending")
            .select("id");
        if (claimError) throw new Error(claimError.message);
        if (!claimed?.length) return json({ ok: true, status: "confirmed", maskedEmail });

        const { error: updateError } = await supabase.auth.admin.updateUserById(change.user_id, {
            email: change.new_email,
            email_confirm: true,
        });
        if (updateError) {
            // Se devuelve a pendiente: la persona puede reintentar cuando se resuelva.
            await supabase.from("organization_member_email_changes")
                .update({ status: "pending", resolved_at: null })
                .eq("id", change.id);
            const taken = /already|registered|exists/i.test(updateError.message);
            return json({
                ok: false,
                error: taken
                    ? "Ese correo ya lo usa otra cuenta de SimpliaLeads, así que no se pudo aplicar. Avísale al administrador de tu negocio."
                    : "No pudimos aplicar el cambio. Intenta de nuevo en unos minutos.",
            }, taken ? 409 : 500);
        }

        await logOrgActionEvent(supabase, {
            organizationId: change.organization_id,
            actorUserId: change.user_id,
            source: "member-email-change-confirm",
            action: "confirm_member_email_change",
            resourceType: "organization_member",
            resourceId: change.user_id,
            previousValue: { email: maskEmailAddress(change.old_email) },
            newValue: { email: maskedEmail },
        });

        // El aviso al correo viejo no bloquea: el cambio ya está hecho.
        try {
            const notice = renderEmailChangedNoticeEmail({ businessName, maskedNewEmail: maskedEmail });
            await sendSimpliaEmail({ role: "account", to: [change.old_email], subject: notice.subject, html: notice.html, text: notice.text });
        } catch (noticeError) {
            console.error("member-email-change-confirm: no se pudo avisar al correo anterior", noticeError instanceof Error ? noticeError.message : noticeError);
        }

        return json({ ok: true, status: "confirmed", maskedEmail });
    } catch (error) {
        console.error("member-email-change-confirm", error instanceof Error ? error.message : error);
        return json({ ok: false, error: "No pudimos procesar el enlace. Intenta de nuevo en unos minutos." }, 500);
    }
});
