// Servidor puente (proxy) PayPhone — SL-PMO-003/004 Paso 4.
//
// Se despliega en un VPS con IP de ECUADOR (o foránea con whitelist aprobada por PayPhone). El
// edge function `payments-onboarding-api` (payphoneFetch) le POSTea las llamadas a PayPhone cuando
// PAYPHONE_PROXY_URL apunta aquí; este relay las reenvía verbatim a PayPhone y devuelve su respuesta.
// Así las peticiones salen desde Ecuador (esquivan el geo-bloqueo) y el servidor vuelve a verificar
// cada pago (obligatorio para el cobro recurrente tokenizado, que corre en un cron sin navegador).
//
// Seguridad: sólo relaya a hosts PayPhone y exige el secreto compartido PAYPHONE_PROXY_SECRET
// (== el mismo valor seteado como secreto en Supabase). No guarda ni loguea el token ni el body.
//
// Deploy (VPS con Deno):
//   PAYPHONE_PROXY_SECRET=... PORT=8080 deno run --allow-net --allow-env server.ts
// (o detrás de un systemd/pm2 + reverse proxy TLS). Luego en Supabase:
//   supabase secrets set PAYPHONE_PROXY_URL="https://<vps>/relay" PAYPHONE_PROXY_SECRET="..." --project-ref imfgvtcqisknzuyzhsur

const PROXY_SECRET = Deno.env.get("PAYPHONE_PROXY_SECRET") ?? "";
const PORT = Number(Deno.env.get("PORT") ?? "8080");
const ALLOWED_HOSTS = new Set([
    "pay.payphonetodoesposible.com",
    "paymentbox.payphonetodoesposible.com",
]);

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve({ port: PORT }, async (req) => {
    if (req.method === "GET") return json({ ok: true, service: "payphone-proxy" });
    if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

    if (!PROXY_SECRET || req.headers.get("X-Proxy-Secret") !== PROXY_SECRET) {
        return json({ ok: false, error: "unauthorized" }, 401);
    }

    let payload: { targetUrl?: string; method?: string; headers?: Record<string, string>; body?: unknown };
    try {
        payload = await req.json();
    } catch {
        return json({ ok: false, error: "invalid_json" }, 400);
    }

    const targetUrl = String(payload.targetUrl ?? "");
    let host = "";
    try {
        host = new URL(targetUrl).host;
    } catch {
        return json({ ok: false, error: "invalid_target" }, 400);
    }
    if (!ALLOWED_HOSTS.has(host)) return json({ ok: false, error: "forbidden_host" }, 403);

    try {
        const upstream = await fetch(targetUrl, {
            method: payload.method ?? "POST",
            headers: payload.headers ?? { "Content-Type": "application/json" },
            body: JSON.stringify(payload.body ?? {}),
        });
        const text = await upstream.text();
        // Se devuelve verbatim (status + body) para que payphoneFetch lo interprete igual que una
        // llamada directa. PayPhone a veces responde no-JSON; no lo tocamos.
        return new Response(text, {
            status: upstream.status,
            headers: { "Content-Type": upstream.headers.get("Content-Type") ?? "application/json" },
        });
    } catch (error) {
        return json({ ok: false, error: "upstream_failed", detail: String(error) }, 502);
    }
});
