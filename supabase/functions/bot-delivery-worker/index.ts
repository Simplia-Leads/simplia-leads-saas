import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { drainBotEventDeliveries } from "../_shared/bot-event-delivery.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { supabaseServiceKey } from "../_shared/supabase-keys.ts";
import { verifyServiceCaller } from "../_shared/service-caller.ts";

serve(async (req) => {
    // Solo el cron (sin deliveryId) deja latido: una entrega puntual no dice nada de la cola.
    let cronBeat: ((ok: boolean, error?: string | null, result?: unknown) => Promise<void>) | null = null;
    try {
        if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

        const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
        const serviceRoleKey = supabaseServiceKey();
        if (!supabaseUrl || !serviceRoleKey) throw new Error("Missing Supabase environment variables.");
        // La llave exacta del entorno, o la del cron que Supabase Auth confirma (la de Vault no es igual
        // byte a byte a la del runtime): _shared/service-caller.ts.
        if (!(await verifyServiceCaller(req)).trusted) {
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

