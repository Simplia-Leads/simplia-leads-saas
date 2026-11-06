import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { drainBotEventDeliveries } from "../_shared/bot-event-delivery.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";

const isProjectServiceRole = (authorization: string, supabaseUrl: string) => {
    const token = authorization.replace(/^Bearer\s+/i, "").trim();
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    try {
        const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
        const claims = JSON.parse(atob(padded));
        const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
        const issuer = String(claims.iss || "");
        return claims.role === "service_role"
            && (claims.ref === projectRef || issuer.includes(projectRef));
    } catch {
        return false;
    }
};

serve(async (req) => {
    // Solo el cron (sin deliveryId) deja latido: una entrega puntual no dice nada de la cola.
    let cronBeat: ((ok: boolean, error?: string | null, result?: unknown) => Promise<void>) | null = null;
    try {
        if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

        const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
        const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
        const authorization = req.headers.get("authorization") || "";
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase environment variables.");
        // The gateway verifies the JWT signature. We additionally require this
        // project's service_role claim; comparing the raw token to the runtime
        // env is brittle because Supabase can rotate the service JWT while the
        // cron Vault entry remains the valid legacy token.
        if (!isProjectServiceRole(authorization, supabaseUrl)) {
            return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
                status: 401,
                headers: { "Content-Type": "application/json" },
            });
        }

        const supabase = createClient(supabaseUrl, serviceRoleKey);
        const body = await req.json().catch(() => ({}));
        const deliveryId = typeof body.deliveryId === "string" ? body.deliveryId : null;
        if (!deliveryId) cronBeat = (ok, error, result) => recordCronHeartbeat(supabase, "bot-event-delivery-retry", 5, ok, error, result);
        const result = await drainBotEventDeliveries(supabase, deliveryId, 20);
        await cronBeat?.(true, null, result);
        return new Response(JSON.stringify({ success: true, ...result }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
        });
    } catch (error) {
        await cronBeat?.(false, error instanceof Error ? error.message : String(error));
        return new Response(JSON.stringify({
            success: false,
            error: error instanceof Error ? error.message : String(error),
        }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
        });
    }
});

