import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isServiceRoleRequest } from "../_shared/service-role-auth.ts";
import { sendSimpliaEmail } from "../_shared/ses-email.ts";
import { resolveOrganizationChatwootBaseUrl } from "../_shared/chatwoot-instance.ts";
import { recordCronHeartbeat } from "../_shared/cron-heartbeat.ts";
import { buildHandoffEmail, handoffAskedForPerson, handoffLabels, resolveHandoffRecipients } from "../_shared/handoff-email.ts";
import { assignLeadOnHandoff } from "../_shared/lead-assignment.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8" },
});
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
  // Solo el barrido del cron (sin requestId) deja latido; el aviso inmediato de n8n no prueba que la cola corra.
  const beat = (ok: boolean, error?: string, result?: unknown) =>
    !requestId && serviceCaller ? recordCronHeartbeat(db, "qualification-handoff-notifications", 5, ok, error, result) : Promise.resolve();
  const { data: jobs, error: claimError } = await db.rpc("claim_qualification_handoff_notifications", {
    p_request_id: requestId, p_limit: requestId ? 1 : 10,
  });
  if (claimError) {
    await beat(false, claimError.message);
    return json({ error: "No se pudo obtener la cola." }, 500);
  }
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

      // El reparto va ANTES de decidir el destinatario, por dos razones: el asesor que salga de aquí
      // es el que tiene que recibir el aviso, y un negocio que silenció el correo
      // (`notify_doubts = false`) igual necesita que su lead tenga dueño.
      //
      // Hasta hoy el reparto solo se disparaba cuando una persona aplicaba `seguimiento_humano`, y
      // eso no había pasado en producción desde el 2026-08-25: estaba apagado de hecho.
      //
      // No bloqueante, igual que en `chatwoot-label-webhook`: este barrido alimenta los avisos de
      // todos los negocios y no puede caerse por el reparto de uno.
      const handoffCaptures = (request.state?.captures || {}) as Record<string, unknown>;
      try {
        await assignLeadOnHandoff({
          supabase: db,
          organizationId: job.organization_id,
          conversationId: String(job.conversation_id),
          // La captura del propio motor es más fiable que el atributo de Chatwoot.
          contactAttributes: {
            producto: handoffCaptures.producto_interes || handoffCaptures.product || handoffCaptures.producto,
          },
          // Sin Chatwoot: por esta vía no se refleja `responsable`/`asesor_id` en el contacto.
          // `lead_assignments` es la fuente de verdad, y leer el token aquí pondría una llamada
          // externa en el camino del correo.
          chatwoot: null,
        });
      } catch (assignmentError) {
        console.error("Reparto en derivación falló (no bloqueante):", assignmentError);
      }

      // A quien le toca el lead también se le avisa. Sin asesor, la lista queda igual que antes.
      const { data: assignment } = await db.from("lead_assignments")
        .select("assigned_user_id")
        .eq("organization_id", job.organization_id)
        .eq("conversation_id", String(job.conversation_id))
        .eq("status", "open").maybeSingle();
      const advisorUserId = assignment?.assigned_user_id ?? null;
      const { data: advisor } = advisorUserId
        ? await db.from("user_profiles").select("email,display_name").eq("id", advisorUserId).maybeSingle()
        : { data: null };
      // A business that never configured its notification emails still has an owner: telling the
      // customer «ya avisé al equipo» with nobody notified is the worst outcome (PRODESEG, 2026-11-04).
      const { data: owner } = settings?.doubts_email || settings?.bot_events_email ? { data: null } : await db
        .from("organization_members").select("user_id")
        .eq("organization_id", job.organization_id).eq("role", "company_owner").eq("status", "active")
        .limit(1).maybeSingle();
      const ownerEmail = owner?.user_id ? (await db.auth.admin.getUserById(owner.user_id)).data?.user?.email : null;
      const recipients = resolveHandoffRecipients(settings, ownerEmail, advisor?.email);
      // `notify_doubts = false` sigue silenciándolo TODO: el negocio apagó el aviso y el asesor no es
      // una excepción a esa decisión.
      if (settings?.notify_doubts === false || recipients.length === 0) {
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
      const [{ data: organization }, { data: turns }] = await Promise.all([
        db.from("organizations").select("name").eq("id", job.organization_id).maybeSingle(),
        db.from("qualification_turns").select("node_key_before,selected_option_keys,response_value")
          .eq("request_id", job.request_id).not("node_key_before", "is", null)
          .order("created_at", { ascending: true }).limit(12),
      ]);
      type TreeQuestion = { nodeKey: string; question: string; options?: Array<{ optionKey: string; label: string }> };
      const questions = (request.tree_snapshot?.questions || []) as TreeQuestion[];
      // Question → answer, using the chosen option label when there is one.
      // Health or identification answers are never copied into an email.
      const answers = (turns || []).flatMap((turn: {
        node_key_before: string; selected_option_keys: string[] | null; response_value: string | null;
      }) => {
        const question = questions.find((item) => item.nodeKey === turn.node_key_before);
        if (!question) return [];
        const labels = (turn.selected_option_keys || [])
          .map((optionKey) => question.options?.find((option) => option.optionKey === optionKey)?.label)
          .filter(Boolean) as string[];
        const answer = labels.length ? labels.join(", ") : safe(turn.response_value, 120);
        if (!answer) return [];
        const sensitive = /ident|cedula|c[eé]dula|salud|diagn[oó]s|enfermedad|historial m[eé]dico/i.test(question.question);
        return [{ question: safe(question.question, 160), answer: sensitive ? "(dato reservado)" : answer }];
      }).slice(-8);
      const captures = (request.state?.captures || {}) as Record<string, unknown>;
      const email = buildHandoffEmail({
        businessName: safe(organization?.name, 120),
        conversationId: String(job.conversation_id),
        dashboardUrl: Deno.env.get("APP_PUBLIC_URL") || "https://simplialeads.com",
        leadName: field("full_name") || null,
        contact: field("email") || field("phone") || conversation?.correo || conversation?.celular || null,
        product: safe(captures.producto_interes || captures.product || captures.producto, 100) || null,
        reason: handoffAskedForPerson(request.state?.handoffReason, job.reason)
          ? "Pidió hablar con una persona del equipo."
          : "Llegó a un punto de las preguntas filtro que su negocio configuró para atención de una persona (eligió esa opción o no se pudo interpretar su respuesta).",
        answers,
      });
      // Si el correo del asesor rebota (dirección suprimida, buzón lleno), el envío entero falla y
      // el negocio dejaría de recibir un aviso que antes SÍ recibía. Se reintenta sin el asesor y se
      // deja el motivo en `last_error`: una regresión silenciosa sobre un cliente que paga es peor
      // que perder la copia del asesor.
      let sent: { id?: string | null };
      let advisorSendError: string | null = null;
      try {
        sent = await sendSimpliaEmail({ role: "operations", to: recipients, subject: email.subject,
          html: email.html, text: email.text });
      } catch (sendError) {
        if (recipients.length === 1) throw sendError;
        advisorSendError = safe(sendError instanceof Error ? sendError.message : sendError, 300);
        sent = await sendSimpliaEmail({ role: "operations", to: recipients.slice(1), subject: email.subject,
          html: email.html, text: email.text });
      }
      const { error: markError } = await db.from("qualification_handoff_notifications").update({
        status: "sent", sent_at: new Date().toISOString(), lease_until: null,
        provider_message_id: sent.id,
        last_error: advisorSendError ? `Enviado sin el asesor: ${advisorSendError}` : null,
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
  if (labelClaimError) {
    await beat(false, labelClaimError.message);
    return json({ error: "No se pudo obtener la cola de etiquetas.", results }, 500);
  }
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
      const currentLabels: string[] = (Array.isArray(conversation.labels) ? conversation.labels : [])
        .filter((value: unknown): value is string => typeof value === "string");
      const { data: labelRequest, error: labelRequestError } = await db.from("qualification_requests")
        .select("status,state").eq("id", job.request_id).maybeSingle();
      if (labelRequestError) throw labelRequestError;
      // The visitor already booked, or resumed the flow before this ran: nothing to label.
      if (currentLabels.includes("cita_agendada") || labelRequest?.status !== "handoff") {
        await db.from("qualification_handoff_notifications")
          .update({ chatwoot_label_status: "sent", chatwoot_label_error: null })
          .eq("request_id", job.request_id).eq("chatwoot_label_status", "processing");
        continue;
      }
      const saved = await fetch(`${endpoint}/labels`, {
        method: "POST", headers, body: JSON.stringify({
          labels: handoffLabels(currentLabels, labelRequest?.state?.handoffReason, job.reason),
        }),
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
  // Si ningún aviso salió y alguno falló, el equipo del negocio no se está enterando: eso debe alertar.
  const sent = results.filter((item) => item.status === "sent").length;
  const failed = results.filter((item) => item.status === "failed").length;
  await beat(!(failed > 0 && sent === 0), failed > 0 && sent === 0 ? `${failed} avisos de derivación fallaron` : undefined, { sent, failed });
  return json({ ok: true, results });
});
