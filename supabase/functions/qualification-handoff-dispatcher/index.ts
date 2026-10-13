import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isServiceRoleRequest } from "../_shared/service-role-auth.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8" },
});
const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g,
  (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const safe = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);
  const url = Deno.env.get("SUPABASE_URL") || "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !key) return json({ error: "No configurado." }, 503);
  const db = createClient(url, key, { auth: { persistSession: false } });
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* cron sends an empty object */ }
  const requestId = typeof body.requestId === "string" && UUID.test(body.requestId) ? body.requestId : null;
  const serviceCaller = isServiceRoleRequest(req.headers.get("authorization"), key);
  if (!serviceCaller) {
    const { data: botSecret, error: secretError } = await db.rpc("get_qualification_runtime_secret");
    if (!requestId || secretError || !botSecret || req.headers.get("x-bot-runtime-secret") !== botSecret) {
      return json({ error: "No autorizado." }, 401);
    }
  }
  const { data: jobs, error: claimError } = await db.rpc("claim_qualification_handoff_notifications", {
    p_request_id: requestId, p_limit: requestId ? 1 : 10,
  });
  if (claimError) return json({ error: "No se pudo obtener la cola." }, 500);
  const results: Array<{ requestId: string; status: string }> = [];
  for (const job of jobs || []) {
    try {
      const [{ data: settings, error: settingsError }, { data: request, error: requestError }] = await Promise.all([
        db.from("organization_notification_settings")
          .select("notify_doubts,doubts_email,bot_events_email")
          .eq("organization_id", job.organization_id).maybeSingle(),
        db.from("qualification_requests")
          .select("id,state,tree_snapshot,project_id")
          .eq("id", job.request_id).single(),
      ]);
      if (settingsError || requestError || !request) throw new Error("No se pudo leer la configuración del aviso.");
      const to = safe(settings?.doubts_email || settings?.bot_events_email, 254);
      if (settings?.notify_doubts === false || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
        await db.from("qualification_handoff_notifications").update({
          status: "no_recipient", lease_until: null,
          last_error: "Configura un correo para avisos de dudas y atención humana.",
        }).eq("request_id", job.request_id).eq("status", "processing");
        results.push({ requestId: job.request_id, status: "no_recipient" });
        continue;
      }
      const { data: values, error: valuesError } = await db.from("lead_request_values")
        .select("field_key,field_value").eq("request_id", job.request_id)
        .in("field_key", ["full_name", "email", "phone"]);
      if (valuesError) throw valuesError;
      const field = (key: string) => safe((values || []).find((row: { field_key: string }) => row.field_key === key)?.field_value);
      const { data: conversation } = await db.schema("cw").from("conversations_current_v2")
        .select("correo,celular")
        .eq("organization_id", job.organization_id)
        .eq("chatwoot_conversation_id", job.conversation_id).maybeSingle();
      const answers = request.state?.captures && typeof request.state.captures === "object"
        ? Object.entries(request.state.captures as Record<string, unknown>)
          .filter(([key]) => !/ident|cedula|salud|diagnos|medic|historial/i.test(key))
          .slice(0, 8).map(([key, value]) => `${esc(key)}: ${esc(safe(value, 120))}`).join("<br>")
        : "No registradas";
      const selectedProduct = safe(request.state?.captures?.product || request.state?.captures?.producto, 100);
      const link = `https://leads.simpliaconsulting.com/?tab=chats&conversation=${encodeURIComponent(job.conversation_id)}`;
      const html = `<p>Una persona solicitó seguimiento de tu equipo.</p>
        <p><strong>Nombre:</strong> ${esc(field("full_name") || "No registrado")}<br>
        <strong>Contacto:</strong> ${esc(field("email") || field("phone") || conversation?.correo || conversation?.celular || "Disponible en la conversación")}<br>
        <strong>Producto:</strong> ${esc(selectedProduct || "Por revisar")}<br>
        <strong>Motivo:</strong> ${esc(safe(job.reason, 300))}</p>
        <p><strong>Respuestas comerciales:</strong><br>${answers}</p>
        <p><a href="${esc(link)}">Abrir conversación en SimpliaLeads</a>. En Dashboard → Conversaciones, activa «Seguimiento manual» para detener las respuestas del asistente y continuar la atención.</p>`;
      const sent = await sendSimpliaEmail({ role: "operations", to: [to], subject: "[SimpliaLeads] Solicitud de atención humana", html });
      const { error: markError } = await db.from("qualification_handoff_notifications").update({
        status: "sent", sent_at: new Date().toISOString(), lease_until: null,
        provider_message_id: sent.id, last_error: null,
      }).eq("request_id", job.request_id).eq("status", "processing");
      if (markError) throw markError;
      results.push({ requestId: job.request_id, status: "sent" });
    } catch (error) {
      const retryMinutes = Math.min(60, Math.max(2, 2 ** Math.min(Number(job.attempts || 1), 5)));
      await db.from("qualification_handoff_notifications").update({
        status: "failed", lease_until: null,
        next_attempt_at: new Date(Date.now() + retryMinutes * 60_000).toISOString(),
        last_error: safe(error instanceof Error ? error.message : error, 500),
      }).eq("request_id", job.request_id).eq("status", "processing");
      results.push({ requestId: job.request_id, status: "failed" });
    }
  }
  const { data: labelJobs, error: labelClaimError } = await db.rpc("claim_qualification_handoff_labels", {
    p_request_id: requestId, p_limit: requestId ? 1 : 10,
  });
  if (labelClaimError) return json({ error: "No se pudo obtener la cola de etiquetas.", results }, 500);
  for (const job of labelJobs || []) {
    try {
      const { data: mapping, error: mappingError } = await db.from("organization_chatwoot_accounts")
        .select("chatwoot_account_id,chatwoot_base_url")
        .eq("organization_id", job.organization_id).maybeSingle();
      const { data: token, error: tokenError } = await db.rpc("get_organization_secret", {
        p_organization_id: job.organization_id, p_secret_key: "chatwoot_api_token",
      });
      if (mappingError || tokenError || !mapping?.chatwoot_account_id || !token) {
        throw new Error("Falta la conexión de Chatwoot para asignar la etapa.");
      }
      const origin = resolveOrganizationChatwootBaseUrl(mapping.chatwoot_base_url,
        Deno.env.get("CHATWOOT_BASE_URL"));
      const endpoint = `${origin}/api/v1/accounts/${mapping.chatwoot_account_id}/conversations/${encodeURIComponent(job.conversation_id)}`;
      const headers = { "api_access_token": String(token), "content-type": "application/json" };
      const current = await fetch(endpoint, { headers, signal: AbortSignal.timeout(10000) });
      if (!current.ok) throw new Error(`Chatwoot rechazó la lectura de etiquetas (HTTP ${current.status}).`);
      const conversation = await current.json();
      const labels = new Set((Array.isArray(conversation.labels) ? conversation.labels : [])
        .filter((value: unknown): value is string => typeof value === "string"));
      labels.add("tiene_dudas");
      labels.add("interesado");
      const saved = await fetch(`${endpoint}/labels`, {
        method: "POST", headers, body: JSON.stringify({ labels: [...labels] }),
        signal: AbortSignal.timeout(10000),
      });
      if (!saved.ok) throw new Error(`Chatwoot rechazó la etapa (HTTP ${saved.status}).`);
      const { error: markError } = await db.from("qualification_handoff_notifications")
        .update({ chatwoot_label_status: "sent", chatwoot_label_error: null })
        .eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
      if (markError) throw markError;
    } catch (error) {
      const delayMinutes = Math.min(60, 2 ** Math.min(Number(job.chatwoot_label_attempts || 1), 5));
      await db.from("qualification_handoff_notifications").update({
        chatwoot_label_status: "failed",
        next_label_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
        chatwoot_label_error: safe(error instanceof Error ? error.message : error, 500),
      }).eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
    }
  }
  return json({ ok: true, results });
});
